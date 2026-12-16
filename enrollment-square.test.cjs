const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./scripts/test-module-loader.cjs');
const {EnrollmentSquare,enrollmentSquareKey,enrollmentPaymentReference,requireFutureEnrollmentStart}=load('app/checkout/enrollment-square.ts');

const id='a'.repeat(48),now=Date.parse('2026-12-11T20:00:00Z'),initialTotal=4183;
const customer={name:'Example Owner',email:'example@example.invalid',phone:'704-555-0100',businessName:'Example Shop',street:'100 Fictional Street',city:'Charlotte',state:'NC',zip:'28202'};
const config={accessToken:'fake-token-must-never-appear-in-errors',locationId:'location-one',merchantId:'merchant-one',applicationId:'sq0idp-example'};
const requiredScopes=['CUSTOMERS_READ','CUSTOMERS_WRITE','INVOICES_WRITE','ITEMS_READ','ITEMS_WRITE','MERCHANT_PROFILE_READ','ORDERS_WRITE','PAYMENTS_READ','PAYMENTS_WRITE','SUBSCRIPTIONS_READ','SUBSCRIPTIONS_WRITE'];
const details={customerId:'customer-one',cardId:'ccof:card-one',variationId:'variation-4183',startDate:'2027-01-01',monthlyCents:4183};
const pendingSubscription=()=>({id:'subscription-one',location_id:config.locationId,customer_id:details.customerId,card_id:details.cardId,plan_variation_id:details.variationId,start_date:details.startDate,timezone:'America/New_York',status:'PENDING',invoice_ids:[],monthly_billing_anchor_date:1,price_override_money:{amount:details.monthlyCents,currency:'USD'}});
const variation=(amount=4183)=>({id:'variation-'+amount,type:'SUBSCRIPTION_PLAN_VARIATION',present_at_all_locations:true,subscription_plan_variation_data:{name:'Monthly exterior — $'+(amount/100).toFixed(2),subscription_plan_id:'plan-one',monthly_billing_anchor_date:1,can_prorate:false,phases:[{ordinal:0,cadence:'MONTHLY',pricing:{type:'STATIC',price:{amount,currency:'USD'}}}]}});
const paid=()=>({id:'payment-one',status:'COMPLETED',source_type:'CARD',location_id:config.locationId,customer_id:details.customerId,reference_id:enrollmentPaymentReference(id),amount_money:{amount:initialTotal,currency:'USD'},total_money:{amount:initialTotal,currency:'USD'},created_at:new Date(now).toISOString(),card_details:{status:'CAPTURED',entry_method:'KEYED',card:{fingerprint:'fingerprint-one',card_type:'CREDIT'}},receipt_url:'https://squareup.com/receipt/preview/payment-one'});
function fixture(alter){
 const calls=[],variations=new Map([['variation-4183',variation()]]);let currentTime=now,storedSubscription;
 const transport=async(url,options={})=>{
  const path=new URL(url).pathname.replace('/v2/',''),method=options.method||'GET',body=options.body?JSON.parse(options.body):undefined,call={url,method,path,body,headers:options.headers};calls.push(call);
  let value;
  if(path==='/oauth2/token/status')value={merchant_id:config.merchantId,client_id:config.applicationId,scopes:requiredScopes,expires_at:'2027-01-01T00:00:00Z'};
  else if(path==='locations/location-one')value={location:{id:config.locationId,merchant_id:config.merchantId,status:'ACTIVE',currency:'USD',country:'US',capabilities:['CREDIT_CARD_PROCESSING']}};
  else if(path==='customers'&&method==='POST')value={customer:{id:'customer-one',...body}};
  else if(path==='customers/customer-one')value={customer:{id:'customer-one',email_address:customer.email,reference_id:enrollmentPaymentReference(id)}};
  else if(path==='payments'&&method==='POST')value={payment:paid()};
  else if(path==='payments/payment-one')value={payment:paid()};
  else if(path==='cards'&&method==='POST')value={card:{id:'ccof:card-one',customer_id:details.customerId,reference_id:enrollmentPaymentReference(id),enabled:true,fingerprint:'fingerprint-one'}};
  else if(path==='cards/ccof%3Acard-one')value={card:{id:'ccof:card-one',customer_id:details.customerId,reference_id:enrollmentPaymentReference(id),enabled:true,fingerprint:'fingerprint-one'}};
  else if(path==='catalog/object'&&method==='POST'){
   if(body.object.type==='SUBSCRIPTION_PLAN')value={catalog_object:{...body.object,id:'plan-one'}};
   else{const amount=body.object.subscription_plan_variation_data.phases[0].pricing.price.amount,object={...body.object,id:'variation-'+amount};variations.set(object.id,object);value={catalog_object:object}}
  }else if(path.startsWith('catalog/object/'))value={object:variations.get(path.slice('catalog/object/'.length))};
  else if(path==='subscriptions'&&method==='POST'){storedSubscription={...body,id:'subscription-one',status:'PENDING',invoice_ids:[],monthly_billing_anchor_date:1};value={subscription:storedSubscription}}
  else if(path==='subscriptions/search'&&method==='POST')value={subscriptions:[storedSubscription||pendingSubscription()]};
  else if(path==='subscriptions/subscription-one')value={subscription:storedSubscription||pendingSubscription()};
  else throw Error('Unexpected test-only request '+method+' '+path);
  if(alter){const changed=await alter(call,structuredClone(value));if(changed!==undefined)value=changed}
  return {ok:true,json:async()=>structuredClone(value)};
 };
 return {provider:new EnrollmentSquare(config,transport,()=>currentTime),calls,time:value=>currentTime=value};
}
const writes=(f,path)=>f.calls.filter(call=>call.method==='POST'&&(!path||call.path===path));
const generic=/Square enrollment operation could not be confirmed/;

test('approved initial payment and future native enrollment use one distinct set of stable references',async()=>{
 const f=fixture(),p=f.provider;
 assert.equal(await p.createCustomer(id,customer),'customer-one');
 const payment=await p.createInitialPayment(id,'cnon:example-token',details.customerId,initialTotal);
 assert.equal(payment.id,'payment-one');assert.equal(payment.receipt_url,paid().receipt_url);
 assert.equal(await p.createCard(id,payment.id,details.customerId,customer.name,initialTotal),details.cardId);
 const plan=await p.createPlan(id),variationId=await p.createMonthlyVariation(details.monthlyCents,plan);
 const sub=await p.createSubscription(id,{...details,variationId});assert.equal(sub.id,'subscription-one');assert.equal(sub.status,'PENDING');
 assert.equal(writes(f,'payments').length,1);assert.equal(writes(f,'cards').length,1);assert.equal(writes(f,'subscriptions').length,1);
 const charge=writes(f,'payments')[0].body;assert.deepEqual(charge.amount_money,{amount:initialTotal,currency:'USD'});assert.equal(charge.autocomplete,true);assert.equal(charge.customer_id,details.customerId);assert.equal(charge.reference_id,enrollmentPaymentReference(id));assert.deepEqual(charge.customer_details,{customer_initiated:true,seller_keyed_in:false});
 const savedCard=writes(f,'cards')[0].body;assert.equal(savedCard.source_id,payment.id);assert.equal(savedCard.card.customer_id,details.customerId);
 const native=writes(f,'subscriptions')[0].body;assert.equal(native.start_date,'2027-01-01');assert.equal(native.timezone,'America/New_York');assert.equal(native.card_id,details.cardId);assert.deepEqual(native.price_override_money,{amount:4183,currency:'USD'});assert(!('tax_percentage'in native));assert(!('phases'in native));
 assert(f.calls.every(call=>call.headers['Square-Version']==='2026-11-18'));
 assert(writes(f).every(call=>call.body.idempotency_key.length<=45));assert(enrollmentPaymentReference(id).length<=40);assert(!enrollmentPaymentReference(id).includes(id));assert.notEqual(enrollmentSquareKey('customer',id),enrollmentSquareKey('subscription',id));
 assert.deepEqual(writes(f).map(call=>call.path),['customers','payments','cards','catalog/object','catalog/object','subscriptions']);
});

test('payment retry keeps the exact operation and customer binding',async()=>{
 const f=fixture();await f.provider.createInitialPayment(id,'cnon:example-token',details.customerId,initialTotal);await f.provider.createInitialPayment(id,'cnon:example-token',details.customerId,initialTotal);
 assert.deepEqual(writes(f,'payments')[0].body,writes(f,'payments')[1].body);
 for(const source of ['', 'ccof:an-existing-card','bad\nsource']){const bad=fixture();await assert.rejects(()=>bad.provider.createInitialPayment(id,source,details.customerId,initialTotal),generic);assert.equal(writes(bad).length,0)}
});

test('a verified signup binding reuses a migrated customer without rewriting its reference or weakening card checks',async()=>{
 const f=fixture((call,value)=>call.path==='customers/customer-one'?{customer:{...value.customer,reference_id:'migrated-source-keep',phone_number:'+17045550100'}}:undefined);
 await assert.rejects(()=>f.provider.createInitialPayment(id,'cnon:example-token',details.customerId,initialTotal),generic);
 await f.provider.authorizeSignupCustomer(id,details.customerId,customer);
 await f.provider.createInitialPayment(id,'cnon:example-token',details.customerId,initialTotal);
 await f.provider.createCard(id,'payment-one',details.customerId,customer.name,initialTotal);
 assert.equal(writes(f,'customers').length,0);assert.equal(writes(f,'payments').length,1);assert.equal(writes(f,'cards').length,1);
 await assert.rejects(()=>f.provider.createInitialPayment('b'.repeat(48),'cnon:example-token',details.customerId,initialTotal),generic);
 for(const patch of [{email_address:'other@example.invalid'},{phone_number:'+17045550101'}]){
  const bad=fixture((call,value)=>call.path==='customers/customer-one'?{customer:{...value.customer,phone_number:'+17045550100',...patch}}:undefined);
  await assert.rejects(()=>bad.provider.authorizeSignupCustomer(id,details.customerId,customer),generic);assert.equal(writes(bad,'payments').length,0);
 }
});

test('location mismatches prevent writes, including a disabled merchant or card-processing capability',async()=>{
 for(const patch of [{merchant_id:'other'},{status:'INACTIVE'},{currency:'CAD'},{country:'CA'},{capabilities:[]}]){
  const f=fixture((call,value)=>call.path.startsWith('locations/')?{location:{...value.location,...patch}}:undefined);
  await assert.rejects(()=>f.provider.createCustomer(id,customer),generic);assert.equal(writes(f).length,0);
 }
});

test('token introspection confirms every required scope, app, merchant and expiry before any financial mutation',async()=>{
 let f=fixture();await f.provider.confirmCapabilities();assert.equal(f.calls.length,2);assert.equal(f.calls[0].url,'https://connect.squareup.com/oauth2/token/status');assert.equal(f.calls[0].method,'POST');assert.equal(f.calls[0].body,undefined);assert.equal(f.calls[1].path,'locations/location-one');
 for(const missing of requiredScopes){f=fixture((call,value)=>call.path==='/oauth2/token/status'?{...value,scopes:value.scopes.filter(scope=>scope!==missing)}:undefined);await assert.rejects(()=>f.provider.confirmCapabilities(),generic);assert.equal(f.calls.length,1);assert.equal(writes(f,'payments').length,0);assert.equal(writes(f,'customers').length,0)}
 for(const patch of [{merchant_id:'other'},{client_id:'other'},{client_id:undefined},{scopes:{}},{expires_at:'2026-12-11T19:59:59Z'},{expires_at:'invalid-date'},{expires_at:null},{errors:[{detail:config.accessToken}]}]){f=fixture((call,value)=>call.path==='/oauth2/token/status'?{...value,...patch}:undefined);await assert.rejects(()=>f.provider.confirmCapabilities(),error=>generic.test(error.message)&&!error.message.includes(config.accessToken));assert.equal(f.calls.length,1)}
 for(const expires_at of ['',undefined]){f=fixture((call,value)=>call.path==='/oauth2/token/status'?{...value,expires_at}:undefined);await f.provider.confirmCapabilities();assert.equal(f.calls.length,2)}
 const forbidden=[];await assert.rejects(()=>new EnrollmentSquare({...config,applicationId:undefined},async(...args)=>{forbidden.push(args);throw Error('No transport expected')},()=>now).confirmCapabilities(),generic);assert.equal(forbidden.length,0);
});

test('a mismatched, refunded, stored-card or stale payment cannot supply the enrollment card',async()=>{
 const patches=[{status:'PENDING'},{customer_id:'other'},{location_id:'other'},{reference_id:'unrelated'},{source_type:'WALLET'},{amount_money:{amount:4182,currency:'USD'}},{total_money:{amount:4184,currency:'USD'}},{refunded_money:{amount:1,currency:'USD'}},{card_details:{...paid().card_details,status:'AUTHORIZED'}},{card_details:{...paid().card_details,entry_method:'ON_FILE'}},{card_details:{...paid().card_details,card:{}}},{created_at:'2026-12-09T00:00:00Z'}];
 for(const patch of patches){const f=fixture((call,value)=>call.path==='payments/payment-one'?{payment:{...value.payment,...patch}}:undefined);await assert.rejects(()=>f.provider.createCard(id,'payment-one',details.customerId,customer.name,initialTotal),generic);assert.equal(writes(f,'cards').length,0);assert.equal(writes(f,'subscriptions').length,0)}
});

test('card creation confirms ownership, enabled state, reference and original card fingerprint',async()=>{
 for(const patch of [{customer_id:'other'},{enabled:false},{reference_id:'other'},{fingerprint:'different'}]){
  const f=fixture((call,value)=>call.path.startsWith('cards/')?{card:{...value.card,...patch}}:undefined);
  await assert.rejects(()=>f.provider.createCard(id,'payment-one',details.customerId,customer.name,initialTotal),generic);assert.equal(writes(f,'subscriptions').length,0);
 }
 const f=fixture();await f.provider.createCard(id,'payment-one',details.customerId,customer.name,initialTotal);await f.provider.createCard(id,'payment-one',details.customerId,customer.name,initialTotal);assert.deepEqual(writes(f,'cards')[0].body,writes(f,'cards')[1].body);
});

test('catalog creation is stable per price and binds a single indefinite monthly gross phase to day one',async()=>{
 const f=fixture();await f.provider.createPlan(id);await f.provider.createPlan('b'.repeat(48));await f.provider.createMonthlyVariation(4183,'plan-one');await f.provider.createMonthlyVariation(4183,'plan-one');await f.provider.createMonthlyVariation(5000,'plan-one');
 const catalog=writes(f,'catalog/object');assert.deepEqual(catalog[0].body,catalog[1].body);assert.deepEqual(catalog[2].body,catalog[3].body);assert.notEqual(catalog[3].body.idempotency_key,catalog[4].body.idempotency_key);
 const data=catalog[2].body.object.subscription_plan_variation_data;assert.equal(data.monthly_billing_anchor_date,1);assert.equal(data.can_prorate,false);assert.deepEqual(data.phases,[{ordinal:0,cadence:'MONTHLY',pricing:{type:'STATIC',price:{amount:4183,currency:'USD'}}}]);
});

test('a stale start date or changed live card/plan blocks subscription creation',async()=>{
 for(const startDate of ['2026-12-01','2026-12-11','2027-01-02','2027-13-01','nonsense']){const f=fixture();await assert.rejects(()=>f.provider.createSubscription(id,{...details,startDate}),generic);assert.equal(f.calls.length,0)}
 for(const scenario of ['disabled-card','wrong-customer','wrong-reference','relative-price','wrong-amount','wrong-anchor','multiple-phases']){
  const f=fixture((call,value)=>{
   if(call.path.startsWith('cards/')){if(scenario==='disabled-card')value.card.enabled=false;if(scenario==='wrong-customer')value.card.customer_id='other';if(scenario==='wrong-reference')value.card.reference_id='other'}
   if(call.path==='catalog/object/variation-4183'){const data=value.object.subscription_plan_variation_data;if(scenario==='relative-price')data.phases[0].pricing.type='RELATIVE';if(scenario==='wrong-amount')data.phases[0].pricing.price.amount=4184;if(scenario==='wrong-anchor')data.monthly_billing_anchor_date=2;if(scenario==='multiple-phases')data.phases.push({...data.phases[0],ordinal:1})}
   return value;
  });await assert.rejects(()=>f.provider.createSubscription(id,details),generic);assert.equal(writes(f,'subscriptions').length,0);
 }
});

test('enrollment response and authoritative subscription read must both match every approved billing field',async()=>{
 const patches=[{location_id:'other'},{customer_id:'other'},{card_id:'ccof:other'},{card_id:undefined},{plan_variation_id:'other'},{start_date:'2027-02-01'},{timezone:'UTC'},{status:'ACTIVE'},{price_override_money:{amount:4184,currency:'USD'}},{price_override_money:undefined},{tax_percentage:'7.25'},{monthly_billing_anchor_date:2},{invoice_ids:['unexpected-first-invoice']},{canceled_date:'2027-01-01'}];
 for(const responseStage of ['create','read'])for(const patch of patches){const f=fixture((call,value)=>((responseStage==='create'&&call.path==='subscriptions')||(responseStage==='read'&&call.path==='subscriptions/subscription-one'))?{subscription:{...value.subscription,...patch}}:undefined);await assert.rejects(()=>f.provider.createSubscription(id,details),generic);assert.equal(writes(f,'payments').length,0)}
});

test('an ambiguous subscription creation is recovered by search without issuing another creation request',async()=>{
 let ambiguous=true;const f=fixture(call=>{if(call.path==='subscriptions'&&ambiguous){ambiguous=false;throw Error(config.accessToken+' accidental network detail')}});
 await assert.rejects(()=>f.provider.createSubscription(id,details),error=>generic.test(error.message)&&!error.message.includes(config.accessToken));
 assert.equal((await f.provider.recoverSubscription(details)).id,'subscription-one');assert.equal(writes(f,'subscriptions').length,1);assert.equal(writes(f,'subscriptions')[0].body.idempotency_key,enrollmentSquareKey('subscription',id));
 f.time(Date.parse('2027-01-01T05:00:00Z'));const count=f.calls.length;await assert.rejects(()=>f.provider.createSubscription(id,details),generic);assert.equal(f.calls.length,count);
 assert.equal(writes(f,'payments').length,0);
});

test('recovery requires one exact complete search result followed by an authoritative matching GET',async()=>{
 let f=fixture();assert.equal((await f.provider.recoverSubscription(details)).id,'subscription-one');assert.deepEqual(f.calls.map(c=>c.path),['subscriptions/search','subscriptions/subscription-one']);assert.deepEqual(f.calls[0].body,{query:{filter:{customer_ids:[details.customerId],location_ids:[config.locationId]}},limit:100});assert.equal(writes(f,'subscriptions').length,0);
 for(const result of [{subscriptions:[]},{subscriptions:[pendingSubscription(),{...pendingSubscription(),id:'subscription-two'}]},{subscriptions:[pendingSubscription()],cursor:'more-results'},{subscriptions:null}]){f=fixture(call=>call.path==='subscriptions/search'?result:undefined);await assert.rejects(()=>f.provider.recoverSubscription(details),generic);assert.equal(writes(f,'subscriptions').length,0);assert.equal(f.calls.length,1)}
 f=fixture((call,value)=>call.path==='subscriptions/search'?{subscriptions:[{...pendingSubscription(),id:'unrelated',price_override_money:{amount:999,currency:'USD'}},pendingSubscription()]}:undefined);assert.equal((await f.provider.recoverSubscription(details)).id,'subscription-one');assert.equal(writes(f,'subscriptions').length,0);
 f=fixture((call,value)=>call.path==='subscriptions/subscription-one'?{subscription:{...value.subscription,card_id:'ccof:changed-card'}}:undefined);await assert.rejects(()=>f.provider.recoverSubscription(details),generic);assert.equal(writes(f,'subscriptions').length,0);
});

test('existing ACTIVE subscriptions remain verifiable after the agreed start, while no new creation is allowed',async()=>{
 const f=fixture((call,value)=>{if(call.path==='subscriptions/search')return {subscriptions:[{...pendingSubscription(),status:'ACTIVE',invoice_ids:['inv:already-generated']}]};if(call.path==='subscriptions/subscription-one')return {subscription:{...pendingSubscription(),status:'ACTIVE',invoice_ids:['inv:already-generated']}}});f.time(Date.parse('2027-01-01T05:00:00Z'));
 assert.equal((await f.provider.recoverSubscription(details)).status,'ACTIVE');assert.equal((await f.provider.verifySubscription('subscription-one',details)).status,'ACTIVE');const before=f.calls.length;await assert.rejects(()=>f.provider.createSubscription(id,details),generic);assert.equal(f.calls.length,before);assert.equal(writes(f,'subscriptions').length,0);
 for(const patch of [{status:'PENDING'},{status:'PAUSED'},{status:'CANCELED'},{status:'ACTIVE',canceled_date:'2027-02-01'},{status:'ACTIVE',price_override_money:{amount:4184,currency:'USD'}}]){const bad=fixture((call,value)=>call.path==='subscriptions/subscription-one'?{subscription:{...pendingSubscription(),...patch}}:undefined);bad.time(Date.parse('2027-01-01T05:00:00Z'));await assert.rejects(()=>bad.provider.verifySubscription('subscription-one',details),generic);assert.equal(writes(bad,'subscriptions').length,0)}
});

test('non-JSON and provider error responses expose neither raw responses nor credentials',async()=>{
 for(const transport of [async()=>({ok:false,json:async()=>{throw Error(config.accessToken)}}),async()=>({ok:true,json:async()=>({errors:[{detail:config.accessToken}]})}),async()=>{throw Error(config.accessToken)}]){const provider=new EnrollmentSquare(config,transport,()=>now);await assert.rejects(()=>provider.confirmLocation(),error=>generic.test(error.message)&&!error.message.includes(config.accessToken))}
});

test('the future first-of-month gate follows Eastern time across UTC midnight',()=>{
 assert.equal(requireFutureEnrollmentStart('2027-01-01',Date.parse('2027-01-01T04:59:59Z')),'2027-01-01');assert.throws(()=>requireFutureEnrollmentStart('2027-01-01',Date.parse('2027-01-01T05:00:00Z')),generic);
});
