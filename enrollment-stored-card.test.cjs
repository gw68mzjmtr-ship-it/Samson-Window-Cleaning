const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const target=new Module('enrollment-stored-card');target.require=name=>{if(name==='node:crypto')return require(name);if(name==='./square')return {liveSquareConfig:()=>{throw Error('Unexpected live configuration access')}};throw Error('Unexpected dependency '+name)};target._compile(ts.transpileModule(fs.readFileSync('app/checkout/enrollment-square.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'enrollment-stored-card.js');
const {EnrollmentSquare,enrollmentSquareKey,enrollmentPaymentReference}=target.exports;
const id='a'.repeat(48),now=Date.parse('2026-12-16T15:00:00Z'),amount=6328,customerId='customer-one',cardId='ccof:ordinary-card';
const config={accessToken:'fictional-token-never-leak',applicationId:'sq0idp-fictional',merchantId:'merchant-one',locationId:'location-one'};
const contact={name:'Fictional Owner',email:'fictional@example.invalid',phone:'7045550100'};
const card=()=>({id:cardId,customer_id:customerId,reference_id:enrollmentPaymentReference(id),enabled:true,merchant_id:config.merchantId,fingerprint:'ordinary-card-fingerprint',card_type:'CREDIT'});
const payment=()=>({id:'payment-one',status:'COMPLETED',source_type:'CARD',customer_id:customerId,location_id:config.locationId,reference_id:enrollmentPaymentReference(id),amount_money:{amount,currency:'USD'},total_money:{amount,currency:'USD'},refunded_money:{amount:0,currency:'USD'},application_details:{application_id:config.applicationId,square_product:'ECOMMERCE_API'},created_at:new Date(now).toISOString(),card_details:{status:'CAPTURED',entry_method:'KEYED',card:{fingerprint:'initial-device-fingerprint'}},receipt_url:'https://squareup.com/receipt/preview/fictional'});
const generic=/Square enrollment operation could not be confirmed/;
function fixture({cards=[],alter}={}){
 const calls=[],saved=new Map(cards.map(c=>[c.id,structuredClone(c)]));
 const transport=async(url,options={})=>{
  const parsed=new URL(url),path=parsed.pathname,method=options.method||'GET',body=options.body?JSON.parse(options.body):undefined,call={url,path,query:parsed.search,method,body,headers:options.headers};calls.push(call);let value;
  if(path==='/v2/locations/'+config.locationId)value={location:{id:config.locationId,merchant_id:config.merchantId,status:'ACTIVE',country:'US',currency:'USD',capabilities:['CREDIT_CARD_PROCESSING']}};
  else if(path==='/v2/customers/'+customerId)value={customer:{id:customerId,email_address:contact.email,phone_number:'+17045550100',reference_id:enrollmentPaymentReference(id)}};
  else if(path==='/v2/cards'&&method==='POST'){if(!saved.has(cardId))saved.set(cardId,card());value={card:saved.get(cardId)}}
  else if(path==='/v2/cards'&&method==='GET')value={cards:[...saved.values()].filter(c=>c.customer_id===parsed.searchParams.get('customer_id')&&c.reference_id===parsed.searchParams.get('reference_id'))};
  else if(path.startsWith('/v2/cards/'))value={card:saved.get(decodeURIComponent(path.slice('/v2/cards/'.length)))};
  else if(path==='/v2/payments'&&method==='POST')value={payment:payment()};
  else if(path==='/v2/payments/payment-one')value={payment:payment()};
  else throw Error('Unexpected test request');
  if(alter){const changed=await alter(call,structuredClone(value));if(changed!==undefined)value=changed}
  return {ok:true,json:async()=>structuredClone(value)};
 };
 return {provider:new EnrollmentSquare(config,transport,()=>now),calls,saved};
}
const writes=(f,path)=>f.calls.filter(c=>c.method==='POST'&&(!path||c.path===path));
const noRawError=error=>generic.test(error.message)&&!error.message.includes(config.accessToken)&&!error.message.includes('cnon:')&&!error.message.includes('verf:');

test('STORE uses a fresh ordinary-card nonce and one distinct stable card key without making a payment',async()=>{
 const f=fixture();assert.equal(await f.provider.createRecurringCard(id,'cnon:ordinary-store-token',customerId,contact.name),cardId);const first=writes(f,'/v2/cards')[0].body;
 assert.deepEqual(first,{idempotency_key:enrollmentSquareKey('stored-recurring-card',id),source_id:'cnon:ordinary-store-token',card:{customer_id:customerId,cardholder_name:contact.name,reference_id:enrollmentPaymentReference(id)}});assert(first.idempotency_key.length<=45);assert.notEqual(first.idempotency_key,enrollmentSquareKey('card',id));assert.equal(writes(f,'/v2/payments').length,0);assert(!f.calls.some(c=>c.path.includes('payments')||c.path.includes('subscriptions')));
 await f.provider.createRecurringCard(id,'cnon:ordinary-store-token',customerId,contact.name);assert.deepEqual(writes(f,'/v2/cards')[1].body,first);assert(f.calls.every(c=>c.headers['Square-Version']==='2026-11-18'));
});

test('a payment ID stored card or malformed token is never a STORE fallback',async()=>{
 for(const source of ['payment-one','ccof:existing','CASH','EXTERNAL','', 'cnon:','cnon:bad source','cnon:'+('x'.repeat(2000))]){const f=fixture();await assert.rejects(()=>f.provider.createRecurringCard(id,source,customerId,contact.name),noRawError);assert.equal(f.calls.length,0)}
 const f=fixture();await assert.rejects(()=>f.provider.verifyRecurringCard(id,customerId,'payment-one'),generic);assert.equal(f.calls.length,0);
});

test('recurring cards are authoritatively bound to the customer enrollment enabled state and merchant',async()=>{
 for(const patch of [{customer_id:'other'},{reference_id:'ENROLL-other'},{enabled:false},{merchant_id:'other'},{id:'ccof:other'}]){const f=fixture({cards:[card()],alter:(call,value)=>call.path.startsWith('/v2/cards/')?{card:{...value.card,...patch}}:value});await assert.rejects(()=>f.provider.verifyRecurringCard(id,customerId,cardId),generic);assert.equal(writes(f).length,0)}
 const f=fixture({cards:[card()],alter:(call,value)=>call.path.startsWith('/v2/cards/')?{card:{...value.card,merchant_id:undefined}}:value});assert.equal((await f.provider.verifyRecurringCard(id,customerId,cardId)).id,cardId);assert.equal(writes(f).length,0);
 const wrong=fixture({alter:(call,value)=>call.path.startsWith('/v2/customers/')?{customer:{...value.customer,reference_id:'other'}}:value});await assert.rejects(()=>wrong.provider.createRecurringCard(id,'cnon:ordinary-store-token',customerId,contact.name),generic);assert.equal(writes(wrong).length,0);
});

test('a verified migrated customer mapping works without overwriting its existing profile reference',async()=>{
 const f=fixture({alter:(call,value)=>call.path.startsWith('/v2/customers/')?{customer:{...value.customer,reference_id:'MIGRATED-REFERENCE'}}:value});await f.provider.authorizeSignupCustomer(id,customerId,contact);assert.equal(await f.provider.createRecurringCard(id,'cnon:ordinary-store-token',customerId,contact.name),cardId);assert.equal(writes(f).length,1);assert.equal(writes(f)[0].path,'/v2/cards');
});

test('a lost CreateCard response is recovered only through bounded filtered reads',async()=>{
 let lost=true;const f=fixture({alter:(call,value)=>{if(call.path==='/v2/cards'&&call.method==='POST'&&lost){lost=false;throw Error('Raw '+config.accessToken+' cnon:ordinary-store-token')}return value}});await assert.rejects(()=>f.provider.createRecurringCard(id,'cnon:ordinary-store-token',customerId,contact.name),noRawError);assert.equal(f.saved.size,1);const afterAttempt=f.calls.length;assert.equal(await f.provider.recoverRecurringCard(id,customerId),cardId);assert.equal(writes(f,'/v2/cards').length,1);assert(f.calls.slice(afterAttempt).every(c=>c.method==='GET'));
 const list=f.calls.find(c=>c.path==='/v2/cards'&&c.method==='GET'),params=new URL(list.url).searchParams;assert.deepEqual([...params.keys()],['customer_id','reference_id','include_disabled']);assert.equal(params.get('customer_id'),customerId);assert.equal(params.get('reference_id'),enrollmentPaymentReference(id));assert.equal(params.get('include_disabled'),'true');assert(f.calls.some(c=>c.path==='/v2/cards/ccof%3Aordinary-card'));assert.equal(writes(f,'/v2/payments').length,0);
});

test('card recovery rejects missing multiple disabled mismatched and paginated results without writes',async()=>{
 for(const value of [{},{cards:[]},{cards:[card(),{...card(),id:'ccof:second',enabled:false}]},{cards:[{...card(),enabled:false}]},{cards:[{...card(),customer_id:'other'}]},{cards:[{...card(),reference_id:'other'}]},{cards:[{...card(),merchant_id:'other'}]},{cards:[card()],cursor:'another-page'},{cards:{}}]){const f=fixture({alter:(call,normal)=>call.path==='/v2/cards'&&call.method==='GET'?value:normal});await assert.rejects(()=>f.provider.recoverRecurringCard(id,customerId),generic);assert.equal(writes(f).length,0)}
 const f=fixture({cards:[card()],alter:(call,value)=>call.path.startsWith('/v2/cards/')?{card:{...value.card,enabled:false}}:value});await assert.rejects(()=>f.provider.recoverRecurringCard(id,customerId),generic);assert.equal(writes(f).length,0);
});

test('the new request allowlist cannot list arbitrary cards or accept other card query shapes',async()=>{
 for(const endpoint of ['cards','cards?customer_id='+customerId,'cards?customer_id='+customerId+'&reference_id='+enrollmentPaymentReference(id)+'&include_disabled=false','cards?customer_id='+customerId+'&reference_id='+enrollmentPaymentReference(id)+'&include_disabled=true&cursor=next','cards?customer_id='+customerId+'&reference_id=other&include_disabled=true','cards?customer_id=*&reference_id='+enrollmentPaymentReference(id)+'&include_disabled=true']){const f=fixture();await assert.rejects(()=>f.provider.request(endpoint),generic);assert.equal(f.calls.length,0)}
});

test('wallet initial payment uses the same initial-payment key exact approved gross and optional buyer verification',async()=>{
 const f=fixture(),verified=await f.provider.createWalletInitialPayment(id,'cnon:wallet-initial-token',customerId,amount,'verf:buyer-verification');assert.equal(verified.id,'payment-one');const body=writes(f,'/v2/payments')[0].body;
 assert.equal(body.idempotency_key,enrollmentSquareKey('initial-payment',id));assert.deepEqual(body.amount_money,{amount,currency:'USD'});assert.equal(body.customer_id,customerId);assert.equal(body.location_id,config.locationId);assert.equal(body.reference_id,enrollmentPaymentReference(id));assert.equal(body.verification_token,'verf:buyer-verification');assert.equal(body.autocomplete,true);assert.deepEqual(body.customer_details,{customer_initiated:true,seller_keyed_in:false});assert(!('tip_money'in body));assert(!('tax_percentage'in body));assert.equal(writes(f,'/v2/cards').length,0);assert(!f.calls.some(c=>c.path.includes('/cards')||c.path.includes('subscriptions')));
 await f.provider.createWalletInitialPayment(id,'cnon:wallet-initial-token',customerId,amount,'verf:buyer-verification');assert.deepEqual(writes(f,'/v2/payments')[1].body,body);const without=fixture();await without.provider.createWalletInitialPayment(id,'cnon:wallet-initial-token',customerId,amount);assert(!('verification_token'in writes(without,'/v2/payments')[0].body));
});

test('wallet payment verification requires this application and every exact monetary identity without inferring wallet brand',async()=>{
 const patches=[{id:'payment-other'},{status:'FAILED'},{source_type:'WALLET'},{customer_id:'other'},{location_id:'other'},{reference_id:'other'},{application_details:undefined},{application_details:{application_id:'other'}},{amount_money:{amount:amount+1,currency:'USD'}},{amount_money:{amount,currency:'CAD'}},{total_money:undefined},{total_money:{amount:amount+1,currency:'USD'}},{refunded_money:{amount:1,currency:'USD'}},{refunded_money:{amount:0,currency:'CAD'}},{created_at:'invalid'},{card_details:{status:'AUTHORIZED',entry_method:'KEYED',card:{}}},{card_details:{status:'CAPTURED',entry_method:'ON_FILE',card:{}}},{receipt_url:'https://other.invalid/receipt'}];
 for(const patch of patches){const f=fixture({alter:(call,value)=>call.path==='/v2/payments/payment-one'?{payment:{...value.payment,...patch}}:value});await assert.rejects(()=>f.provider.verifyWalletPayment(id,'payment-one',customerId,amount),generic);assert.equal(writes(f).length,0)}
 for(const wallet_type of [undefined,'APPLE_PAY']){const f=fixture({alter:(call,value)=>call.path==='/v2/payments/payment-one'?{payment:{...value.payment,card_details:{status:'CAPTURED',entry_method:'KEYED',card:{},wallet_type}}}:value});assert.equal((await f.provider.verifyWalletPayment(id,'payment-one',customerId,amount)).id,'payment-one');assert.equal(writes(f).length,0)}
});

test('wallet payment and ordinary recurring card remain separate with no fingerprint or charge duplication',async()=>{
 const f=fixture();const initial=await f.provider.createWalletInitialPayment(id,'cnon:wallet-initial-token',customerId,amount);const recurring=await f.provider.createRecurringCard(id,'cnon:ordinary-store-token',customerId,contact.name);assert.equal(initial.id,'payment-one');assert.equal(recurring,cardId);assert.notEqual(initial.card_details.card.fingerprint,f.saved.get(cardId).fingerprint);assert.equal(writes(f,'/v2/payments').length,1);assert.equal(writes(f,'/v2/cards').length,1);assert.equal(writes(f,'/v2/cards')[0].body.source_id,'cnon:ordinary-store-token');assert.notEqual(writes(f,'/v2/cards')[0].body.source_id,initial.id);
});

test('invalid wallet tokens and malformed verification data fail before any provider request',async()=>{
 for(const source of ['payment-one','ccof:existing','CASH','cnon:bad token']){const f=fixture();await assert.rejects(()=>f.provider.createWalletInitialPayment(id,source,customerId,amount),noRawError);assert.equal(f.calls.length,0)}
 for(const verification of ['',null,'bad verification','verf:bad\nvalue','x'.repeat(16385)]){const f=fixture();await assert.rejects(()=>f.provider.createWalletInitialPayment(id,'cnon:wallet-initial-token',customerId,amount,verification),noRawError);assert.equal(f.calls.length,0)}
 const f=fixture({alter:()=>{throw Error(config.accessToken)}});await assert.rejects(()=>f.provider.createWalletInitialPayment(id,'cnon:wallet-initial-token',customerId,amount,'verf:buyer-verification'),noRawError);assert.equal(writes(f).length,0);
});
