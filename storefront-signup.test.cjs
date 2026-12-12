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
const input={
 requestKey:'7cecb966-9929-4b1c-8adb-6a482c657b14',
 website:'',
 contactConsent:true,
 customer:{businessName:'Example Shop',name:'Sample Owner',email:'sample@example.invalid',phone:'2025550100',street:'123 Sample Street',city:'Concord',state:'North Carolina',zip:'28025'},
 selection:{kind:'storefront',planIndex:0,scheduleIndex:0,quantities:[0,0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false},
};

for(let planIndex=0;planIndex<5;planIndex++){
 for(let scheduleIndex=0;scheduleIndex<3;scheduleIndex++){
  for(const cadence of ['once','every']){
   const selection={...input.selection,planIndex,scheduleIndex,cadence,quantities:[2,1,3,0,1],ladder:true};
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
 {selection:{...input.selection,quantities:[-1,0,0,0,0]}},
])assert.throws(()=>model.prepareStorefrontSignup({...input,...change}));

(async()=>{
 const rows=new Map();
 let inserts=0;
 const sql=async(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();
  if(statement.startsWith('SELECT record,notification_status')&&statement.includes('FROM samson_storefront_signups'))return [...rows.values()].map(record=>({record}));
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
 const store=withDependencies('app/checkout/storefront-signups.ts',{
  '../zoho-trial/runtime-store':{sharedDatabase:()=>sql},
  '../storefront-signup-model':model,
 });
 const networkFetch=global.fetch;
 global.fetch=async()=>{throw Error('Unexpected network request')};
 const previousEnv={mode:process.env.SAMSON_LIVE_CHECKOUT_MODE,ready:process.env.SAMSON_PUBLIC_CHECKOUT_READY,origin:process.env.SAMSON_CHECKOUT_ORIGIN,zips:process.env.SAMSON_SERVICE_ZIPS};
 try{
  const first=await store.createStorefrontSignup(input);
  const repeated=await store.createStorefrontSignup(input);
  assert.equal(repeated.id,first.id);
  assert.equal(repeated.createdAt,first.createdAt);
  const parallel=await Promise.all([store.createStorefrontSignup(input),store.createStorefrontSignup(input)]);
  assert(parallel.every(signup=>signup.id===first.id));
  assert.equal(inserts,1);
  await assert.rejects(store.createStorefrontSignup({...input,selection:{...input.selection,planIndex:1}}),/different details/);
  assert.equal((await store.listStorefrontSignups())[0].id,first.id);

  process.env.SAMSON_LIVE_CHECKOUT_MODE='public';
  process.env.SAMSON_PUBLIC_CHECKOUT_READY='1';
  process.env.SAMSON_CHECKOUT_ORIGIN='https://signup.example';
  process.env.SAMSON_SERVICE_ZIPS='28025';
  let rateChecks=0;
  const route=withDependencies('app/api/checkout/signup/route.ts',{
   '../../../checkout/security':security,
   '../../../checkout/engine':{limitCheckout:async(_request,operation)=>{assert.equal(operation,'create');rateChecks++}},
   '../../../checkout/storefront-signups':store,
   '../../../storefront-signup-model':model,
  });
  const request=(body,origin='https://signup.example')=>new Request('https://signup.example/api/checkout/signup',{method:'POST',headers:{host:'signup.example',origin,'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)});
  const successful=await route.POST(request(input));
  assert.equal(successful.status,200);
  assert.deepEqual(await successful.json(),{id:first.id});
  assert.equal(successful.headers.get('cache-control'),'no-store');
  const retry=await route.POST(request(input));
  assert.deepEqual(await retry.json(),{id:first.id});
  for(const body of [
   {...input,contactConsent:false},
   {...input,selection:{...input.selection,subscriptionConsent:true}},
   {...input,customer:{...input.customer,zip:'99999'}},
   {...input,customer:{...input.customer,state:'SC'}},
   {...input,selection:{...input.selection,planIndex:1}},
   'x'.repeat(16385),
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
  });
  const failure=await unavailable.POST(request(input));
  assert.equal(failure.status,409);
  assert.equal((await failure.json()).id,undefined);
  console.log('PASS: storefront signup prices, contact-only consent, exact retries, changed-detail rejection, origin/body/service-area validation, persistence-failure handling and dedicated-table-only writes. No provider requests or payments.');
 }finally{
  global.fetch=networkFetch;
  for(const [name,value] of Object.entries({SAMSON_LIVE_CHECKOUT_MODE:previousEnv.mode,SAMSON_PUBLIC_CHECKOUT_READY:previousEnv.ready,SAMSON_CHECKOUT_ORIGIN:previousEnv.origin,SAMSON_SERVICE_ZIPS:previousEnv.zips})){
   if(value===undefined)delete process.env[name];else process.env[name]=value;
  }
 }
})().catch(error=>{console.error(error);process.exitCode=1});
