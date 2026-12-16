const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript'),{createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const signupModel=load('app/storefront-signup-model.ts'),enrollmentStore=load('app/checkout/enrollment-store.ts'),directoryModule=load('app/checkout/square-customer-directory.ts');
const {SquareCustomerDirectoryReviewError:ReviewError}=directoryModule;
let current;
const target=new Module('square-customer-sync');
target.require=name=>{
 if(name==='node:crypto')return require(name);
 if(name==='../zoho-trial/runtime-store')return {sharedDatabase:()=>{assert(current,'Unexpected live database');return current.sql}};
 if(name==='./enrollment-store')return {readSignup:enrollmentStore.readSignup,withSignupLock:(id,action,sql)=>enrollmentStore.withSignupLock(id,action,sql||current.sql)};
 if(name==='./square-customer-directory')return directoryModule;
 if(name==='./square')return {liveSquareConfig:()=>{throw Error('Unexpected live configuration access')}};
 throw Error('Unexpected dependency '+name);
};
target._compile(ts.transpileModule(fs.readFileSync('app/checkout/square-customer-sync.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'square-customer-sync.js');
const sync=target.exports,account='f'.repeat(64),id='a'.repeat(48),secondId='b'.repeat(48),thirdId='c'.repeat(48),createdAt='2026-12-15T16:00:00Z';
const previousSync=process.env.SAMSON_SQUARE_CUSTOMER_SYNC;
test.before(()=>{process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1'});
test.after(()=>{if(previousSync===undefined)delete process.env.SAMSON_SQUARE_CUSTOMER_SYNC;else process.env.SAMSON_SQUARE_CUSTOMER_SYNC=previousSync});
const customer={businessName:'Sample Shop',name:'Sample Owner',email:'sample@example.invalid',phone:'704-555-0100',street:'100 Fictional Street',city:'Charlotte',state:'North Carolina',zip:'28202'};
function signup(reference=id,patch={}){
 const details=signupModel.prepareStorefrontSignup({requestKey:reference===id?'20e2780c-5cb7-42fb-bba2-e7d35e975253':reference===secondId?'39e2780c-5cb7-42fb-bba2-e7d35e975253':'49e2780c-5cb7-42fb-bba2-e7d35e975253',contactConsent:true,website:'',customer,selection:{kind:'storefront',planIndex:1,scheduleIndex:0,quantities:[0,0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false},...patch});
 return {...details,id:reference,fingerprint:createHash('sha256').update(JSON.stringify(details)).digest('hex'),createdAt,status:'new'};
}
function database(records=[signup()]){
 let clock=Date.parse(createdAt),session=0;
 const signups=new Map(records.map(record=>[record.id,structuredClone(record)])),rows=new Map(),identities=new Map(),locks=new Map(),events=[],connections=[];
 const identityKey=(a,i)=>a+':'+i;
 function connection(reserved=false){
  const state={id:++session,reserved,released:false};connections.push(state);
  const sql=async(strings,...values)=>{
   assert(!state.released,'Released connection used');const statement=strings.join('?').replace(/\s+/g,' ').trim();events.push({statement,values:structuredClone(values),session:state.id});
   if(statement.startsWith('SELECT pg_try_advisory_lock')){
    assert(state.reserved,'Session advisory locks require a reserved connection');const namespace=statement.includes('715235702')?'identity':'signup',key=namespace+':'+values[0],held=!locks.has(key);if(held)locks.set(key,state.id);return [{held}];
   }
   if(statement.startsWith('SELECT pg_advisory_unlock')){
    const namespace=statement.includes('715235702')?'identity':'signup',key=namespace+':'+values[0];assert.equal(locks.get(key),state.id);locks.delete(key);return [{pg_advisory_unlock:true}];
   }
   if(statement.startsWith('INSERT INTO samson_square_customer_sync')){
    assert.match(statement,/ON CONFLICT\(signup_id\) DO NOTHING$/);const [signup_id,fingerprint]=values;assert(signups.has(signup_id));
    if(!rows.has(signup_id))rows.set(signup_id,{signup_id,fingerprint,status:'queued',account_key:null,identity_key:null,customer_id:null,attempts:0,next_at:new Date(clock).toISOString(),synced_at:null,last_error:null});return [];
   }
   if(statement.startsWith('SELECT * FROM samson_square_customer_sync'))return rows.has(values[0])?[structuredClone(rows.get(values[0]))]:[];
   if(statement.startsWith('SELECT record FROM samson_storefront_signups'))return signups.has(values[0])?[{record:structuredClone(signups.get(values[0]))}]:[];
   if(statement.startsWith('SELECT signup_id FROM samson_square_customer_sync'))return [...rows.values()].filter(row=>['queued','syncing'].includes(row.status)&&Date.parse(row.next_at)<=clock).slice(0,5).map(row=>({signup_id:row.signup_id}));
   if(statement.startsWith('SELECT identity_key FROM samson_square_customer_identities')){const [a,e,p,i]=values;return [...identities.values()].filter(row=>row.account_key===a&&(row.email_key===e||row.phone_key===p)&&row.identity_key!==i).map(row=>({identity_key:row.identity_key}))}
   if(statement.startsWith('INSERT INTO samson_square_customer_identities')){const [account_key,identity_key,email_key,phone_key,create_source_id]=values,key=identityKey(account_key,identity_key);assert(signups.has(create_source_id));if(!identities.has(key))identities.set(key,{account_key,identity_key,email_key,phone_key,create_source_id,customer_id:null,create_attempted_at:null});return []}
   if(statement.startsWith('SELECT customer_id,create_source_id')){const row=identities.get(identityKey(...values));return row?[structuredClone(row)]:[]}
   if(statement.startsWith('SELECT customer_id FROM samson_square_customer_identities')){const row=identities.get(identityKey(...values));return row?[{customer_id:row.customer_id}]:[]}
   if(statement.startsWith('UPDATE samson_square_customer_identities SET create_attempted_at=')){const [date,a,i]=values,row=identities.get(identityKey(a,i));if(!row.create_attempted_at)row.create_attempted_at=date;return []}
   if(statement.startsWith('UPDATE samson_square_customer_identities SET customer_id=')){const [customer_id,a,i]=values,row=identities.get(identityKey(a,i));if(!row.customer_id)row.customer_id=customer_id;return []}
   if(statement.startsWith('UPDATE samson_square_customer_sync SET ')){
    const row=rows.get(values.at(-1));assert(row,'Sync row must already exist');
    if(statement.includes("SET status='syncing'")){const [attempts,next_at]=values;Object.assign(row,{status:'syncing',attempts,next_at,last_error:null})}
    else if(statement.includes('SET account_key=')){const [account_key,identity_key]=values;Object.assign(row,{account_key,identity_key});if(statement.includes('customer_id='))row.customer_id=values[2]}
    else if(statement.includes("SET status='synced'")){Object.assign(row,{status:'synced',synced_at:values[0],last_error:null})}
    else if(statement.includes("SET status='review_required'")){Object.assign(row,{status:'review_required',last_error:'Square customer details need owner review. No billing was started.'})}
    else if(statement.includes('SET status=?')){const [status,next_at,last_error]=values;Object.assign(row,{status,next_at,last_error})}
    else throw Error('Unexpected sync update '+statement);
    return [];
   }
   throw Error('Unexpected database operation '+statement);
  };
  sql.reserve=async()=>connection(true);sql.release=()=>{assert(!state.released);assert(![...locks.values()].includes(state.id),'Locks must be released before connection release');state.released=true};
  return sql;
 }
 const result={sql:connection(),signups,rows,identities,locks,events,connections,now:()=>clock,advance:ms=>{clock+=ms}};current=result;return result;
}
function directory(hooks={}){
 const calls=[],value={accountKey:account,confirmCapabilities:async()=>{calls.push({method:'capabilities'});if(hooks.capabilities)await hooks.capabilities()},resolveCustomer:async(source,contact,options)=>{calls.push({method:'resolve',source,contact:structuredClone(contact),options});return hooks.resolve?hooks.resolve(source,contact,options):{customerId:'migrated-customer',created:false}},verifyCustomer:async(customerId,contact)=>{calls.push({method:'verify',customerId,contact:structuredClone(contact)});if(hooks.verify)await hooks.verify(customerId,contact);return {id:customerId}},appendSignupNote:async(customerId,source,contact,summary)=>{calls.push({method:'note',customerId,source,contact:structuredClone(contact),summary});if(hooks.note)await hooks.note(customerId,source,contact,summary)}};
 return {value,calls};
}
const execute=(db,d,idToSync=id)=>sync.syncStorefrontCustomer(idToSync,{enabled:true,directory:d.value,now:db.now});
async function queue(db,...ids){for(const reference of ids)await sync.queueSquareCustomerSync(db.signups.get(reference),db.sql)}

test('queueing is opt-in, stable on exact signup retries, and creates no historical bindings or provider calls',async()=>{
 const db=database();delete process.env.SAMSON_SQUARE_CUSTOMER_SYNC;await sync.queueSquareCustomerSync(db.signups.get(id),db.sql);assert.equal(db.rows.size,0);assert.deepEqual(await sync.drainSquareCustomerSync({enabled:false}),{configured:false});
 process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1';await queue(db,id);const original=structuredClone(db.rows.get(id));db.rows.get(id).status='review_required';await queue(db,id);assert.equal(db.rows.size,1);assert.equal(db.rows.get(id).status,'review_required');assert.equal(db.rows.get(id).fingerprint,original.fingerprint);assert.equal(db.identities.size,0);
 const migration=fs.readFileSync('database/014-square-customer-sync.sql','utf8');assert(!/INSERT\s+INTO\s+samson_square_customer_sync/i.test(migration));assert(!/UPDATE\s+samson_plan_enrollments/i.test(migration));
});

test('a migrated customer is linked once and only a pending unsigned request note is appended',async()=>{
 const db=database(),d=directory();await queue(db,id);await execute(db,d);const row=db.rows.get(id);
 assert.equal(row.status,'synced');assert.equal(row.customer_id,'migrated-customer');assert.equal(row.attempts,1);assert.equal(db.identities.size,1);
 assert.deepEqual(d.calls.map(call=>call.method),['capabilities','resolve','verify','note']);assert(d.calls.find(call=>call.method==='resolve').options.allowCreate);
 const note=d.calls.find(call=>call.method==='note');assert.match(note.summary,/pending Samson approval/);assert.match(note.summary,/Not signed or paid/);assert(!/https:|access=|base64|cnon:|ccof:/.test(note.summary));
 await execute(db,d);assert.equal(d.calls.length,4);assert.equal(db.locks.size,0);assert(db.connections.filter(c=>c.reserved).every(c=>c.released));
 assert.deepEqual(await sync.squareCustomerSyncStatus(id,db.sql),{status:'synced',customerId:'migrated-customer',syncedAt:new Date(db.now()).toISOString()});
 const mutations=db.events.filter(event=>event.statement.startsWith('UPDATE ')||event.statement.startsWith('INSERT '));assert(mutations.every(event=>/samson_square_customer_(?:sync|identities)/.test(event.statement)));
});

test('another request key for the same normalized contact reuses the identity and never resolves or creates another customer',async()=>{
 const db=database([signup(),signup(secondId,{customer:{...customer,email:customer.email.toUpperCase(),phone:'+1 (704) 555-0100',street:'200 Updated Street'}})]),d=directory();await queue(db,id,secondId);
 await execute(db,d);await execute(db,d,secondId);assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert.equal(d.calls.filter(c=>c.method==='note').length,2);assert.equal(db.identities.size,1);assert.equal(db.rows.get(secondId).customer_id,db.rows.get(id).customer_id);assert.equal([...db.identities.values()][0].create_source_id,id);
});

test('identity locks serialize different signup IDs, release after conflict and retry without duplicate creation',async()=>{
 const db=database([signup(),signup(secondId)]);await queue(db,id,secondId);let entered,release;
 const reached=new Promise(resolve=>{entered=resolve}),blocked=new Promise(resolve=>{release=resolve});
 const d=directory({resolve:async()=>{entered();await blocked;return {customerId:'one-customer',created:true}}}),first=execute(db,d);await reached;
 await execute(db,d,secondId);assert.equal(db.rows.get(secondId).status,'queued');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert(db.locks.size>0);
 release();await first;assert.equal(db.locks.size,0);db.advance(60000);await execute(db,d,secondId);assert.equal(db.rows.get(secondId).status,'synced');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);
 const acquired=db.events.filter(event=>event.statement.includes('pg_try_advisory_lock(715235702')).slice(0,2).map(event=>event.values[0]);assert.deepEqual(acquired,[...acquired].sort());
});

test('a partial identity-lock conflict releases every lock acquired by this sync',async()=>{
 const db=database(),d=directory();await queue(db,id);const identity=sync.squareContactIdentity(customer),keys=[identity.emailKey,identity.phoneKey].sort(),other='identity:'+account+':'+keys[1];db.locks.set(other,999);
 await execute(db,d);assert.equal(db.rows.get(id).status,'queued');assert.equal(d.calls.filter(c=>c.method==='resolve').length,0);assert.deepEqual([...db.locks],[[other,999]]);db.locks.delete(other);db.advance(60000);await execute(db,d);assert.equal(db.rows.get(id).status,'synced');assert.equal(db.locks.size,0);
});

test('a lost creation response retries the original source and identity, and stale attempts switch to lookup only',async()=>{
 const db=database([signup(),signup(secondId)]);await queue(db,id,secondId);let attempts=0;
 const d=directory({resolve:async()=>{assert.equal(db.rows.get(attempts===0?id:secondId).account_key,account,'The destination account is pinned before any remote create');if(++attempts===1)throw Error('Fictional lost customer create response');return {customerId:'recovered-customer',created:false}}});
 await execute(db,d);assert.equal(db.rows.get(id).status,'queued');assert.equal(db.rows.get(id).customer_id,null);assert([...db.identities.values()][0].create_attempted_at);
 await execute(db,d,secondId);const resolves=d.calls.filter(c=>c.method==='resolve');assert.equal(resolves.length,2);assert(resolves.every(call=>call.source===id));assert.deepEqual(resolves[1].contact,resolves[0].contact);assert.equal(db.rows.get(secondId).customer_id,'recovered-customer');
 db.advance(60000);await execute(db,d);assert.equal(db.rows.get(id).status,'synced');assert.equal(d.calls.filter(c=>c.method==='resolve').length,2);
 const old=database();await queue(old,id);const stale=directory({resolve:async(_source,_contact,options)=>{assert.equal(options.allowCreate,false);throw new ReviewError('customer_missing')}}),identity=sync.squareContactIdentity(old.signups.get(id).customer);
 old.identities.set(account+':'+identity.identityKey,{account_key:account,identity_key:identity.identityKey,email_key:identity.emailKey,phone_key:identity.phoneKey,create_source_id:id,customer_id:null,create_attempted_at:new Date(old.now()-86400000).toISOString()});
 await execute(old,stale);assert.equal(old.rows.get(id).status,'review_required');
});

test('provider outages back off, typed match conflicts require review and a lost note response reuses the saved customer',async()=>{
 let db=database(),d=directory({capabilities:async()=>{throw Error('fictional-provider-private-detail')}});await queue(db,id);await execute(db,d);
 assert.equal(db.rows.get(id).status,'queued');assert.equal(Date.parse(db.rows.get(id).next_at)-db.now(),60000);assert(!db.rows.get(id).last_error.includes('private-detail'));assert.equal(d.calls.length,1);await execute(db,d);assert.equal(d.calls.length,1);
 db=database();await queue(db,id);d=directory({resolve:async()=>{throw new ReviewError('identity_conflict')}});await execute(db,d);assert.equal(db.rows.get(id).status,'review_required');assert(!d.calls.some(c=>c.method==='note'));
 db=database();await queue(db,id);let notes=0;d=directory({note:async()=>{if(++notes===1)throw Error('Fictional note response lost')}});await execute(db,d);assert.equal(db.rows.get(id).status,'queued');assert.equal(db.rows.get(id).customer_id,'migrated-customer');db.advance(60000);await execute(db,d);assert.equal(db.rows.get(id).status,'synced');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);assert.equal(notes,2);
});

test('shared email or phone with different identity, changed account and exhausted attempts stop for owner review',async()=>{
 const db=database([signup(),signup(secondId,{customer:{...customer,phone:'704-555-0199'}})]),d=directory();await queue(db,id,secondId);await execute(db,d);await execute(db,d,secondId);
 assert.equal(db.rows.get(secondId).status,'review_required');assert.equal(d.calls.filter(c=>c.method==='resolve').length,1);
 const changed=database();await queue(changed,id);Object.assign(changed.rows.get(id),{account_key:'e'.repeat(64),identity_key:'d'.repeat(64)});await execute(changed,directory());assert.equal(changed.rows.get(id).status,'review_required');
 const exhausted=database();await queue(exhausted,id);exhausted.rows.get(id).attempts=10;const noCalls=directory();await execute(exhausted,noCalls);assert.equal(exhausted.rows.get(id).status,'review_required');assert.equal(noCalls.calls.length,0);
});

test('payment mapping requires matching synced signup, account, identity, consent and existing enrollment customer',async()=>{
 const db=database(),d=directory();await queue(db,id);const record={signupId:id,customer:structuredClone(customer)};
 await assert.rejects(sync.verifiedSignupCustomer(record,db.sql,account),/owner review/);await execute(db,d);
 assert.equal(await sync.verifiedSignupCustomer(record,db.sql,account),'migrated-customer');assert.equal(await sync.verifiedSignupCustomer({...record,customerId:'migrated-customer'},db.sql,account),'migrated-customer');
 await assert.rejects(sync.verifiedSignupCustomer({...record,customerId:'other-customer'},db.sql,account),/owner review/);await assert.rejects(sync.verifiedSignupCustomer(record,db.sql,'e'.repeat(64)),/owner review/);
 for(const alter of [()=>{db.rows.get(id).fingerprint='0'.repeat(64)},()=>{db.signups.get(id).contactConsent=false},()=>{[...db.identities.values()][0].customer_id='other-customer'}]){
  const beforeRows=structuredClone([...db.rows]),beforeSignups=structuredClone([...db.signups]),beforeIdentities=structuredClone([...db.identities]);alter();await assert.rejects(sync.verifiedSignupCustomer(record,db.sql,account));db.rows.clear();for(const [key,value] of beforeRows)db.rows.set(key,value);db.signups.clear();for(const [key,value] of beforeSignups)db.signups.set(key,value);db.identities.clear();for(const [key,value] of beforeIdentities)db.identities.set(key,value);
 }
 assert.equal(await sync.verifiedSignupCustomer({signupId:thirdId,customer},db.sql,account),null);
});

test('missing contact consent or tampered saved fingerprints never contact Square',async()=>{
 for(const mutate of [record=>{record.contactConsent=false},record=>{record.selection.subscriptionConsent=true},record=>{record.fingerprint='0'.repeat(64)}]){
  const db=database(),d=directory();await queue(db,id);mutate(db.signups.get(id));
  await execute(db,d);assert.equal(d.calls.length,0);assert.equal(db.rows.get(id).status,'review_required');assert.equal(db.locks.size,0);
 }
});

test('a changed account after an uncertain creation cannot create the same signup in another merchant',async()=>{
 const db=database(),first=directory({resolve:async()=>{throw Error('Fictional result lost')}});await queue(db,id);await execute(db,first);assert.equal(db.rows.get(id).account_key,account);db.advance(60000);
 const changed=directory();changed.value.accountKey='d'.repeat(64);await execute(db,changed);assert.equal(db.rows.get(id).status,'review_required');assert.deepEqual(changed.calls.map(call=>call.method),['capabilities']);assert.equal(db.identities.size,1);
});

test('request notes retain the full address and services or explicitly label an excerpt',()=>{
 const record=signup();record.customer.street='x'.repeat(200);record.customer.city='y'.repeat(200);record.estimate.services=Array(8).fill('z'.repeat(150));
 const summary=sync.squareSignupSummary(record);assert(summary.length<=5900);assert(summary.includes('Requested base estimate: $49.00/month'));assert(summary.includes(record.customer.street));assert(summary.includes(record.customer.city));assert(!summary.includes('access='));
 record.estimate.services=Array(8).fill('z'.repeat(1000));const excerpt=sync.squareSignupSummary(record);assert(excerpt.length<=5900);assert(excerpt.includes('[Excerpt only; full details retained in private request.]'));
});

test('the durable drain resumes an abandoned due sync under the shared signup lock without running billing work',async()=>{
 const db=database(),d=directory();await queue(db,id);Object.assign(db.rows.get(id),{status:'syncing',attempts:1,next_at:new Date(db.now()+120000).toISOString()});
 assert.deepEqual(await sync.drainSquareCustomerSync({enabled:true,sql:db.sql,directory:d.value,now:db.now}),{configured:true,checked:0});assert.equal(d.calls.length,0);
 db.advance(120000);assert.deepEqual(await sync.drainSquareCustomerSync({enabled:true,sql:db.sql,directory:d.value,now:db.now}),{configured:true,checked:1});assert.equal(db.rows.get(id).status,'synced');assert.equal(db.rows.get(id).attempts,2);assert.equal(db.locks.size,0);assert(db.events.some(event=>event.statement.includes('pg_try_advisory_lock(715235701')));
 assert.deepEqual(await sync.drainSquareCustomerSync({enabled:true,sql:db.sql,directory:d.value,now:db.now}),{configured:true,checked:0});
});
