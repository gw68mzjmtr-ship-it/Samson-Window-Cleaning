const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript'),{createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const model=load('app/commercial-assessment/assessment-model.ts'),photos=load('app/checkout/commercial-photos.ts'),security=load('app/checkout/security.ts');
const input={requestKey:'32d5b476-04ad-48fe-8189-cc6c59d09598',website:'',contactConsent:true,consentVersion:model.commercialAssessmentConsentVersion,name:'Sample Manager',organization:'Sample HOA',email:'manager@example.invalid',phone:'704-555-0100',address:'100 Fictional Street, Concord NC 28025',type:'HOA / community',buildings:'Two buildings, one story each',scope:'HOA clubhouse / common areas',frequency:'Quarterly / seasonal',timing:'Next month',role:'Property manager',media:'https://media.example/property',details:'Review clubhouse and shared facilities.\nCall about interior access.'};
function compile(file,dependencies){const target=new Module(file);target.require=name=>{if(Object.hasOwn(dependencies,name))return dependencies[name];if(name.startsWith('node:'))return require(name);throw Error('Unexpected dependency '+name)};target._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file+'.js');return target.exports}
function database(){
 const rows=new Map(),photoRows=[],queued=new Map();let active=false,failPhoto=0,failQueue=false,writes=0,transactionTail=Promise.resolve();
 const sql=async(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();
  if(statement.startsWith('SELECT record,notification_status')){assert.match(statement,/FROM samson_commercial_assessments/);return [...rows.values()].map(record=>({record,notification_status:'queued',notification_attempts:0}))}
  if(statement.startsWith('SELECT id FROM samson_commercial_assessments')){assert(active);assert.match(statement,/FOR UPDATE$/);return [...rows.values()].some(record=>record.id===values[0])?[{id:values[0]}]:[]}
  if(statement.startsWith('SELECT id,sort_order,mime,octet_length(bytes)')){assert.match(statement,/FROM samson_commercial_photos WHERE assessment_id=/);return photoRows.filter(photo=>photo.assessment_id===values[0]).map(photo=>({...photo,size_bytes:photo.bytes.length}))}
  if(statement.startsWith('INSERT INTO samson_commercial_photos')){
   assert(active);if(failPhoto&&--failPhoto===0)throw Error('Fictional second photo failure');
   const [id,assessment_id,sort_order,mime,bytes,sha256]=values;assert(!photoRows.some(photo=>photo.assessment_id===assessment_id&&photo.sort_order===sort_order));
   photoRows.push({id,assessment_id,sort_order,mime,bytes:Buffer.from(bytes),sha256,created_at:'2026-12-12T14:00:00Z'});return [];
  }
  assert(active,'The assessment and directory retry must share a transaction');assert.match(statement,/^INSERT INTO samson_commercial_assessments\(/);
  assert.match(statement,/ON CONFLICT\(request_key\) DO UPDATE SET request_key=EXCLUDED.request_key WHERE samson_commercial_assessments.fingerprint=EXCLUDED.fingerprint RETURNING record$/);
  const [id,key,fingerprint,record,date]=values;assert.equal(record.id,id);assert.equal(record.createdAt,date);assert.equal(record.contactConsent,true);
  for(const field of ['payment','invoice','visits','subscriptionConsent','autoRenewAuthorized','photos','base64'])assert.equal(record[field],undefined);
  const existing=rows.get(key);if(existing)return existing.fingerprint===fingerprint?[{record:existing}]:[];
  rows.set(key,record);writes++;return [{record}];
 };
 sql.json=value=>structuredClone(value);
 sql.begin=async action=>{const prior=transactionTail;let release;transactionTail=new Promise(resolve=>{release=resolve});await prior;assert(!active);const before=new Map([...rows].map(([key,value])=>[key,structuredClone(value)])),beforePhotos=photoRows.slice(),beforeQueue=new Map([...queued].map(([key,value])=>[key,structuredClone(value)])),beforeWrites=writes;active=true;try{return await action(sql)}catch(error){rows.clear();for(const [key,value] of before)rows.set(key,value);photoRows.splice(0,photoRows.length,...beforePhotos);queued.clear();for(const [key,value] of beforeQueue)queued.set(key,value);writes=beforeWrites;throw error}finally{active=false;release()}};
 const syncDependencies={queueSquareEstimateSync:async(kind,record,tx)=>{assert.equal(kind,'commercial');assert(active);assert.equal(tx,sql);assert([...rows.values()].some(saved=>saved.id===record.id&&saved.fingerprint===record.fingerprint));if(failQueue){failQueue=false;throw Error('Fictional queue failure')}if(!queued.has(record.id))queued.set(record.id,{kind,fingerprint:record.fingerprint,status:'queued'})}};
 const store=compile('app/checkout/commercial-assessments.ts',{'../zoho-trial/runtime-store':{sharedDatabase:()=>sql},'../commercial-assessment/assessment-model':model,'./commercial-photos':photos,'./square-estimate-sync':syncDependencies});
 return {sql,store,rows,photoRows,queued,active:()=>active,writes:()=>writes,failSecondPhoto:()=>{failPhoto=2},failNextQueue:()=>{failQueue=true}};
}

test('assessment validation bounds every field, permits optional notes, and strips financial and calendar claims',()=>{
 const normalized=model.prepareCommercialAssessment({...input,name:' Sample Manager ',email:' MANAGER@EXAMPLE.INVALID ',payment:{source:'forged'},visits:[{date:'2099-01-01'}],autoRenewAuthorized:true});
 assert.equal(normalized.name,input.name);assert.equal(normalized.email,input.email);assert.equal(normalized.contactConsent,true);assert.equal(normalized.consentText,model.commercialAssessmentContactText);
 for(const key of ['payment','visits','autoRenewAuthorized','invoice','photos'])assert.equal(normalized[key],undefined);
 for(const type of model.commercialPropertyTypes)assert.equal(model.prepareCommercialAssessment({...input,type}).type,type);
 for(const scope of model.commercialAssessmentScopes)assert.equal(model.prepareCommercialAssessment({...input,scope,consentVersion:load('app/estimate-square-consent.ts').commercialConsentForScope(scope).version}).scope,scope);
 assert.equal(model.prepareCommercialAssessment({...input,frequency:undefined,buildings:undefined,details:undefined}).frequency,'Not sure yet');
 for(const patch of [{contactConsent:false},{website:'robot'},{requestKey:'bad'},{name:''},{organization:''},{email:'bad'},{phone:'123'},{address:''},{type:'unknown'},{scope:'unknown'},{frequency:'daily'},{name:'Bad\nName'},{details:'x'.repeat(2001)},{address:'x'.repeat(501)},{media:'x'.repeat(1001)},{details:'bad\0notes'},{details:'bad\ud800notes'}])assert.throws(()=>model.prepareCommercialAssessment({...input,...patch}));
 assert.equal(model.prepareCommercialAssessment({...input,details:'Check access 🔍'}).details,'Check access 🔍');
});

test('durable requests retry identically, bind ordered private photos, and roll back partial photo storage',async()=>{
 const db=database(),first=await db.store.createCommercialAssessment(input);
 assert.match(first.id,/^[a-f0-9]{48}$/);assert.equal(first.fingerprint,createHash('sha256').update(JSON.stringify(model.prepareCommercialAssessment(input))).digest('hex'));
 assert.equal((await db.store.createCommercialAssessment(input)).id,first.id);assert.equal(db.writes(),1);
 db.queued.get(first.id).status='synced';const parallel=await Promise.all([db.store.createCommercialAssessment(input),db.store.createCommercialAssessment(input)]);assert(parallel.every(saved=>saved.id===first.id));assert.equal(db.queued.size,1);assert.equal(db.queued.get(first.id).status,'synced');assert.equal(db.writes(),1);
 for(const patch of [{details:'Changed'},{address:'Another property'},{scope:'Commercial exterior glass'}])await assert.rejects(db.store.createCommercialAssessment({...input,...patch}),/different details/);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'),jpeg=Buffer.from([255,216,255,192,0,11,8,0,1,0,1,1,1,17,0,255,218,0,8,1,1,0,0,63,0,1,2,3,255,217]);
 const selected=photos.normalizeCommercialPhotos([{name:'front.png',mime:'image/png',base64:png.toString('base64')},{name:'back.jpg',mime:'image/jpeg',base64:jpeg.toString('base64')}]);
 const request={...input,requestKey:'20e2780c-5cb7-42fb-bba2-e7d35e975253'},saved=await db.store.createCommercialAssessment(request,selected),ids=db.photoRows.map(photo=>photo.id);
 assert.equal((await db.store.createCommercialAssessment(request,selected)).id,saved.id);assert.deepEqual(db.photoRows.map(photo=>photo.id),ids);
 await assert.rejects(db.store.createCommercialAssessment(request),/different details/);await assert.rejects(db.store.createCommercialAssessment(input,selected),/different details/);
 const reversed=photos.normalizeCommercialPhotos([{name:'back.jpg',mime:'image/jpeg',base64:jpeg.toString('base64')},{name:'front.png',mime:'image/png',base64:png.toString('base64')}]);
 await assert.rejects(db.store.createCommercialAssessment(request,reversed),/different details/);
 const interrupted={...input,requestKey:'39e2780c-5cb7-42fb-bba2-e7d35e975253'};db.failSecondPhoto();await assert.rejects(db.store.createCommercialAssessment(interrupted,selected),/second photo/);
 assert(!db.rows.has(interrupted.requestKey));assert.equal(db.photoRows.length,2);assert.equal(db.writes(),2);
 await db.store.createCommercialAssessment(interrupted,selected);assert.equal(db.photoRows.length,4);assert.equal(db.writes(),3);
 assert.equal((await db.store.listCommercialAssessments()).length,3);
 const queueInterrupted={...input,requestKey:'49e2780c-5cb7-42fb-bba2-e7d35e975253'};db.failNextQueue();await assert.rejects(db.store.createCommercialAssessment(queueInterrupted,selected),/queue failure/);
 assert(!db.rows.has(queueInterrupted.requestKey));assert.equal(db.photoRows.length,4);assert.equal(db.queued.size,3);assert.equal(db.writes(),3);
 await db.store.createCommercialAssessment(queueInterrupted,selected);assert.equal(db.photoRows.length,6);assert.equal(db.queued.size,4);assert.equal(db.writes(),4);
});

test('public intake requires exact origin, contact consent and bounded photos before returning a saved reference',async()=>{
 const prior={...process.env},db=database();let limits=0,failSync=false;const afterTasks=[],syncCalls=[];
 const flushAfter=async()=>{while(afterTasks.length)await afterTasks.shift()()};
 const route=compile('app/api/checkout/commercial-assessment/route.ts',{'../../../checkout/security':security,'../../../checkout/engine':{limitCheckout:async()=>{limits++}},'../../../checkout/commercial-assessments':db.store,'../../../commercial-assessment/assessment-model':model,'../../../checkout/commercial-photos':photos,'../../../estimate-square-consent':load('app/estimate-square-consent.ts'),'../../../checkout/square-estimate-sync':{syncSquareEstimate:async(kind,id)=>{assert.equal(kind,'commercial');assert(!db.active());assert(db.queued.has(id));syncCalls.push(id);if(failSync)throw Error('Fictional directory outage')}},'next/server':{after:action=>{assert(!db.active());afterTasks.push(action)}}});
 const request=(body,origin='https://assessment.example')=>new Request('https://assessment.example/api/checkout/commercial-assessment',{method:'POST',headers:{host:'assessment.example',origin},body:typeof body==='string'?body:JSON.stringify(body)});
 try{
  process.env.SAMSON_LIVE_CHECKOUT_MODE='public';process.env.SAMSON_PUBLIC_CHECKOUT_READY='1';process.env.SAMSON_CHECKOUT_ORIGIN='https://assessment.example';
  const response=await route.POST(request(input));assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const saved=await response.json();assert.match(saved.id,/^[a-f0-9]{48}$/);
  assert.equal(syncCalls.length,0,'Square sync must not delay the saved response');await flushAfter();
  assert.deepEqual(await (await route.POST(request(input))).json(),saved);
  await flushAfter();failSync=true;assert.deepEqual(await (await route.POST(request(input))).json(),saved);await flushAfter();failSync=false;assert.deepEqual(syncCalls,[saved.id,saved.id,saved.id]);assert.equal(db.writes(),1);assert.equal(db.queued.size,1);
  for(const body of [{...input,contactConsent:false},{...input,consentVersion:undefined},{...input,consentVersion:'commercial-assessment-contact-2026-12-12-v1'},{...input,address:''},{...input,photos:Array(5).fill({})},{...input,photos:[{name:'bad.svg',mime:'image/svg+xml',base64:'PHN2Zy8+'}]},'x'.repeat(photos.maxCommercialJsonBytes+1)])assert.equal((await route.POST(request(body))).status,409);
  const before=limits;assert.equal((await route.POST(request(input,'https://untrusted.example'))).status,409);assert.equal(limits,before);assert.equal(db.writes(),1);
  const extraServices=load('app/estimate-services.ts').exteriorEstimateServices,consents=load('app/estimate-square-consent.ts');
  for(const [index,service] of extraServices.entries()){
   const body={...input,requestKey:'62d5b47'+index+'-04ad-48fe-8189-cc6c59d09598',scope:service.label,consentVersion:consents.commercialConsentForScope(service.label).version};
   assert.equal((await route.POST(request({...body,consentVersion:input.consentVersion}))).status,409);assert(!db.rows.has(body.requestKey));
   const accepted=await route.POST(request(body));assert.equal(accepted.status,200);const receipt=await accepted.json();await flushAfter();
   assert.equal(db.rows.get(body.requestKey).scope,service.label);assert.deepEqual(await (await route.POST(request(body))).json(),receipt);await flushAfter();
   assert.equal((await route.POST(request({...body,scope:extraServices[(index+1)%extraServices.length].label}))).status,409);assert.equal(db.rows.get(body.requestKey).scope,service.label);
  }
 }finally{for(const key of Object.keys(process.env))if(!(key in prior))delete process.env[key];Object.assign(process.env,prior)}
});
