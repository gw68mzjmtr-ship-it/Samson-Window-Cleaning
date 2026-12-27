const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const residentialModel=load('app/residential-estimate/estimate-model.ts'),commercialModel=load('app/commercial-assessment/assessment-model.ts'),signupModel=load('app/storefront-signup-model.ts'),enrollmentStore=load('app/checkout/enrollment-store.ts'),directoryModule=load('app/checkout/square-customer-directory.ts');
const {SquareCustomerDirectoryReviewError:ReviewError}=directoryModule;
let current;
const moduleCache=new Map();
function mocked(file){
 const absolute=path.resolve(file);if(moduleCache.has(absolute))return moduleCache.get(absolute).exports;
 const target=new Module(absolute);moduleCache.set(absolute,target);
 target.require=name=>{
  if(name==='node:crypto')return require(name);
  if(name==='../zoho-trial/runtime-store')return {sharedDatabase:()=>{assert(current,'Unexpected live database access');return current.sql}};
  if(name==='./enrollment-store')return {readSignup:enrollmentStore.readSignup,withSignupLock:(id,action,sql)=>enrollmentStore.withSignupLock(id,action,sql||current.sql)};
  if(name==='./square-customer-directory')return directoryModule;
  if(name==='./square')return {liveSquareConfig:()=>{throw Error('Unexpected live configuration access')}};
  if(name==='./square-customer-sync')return mocked('app/checkout/square-customer-sync.ts');
  if(name==='../residential-estimate/estimate-model')return residentialModel;
  if(name==='../commercial-assessment/assessment-model')return commercialModel;
  if(name==='../estimate-square-consent')return load('app/estimate-square-consent.ts');
  if(name==='../estimate-services')return load('app/estimate-services.ts');
  throw Error('Unexpected dependency '+name);
 };
 target._compile(ts.transpileModule(fs.readFileSync(absolute,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,absolute+'.js');return target.exports;
}
const account='f'.repeat(64),id='a'.repeat(48),secondId='b'.repeat(48),thirdId='c'.repeat(48),createdAt='2026-12-15T19:00:00Z';
const customer={name:'Sample Owner',email:'sample@example.invalid',phone:'704-555-0100',street:'100 Fictional Street',city:'Charlotte',state:'North Carolina',zip:'28202'};
const key='20e2780c-5cb7-42fb-bba2-e7d35e975253';
const record=(details,reference=id)=>({...details,id:reference,fingerprint:createHash('sha256').update(JSON.stringify(details)).digest('hex'),createdAt,status:'new'});
function residential(reference=id,patch={}){return record(residentialModel.prepareResidentialEstimate({requestKey:key,customer,scope:'exterior',details:'Free estimate requested. Private notes https://private.invalid/photo?access=secret',contactConsent:true,website:'',...patch}),reference)}
function commercial(reference=id,patch={}){return record(commercialModel.prepareCommercialAssessment({requestKey:key,name:customer.name,organization:'Sample Shop',email:customer.email,phone:customer.phone,address:'100 Fictional Street, Charlotte, NC 28202',type:'HOA / community',buildings:'2 buildings',scope:'HOA clubhouse / common areas',frequency:'Not sure yet',timing:'Next month',role:'Owner',media:'https://private.invalid/photo?access=secret',details:'Private internal owner notes',contactConsent:true,website:'',...patch}),reference)}
function storefront(reference=thirdId){return record(signupModel.prepareStorefrontSignup({requestKey:key,customer:{...customer,businessName:'Sample Shop'},contactConsent:true,website:'',selection:{kind:'storefront',planIndex:1,scheduleIndex:0,quantities:[0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false}}),reference)}

function database({residentials=[residential()],commercials=[commercial()],storefronts=[]}={}){
 let clock=Date.parse(createdAt),session=0;
 const records={residential:new Map(residentials.map(r=>[r.id,structuredClone(r)])),commercial:new Map(commercials.map(r=>[r.id,structuredClone(r)])),storefront:new Map(storefronts.map(r=>[r.id,structuredClone(r)]))},rows=new Map(),storefrontRows=new Map(),identities=new Map(),locks=new Map(),events=[],connections=[];
 const identityKey=(a,i)=>a+':'+i,sourceKey=(kind,reference)=>kind+':'+reference;
 function connection(reserved=false){
  const state={id:++session,reserved,released:false};connections.push(state);
  const query=async(strings,...values)=>{
   assert(!state.released,'Released SQL session used');const statement=strings.join('?').replace(/\s+/g,' ').trim();events.push({statement,values:structuredClone(values),session:state.id});
   if(statement.startsWith('SELECT pg_try_advisory_lock')){assert(state.reserved,'Advisory locks require a reserved session');const namespace=statement.match(/pg_try_advisory_lock\((\d+),/)[1],key=namespace+':'+values[0],held=!locks.has(key);if(held)locks.set(key,state.id);return [{held}]}
   if(statement.startsWith('SELECT pg_advisory_unlock')){const namespace=statement.match(/pg_advisory_unlock\((\d+),/)[1],key=namespace+':'+values[0];assert.equal(locks.get(key),state.id);locks.delete(key);return [{pg_advisory_unlock:true}]}
   if(statement==='SELECT record FROM ? WHERE id=?'){const kind=Object.keys(records).find(kind=>({residential:'samson_residential_estimates',commercial:'samson_commercial_assessments',storefront:'samson_storefront_signups'})[kind]===values[0]?.identifier);assert(kind,'Only a fixed lead table can be read');return records[kind].has(values[1])?[{record:structuredClone(records[kind].get(values[1]))}]:[]}
   for(const [kind,table] of [['residential','samson_residential_estimates'],['commercial','samson_commercial_assessments'],['storefront','samson_storefront_signups']])if(statement.startsWith('SELECT record FROM '+table))return records[kind].has(values[0])?[{record:structuredClone(records[kind].get(values[0]))}]:[];
   if(statement.startsWith('INSERT INTO samson_square_estimate_sync')){const [source_kind,source_id,residential_id,commercial_id,fingerprint]=values,key=sourceKey(source_kind,source_id);assert(records[source_kind]?.has(source_id),'The typed source must exist');assert.equal(residential_id,source_kind==='residential'?source_id:null);assert.equal(commercial_id,source_kind==='commercial'?source_id:null);if(!rows.has(key))rows.set(key,{source_kind,source_id,fingerprint,status:'queued',account_key:null,identity_key:null,customer_id:null,attempts:0,next_at:new Date(clock).toISOString(),synced_at:null,last_error:null});return []}
   if(statement.startsWith('SELECT * FROM samson_square_estimate_sync'))return rows.has(sourceKey(...values))?[structuredClone(rows.get(sourceKey(...values)))]:[];
   if(statement.startsWith('SELECT source_kind,source_id FROM samson_square_estimate_sync'))return [...rows.values()].filter(r=>['queued','syncing'].includes(r.status)&&Date.parse(r.next_at)<=clock).slice(0,5).map(r=>({source_kind:r.source_kind,source_id:r.source_id}));
   if(statement.startsWith('INSERT INTO samson_square_customer_sync')){const [signup_id,fingerprint]=values;if(!storefrontRows.has(signup_id))storefrontRows.set(signup_id,{signup_id,fingerprint,status:'queued',account_key:null,identity_key:null,customer_id:null,attempts:0,next_at:new Date(clock).toISOString(),synced_at:null,last_error:null});return []}
   if(statement.startsWith('SELECT * FROM samson_square_customer_sync'))return storefrontRows.has(values[0])?[structuredClone(storefrontRows.get(values[0]))]:[];
   if(statement.startsWith('SELECT identity_key FROM samson_square_customer_identities')){const [a,e,p,i]=values;return [...identities.values()].filter(r=>r.account_key===a&&(r.email_key===e||r.phone_key===p)&&r.identity_key!==i).map(r=>({identity_key:r.identity_key}))}
   if(statement.startsWith('INSERT INTO samson_square_customer_identities')){
    const columns=statement.match(/identities\(([^)]+)\)/)[1].split(','),data=Object.fromEntries(columns.map((column,index)=>[column,values[index]])),key=identityKey(data.account_key,data.identity_key);
    if(!identities.has(key))identities.set(key,{...data,customer_id:null,create_attempted_at:null});return [];
   }
   if(statement.startsWith('SELECT customer_id,create_source_id')){const row=identities.get(identityKey(...values));return row?[structuredClone(row)]:[]}
   if(statement.startsWith('SELECT customer_id FROM samson_square_customer_identities')){const row=identities.get(identityKey(...values));return row?[{customer_id:row.customer_id}]:[]}
   for(const [table,map,getKey] of [['samson_square_estimate_sync',rows,()=>sourceKey(...values.slice(-2))],['samson_square_customer_sync',storefrontRows,()=>values.at(-1)],['samson_square_customer_identities',identities,()=>identityKey(...values.slice(-2))]])if(statement.startsWith('UPDATE '+table+' SET ')){
    const row=map.get(getKey());assert(row,'An existing row is required for updates');const assignments=statement.split(' SET ')[1].split(' WHERE ')[0].split(',');let index=0;
    for(const assignment of assignments){const [field,expression]=assignment.trim().split('=');if(expression==='?')row[field]=values[index++];else if(expression==='NULL')row[field]=null;else if(/^'[^']*'$/.test(expression))row[field]=expression.slice(1,-1);else throw Error('Unexpected mock assignment '+assignment)}return [];
   }
   throw Error('Unexpected SQL in estimate sync test: '+statement);
  };
  const sql=(strings,...values)=>typeof strings==='string'?{identifier:strings}:query(strings,...values);
  sql.json=value=>structuredClone(value);sql.reserve=async()=>connection(true);sql.release=()=>{assert(!state.released);assert(![...locks.values()].includes(state.id),'Release all session locks before returning the connection');state.released=true};return sql;
 }
 const db={sql:connection(),records,rows,storefrontRows,identities,locks,events,connections,now:()=>clock,advance:ms=>clock+=ms,sourceKey};current=db;return db;
}
function directory(hooks={}){
 const calls=[],value={accountKey:account,confirmCapabilities:async()=>{calls.push({method:'capabilities'});if(hooks.capabilities)await hooks.capabilities()},resolveCustomer:async(source,contact,options)=>{calls.push({method:'resolve',source,contact:structuredClone(contact),options});return hooks.resolve?hooks.resolve(source,contact,options):{customerId:'directory-customer',created:false}},verifyCustomer:async(customerId,contact)=>{calls.push({method:'verify',customerId,contact:structuredClone(contact)});if(hooks.verify)await hooks.verify(customerId,contact);return {id:customerId}},appendSignupNote:async(customerId,source,contact,summary)=>{calls.push({method:'note',customerId,source,contact:structuredClone(contact),summary});if(hooks.note)await hooks.note(customerId,source,contact,summary)}};
 return {value,calls};
}
const sync=mocked('app/checkout/square-estimate-sync.ts'),storefrontSync=mocked('app/checkout/square-customer-sync.ts');
const priorFlags={customer:process.env.SAMSON_SQUARE_CUSTOMER_SYNC,estimate:process.env.SAMSON_SQUARE_ESTIMATE_SYNC};
test.before(()=>{process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1';process.env.SAMSON_SQUARE_ESTIMATE_SYNC='1'});
test.after(()=>{for(const [key,value] of [['SAMSON_SQUARE_CUSTOMER_SYNC',priorFlags.customer],['SAMSON_SQUARE_ESTIMATE_SYNC',priorFlags.estimate]])if(value===undefined)delete process.env[key];else process.env[key]=value});
const execute=(db,d,kind='residential',reference=id)=>sync.syncSquareEstimate(kind,reference,{enabled:true,directory:d.value,now:db.now});
async function queue(db,kind='residential',reference=id){await sync.queueSquareEstimateSync(kind,db.records[kind].get(reference),db.sql)}
const state=(db,kind='residential',reference=id)=>db.rows.get(db.sourceKey(kind,reference));

test('new opt-in leads normalize correctly without inventing commercial locality or a price',()=>{
 const r=residential(),c=commercial(),res=sync.squareEstimateContact('residential',r),com=sync.squareEstimateContact('commercial',c);
 assert.equal(res.email,customer.email);assert.equal(res.phone,'+17045550100');assert.equal(res.businessName,undefined);assert.equal(res.address.postal_code,'28202');
 assert.equal(com.businessName,'Sample Shop');assert.deepEqual(com.address,{address_line_1:c.address,country:'US'});assert(!('locality'in com.address));assert(!('postal_code'in com.address));
 const rs=sync.squareEstimateSummary('residential',r),cs=sync.squareEstimateSummary('commercial',c);
 assert.match(rs,/Residential one-time/);assert(rs.includes('Requested scope: exterior'));assert(rs.includes(customer.street));assert.match(cs,/Commercial \/ HOA/);assert(cs.includes('Contact role: Owner'));assert(cs.includes('Timing: Next month'));assert(cs.includes('Buildings: 2 buildings'));assert(cs.includes('Organization / HOA: Sample Shop'));assert(cs.includes('Contact: Sample Owner'));
 for(const summary of [rs,cs]){assert(summary.length<=5900);assert.match(summary,/Unpriced lead/);assert.match(summary,/not booked or paid/);assert(!/\$\d|\b350\b|monthlyCents|initialTotal|customer_id|access=secret|https:\/\/private/.test(summary));assert.match(summary,/private request|private review/)}
 const long=commercial(id,{details:'Long request detail '.repeat(100),role:'Owner and facilities manager',media:'https://private.invalid/photos?access=secret'});assert(sync.squareEstimateSummary('commercial',long).includes('Long request detail'));assert(!sync.squareEstimateSummary('commercial',long).includes('access=secret'));
});

test('request-note links redact absolute www and protocol-relative URLs before transfer to Square',()=>{
 const details='See https://private.invalid/p?access=https-secret and www.private.invalid/p?access=www-secret plus //private.invalid/p?access=relative-secret or /residential-estimate/review#access=owner-secret';
 for(const [kind,lead] of [['residential',residential(id,{details})],['commercial',commercial(id,{details})]]){
  const summary=sync.squareEstimateSummary(kind,lead);assert(!/https-secret|www-secret|relative-secret|owner-secret|access=|private\.invalid/.test(summary));assert.equal((summary.match(/\[link retained in private request\]/g)||[]).length,3);assert.match(summary,/\[private link omitted\]/);assert(summary.includes('Unpriced lead'));
 }
});

test('v2 consent and both runtime flags are required, with no historical lead import or blind requeue',async()=>{
 const db=database();delete process.env.SAMSON_SQUARE_ESTIMATE_SYNC;await queue(db);assert.equal(db.rows.size,0);process.env.SAMSON_SQUARE_ESTIMATE_SYNC='1';delete process.env.SAMSON_SQUARE_CUSTOMER_SYNC;await queue(db);assert.equal(db.rows.size,0);process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1';
 for(const [kind,base] of [['residential',residential()],['commercial',commercial()]])for(const patch of [{contactConsent:false},{consentVersion:'legacy-v1'},{consentText:'Old contact-only text'}])await sync.queueSquareEstimateSync(kind,{...base,...patch},db.sql);
 assert.equal(db.rows.size,0);assert.equal(db.identities.size,0);assert.equal(db.events.length,0);
 await queue(db);state(db).status='review_required';await queue(db);assert.equal(db.rows.size,1);assert.equal(state(db).status,'review_required');
 const migration=fs.readFileSync('database/015-square-estimate-sync.sql','utf8');assert(!/INSERT\s+INTO\s+samson_square_estimate_sync/i.test(migration));assert(!/UPDATE\s+samson_(?:residential|commercial|plan_enrollments)/i.test(migration));
 assert.deepEqual(await sync.drainSquareEstimateSync({enabled:false}),{configured:false});
});

test('kind plus ID is unique in storage, lock and note source, including identical raw IDs',async()=>{
 const db=database(),d=directory();await queue(db,'residential');await queue(db,'commercial');assert.equal(db.rows.size,2);
 const a=sync.squareEstimateSource('residential',id),b=sync.squareEstimateSource('commercial',id);assert.match(a,/^[a-f0-9]{48}$/);assert.notEqual(a,b);assert.equal(a,sync.squareEstimateSource('residential',id));assert.notEqual(a,id);
 await execute(db,d,'residential');await execute(db,d,'commercial');assert.equal(state(db,'residential').status,'synced');assert.equal(state(db,'commercial').status,'synced');assert.equal(db.identities.size,1);assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert.deepEqual(d.calls.filter(c=>c.method==='note').map(c=>c.source),[a,b]);assert.equal(state(db,'residential').customer_id,state(db,'commercial').customer_id);
 const reusedNote=d.calls.filter(c=>c.method==='note').at(-1);assert(reusedNote.summary.includes('Organization / HOA: Sample Shop'),'The organization remains in the commercial request note when a residential contact profile is reused');assert.equal(reusedNote.contact.businessName,'Sample Shop');
 const locks=db.events.filter(e=>e.statement.includes('pg_try_advisory_lock(715235701')).map(e=>e.values[0]);assert(locks.includes(a)&&locks.includes(b));assert.equal(db.locks.size,0);
 const count=db.events.length;for(const [kind,reference] of [['invalid',id],['__proto__',id],['residential','bad']]){assert.throws(()=>sync.squareEstimateSource(kind,reference));await assert.rejects(()=>sync.syncSquareEstimate(kind,reference,{enabled:true,directory:d.value}));await assert.rejects(()=>sync.squareEstimateCustomerStatus(kind,reference,db.sql))}assert.equal(db.events.length,count);
});

test('both lead types sync only contact and unsigned request notes through directory operations',async()=>{
 for(const kind of ['residential','commercial']){
  const db=database(),d=directory();await queue(db,kind);await execute(db,d,kind);assert.equal(state(db,kind).status,'synced');assert.equal(state(db,kind).attempts,1);assert.deepEqual(d.calls.map(c=>c.method),['capabilities','resolve','verify','note']);assert.equal(d.calls[1].source,sync.squareEstimateSource(kind,id));assert.equal(d.calls[1].options.allowCreate,true);assert.equal([...db.identities.values()][0].create_source_id,d.calls[1].source);assert.deepEqual([...db.identities.values()][0].create_contact,d.calls[1].contact);
  const note=d.calls.at(-1);assert.match(note.summary,/Unpriced lead/);assert(!/access=secret|cnon:|ccof:|data:image|receipt_url|https:\/\/private/.test(note.summary));assert(!('media'in note.contact));assert(!('details'in note.contact));
  const mutations=db.events.filter(e=>/^(INSERT|UPDATE)/.test(e.statement));assert(mutations.every(e=>/samson_square_(?:estimate_sync|customer_identities)/.test(e.statement)));
  assert.deepEqual(await sync.squareEstimateCustomerStatus(kind,id,db.sql),{status:'synced',customerId:'directory-customer',syncedAt:new Date(db.now()).toISOString()});const calls=d.calls.length;await execute(db,d,kind);assert.equal(d.calls.length,calls);assert.equal(db.locks.size,0);assert(db.connections.filter(c=>c.reserved).every(c=>c.released));
 }
});

test('same contact with a new request reuses customer, and uncertain creation replays frozen snapshot across lead types',async()=>{
 const db=database({residentials:[residential()],commercials:[commercial(secondId,{email:customer.email.toUpperCase(),phone:'+1 (704) 555-0100',address:'Updated site address'})]});await queue(db);await queue(db,'commercial',secondId);let tries=0;
 const d=directory({resolve:async(source,contact)=>{assert.equal(state(db,tries===0?'residential':'commercial',tries===0?id:secondId).account_key,account);if(++tries===1)throw Error('Fictional lost create response');return {customerId:'recovered-customer',created:false}}});
 await execute(db,d);assert.equal(state(db).status,'queued');assert([...db.identities.values()][0].create_attempted_at);await execute(db,d,'commercial',secondId);assert.equal(state(db,'commercial',secondId).status,'synced');
 const resolves=d.calls.filter(c=>c.method==='resolve');assert.equal(resolves.length,2);assert(resolves.every(c=>c.source===sync.squareEstimateSource('residential',id)));assert.deepEqual(resolves[0].contact,resolves[1].contact);assert.equal(resolves[1].contact.address.address_line_1,customer.street);assert(!db.events.some(e=>e.statement.startsWith('SELECT record FROM samson_storefront_signups')));
 db.advance(60000);await execute(db,d);assert.equal(state(db).status,'synced');assert.equal(d.calls.filter(c=>c.method==='resolve').length,2);assert.equal(db.identities.size,1);
});

test('existing storefront identity is reused by estimates and ambiguous estimate identity can be recovered by storefront',async()=>{
 let db=database({storefronts:[storefront()]}),d=directory();await storefrontSync.queueSquareCustomerSync(db.records.storefront.get(thirdId),db.sql);await storefrontSync.syncStorefrontCustomer(thirdId,{enabled:true,directory:d.value,now:db.now});await queue(db,'commercial');await execute(db,d,'commercial');assert.equal(state(db,'commercial').status,'synced');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert.equal(db.identities.size,1);
 db=database({storefronts:[storefront()]});await queue(db,'commercial');await storefrontSync.queueSquareCustomerSync(db.records.storefront.get(thirdId),db.sql);let attempt=0;d=directory({resolve:async()=>{if(++attempt===1)throw Error('Fictional lost response');return {customerId:'recovered-across-source',created:false}}});await execute(db,d,'commercial');assert.equal(state(db,'commercial').status,'queued');
 await storefrontSync.syncStorefrontCustomer(thirdId,{enabled:true,directory:d.value,now:db.now});assert.equal(db.storefrontRows.get(thirdId).status,'synced');const calls=d.calls.filter(c=>c.method==='resolve');assert.equal(calls.length,2);assert.equal(calls[0].source,sync.squareEstimateSource('commercial',id));assert.equal(calls[1].source,calls[0].source);assert.deepEqual(calls[1].contact,calls[0].contact);assert(!db.events.some(e=>e.statement==='SELECT record FROM samson_storefront_signups WHERE id=?'&&e.values[0]===calls[0].source));
});

test('retry bounds and changed account cannot create elsewhere, while stale unresolved requests become search only',async()=>{
 const db=database();await queue(db);const d=directory({resolve:async()=>{throw Error('Fictional private provider details')}});await execute(db,d);assert.equal(state(db).status,'queued');assert.equal(Date.parse(state(db).next_at)-db.now(),60000);assert(!state(db).last_error.includes('private provider details'));assert.equal(state(db).account_key,account);const count=d.calls.length;await execute(db,d);assert.equal(d.calls.length,count);
 db.advance(60000);const other=directory();other.value.accountKey='e'.repeat(64);await execute(db,other);assert.equal(state(db).status,'review_required');assert.deepEqual(other.calls.map(c=>c.method),['capabilities']);
 const old=database();await queue(old);const first=directory({resolve:async()=>{throw Error('Lost response')}});await execute(old,first);old.advance(86400000);const stale=directory({resolve:async(_source,_contact,options)=>{assert.equal(options.allowCreate,false);throw new ReviewError('customer_missing')}});await execute(old,stale);assert.equal(state(old).status,'review_required');
});

test('lost notes reuse the durable customer and invalid fingerprints or withdrawn consent never reach Square',async()=>{
 const db=database();await queue(db);let notes=0;const d=directory({note:async()=>{if(++notes===1)throw Error('Fictional lost note response')}});await execute(db,d);assert.equal(state(db).status,'queued');assert.equal(state(db).customer_id,'directory-customer');db.advance(60000);await execute(db,d);assert.equal(state(db).status,'synced');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert.equal(notes,2);
 for(const kind of ['residential','commercial'])for(const patch of [{contactConsent:false},{fingerprint:'0'.repeat(64)},{consentVersion:'legacy-v1'}]){const invalid=database();await queue(invalid,kind);Object.assign(invalid.records[kind].get(id),patch);const noCalls=directory();await execute(invalid,noCalls,kind);assert.equal(state(invalid,kind).status,'review_required');assert.equal(noCalls.calls.length,0);assert.equal(invalid.locks.size,0)}
});

test('a 15-digit assessment phone stays saved for owner review without resolving a customer or truncating the number',async()=>{
 const db=database({commercials:[commercial(id,{phone:'+123456789012345'})]}),d=directory();await queue(db,'commercial');await execute(db,d,'commercial');assert.equal(state(db,'commercial').status,'review_required');assert.deepEqual(d.calls.map(c=>c.method),['capabilities']);assert.equal(db.identities.size,0);assert.equal(db.records.commercial.get(id).phone,'+123456789012345');assert.equal(db.locks.size,0);assert(!db.events.some(e=>e.statement.startsWith('UPDATE samson_commercial_assessments')));
});

test('an existing Square organization conflict becomes review without resolving another customer or appending a false note',async()=>{
 const db=database({storefronts:[storefront()],commercials:[commercial(id,{organization:'Another HOA'})]});let linked=false;
 const d=directory({verify:async(_id,contact)=>{if(linked&&contact.businessName==='Another HOA')throw new ReviewError('identity_conflict')}});await storefrontSync.queueSquareCustomerSync(db.records.storefront.get(thirdId),db.sql);await storefrontSync.syncStorefrontCustomer(thirdId,{enabled:true,directory:d.value,now:db.now});linked=true;
 await queue(db,'commercial');await execute(db,d,'commercial');assert.equal(state(db,'commercial').status,'review_required');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert.equal(d.calls.filter(c=>c.method==='note').length,1);assert.equal(db.identities.size,1);assert.equal(db.storefrontRows.get(thirdId).customer_id,'directory-customer');assert.equal(db.records.commercial.get(id).organization,'Another HOA');assert.equal(db.locks.size,0);
});

test('the bounded drain resumes both due typed leads and leaves future or completed work alone',async()=>{
 const db=database(),d=directory();await queue(db,'residential');await queue(db,'commercial');Object.assign(state(db,'commercial'),{status:'syncing',attempts:1,next_at:new Date(db.now()+120000).toISOString()});
 assert.deepEqual(await sync.drainSquareEstimateSync({enabled:true,sql:db.sql,directory:d.value,now:db.now}),{configured:true,checked:1});assert.equal(state(db).status,'synced');assert.equal(state(db,'commercial').status,'syncing');db.advance(120000);assert.deepEqual(await sync.drainSquareEstimateSync({enabled:true,sql:db.sql,directory:d.value,now:db.now}),{configured:true,checked:1});assert.equal(state(db,'commercial').status,'synced');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert.equal(db.locks.size,0);assert.deepEqual(await sync.drainSquareEstimateSync({enabled:true,sql:db.sql,directory:d.value,now:db.now}),{configured:true,checked:0});
});


test('only a new consented lead is retained locally while Square delivery is paused',async()=>{
 delete process.env.SAMSON_SQUARE_ESTIMATE_SYNC;
 try{
  for(const kind of ['residential','commercial']){
   const db=database(),lead=db.records[kind].get(id);
   await sync.queueSquareEstimateSync(kind,{...lead,contactConsent:false},db.sql,true);
   assert.equal(db.rows.size,0);
   await sync.queueSquareEstimateSync(kind,lead,db.sql,true);
   assert.equal(state(db,kind).status,'queued');
   assert.equal((await sync.drainSquareEstimateSync({sql:db.sql})).configured,false);
   assert.equal(db.identities.size,0);
  }
 }finally{process.env.SAMSON_SQUARE_ESTIMATE_SYNC='1'}
});
test('new service scopes require their matching consent and only extend existing unpriced directory notes',async()=>{
 const consent=load('app/estimate-square-consent.ts');
 for(const service of load('app/estimate-services.ts').exteriorEstimateServices)for(const kind of ['residential','commercial']){
  const db=database(),scope=kind==='residential'?service.slug:service.label,approval=kind==='residential'?consent.residentialConsentForScope(scope):consent.commercialConsentForScope(scope);
  const lead=kind==='residential'?residential(id,{scope,consentVersion:approval.version}):commercial(id,{scope,consentVersion:approval.version});db.records[kind].set(id,lead);
  assert.equal(sync.squareEstimateConsent(kind,lead),true);
  assert.equal(sync.squareEstimateConsent(kind,{...lead,consentVersion:kind==='residential'?consent.residentialEstimateConsentVersion:consent.commercialAssessmentConsentVersion}),false);
  assert.equal(sync.squareEstimateConsent(kind,{...lead,consentText:'Different permission'}),false);assert.equal(sync.squareEstimateConsent(kind,{...lead,scope:'unknown'}),false);
  const notes=sync.squareEstimateSummary(kind,lead);assert(notes.includes('Requested scope: '+service.label));assert(notes.includes('Unpriced lead; not booked or paid. No Subscription or card authorization.'));
  const d=directory();await queue(db,kind);await execute(db,d,kind);assert.equal(state(db,kind).status,'synced');assert(d.calls.some(call=>call.method==='note'));assert(d.calls.every(call=>['capabilities','resolve','verify','note'].includes(call.method)));
 }
});
