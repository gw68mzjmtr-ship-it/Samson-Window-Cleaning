const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const load=require('./scripts/test-module-loader.cjs');

function withDependencies(file,dependencies){
 const module=new Module(file);
 module.require=name=>{
  if(Object.hasOwn(dependencies,name))return dependencies[name];
  if(name.startsWith('node:'))return require(name);
  throw Error('Unexpected dependency '+name);
 };
 module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file+'.js');
 return module.exports;
}

const model=load('app/storefront-signup-model.ts');
const pricing=load('app/commercial-pricing.ts');
const security=load('app/checkout/security.ts');
const photoModule=load('app/checkout/storefront-photos.ts');
const syncModule=load('app/checkout/square-customer-sync.ts');
const input={
 requestKey:'7cecb966-9929-4b1c-8adb-6a482c657b14',
 website:'',
 contactConsent:true,
 consentVersion:model.storefrontSignupConsentVersion,
 customer:{businessName:'Example Shop',name:'Sample Owner',email:'sample@example.invalid',phone:'2025550100',street:'123 Sample Street',city:'Concord',state:'North Carolina',zip:'28025'},
 selection:{kind:'storefront',planIndex:0,scheduleIndex:0,quantities:[0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false},
};

for(let planIndex=0;planIndex<5;planIndex++){
 for(let scheduleIndex=0;scheduleIndex<3;scheduleIndex++){
  for(const cadence of ['once','every']){
   const selection={...input.selection,planIndex,scheduleIndex,cadence,quantities:[2,1,3,1],ladder:true};
   const details=model.prepareStorefrontSignup({...input,selection,firstEstimateCents:1,visits:[{date:'2027-01-04',period:'morning'}]});
   const quote=pricing.calculateCommercialQuote(planIndex,scheduleIndex,selection.quantities,cadence,true);
   assert.equal(details.estimate.monthlyCents,Math.round(quote.monthly*100));
   assert.equal(details.estimate.oneTimeCents,Math.round(quote.oneTime*100));
   assert.equal(details.estimate.firstEstimateCents,Math.round(quote.firstBill*100));
   assert.equal(details.estimate.firstEstimateCents,details.estimate.monthlyCents+details.estimate.oneTimeCents);
   assert.equal(details.selection.subscriptionConsent,false);
   assert.doesNotMatch(JSON.stringify(details),/"autoRenewAuthorized":true/);
   assert(details.estimate.services.includes(cadence==='once'?'Interior glass on the first cleaning only':'Interior glass on every cleaning'));
   for(const field of ['visits','invoice','payment','recurring','autoRenewAuthorized','firstBillingDate'])assert.equal(details[field],undefined);
  }
 }
}
const normalized=model.prepareStorefrontSignup({...input,customer:{...input.customer,name:' Sample Owner ',email:' SAMPLE@EXAMPLE.INVALID '}});
const unconfirmedLadder=model.prepareStorefrontSignup({...input,selection:{...input.selection,quantities:[1,0,0,0],ladderChoice:''}}),noLadder=model.prepareStorefrontSignup({...input,selection:{...input.selection,quantities:[1,0,0,0],ladderChoice:'no'}}),yesLadder=model.prepareStorefrontSignup({...input,selection:{...input.selection,quantities:[1,0,0,0],ladder:true,ladderChoice:'yes'}});
assert.equal(unconfirmedLadder.estimate.firstEstimateCents,4400);assert.equal(noLadder.estimate.firstEstimateCents,4400);assert.equal(yesLadder.estimate.firstEstimateCents,5400);assert(unconfirmedLadder.estimate.services.some(line=>line.includes('not confirmed')&&line.includes('not included in this estimate')));assert(noLadder.estimate.services.includes('Step ladder: customer selected No'));assert(yesLadder.estimate.services.includes('One $10 ladder fee per selected interior cleaning'));assert.notEqual(JSON.stringify(unconfirmedLadder),JSON.stringify(noLadder));
for(let index=0;index<4;index++){
 const quantities=[0,0,0,0];quantities[index]=1;
 const details=model.prepareStorefrontSignup({...input,selection:{...input.selection,quantities}});
 assert.equal(details.estimate.oneTimeCents,[500,1000,1500,2500][index]);assert.equal(details.estimate.firstEstimateCents,3900+[500,1000,1500,2500][index]);assert(details.estimate.services.some(value=>value.includes(['Small','Regular','Large','Very large'][index]+' interior panes × 1')));
}
assert.equal(normalized.customer.name,'Sample Owner');
assert.equal(normalized.customer.email,'sample@example.invalid');
assert.equal(normalized.contactConsent,true);
assert.equal(normalized.consentText,model.storefrontSignupContactText);
for(const change of [
 {contactConsent:false},{contactConsent:undefined},{website:'robot'},
 {requestKey:'invalid-reference'},{customer:{...input.customer,businessName:''}},
 {customer:{...input.customer,email:'bad-email'}},
 {selection:{...input.selection,subscriptionConsent:true}},
 {selection:{...input.selection,planIndex:999}},
 {selection:{...input.selection,quantities:[-1,0,0,0]}},
 {selection:{...input.selection,quantities:[0,0,0,0,0]}},
 {selection:{...input.selection,quantities:[0,1,0,0,0]}},
 {selection:{...input.selection,quantities:[1,0,0,0],ladder:true,ladderChoice:'no'}},
 {selection:{...input.selection,quantities:[1,0,0,0],ladder:false,ladderChoice:'yes'}},
 {selection:{...input.selection,quantities:[1,0,0,0],ladder:true,ladderChoice:''}},
])assert.throws(()=>model.prepareStorefrontSignup({...input,...change}));

(async()=>{
 const rows=new Map();
 const photoRows=[];
 const queued=new Map();
 let inserts=0;
 let inTransaction=false,failPhotoInsert=0,failQueue=false,transactionTail=Promise.resolve();
 const sql=async(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();
  if(statement.startsWith('SELECT record,notification_status')&&statement.includes('FROM samson_storefront_signups'))return [...rows.values()].map(record=>({record}));
  if(statement.startsWith('SELECT id FROM samson_storefront_signups')){
   assert(inTransaction);assert.match(statement,/FOR UPDATE$/);
   const record=[...rows.values()].find(value=>value.id===values[0]);
   return record?[{id:record.id}]:[];
  }
  if(statement.startsWith('SELECT id,sort_order,mime,octet_length(bytes)'))return photoRows.filter(photo=>photo.signup_id===values[0]).map(photo=>({...photo,size_bytes:photo.bytes.length}));
  if(statement.startsWith('INSERT INTO samson_storefront_photos')){
   assert(inTransaction);
   if(failPhotoInsert&&--failPhotoInsert===0)throw Error('Fictional photo storage failure');
   const [id,signup_id,sort_order,mime,bytes,sha256]=values;
   assert(!photoRows.some(photo=>photo.signup_id===signup_id&&photo.sort_order===sort_order));
   photoRows.push({id,signup_id,sort_order,mime,bytes:Buffer.from(bytes),sha256,created_at:'2026-12-11T14:00:00Z'});
   return [];
  }
  if(statement.startsWith('INSERT INTO samson_square_customer_sync')){
   assert(inTransaction,'The directory queue must commit with its signup');
   if(failQueue){failQueue=false;throw Error('Fictional queue failure')}
   assert.match(statement,/ON CONFLICT\(signup_id\) DO NOTHING$/);
   const [id,fingerprint]=values;assert([...rows.values()].some(row=>row.id===id&&row.fingerprint===fingerprint));
   if(!queued.has(id))queued.set(id,{fingerprint,status:'queued'});
   return [];
  }
  assert(inTransaction,'Every signup uses the parent/queue transaction');
  assert.match(statement,/^INSERT INTO samson_storefront_signups\(/);
  assert.match(statement,/ON CONFLICT\(request_key\) DO UPDATE SET request_key=EXCLUDED.request_key WHERE samson_storefront_signups.fingerprint=EXCLUDED.fingerprint RETURNING record$/);
  const [id,requestKey,fingerprint,record,createdAt]=values;
  assert.equal(record.id,id);
  assert.equal(record.createdAt,createdAt);
  assert.equal(record.selection.subscriptionConsent,false);
  const existing=rows.get(requestKey);
  if(existing)return existing.fingerprint===fingerprint?[{record:existing}]:[];
  rows.set(requestKey,record);
  inserts++;
  return [{record}];
 };
 sql.json=value=>structuredClone(value);
 sql.begin=async action=>{
  const priorTransaction=transactionTail;let releaseTransaction;
  transactionTail=new Promise(resolve=>{releaseTransaction=resolve});
  await priorTransaction;
  assert(!inTransaction);
  const previousRows=new Map([...rows].map(([key,value])=>[key,structuredClone(value)]));
  const previousPhotos=photoRows.map(photo=>({...photo,bytes:Buffer.from(photo.bytes)})),previousInserts=inserts;
  const previousQueue=new Map([...queued].map(([key,value])=>[key,structuredClone(value)]));
  inTransaction=true;
  try{return await action(sql)}catch(error){
   rows.clear();for(const [key,value] of previousRows)rows.set(key,value);
   photoRows.splice(0,photoRows.length,...previousPhotos);inserts=previousInserts;
   queued.clear();for(const [key,value] of previousQueue)queued.set(key,value);
   throw error;
  }finally{inTransaction=false;releaseTransaction()}
 };
 const store=withDependencies('app/checkout/storefront-signups.ts',{
  '../zoho-trial/runtime-store':{sharedDatabase:()=>sql},
  '../storefront-signup-model':model,
  './storefront-photos':photoModule,
  './square-customer-sync':{queueSquareCustomerSync:syncModule.queueSquareCustomerSync},
 });
 const networkFetch=global.fetch;
 global.fetch=async()=>{throw Error('Unexpected network request')};
 const previousEnv={mode:process.env.SAMSON_LIVE_CHECKOUT_MODE,ready:process.env.SAMSON_PUBLIC_CHECKOUT_READY,origin:process.env.SAMSON_CHECKOUT_ORIGIN,zips:process.env.SAMSON_SERVICE_ZIPS,sync:process.env.SAMSON_SQUARE_CUSTOMER_SYNC};
 try{
  process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1';
  const first=await store.createStorefrontSignup(input);
  const repeated=await store.createStorefrontSignup(input);
  assert.equal(repeated.id,first.id);
  assert.equal(repeated.createdAt,first.createdAt);
  const parallel=await Promise.all([store.createStorefrontSignup(input),store.createStorefrontSignup(input)]);
  assert(parallel.every(signup=>signup.id===first.id));
  assert.equal(inserts,1);
  assert.equal(queued.size,1);assert.equal(queued.get(first.id).fingerprint,first.fingerprint);
  await assert.rejects(store.createStorefrontSignup({...input,selection:{...input.selection,planIndex:1}}),/different details/);
  assert.equal((await store.listStorefrontSignups())[0].id,first.id);

  process.env.SAMSON_LIVE_CHECKOUT_MODE='public';
  process.env.SAMSON_PUBLIC_CHECKOUT_READY='1';
  process.env.SAMSON_CHECKOUT_ORIGIN='https://signup.example';
  process.env.SAMSON_SERVICE_ZIPS='28025';
  let rateChecks=0,failSync=false;const syncCalls=[],afterTasks=[];
  const nextServer={after:action=>{assert(!inTransaction);afterTasks.push(action)}};
  const flushAfter=async()=>{while(afterTasks.length)await afterTasks.shift()()};
  const syncDependency={syncStorefrontCustomer:async id=>{assert(!inTransaction);assert(queued.has(id),'Sync starts only after the durable signup/queue commit');syncCalls.push(id);if(failSync)throw Error('Fictional Square sync delay')}};
  const route=withDependencies('app/api/checkout/signup/route.ts',{
   '../../../checkout/security':security,
   '../../../checkout/engine':{limitCheckout:async(_request,operation)=>{assert.equal(operation,'create');rateChecks++}},
   '../../../checkout/storefront-signups':store,
   '../../../storefront-signup-model':model,
   '../../../storefront-signup-consent':model,
   '../../../checkout/storefront-photos':photoModule,
   '../../../checkout/square-customer-sync':syncDependency,
   'next/server':nextServer,
  });
  const request=(body,origin='https://signup.example')=>new Request('https://signup.example/api/checkout/signup',{method:'POST',headers:{host:'signup.example',origin,'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)});
  const successful=await route.POST(request(input));
  assert.equal(successful.status,200);
  assert.deepEqual(await successful.json(),{id:first.id});
  assert.equal(successful.headers.get('cache-control'),'no-store');
  assert.equal(syncCalls.length,0,'The saved signup response must not wait for Square');await flushAfter();
  const retry=await route.POST(request(input));
  assert.deepEqual(await retry.json(),{id:first.id});
  await flushAfter();
  failSync=true;assert.deepEqual(await (await route.POST(request(input))).json(),{id:first.id});await flushAfter();failSync=false;
  assert.deepEqual(syncCalls,[first.id,first.id,first.id]);assert.equal(inserts,1);assert.equal(queued.size,1);
  for(const body of [
   {...input,contactConsent:false},
   {...input,consentVersion:undefined},
   {...input,consentVersion:'storefront-contact-2026-12-11-v1'},
   {...input,selection:{...input.selection,subscriptionConsent:true}},
    {...input,selection:{...input.selection,quantities:[0,1,0,0,0]}},
   {...input,customer:{...input.customer,zip:'99999'}},
   {...input,customer:{...input.customer,state:'SC'}},
   {...input,selection:{...input.selection,planIndex:1}},
   'x'.repeat(photoModule.maxSignupJsonBytes+1),
  ])assert.equal((await route.POST(request(body))).status,409);
  const beforeWrongOrigin=rateChecks;
  assert.equal((await route.POST(request(input,'https://elsewhere.example'))).status,409);
  assert.equal(rateChecks,beforeWrongOrigin);
  assert.equal(inserts,1);
  const unavailable=withDependencies('app/api/checkout/signup/route.ts',{
   '../../../checkout/security':security,
   '../../../checkout/engine':{limitCheckout:async()=>{}},
   '../../../checkout/storefront-signups':{createStorefrontSignup:async()=>{throw Error('Database unavailable')}},
   '../../../storefront-signup-model':model,
   '../../../storefront-signup-consent':model,
   '../../../checkout/storefront-photos':photoModule,
   '../../../checkout/square-customer-sync':syncDependency,
   'next/server':nextServer,
  });
  const failure=await unavailable.POST(request(input));
  assert.equal(failure.status,409);
  assert.equal((await failure.json()).id,undefined);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const jpeg=Buffer.from([255,216,255,192,0,11,8,0,1,0,1,1,1,17,0,255,218,0,8,1,1,0,0,63,0,1,2,3,255,217]);
  const withPhotos={...input,requestKey:'20e2780c-5cb7-42fb-bba2-e7d35e975253',photos:[{name:'shop.png',mime:'image/png',base64:png.toString('base64')},{name:'inside.jpeg',mime:'image/jpeg',base64:jpeg.toString('base64')}]};
  const savedPhotos=await route.POST(request(withPhotos));
  assert.equal(savedPhotos.status,200);
  const photoSignupId=(await savedPhotos.json()).id,photoIds=photoRows.map(photo=>photo.id);
  await flushAfter();
  assert.equal(inserts,2);assert.equal(photoRows.length,2);
  assert(photoRows.every(photo=>photo.signup_id===photoSignupId));
  assert.deepEqual(await (await route.POST(request(withPhotos))).json(),{id:photoSignupId});
  await flushAfter();
  assert.deepEqual(photoRows.map(photo=>photo.id),photoIds);
  assert.equal(inserts,2);
  assert.equal((await route.POST(request({...withPhotos,photos:withPhotos.photos.slice().reverse()}))).status,409);
  assert.equal((await route.POST(request({...withPhotos,photos:[]}))).status,409);
  assert.equal((await route.POST(request({...input,photos:withPhotos.photos}))).status,409);
  assert.equal(photoRows.length,2);assert.equal(inserts,2);
  const interrupted={...withPhotos,requestKey:'39e2780c-5cb7-42fb-bba2-e7d35e975253'};
  failPhotoInsert=2;
  assert.equal((await route.POST(request(interrupted))).status,409);
  assert.equal(rows.has(interrupted.requestKey),false);
  assert.equal(photoRows.length,2);assert.equal(inserts,2);
  const afterRetry=await route.POST(request(interrupted));
  assert.equal(afterRetry.status,200);
  await flushAfter();
  assert.equal(photoRows.length,4);assert.equal(inserts,3);
  const queueInterrupted={...withPhotos,requestKey:'49e2780c-5cb7-42fb-bba2-e7d35e975253'};failQueue=true;
  const syncCount=syncCalls.length;
  assert.equal((await route.POST(request(queueInterrupted))).status,409);
  assert(!rows.has(queueInterrupted.requestKey));assert.equal(photoRows.length,4);assert.equal(queued.size,3);assert.equal(inserts,3);assert.equal(syncCalls.length,syncCount);
  assert.equal((await route.POST(request(queueInterrupted))).status,200);assert.equal(photoRows.length,6);assert.equal(queued.size,4);assert.equal(inserts,4);
  console.log('PASS: storefront signup prices, contact consent, exact retries, ordered photo fingerprints, atomic signup/photo storage with rollback, origin/body/service-area validation and dedicated-table-only writes. No provider requests or payments.');
 }finally{
  global.fetch=networkFetch;
  for(const [name,value] of Object.entries({SAMSON_LIVE_CHECKOUT_MODE:previousEnv.mode,SAMSON_PUBLIC_CHECKOUT_READY:previousEnv.ready,SAMSON_CHECKOUT_ORIGIN:previousEnv.origin,SAMSON_SERVICE_ZIPS:previousEnv.zips,SAMSON_SQUARE_CUSTOMER_SYNC:previousEnv.sync})){
   if(value===undefined)delete process.env[name];else process.env[name]=value;
  }
 }
})().catch(error=>{console.error(error);process.exitCode=1});
