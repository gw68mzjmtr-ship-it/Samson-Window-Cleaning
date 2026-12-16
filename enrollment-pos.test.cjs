const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./scripts/test-module-loader.cjs');
const {EnrollmentPos,normalizeEnrollmentPosAttempt,buildEnrollmentPosLaunch,parseEnrollmentPosCallback,verifyEnrollmentPosRecords}=load('app/checkout/enrollment-pos.ts');

const now=Date.parse('2026-12-15T20:00:00Z'),state='opaque-attempt-state-0123456789';
const config={accessToken:'fake-pos-token-must-not-appear-in-errors',applicationId:'sq0idp-example-pos',locationId:'location-one',merchantId:'merchant-one',callbackUrl:'https://www.samsonwindowcleaning.com/api/checkout/onsite-pos-callback'};
const scopes=['MERCHANT_PROFILE_READ','ORDERS_READ','PAYMENTS_READ'];
const attempt=()=>({id:'a'.repeat(48),enrollmentId:'b'.repeat(48),reference:'POS-attempt-reference-one',customerId:'customer-one',amountCents:4183,createdAt:'2026-12-15T19:58:00.123Z'});
const usd=amount=>({amount,currency:'USD'});
const order=()=>({id:'order-one',location_id:config.locationId,customer_id:attempt().customerId,state:'COMPLETED',created_at:'2026-12-15T19:58:01Z',closed_at:'2026-12-15T19:58:33Z',total_money:usd(4183),total_tip_money:usd(0),total_tax_money:usd(0),total_discount_money:usd(0),total_service_charge_money:usd(0),source:{name:'Square POS'},tenders:[{id:'tender-one',payment_id:'payment-one',location_id:config.locationId,transaction_id:'order-one',created_at:'2026-12-15T19:58:30Z',type:'CARD',amount_money:usd(4183),card_details:{status:'CAPTURED',entry_method:'EMV'}}]});
const payment=()=>({id:'payment-one',order_id:'order-one',customer_id:attempt().customerId,location_id:config.locationId,status:'COMPLETED',source_type:'CARD',amount_money:usd(4183),total_money:usd(4183),approved_money:usd(4183),tip_money:usd(0),refunded_money:usd(0),note:attempt().reference,created_at:'2026-12-15T19:58:30.500Z',card_details:{status:'CAPTURED',entry_method:'EMV'},application_details:{square_product:'SQUARE_POS',application_id:config.applicationId},receipt_url:'https://squareup.com/receipt/preview/payment-one'});
const generic=/Square in-person payment could not be confirmed/;

function fixture(change,configPatch={}){
 const calls=[],settings={...config,...configPatch};
 const transport=async(url,options={})=>{
  const path=new URL(url).pathname,call={url,path,method:options.method,body:options.body,headers:options.headers,redirect:options.redirect,cache:options.cache};calls.push(call);
  let value;
  if(path==='/oauth2/token/status')value={merchant_id:config.merchantId,client_id:config.applicationId,scopes,expires_at:'2027-01-01T00:00:00Z'};
  else if(path==='/v2/locations/location-one')value={location:{id:config.locationId,merchant_id:config.merchantId,status:'ACTIVE',country:'US',currency:'USD',capabilities:['CREDIT_CARD_PROCESSING']}};
  else if(path==='/v2/orders/order-one')value={order:order()};
  else if(path==='/v2/payments/payment-one')value={payment:payment()};
  else throw Error('Unexpected mock-only lookup '+path);
  if(change){const changed=await change(call,structuredClone(value));if(changed!==undefined)value=changed}
  return {ok:true,json:async()=>structuredClone(value)};
 };
 return {provider:new EnrollmentPos(settings,transport,()=>now),calls};
}
const verified=(a=attempt(),o=order(),p=payment(),c=config)=>verifyEnrollmentPosRecords(a,'order-one',o,p,c,now);

test('the pure iOS launch has the exact gross, fixed callback, customer and permitted options',()=>{
 const source={...attempt(),untrustedExtra:'must not be included'},link=buildEnrollmentPosLaunch(source,state,config,now),url=new URL(link),data=JSON.parse(url.searchParams.get('data'));
 assert.equal(url.protocol,'square-commerce-v1:');assert.equal(url.hostname,'payment');assert.equal(url.pathname,'/create');assert.deepEqual([...url.searchParams.keys()],['data']);
 assert.deepEqual(data,{amount_money:{amount:4183,currency_code:'USD'},callback_url:config.callbackUrl,client_id:config.applicationId,version:'1.3',location_id:config.locationId,customer_id:'customer-one',state,notes:attempt().reference,options:{supported_tender_types:['CREDIT_CARD'],clear_default_fees:true,auto_return:true,skip_receipt:true}});
 assert(!link.includes(config.accessToken));assert(!JSON.stringify(data).includes(source.untrustedExtra));assert(!data.options.supported_tender_types.includes('CARD_ON_FILE'));
 const normalized=normalizeEnrollmentPosAttempt(source,now);assert(Object.isFrozen(normalized));assert.equal(Object.keys(normalized).length,6);
});

test('launch rejects unsupported sandbox and unsafe money, identity, state and callback inputs',()=>{
 for(const patch of [{amountCents:0},{amountCents:-1},{amountCents:1.5},{amountCents:2500001},{amountCents:'4183'},{id:'not-an-attempt'},{enrollmentId:'A'.repeat(48)},{customerId:'customer/other'},{reference:'reference\nforged'},{reference:'x'.repeat(101)},{createdAt:'not-a-date'},{createdAt:'2026-02-30T00:00:00Z'},{createdAt:'2026-12-15T20:05:00.001Z'}])assert.throws(()=>buildEnrollmentPosLaunch({...attempt(),...patch},state,config,now),generic);
 for(const patch of [{sandbox:true},{sandbox:'false'},{applicationId:''},{locationId:'../other'},{merchantId:''},{callbackUrl:'http://www.samsonwindowcleaning.com/callback'},{callbackUrl:config.callbackUrl+'?next=attacker'},{callbackUrl:config.callbackUrl+'#state'},{callbackUrl:'https://owner:secret@www.samsonwindowcleaning.com/callback'},{callbackUrl:' '+config.callbackUrl},{callbackUrl:config.callbackUrl+'\n'}])assert.throws(()=>buildEnrollmentPosLaunch(attempt(),state,{...config,...patch},now),generic);
 for(const badState of ['', 'short', 'x'.repeat(2049), 'opaque state with spaces', 'opaque-state-with-\n-control'])assert.throws(()=>buildEnrollmentPosLaunch(attempt(),badState,config,now),generic);
 assert.equal(JSON.parse(new URL(buildEnrollmentPosLaunch({...attempt(),amountCents:2500000},state,config,now)).searchParams.get('data')).amount_money.amount,2500000);
});

test('callback parsing accepts only matching successful online order data and never trusts a displayed amount',()=>{
 const response={status:'ok',state,transaction_id:'order-one',client_transaction_id:'device-transaction-one',amount:1};
 assert.deepEqual(parseEnrollmentPosCallback(response,state),{orderId:'order-one',state});assert.deepEqual(parseEnrollmentPosCallback(JSON.stringify(response),state),{orderId:'order-one',state});
 for(const value of [null,[],{},'not-json','x'.repeat(8193),{...response,status:'error'},{...response,error_code:'payment_canceled'},{...response,state:'different-opaque-state-12345'},{...response,transaction_id:undefined},{...response,transaction_id:'../payments/payment-one'},{...response,transaction_id:response.client_transaction_id},{status:'ok',state,client_transaction_id:'offline-only'}])assert.throws(()=>parseEnrollmentPosCallback(value,state),generic);
});

test('the adapter follows callback order to its payment and performs only account checks and reads',async()=>{
 const f=fixture(),proof=await f.provider.verifyOrder(attempt(),parseEnrollmentPosCallback({status:'ok',state,transaction_id:'order-one'},state).orderId);
 assert.deepEqual(f.calls.map(c=>[c.method,c.path]),[['POST','/oauth2/token/status'],['GET','/v2/locations/location-one'],['GET','/v2/orders/order-one'],['GET','/v2/payments/payment-one']]);
 assert(f.calls.every(c=>c.body===undefined&&c.redirect==='error'&&c.cache==='no-store'&&c.headers['Square-Version']==='2026-11-18'));
 assert(Object.isFrozen(proof));assert.deepEqual(proof,{attemptId:attempt().id,enrollmentId:attempt().enrollmentId,reference:attempt().reference,orderId:'order-one',paymentId:'payment-one',customerId:'customer-one',locationId:config.locationId,merchantId:config.merchantId,applicationId:config.applicationId,amountCents:4183,currency:'USD',entryMethod:'EMV',paidAt:payment().created_at,verifiedAt:new Date(now).toISOString(),receiptUrl:payment().receipt_url});
 await assert.rejects(()=>f.provider.verifyOrder(attempt(),'payment-one'),generic);assert(!f.calls.some(c=>c.path==='/v2/payments/order-one'));
});

test('legacy tender ID fallback is allowed only when the authoritative payment returns the exact order',async()=>{
 const f=fixture((c,v)=>c.path==='/v2/orders/order-one'?{order:{...v.order,tenders:[{...v.order.tenders[0],id:'payment-one',payment_id:undefined}]}}:undefined);
 assert.equal((await f.provider.verifyOrder(attempt(),'order-one')).paymentId,'payment-one');
 const bad=fixture((c,v)=>c.path==='/v2/payments/payment-one'?{payment:{...v.payment,order_id:'other-order'}}:undefined);
 await assert.rejects(()=>bad.provider.verifyOrder(attempt(),'order-one'),generic);
});

test('merchant, application, read scopes, expiry and active processing location are verified before the order is read',async()=>{
 for(const patch of [{merchant_id:'other'},{client_id:'other'},{scopes:[]},{scopes:{}},{expires_at:'2026-12-15T20:00:00Z'},{expires_at:'invalid'},{expires_at:null}]){
  const f=fixture((c,v)=>c.path==='/oauth2/token/status'?{...v,...patch}:undefined);await assert.rejects(()=>f.provider.verifyOrder(attempt(),'order-one'),generic);assert.equal(f.calls.length,1);
 }
 for(const missing of scopes){const f=fixture((c,v)=>c.path==='/oauth2/token/status'?{...v,scopes:v.scopes.filter(s=>s!==missing)}:undefined);await assert.rejects(()=>f.provider.verifyOrder(attempt(),'order-one'),generic);assert.equal(f.calls.length,1)}
 for(const patch of [{id:'other'},{merchant_id:'other'},{status:'INACTIVE'},{country:'CA'},{currency:'CAD'},{capabilities:[]}]){
  const f=fixture((c,v)=>c.path==='/v2/locations/location-one'?{location:{...v.location,...patch}}:undefined);await assert.rejects(()=>f.provider.verifyOrder(attempt(),'order-one'),generic);assert.equal(f.calls.length,2);
 }
 for(const expires_at of [undefined,'']){const f=fixture((c,v)=>c.path==='/oauth2/token/status'?{...v,expires_at}:undefined);await f.provider.confirmCapabilities();assert.equal(f.calls.length,2)}
});

test('the order must be completed, same customer/location and one exact card tender without adjustments or refunds',()=>{
 const patches=[{id:'other'},{location_id:'other'},{customer_id:'other'},{customer_id:undefined},{state:'OPEN'},{state:'CANCELED'},{total_money:usd(4182)},{total_money:usd(4184)},{total_money:{amount:4183,currency:'CAD'}},{total_tip_money:usd(1)},{total_tax_money:usd(1)},{total_discount_money:usd(1)},{total_service_charge_money:usd(1)},{refunds:[{id:'refund'}]},{returns:[{uid:'return'}]},{reference_id:'unrelated'},{tenders:[]},{tenders:[order().tenders[0],order().tenders[0]]},{tenders:{}},{created_at:'2026-12-15T19:57:59.999Z'},{created_at:'2026-12-15T20:05:01Z'},{closed_at:'2026-12-15T19:57:59Z'}];
 for(const patch of patches)assert.throws(()=>verified(attempt(),{...order(),...patch}),generic,JSON.stringify(patch));
 for(const patch of [{location_id:'other'},{transaction_id:'other'},{type:'CASH'},{amount_money:usd(4182)},{tip_money:usd(1)},{note:'unrelated'},{payment_id:''},{created_at:'2026-12-15T19:57:59Z'},{card_details:{status:'AUTHORIZED',entry_method:'EMV'}},{card_details:{status:'CAPTURED',entry_method:'CONTACTLESS'}}])assert.throws(()=>verified(attempt(),{...order(),tenders:[{...order().tenders[0],...patch}]}),generic,JSON.stringify(patch));
});

test('payment proof requires exact customer, location, order, gross USD and a fully captured card',()=>{
 const patches=[{id:'other'},{order_id:'other'},{customer_id:'other'},{customer_id:undefined},{location_id:'other'},{status:'PENDING'},{status:'APPROVED'},{source_type:'CASH'},{source_type:'WALLET'},{amount_money:usd(4182)},{amount_money:usd(4184)},{amount_money:{amount:4183,currency:'CAD'}},{amount_money:{amount:'4183',currency:'USD'}},{total_money:usd(4184)},{total_money:undefined},{tip_money:usd(1)},{approved_money:usd(4184)},{refunded_money:usd(1)},{refunded_money:{}},{refunded_money:null},{refund_ids:['pending-refund']},{refund_ids:{}},{app_fee_money:usd(1)},{reference_id:'other'},{card_details:{status:'AUTHORIZED',entry_method:'EMV'}}];
 for(const patch of patches)assert.throws(()=>verified(attempt(),order(),{...payment(),...patch}),generic,JSON.stringify(patch));
});

test('card-present chip, swipe and contactless Apple Pay are distinct from keyed or stored-card payment',()=>{
 for(const entry of ['SWIPED','EMV','CONTACTLESS']){
  const o=order(),p=payment();o.tenders[0].card_details.entry_method=entry;p.card_details.entry_method=entry;
  if(entry==='CONTACTLESS')p.card_details.wallet_type='APPLE_PAY';
  const proof=verified(attempt(),o,p);assert.equal(proof.entryMethod,entry);assert.equal(proof.paymentId,'payment-one');assert(!('cardId'in proof));assert(!('fingerprint'in proof));
 }
 for(const entry of ['KEYED','ON_FILE','ECOMMERCE','UNKNOWN',undefined]){const o=order(),p=payment();o.tenders[0].card_details.entry_method=entry;p.card_details.entry_method=entry;assert.throws(()=>verified(attempt(),o,p),generic)}
 for(const patch of [{wallet_type:'GOOGLE_PAY'},{wallet_type:'APPLE_PAY'},{applied_card_surcharge_details:{}}])assert.throws(()=>verified(attempt(),order(),{...payment(),card_details:{...payment().card_details,...patch}}),generic);
});

test('exact note and developer application binding are mandatory with no fallback to a mutable POS source name',()=>{
 for(const patch of [{note:undefined},{note:'unrelated'},{application_details:undefined},{application_details:{square_product:'SQUARE_POS'}},{application_details:{square_product:'ECOMMERCE_API',application_id:config.applicationId}},{application_details:{square_product:'SQUARE_POS',application_id:'other-app'}}])assert.throws(()=>verified(attempt(),order(),{...payment(),...patch}),generic,JSON.stringify(patch));
 assert.equal(verified(attempt(),{...order(),source:{name:'Another display name'}}).paymentId,'payment-one');
 assert.equal(verified(attempt(),order(),payment(),{...config,orderSourceName:'Square POS'}).paymentId,'payment-one');
 assert.throws(()=>verified(attempt(),order(),payment(),{...config,orderSourceName:'Other display name'}),generic);
});

test('old, future, offline and converted payments cannot bind, including nanosecond differences at the attempt boundary',()=>{
 for(const patch of [{created_at:'2026-12-15T19:58:00.122999999Z'},{created_at:'2026-12-15T20:05:00.000000001Z'},{created_at:'not-a-date'},{created_at:'2026-02-30T00:00:00Z'},{is_offline_payment:true},{is_offline_payment:'false'},{offline_payment_details:{}},{buyer_currency_exchange:{}}])assert.throws(()=>verified(attempt(),order(),{...payment(),...patch}),generic,JSON.stringify(patch));
 assert.equal(verified(attempt(),order(),{...payment(),created_at:attempt().createdAt,is_offline_payment:false}).paymentId,'payment-one');
});

test('receipt URLs may only point to the matching environment’s exact Square receipt host',()=>{
 for(const url of ['http://squareup.com/receipt/preview/id','https://squareup.com.attacker.invalid/receipt/preview/id','https://owner:secret@squareup.com/receipt/preview/id','https://squareup.com:444/receipt/preview/id','https://squareup.com/not-a-receipt/id','https://squareupsandbox.com/receipt/preview/id','https://squareup.com/receipt/preview/id#leak','https://squareup.com/receipt/preview/id\n'])assert.throws(()=>verified(attempt(),order(),{...payment(),receipt_url:url}),generic);
 assert(!('receiptUrl'in verified(attempt(),order(),{...payment(),receipt_url:undefined})));
 assert.equal(verified(attempt(),order(),{...payment(),receipt_url:'https://squareupsandbox.com/receipt/preview/payment-one'},{...config,sandbox:true}).receiptUrl,'https://squareupsandbox.com/receipt/preview/payment-one');
});

test('sandbox REST is mock-verifiable but cannot produce a POS launch',async()=>{
 const f=fixture((c,v)=>c.path==='/v2/payments/payment-one'?{payment:{...v.payment,receipt_url:'https://squareupsandbox.com/receipt/preview/payment-one'}}:undefined,{sandbox:true});
 await f.provider.verifyOrder(attempt(),'order-one');assert(f.calls.every(c=>c.url.startsWith('https://connect.squareupsandbox.com/')));assert.throws(()=>buildEnrollmentPosLaunch(attempt(),state,{...config,sandbox:true},now),generic);
});

test('provider failures never expose token or provider details and never trigger a create fallback',async()=>{
 for(const transport of [async()=>{throw Error(config.accessToken)},async()=>({ok:false,json:async()=>({errors:[{detail:config.accessToken}]})}),async()=>({ok:true,json:async()=>({errors:{detail:config.accessToken}})}),async()=>({ok:true,json:async()=>[]}),async()=>({ok:true,json:async()=>{throw Error(config.accessToken)}})]){
  const calls=[];const provider=new EnrollmentPos(config,async(...args)=>{calls.push(args);return transport(...args)},()=>now);await assert.rejects(()=>provider.verifyOrder(attempt(),'order-one'),e=>generic.test(e.message)&&!e.message.includes(config.accessToken));assert.equal(calls.length,1);
 }
 const f=fixture((c,v)=>c.path==='/v2/orders/order-one'?{order:{...v.order,tenders:[]}}:undefined);await assert.rejects(()=>f.provider.verifyOrder(attempt(),'order-one'),generic);assert(!f.calls.some(c=>c.path.startsWith('/v2/payments/')));
});

test('verification freezes the original attempt and account before asynchronous reads',async()=>{
 const original=attempt(),mutableConfig={...config};let release;
 const gate=new Promise(resolve=>release=resolve),f=fixture(async(c)=>{if(c.path==='/oauth2/token/status')await gate});
 const pending=f.provider.verifyOrder(original,'order-one');original.customerId='other';original.amountCents=1;original.reference='other';release();
 assert.equal((await pending).customerId,'customer-one');assert.equal((await pending).amountCents,4183);
 const provider=new EnrollmentPos(mutableConfig,async()=>{throw Error('not called')},()=>now);mutableConfig.applicationId='other';assert.equal(provider.config.applicationId,config.applicationId);assert(Object.isFrozen(provider.config));
});

test('proof carries attempt and enrollment identity for service-owned replay and uniqueness binding',()=>{
 const first=verified(),secondAttempt={...attempt(),id:'c'.repeat(48),reference:'POS-attempt-reference-two'},o=order(),p={...payment(),note:secondAttempt.reference};
 const second=verified(secondAttempt,o,p);assert.notEqual(first.attemptId,second.attemptId);assert.notEqual(first.reference,second.reference);assert.equal(first.paymentId,second.paymentId);
 // Both read-only snapshots are facts, not permission to attach one payment twice.
 // The service must bind these IDs under its unique provider-payment constraint.
 assert.equal(second.enrollmentId,attempt().enrollmentId);assert.throws(()=>verified(secondAttempt),generic);
});
