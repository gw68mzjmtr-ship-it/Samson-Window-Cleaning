const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./scripts/test-module-loader.cjs');
const {StorefrontSignupFlow,storefrontExteriorSelection}=load('app/storefront-signup-flow.ts');
const {prepareStorefrontSignup}=load('app/storefront-signup-model.ts');
const {calculateCommercialQuote}=load('app/commercial-pricing.ts');
const requestKey='20e2780c-5cb7-42fb-bba2-e7d35e975253',savedId='a'.repeat(48);
const selection=()=>({kind:'storefront',planIndex:1,scheduleIndex:0,quantities:[0,0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false});
const draft=()=>({customer:{businessName:'Sample Shop',name:'Sample Owner',email:'sample@example.invalid',phone:'704-555-0100',street:'100 Fictional Street',city:'Charlotte',state:'North Carolina',zip:'28202'},selection:selection(),contactConsent:true,website:'',photos:[{name:'shop.jpg',mime:'image/jpeg',base64:'YWJjZA=='}]});

test('opening the optional step freezes the valid details and exterior plan without submitting anything',async()=>{
 let keys=0,sends=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),input=draft(),opened=flow.open(input);
 assert.deepEqual(opened,selection());assert.equal(keys,0);assert.equal(sends,0);
 input.customer.email='changed@example.invalid';input.photos[0].base64='changed';input.selection.planIndex=4;opened.quantities[0]=100;
 assert.equal(await flow.submit(selection(),async body=>{sends++;const saved=JSON.parse(body);assert.equal(saved.customer.email,'sample@example.invalid');assert.equal(saved.photos[0].base64,'YWJjZA==');assert.equal(saved.selection.planIndex,1);assert.deepEqual(saved.selection.quantities,[0,0,0,0,0]);assert.equal(saved.requestKey,requestKey);return savedId}),savedId);
 assert.equal(sends,1);assert.equal(keys,1);
});

test('skipping clears every interior option and permits Square contact storage without payment authorization',async()=>{
 const flow=new StorefrontSignupFlow(()=>requestKey);flow.open(draft());let saved;
 await flow.submit({...selection(),cadence:'every',ladder:true},async body=>{saved=JSON.parse(body);return savedId});
 assert.deepEqual(saved.selection,selection());assert.equal(saved.contactConsent,true);assert.equal(saved.selection.subscriptionConsent,false);
 for(const key of ['payment','invoice','visits','automaticBillingConsent','signed'])assert.equal(saved[key],undefined);
 const prepared=prepareStorefrontSignup(saved);assert.equal(prepared.consentVersion,'storefront-contact-2026-12-15-v2');assert.equal(prepared.consentText,'Samson may save my contact details and selected services in Square and contact me to confirm pricing and scheduling.');
 assert.equal(prepared.estimate.monthlyCents,4900);assert.equal(prepared.estimate.oneTimeCents,0);
});

test('the confirmed one-time or recurring interior choice uses current per-pane and annual weekly pricing',async()=>{
 for(const [scheduleIndex,cadence,quantities,ladder] of [[0,'once',[2,0,0,0,0],true],[1,'every',[0,1,0,0,0],true],[2,'every',[1,0,0,0,0],true]]){
  const flow=new StorefrontSignupFlow(()=>requestKey),input=draft();input.selection.scheduleIndex=scheduleIndex;flow.open(input);let saved;
  const selected={...input.selection,quantities,cadence,ladder};await flow.submit(selected,async body=>{saved=JSON.parse(body);return savedId});
  const server=prepareStorefrontSignup(saved),quote=calculateCommercialQuote(1,scheduleIndex,quantities,cadence,ladder);
  assert.deepEqual(saved.selection,selected);assert.equal(server.estimate.monthlyCents,Math.round(quote.monthly*100));assert.equal(server.estimate.oneTimeCents,Math.round(quote.oneTime*100));assert.equal(server.estimate.firstEstimateCents,Math.round(quote.firstBill*100));
  if(scheduleIndex===2){assert.equal(server.estimate.monthlyCents,34667);assert.equal(server.estimate.oneTimeCents,0)}
  if(cadence==='once'){assert.equal(server.estimate.monthlyCents,4900);assert.equal(server.estimate.oneTimeCents,3000);assert.equal(server.estimate.firstEstimateCents,7900)}
 }
});

test('simultaneous final clicks share one submission and a saved result cannot submit again',async()=>{
 const flow=new StorefrontSignupFlow(()=>requestKey);flow.open(draft());let sends=0,release;
 const result=new Promise(resolve=>{release=resolve}),send=async()=>{sends++;return result};
 const first=flow.submit(selection(),send),second=flow.submit(selection(),send);assert.equal(first,second);assert.equal(flow.close(),false);
 await Promise.resolve();assert.equal(sends,1);release(savedId);assert.equal(await first,savedId);assert.equal(await second,savedId);
 assert.equal(await flow.submit(selection(),async()=>{throw Error('A saved request must not submit again')}),savedId);assert.equal(sends,1);
});

test('an uncertain response retries the exact frozen JSON and reference, while changed final services cannot drift',async()=>{
 let keys=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),bodies=[];flow.open(draft());
 await assert.rejects(flow.submit(selection(),async body=>{bodies.push(body);throw Error('Fictional response lost')}),/response lost/);
 await assert.rejects(flow.submit({...selection(),quantities:[1,0,0,0,0]},async()=>{throw Error('Changed services must not submit')}),/previous signup result is unconfirmed/);
 assert(flow.close());assert.deepEqual(flow.open(draft()),selection());
 await flow.submit(selection(),async body=>{bodies.push(body);return savedId});assert.equal(bodies.length,2);assert.equal(bodies[1],bodies[0]);assert.equal(keys,1);
});

test('a failed interior request reopens its original selection, and explicit changed contact details require a new identity',async()=>{
 let sequence=0;const flow=new StorefrontSignupFlow(()=>++sequence===1?requestKey:'39e2780c-5cb7-42fb-bba2-e7d35e975253'),input=draft(),chosen={...selection(),quantities:[0,2,0,0,0],cadence:'every'};
 flow.open(input);await assert.rejects(flow.submit(chosen,async()=>{throw Error('Fictional error')}));assert(flow.close());assert.deepEqual(flow.open(input),chosen);assert(flow.close());
 input.customer.email='updated@example.invalid';assert.deepEqual(flow.open(input),selection());let saved;
 await flow.submit(selection(),async body=>{saved=JSON.parse(body);return savedId});assert.notEqual(saved.requestKey,requestKey);assert.equal(saved.customer.email,'updated@example.invalid');
});

test('missing consent, invalid contact details, forged plan changes or payment authorization cannot reach submission',async()=>{
 for(const change of [{contactConsent:false},{website:'robot'},{customer:{...draft().customer,email:'invalid'}},{customer:{...draft().customer,zip:'bad'}},{photos:Array(4).fill(draft().photos[0])}])assert.throws(()=>new StorefrontSignupFlow(()=>requestKey).open({...draft(),...change}));
 const flow=new StorefrontSignupFlow(()=>requestKey);let sends=0;const send=async()=>{sends++;return savedId};await assert.rejects(flow.submit(selection(),send),/Review your details/);flow.open(draft());
 for(const changed of [{planIndex:4},{scheduleIndex:2},{subscriptionConsent:true},{quantities:[-1,0,0,0,0]},{cadence:'invalid'}])await assert.rejects(flow.submit({...selection(),...changed},send));
 assert.equal(sends,0);assert(flow.close());await assert.rejects(flow.submit(selection(),send));
 assert.deepEqual(storefrontExteriorSelection({...selection(),quantities:[10,10,10,10,10],cadence:'every',ladder:true}),selection());
});
