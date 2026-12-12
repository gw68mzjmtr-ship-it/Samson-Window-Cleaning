const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const {createHash}=require('node:crypto');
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

const model=load('app/residential-estimate/estimate-model.ts');
const security=load('app/checkout/security.ts');
const photoModule=load('app/checkout/residential-photos.ts');
const input={
 requestKey:'32d5b476-04ad-48fe-8189-cc6c59d09598',
 website:'',
 customer:{name:'Sample Resident',email:'sample@example.invalid',phone:'2025550100',street:'123 Sample Street',city:'Concord',state:'North Carolina',zip:'28025'},
 scope:'exterior',
 details:'Two stories. Please call to discuss access.',
 contactConsent:true,
};

for(const scope of ['exterior','inside-and-out','unsure']){
 const parsed=model.prepareResidentialEstimate({...input,scope,visits:[{date:'2027-01-04',period:'morning'}],price:1,payment:{sourceId:'forged'},subscriptionConsent:true});
 assert.equal(parsed.scope,scope);
 assert.equal(parsed.contactConsent,true);
 assert.equal(parsed.consentVersion,model.residentialEstimateConsentVersion);
 assert.equal(parsed.consentText,'Samson may contact me about my free window cleaning estimate.');
 for(const field of ['visits','price','selection','payment','invoice','recurring','subscriptionConsent','autoRenewAuthorized'])assert.equal(parsed[field],undefined);
}
const normalized=model.prepareResidentialEstimate({...input,requestKey:input.requestKey.toUpperCase(),customer:{...input.customer,name:' Sample Resident ',email:' SAMPLE@EXAMPLE.INVALID '},details:'  Two stories.  '});
assert.equal(normalized.requestKey,input.requestKey);
assert.equal(normalized.customer.name,'Sample Resident');
assert.equal(normalized.customer.email,'sample@example.invalid');
assert.equal(normalized.details,'Two stories.');
assert.equal(model.prepareResidentialEstimate({...input,details:''}).details,'');
assert.equal(model.prepareResidentialEstimate({...input,details:'x'.repeat(2000)}).details.length,2000);
for(const change of [
 {contactConsent:false},{contactConsent:'true'},{contactConsent:undefined},
 {website:'robot'},{requestKey:'not-a-uuid'},{requestKey:input.requestKey.replace('-48fe-','-18fe-')},
 {scope:'commercial'},{scope:['exterior']},{scope:undefined},
 {details:null},{details:7},{details:'x'.repeat(2001)},
 {customer:{...input.customer,email:'bad'}},
 {customer:{...input.customer,phone:'123'}},
 {customer:{...input.customer,street:''}},
])assert.throws(()=>model.prepareResidentialEstimate({...input,...change}));

(async()=>{
 const records=new Map();
 const photoRows=[];
 let inserted=0;
 let inTransaction=false,failPhotoInsert=0;
 const sql=async(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();
  if(statement.startsWith('SELECT record,notification_status')&&statement.includes('FROM samson_residential_estimates'))return [...records.values()].map(record=>({record}));
  if(statement.startsWith('SELECT id FROM samson_residential_estimates')){
   assert(inTransaction);assert.match(statement,/FOR UPDATE$/);
   const record=[...records.values()].find(value=>value.id===values[0]);
   return record?[{id:record.id}]:[];
  }
  if(statement.startsWith('SELECT id,sort_order,mime,octet_length(bytes)')){
   assert.match(statement,/FROM samson_residential_photos WHERE estimate_id=/);
   return photoRows.filter(photo=>photo.estimate_id===values[0]).map(photo=>({...photo,size_bytes:photo.bytes.length}));
  }
  if(statement.startsWith('INSERT INTO samson_residential_photos')){
   assert(inTransaction);
   if(failPhotoInsert&&--failPhotoInsert===0)throw Error('Fictional photo storage failure');
   const [id,estimate_id,sort_order,mime,bytes,sha256]=values;
   assert(!photoRows.some(photo=>photo.estimate_id===estimate_id&&photo.sort_order===sort_order));
   photoRows.push({id,estimate_id,sort_order,mime,bytes:Buffer.from(bytes),sha256,created_at:'2026-12-12T14:00:00Z'});
   return [];
  }
  assert.match(statement,/^INSERT INTO samson_residential_estimates\(/);
  assert.match(statement,/ON CONFLICT\(request_key\) DO UPDATE SET request_key=EXCLUDED.request_key WHERE samson_residential_estimates.fingerprint=EXCLUDED.fingerprint RETURNING record$/);
  const [id,key,fingerprint,record,createdAt]=values;
  assert.equal(record.id,id);
  assert.equal(record.createdAt,createdAt);
  assert.equal(record.customer.businessName,undefined);
  for(const field of ['visits','invoice','payment','selection','recurring'])assert.equal(record[field],undefined);
  const existing=records.get(key);
  if(existing)return existing.fingerprint===fingerprint?[{record:existing}]:[];
  records.set(key,record);
  inserted++;
  return [{record}];
 };
 sql.json=value=>structuredClone(value);
 sql.begin=async action=>{
  assert(!inTransaction);
  const previousRecords=new Map([...records].map(([key,value])=>[key,structuredClone(value)]));
  const previousPhotos=photoRows.map(photo=>({...photo,bytes:Buffer.from(photo.bytes)})),previousInserted=inserted;
  inTransaction=true;
  try{return await action(sql)}catch(error){
   records.clear();for(const [key,value] of previousRecords)records.set(key,value);
   photoRows.splice(0,photoRows.length,...previousPhotos);inserted=previousInserted;
   throw error;
  }finally{inTransaction=false}
 };
 const store=withDependencies('app/checkout/residential-estimates.ts',{
  '../zoho-trial/runtime-store':{sharedDatabase:()=>sql},
  '../residential-estimate/estimate-model':model,
  './residential-photos':photoModule,
 });
 const networkFetch=global.fetch;
 global.fetch=async()=>{throw Error('Unexpected network request')};
 const previousEnv={mode:process.env.SAMSON_LIVE_CHECKOUT_MODE,ready:process.env.SAMSON_PUBLIC_CHECKOUT_READY,origin:process.env.SAMSON_CHECKOUT_ORIGIN,zips:process.env.SAMSON_SERVICE_ZIPS};
 try{
  const first=await store.createResidentialEstimate(input);
  assert.match(first.id,/^[a-f0-9]{48}$/);
  assert.equal(first.fingerprint,createHash('sha256').update(JSON.stringify(model.prepareResidentialEstimate(input))).digest('hex'),'No-photo requests retain their original fingerprint');
  const retries=await Promise.all([store.createResidentialEstimate(input),store.createResidentialEstimate(input)]);
  assert(retries.every(record=>record.id===first.id&&record.createdAt===first.createdAt));
  assert.equal(inserted,1);
  for(const change of [{scope:'inside-and-out'},{details:'Different details'},{customer:{...input.customer,phone:'2025550199'}}])await assert.rejects(store.createResidentialEstimate({...input,...change}),/different details/);
  assert.equal((await store.listResidentialEstimates())[0].id,first.id);

  process.env.SAMSON_LIVE_CHECKOUT_MODE='public';
  process.env.SAMSON_PUBLIC_CHECKOUT_READY='1';
  process.env.SAMSON_CHECKOUT_ORIGIN='https://estimate.example';
  process.env.SAMSON_SERVICE_ZIPS='28025';
  let rateChecks=0;
  const dependencies={
   '../../../checkout/security':security,
   '../../../checkout/engine':{limitCheckout:async(_request,operation)=>{assert.equal(operation,'create');rateChecks++}},
   '../../../checkout/residential-estimates':store,
   '../../../residential-estimate/estimate-model':model,
   '../../../checkout/residential-photos':photoModule,
  };
  const route=withDependencies('app/api/checkout/residential-estimate/route.ts',dependencies);
  const request=(body,origin='https://estimate.example')=>new Request('https://estimate.example/api/checkout/residential-estimate',{method:'POST',headers:{host:'estimate.example',origin,'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)});
  const success=await route.POST(request(input));
  assert.equal(success.status,200);
  assert.equal(success.headers.get('cache-control'),'no-store');
  assert.deepEqual(await success.json(),{id:first.id});
  assert.deepEqual(await (await route.POST(request(input))).json(),{id:first.id});
  for(const body of [
   {...input,contactConsent:false},{...input,scope:'inside-and-out'},
   {...input,customer:{...input.customer,zip:'99999'}},
   {...input,customer:{...input.customer,state:'SC'}},
   {...input,details:'x'.repeat(2001)},'x'.repeat(photoModule.maxResidentialJsonBytes+1),
  ])assert.equal((await route.POST(request(body))).status,409);
  const beforeWrongOrigin=rateChecks;
  assert.equal((await route.POST(request(input,'https://elsewhere.example'))).status,409);
  assert.equal(rateChecks,beforeWrongOrigin);
  assert.equal(inserted,1);
  const unavailable=withDependencies('app/api/checkout/residential-estimate/route.ts',{
   ...dependencies,
   '../../../checkout/residential-estimates':{createResidentialEstimate:async()=>{throw Error('Database unavailable')}},
  });
  const failure=await unavailable.POST(request(input));
  assert.equal(failure.status,409);
  assert.equal((await failure.json()).id,undefined);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const jpeg=Buffer.from([255,216,255,192,0,11,8,0,1,0,1,1,1,17,0,255,218,0,8,1,1,0,0,63,0,1,2,3,255,217]);
  const jpeg2=Buffer.from(jpeg);jpeg2[jpeg2.length-3]=4;
  const jpeg3=Buffer.from(jpeg);jpeg3[jpeg3.length-3]=5;
  const photo=(bytes,mime,name)=>({name,mime,base64:bytes.toString('base64')});
  const withPhotos={...input,requestKey:'20e2780c-5cb7-42fb-bba2-e7d35e975253',photos:[photo(png,'image/png','house.png'),photo(jpeg,'image/jpeg','back.jpg'),photo(jpeg2,'image/jpeg','side.jpg'),photo(jpeg3,'image/jpeg','other.jpg')]};
  const savedPhotos=await route.POST(request(withPhotos));
  assert.equal(savedPhotos.status,200);
  const photoEstimateId=(await savedPhotos.json()).id,photoIds=photoRows.map(photo=>photo.id);
  assert.equal(inserted,2);assert.equal(photoRows.length,4);
  assert(photoRows.every(photo=>photo.estimate_id===photoEstimateId));
  assert.deepEqual(await (await route.POST(request(withPhotos))).json(),{id:photoEstimateId});
  assert.deepEqual(photoRows.map(photo=>photo.id),photoIds);assert.equal(inserted,2);
  assert.equal((await route.POST(request({...withPhotos,photos:withPhotos.photos.slice().reverse()}))).status,409);
  assert.equal((await route.POST(request({...withPhotos,photos:[]}))).status,409);
  assert.equal((await route.POST(request({...withPhotos,photos:[...withPhotos.photos,withPhotos.photos[0]]}))).status,409);
  assert.equal((await route.POST(request({...input,photos:withPhotos.photos}))).status,409);
  assert.equal(photoRows.length,4);assert.equal(inserted,2);
  const interrupted={...withPhotos,requestKey:'39e2780c-5cb7-42fb-bba2-e7d35e975253'};
  failPhotoInsert=2;
  assert.equal((await route.POST(request(interrupted))).status,409);
  assert.equal(records.has(interrupted.requestKey),false);
  assert.equal(photoRows.length,4);assert.equal(inserted,2);
  const afterRetry=await route.POST(request(interrupted));
  assert.equal(afterRetry.status,200);assert.equal(photoRows.length,8);assert.equal(inserted,3);
  const savedRecord=records.get(interrupted.requestKey);
  for(const key of ['photos','bytes','base64','visits','invoice','payment','recurring'])assert.equal(savedRecord[key],undefined);
  console.log('PASS: residential scope/contact validation, legacy no-photo fingerprints, four optional private photos, ordered immutable retries, atomic estimate/photo rollback, origin/body/service-area checks and estimate/photo-table-only writes. No provider requests or payments.');
 }finally{
  global.fetch=networkFetch;
  for(const [name,value] of Object.entries({SAMSON_LIVE_CHECKOUT_MODE:previousEnv.mode,SAMSON_PUBLIC_CHECKOUT_READY:previousEnv.ready,SAMSON_CHECKOUT_ORIGIN:previousEnv.origin,SAMSON_SERVICE_ZIPS:previousEnv.zips})){
   if(value===undefined)delete process.env[name];else process.env[name]=value;
  }
 }
})().catch(error=>{console.error(error);process.exitCode=1});
