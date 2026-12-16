const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const ts=require('typescript');
const load=require('./scripts/test-module-loader.cjs');

// Only the POS orchestration and actual plan/store validators are exercised.
// Every external boundary fails closed unless an explicit in-memory fake owns it.
const plans=load('app/checkout/approved-plan-model.ts');
const enrollmentStore=load('app/checkout/enrollment-store.ts');
const enrollmentValidators=load('app/checkout/enrollment-service.ts');
const squareValidation=load('app/checkout/enrollment-square.ts');
const posPure=load('app/checkout/enrollment-pos.ts');
const consent=load('app/checkout/enrollment-consent.ts');
const id='a'.repeat(48),signupId='b'.repeat(48),start=Date.parse('2026-12-16T16:00:00Z');
const origin='https://onsite.example',generic=/saved in-person payment needs Samson review/;
const config={accessToken:'fictional-test-only-not-a-provider-credential',applicationId:'sq0idp-fictional',locationId:'location-one',merchantId:'merchant-one',callbackUrl:origin+'/api/checkout/pos-return'};
const previousKey=process.env.SAMSON_CHECKOUT_ACCESS_KEY;
test.before(()=>{process.env.SAMSON_CHECKOUT_ACCESS_KEY='fictional-pos-service-test-key-'.repeat(4)});
test.after(()=>{if(previousKey===undefined)delete process.env.SAMSON_CHECKOUT_ACCESS_KEY;else process.env.SAMSON_CHECKOUT_ACCESS_KEY=previousKey});
function compile(file,dependencies){
 const target=new Module(path.resolve(file));
 target.require=name=>{if(Object.hasOwn(dependencies,name))return dependencies[name];throw Error('Unexpected mock-only dependency '+name)};
 target._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
 return target.exports;
}
function base(){
 const plan=plans.normalizeApprovedPlan({version:plans.approvedPlanVersion,signupId,planName:'Fictional monthly storefront',serviceSummary:'Agreed exterior glass with one interior cleaning.',initialServiceCents:5900,monthlyServiceCents:4900,nextBillingDate:'2099-01-01'},start),at=new Date(start-60000).toISOString();
 return {id,signupId,planHash:plan.hash,plan:structuredClone(plan),customer:{name:'Fictional Owner',businessName:'Fictional Shop',email:'fictional@example.invalid',phone:'7045550100',street:'100 Fictional Street',city:'Charlotte',state:'NC',zip:'28202'},status:'signed',createdAt:at,approvedAt:at,paymentReference:'ENROLL-fictional',delivery:'onsite',initialRoute:'pos',customerId:'customer-one',customerSource:'signup',cardId:'ccof:fictional-regular-card',cardStoreAttemptedAt:at,initialRouteReservedAt:at,signed:{signerName:'Fictional Owner',acceptedAt:at,planHash:plan.hash,electronicConsent:true,automaticBillingConsent:true},regularCardConsent:{acceptedAt:at,planHash:plan.hash,monthlyTotalCents:plan.monthlyTotalCents,nextBillingDate:plan.nextBillingDate,version:consent.recurringCardConsentVersion,text:consent.recurringCardConsentText(plan),customerId:'customer-one',cardId:'ccof:fictional-regular-card'}};
}
function database(record=base()){
 const records=new Map([[record.id,{record:structuredClone(record),status:record.status,plan_hash:record.planHash}]]),attempts=new Map(),ledger=new Map(),events=[];
 let snapshot=null,kind='',failAt='',locked=false;
 function fail(stage){if(failAt===stage){failAt='';throw Error('Fictional '+stage+' failure')}}
 const sql=async(strings,...values)=>{
  const query=strings.join('?').replace(/\s+/g,' ').trim();events.push({query,values:structuredClone(values)});
  if(query.startsWith('SELECT pg_try_advisory_lock')){const held=!locked;if(held)locked=true;return [{held}]}
  if(query.startsWith('SELECT pg_advisory_unlock')){locked=false;return []}
  if(query.startsWith('SELECT record,plan_hash FROM samson_plan_enrollments'))return records.has(values[0])?[structuredClone(records.get(values[0]))]:[];
  if(query.startsWith('SELECT record,account_key,state_hash,expires_at,status'))return attempts.has(values[0])?[structuredClone(attempts.get(values[0]))]:[];
  if(query.startsWith('SELECT ')&&query.includes('FROM samson_enrollment_initial_payments WHERE enrollment_id='))return ledger.has(values[0])?[structuredClone(ledger.get(values[0]))]:[];
  if(query.startsWith('INSERT INTO samson_enrollment_pos_attempts')){
   assert(snapshot,'Issuance must be transactional');kind='issue';fail('issue-insert');const [attemptId,enrollmentId,accountKey,stateHash,expiresAt,attempt,createdAt]=values;
   assert(!attempts.has(attemptId));assert(![...attempts.values()].some(row=>row.enrollment_id===enrollmentId));
   attempts.set(attemptId,{record:attempt,enrollment_id:enrollmentId,account_key:accountKey,state_hash:stateHash,expires_at:expiresAt,status:'issued',created_at:createdAt});return [];
  }
  if(query.startsWith('INSERT INTO samson_enrollment_initial_payments')){
   assert(snapshot,'Payment proof must be transactional');kind='proof';fail('proof-insert');const [enrollmentId,environment,merchantId,paymentId,orderId,proof]=values;
   assert(!ledger.has(enrollmentId));if([...ledger.values()].some(row=>row.environment===environment&&row.merchant_id===merchantId&&(row.payment_id===paymentId||row.order_id===orderId)))throw Error('Fictional unique proof violation');
   ledger.set(enrollmentId,{enrollment_id:enrollmentId,environment,merchant_id:merchantId,payment_id:paymentId,order_id:orderId,proof});return [];
  }
  if(query.startsWith('UPDATE samson_plan_enrollments')){
   fail('record');const [status,next,recordId,hash]=values,prior=records.get(recordId);if(!prior||prior.plan_hash!==hash)return [];
   records.set(recordId,{record:structuredClone(next),status,plan_hash:hash});return [{id:recordId}];
  }
  if(query.startsWith('UPDATE samson_enrollment_pos_attempts')){
   if(query.includes('SET competing_proofs=')){
    assert(snapshot,'Competing-proof audit and review must share a transaction');kind='conflict';const [proofs,attemptId]=values,row=attempts.get(attemptId);if(!row||row.status!=='verified')return [];
    row.competing_proofs=structuredClone(proofs);return [{id:attemptId}];
   }
   if(query.includes('consumed_at=')&&query.includes('consumed_at IS NULL')){
    assert(snapshot,'State consumption must be transactional');kind='claim';fail('claim-update');const [candidate,at,attemptId]=values,row=attempts.get(attemptId);if(!row||row.consumed_at)return [];
    row.callback_order_id=candidate;row.consumed_at=at;row.status='review';return [{id:attemptId}];
   }
   if(query.includes('SET callback_order_id=')){
    if(query.includes('callback_order_history=')){
     const [candidate,history,attemptId]=values,row=attempts.get(attemptId);if(!row||row.status==='verified')return [];
     row.callback_order_id=candidate;row.callback_order_history=structuredClone(history);return [{id:attemptId}];
    }
    const [candidate,attemptId]=values,row=attempts.get(attemptId);if(!row||row.status==='verified'||row.callback_order_id)return [];
    row.callback_order_id=candidate;return [{id:attemptId}];
   }
   const row=attempts.get(values[0]);if(!row)return [];
   if(query.includes("status='verified'")){assert(snapshot);fail('proof-attempt');row.status='verified'}
   else if(query.includes("status='review'")){if(row.status!=='verified')row.status='review'}
   else throw Error('Unexpected attempt mutation '+query);return [];
  }
  throw Error('Unexpected mock-only SQL '+query);
 };
 sql.json=value=>structuredClone(value);
 sql.reserve=async()=>{events.push({query:'RESERVE',values:[]});return sql};sql.release=()=>events.push({query:'RELEASE',values:[]});
 sql.unsafe=async query=>{
  events.push({query,values:[]});
  if(query==='BEGIN'){assert(!snapshot);snapshot={records:structuredClone([...records]),attempts:structuredClone([...attempts]),ledger:structuredClone([...ledger])};kind=''}
  else if(query==='COMMIT'){assert(snapshot);fail(kind+'-commit-before');const committedKind=kind;snapshot=null;kind='';fail(committedKind+'-commit-after')}
  else if(query==='ROLLBACK'){if(snapshot){for(const [map,entries]of [[records,snapshot.records],[attempts,snapshot.attempts],[ledger,snapshot.ledger]]){map.clear();for(const [key,value]of entries)map.set(key,value)}snapshot=null;kind=''}}
  else throw Error('Unexpected raw SQL '+query);
 };
 return {sql,records,attempts,ledger,events,fail:stage=>failAt=stage,holdLock:value=>locked=value,record:()=>structuredClone(records.get(id).record),inTransaction:()=>!!snapshot};
}
function fixture({record=base(),ready=true,hooks={},posConfig={},squareConfig={}}={}){
 const db=database(record),calls=[];let clock=start,enabled=ready;
 const forbidden=()=>{throw Error('A live provider or real database must never be accessed')};
 const posStore=compile('app/checkout/enrollment-pos-store.ts',{'node:crypto':require('node:crypto'),'./security':{checkoutOrigin:()=>origin},'./square':{liveSquareConfig:forbidden},'./enrollment-pos':{EnrollmentPos:class{constructor(){forbidden()}}},'./enrollment-store':enrollmentStore});
 const square={config:{...config,...squareConfig},confirmCapabilities:async()=>{calls.push({method:'square-capabilities'});if(hooks.squareCapabilities)await hooks.squareCapabilities()},verifyRecurringCard:async(...args)=>{calls.push({method:'verify-card',args});if(hooks.card)await hooks.card()}};
 const pos={config:{...config,...posConfig},confirmCapabilities:async()=>{calls.push({method:'capabilities'});if(hooks.capabilities)await hooks.capabilities()},verifyOrder:async(attempt,orderId)=>{
  calls.push({method:'verify-order',orderId,attempt:structuredClone(attempt)});if(hooks.verifyOrder)return hooks.verifyOrder(attempt,orderId);
  if(orderId!=='order-one')throw Error('Fictional unknown order');
  return {attemptId:attempt.id,enrollmentId:attempt.enrollmentId,reference:attempt.reference,orderId,paymentId:'payment-one',customerId:attempt.customerId,locationId:config.locationId,merchantId:config.merchantId,applicationId:config.applicationId,amountCents:attempt.amountCents,currency:'USD',entryMethod:'EMV',paidAt:new Date(clock+1000).toISOString(),verifiedAt:new Date(clock+2000).toISOString(),receiptUrl:'https://squareup.com/receipt/preview/fictional'};
 }};
 const service=compile('app/checkout/enrollment-pos-service.ts',{
  'node:crypto':require('node:crypto'),'./approved-plan-model':plans,'./enrollment-pos':posPure,'./enrollment-pos-store':{...posStore,liveEnrollmentPos:forbidden},'./enrollment-store':enrollmentStore,
  './enrollment-square':{liveEnrollmentSquare:forbidden,requireFutureEnrollmentStart:squareValidation.requireFutureEnrollmentStart},'./enrollment-features':{posCheckoutReady:()=>enabled},'./security':{checkoutOrigin:()=>origin},'../zoho-trial/runtime-store':{sharedDatabase:forbidden},
  './enrollment-service':{assertSignedEnrollment:enrollmentValidators.assertSignedEnrollment,assertRecurringCardAuthorization:enrollmentValidators.assertRecurringCardAuthorization,
   ensureMappedEnrollmentCustomer:async value=>{calls.push({method:'mapped-customer',customerId:value.customerId});if(hooks.mapping)await hooks.mapping(value)},
   completeEnrollmentBilling:async(value,sql)=>{calls.push({method:'billing',record:structuredClone(value)});assert.equal(db.ledger.get(id)?.payment_id,value.paymentId,'Billing must use committed proof');assert.equal(db.attempts.get(value.posAttemptId)?.status,'verified');if(hooks.billing)await hooks.billing(value);value.status='active';value.subscriptionId='subscription-fictional';value.subscriptionStatus='PENDING';await enrollmentStore.saveEnrollment(value,sql)},
  },
 });
 const runtime={square,now:()=>clock,database:db.sql};
 return {db,calls,pos,square,posStore,service,runtime,setReady:value=>enabled=value,setNow:value=>clock=value};
}
const methods=f=>f.calls.map(call=>call.method);
const inserts=(f,table)=>f.db.events.filter(event=>event.query.startsWith('INSERT INTO '+table));
async function issue(f){const result=await f.service.launchEnrollmentPos(id,{hash:f.db.record().planHash},f.pos,f.runtime),wire=JSON.parse(new URL(result.launchUrl).searchParams.get('data'));return {result,wire,callback:{status:'ok',state:wire.state,transaction_id:'order-one',client_transaction_id:'device-one'}}}
async function receive(f,callback){return f.service.receiveEnrollmentPosCallback(callback,f.pos,f.runtime)}
async function recover(f,orderId='order-one',patch={}){return f.service.recoverEnrollmentPos(id,{hash:f.db.record().planHash,orderId,confirmed:true,...patch},f.pos,f.runtime)}

test('disabled launch performs no database lookup, provider call or attempt issuance',async()=>{
 const f=fixture({ready:false});await assert.rejects(()=>issue(f),generic);assert.deepEqual(f.db.events,[]);assert.deepEqual(f.calls,[]);assert.equal(f.db.attempts.size,0);
});

test('only the exact signed onsite plan with separately authorized regular card can launch',async()=>{
 const patches=[{status:'approved'},{status:'active'},{status:'superseded'},{delivery:'email'},{initialRoute:'online-card'},{cardId:undefined},{cardStoreReview:true},{paymentAttemptedAt:new Date(start).toISOString()},{paymentId:'existing-payment'},{subscriptionId:'existing-subscription'},{signed:undefined},{signed:{...base().signed,planHash:'0'.repeat(64)}},{regularCardConsent:{...base().regularCardConsent,monthlyTotalCents:1}},{regularCardConsent:{...base().regularCardConsent,cardId:'other-card'}},{posConflictAt:new Date(start).toISOString()}];
 for(const patch of patches){const f=fixture({record:{...base(),...patch}});await assert.rejects(()=>issue(f));assert.deepEqual(f.calls,[],JSON.stringify(patch));assert.equal(f.db.attempts.size,0)}
 const f=fixture();await assert.rejects(()=>f.service.launchEnrollmentPos(id,{hash:'0'.repeat(64)},f.pos,f.runtime),generic);assert.deepEqual(f.calls,[]);assert.equal(f.db.attempts.size,0);
});

test('account mismatches, expired dates and lost readiness block issuance before any initial payment',async()=>{
 for(const posConfig of [{merchantId:'other'},{locationId:'other'},{applicationId:'other'},{callbackUrl:origin+'/other'},{sandbox:true}]){const f=fixture({posConfig});await assert.rejects(()=>issue(f),generic);assert.deepEqual(f.calls,[]);assert.equal(f.db.attempts.size,0)}
 let f=fixture();f.setNow(Date.parse('2099-01-01T18:00:00Z'));await assert.rejects(()=>issue(f));assert.deepEqual(f.calls,[]);assert.equal(f.db.attempts.size,0);
 f=fixture({hooks:{capabilities:async()=>f.setReady(false)}});await assert.rejects(()=>issue(f),generic);assert.deepEqual(methods(f),['square-capabilities','mapped-customer','verify-card','capabilities']);assert.equal(f.db.attempts.size,0);
});

test('a launch issues one durable exact-gross URL and competing or later launches cannot reproduce it',async()=>{
 const f=fixture(),results=await Promise.allSettled([issue(f),issue(f)]);assert.equal(results.filter(result=>result.status==='fulfilled').length,1);assert.equal(results.filter(result=>result.status==='rejected').length,1);
 const {result,wire}=results.find(result=>result.status==='fulfilled').value,record=f.db.record();assert.equal(new URL(result.launchUrl).protocol,'square-commerce-v1:');assert.equal(wire.amount_money.amount,record.plan.initialTotalCents);assert.equal(wire.customer_id,record.customerId);assert.equal(wire.callback_url,config.callbackUrl);assert.equal(wire.options.supported_tender_types.join(','),'CREDIT_CARD');assert.equal(record.status,'processing');assert(record.posAttemptId);assert(record.posAttemptedAt);assert(record.paymentAttemptedAt);assert.equal(f.db.attempts.size,1);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);
 await assert.rejects(()=>issue(f),generic);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);assert.deepEqual(methods(f),['square-capabilities','mapped-customer','verify-card','capabilities']);assert(!JSON.stringify([...f.db.records.values(),...f.db.attempts.values()]).includes(config.accessToken));assert.equal(f.db.inTransaction(),false);
});

test('a lost issuance commit response leaves a permanent attempted record and never returns a second URL',async()=>{
 const f=fixture();f.db.fail('issue-commit-after');await assert.rejects(()=>issue(f),generic);assert.equal(f.db.attempts.size,1);assert.equal(f.db.record().status,'processing');assert(f.db.record().posAttemptId);await assert.rejects(()=>issue(f),generic);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);assert.equal(f.db.ledger.size,0);assert(!methods(f).includes('billing'));assert.equal(f.db.inTransaction(),false);
});

test('an issuance rollback permits a first durable launch but never preserves partial intent',async()=>{
 const f=fixture();f.db.fail('issue-commit-before');await assert.rejects(()=>issue(f),generic);assert.equal(f.db.attempts.size,0);assert.equal(f.db.record().posAttemptId,undefined);assert.equal(f.db.record().paymentAttemptedAt,undefined);const {wire}=await issue(f);assert(wire.state);assert.equal(f.db.attempts.size,1);assert.equal(f.db.inTransaction(),false);
});

test('unauthenticated, altered or expired public state is rejected before database or provider access',async()=>{
 for(const input of [null,[],{},'not-json','x'.repeat(8193),{state:'forged'}]){const f=fixture();await assert.rejects(()=>receive(f,input));assert.deepEqual(f.db.events,[]);assert.deepEqual(f.calls,[])}
 const f=fixture(),{callback}=await issue(f),before=f.db.events.length;f.setNow(start+1800001);await assert.rejects(()=>receive(f,callback),generic);assert.equal(f.db.events.length,before);assert(!methods(f).includes('verify-order'));
});

test('one valid callback binds authoritative proof before future billing and exact duplicates are read-only',async()=>{
 const f=fixture(),{callback}=await issue(f);assert.equal(await receive(f,JSON.stringify(callback)),id);assert.equal(f.db.record().status,'active');assert.equal(f.db.record().paymentId,'payment-one');assert.equal(f.db.record().subscriptionId,'subscription-fictional');assert.equal(f.db.attempts.get(f.db.record().posAttemptId).status,'verified');assert.equal(f.db.ledger.size,1);assert.deepEqual(methods(f),['square-capabilities','mapped-customer','verify-card','capabilities','verify-order','billing']);
 const before=f.db.events.filter(event=>/^(?:INSERT|UPDATE)/.test(event.query)).length;assert.equal(await receive(f,callback),id);assert.equal(f.db.events.filter(event=>/^(?:INSERT|UPDATE)/.test(event.query)).length,before);assert.equal(methods(f).filter(method=>method==='verify-order').length,1);assert.equal(methods(f).filter(method=>method==='billing').length,1);assert.equal(inserts(f,'samson_enrollment_initial_payments').length,1);await assert.rejects(()=>issue(f),generic);
});

test('forged and cancelled public replays cannot downgrade an active enrollment or manufacture a conflict',async()=>{
 const f=fixture(),{callback}=await issue(f);await receive(f,callback);const before=f.db.record(),writes=f.db.events.filter(event=>/^(?:INSERT|UPDATE)/.test(event.query)).length;
 for(const replay of [{...callback,transaction_id:'other-order'},{...callback,status:'error',error_code:'payment_canceled'},{state:callback.state,status:'ok',transaction_id:'../unsafe'}]){assert.equal(await receive(f,replay),id);assert.deepEqual(f.db.record(),before)}
 assert.equal(f.db.events.filter(event=>/^(?:INSERT|UPDATE)/.test(event.query)).length,writes);assert.equal(f.db.record().posConflictAt,undefined);assert.equal(f.db.ledger.get(id).order_id,'order-one');assert.equal(inserts(f,'samson_enrollment_initial_payments').length,1);await assert.rejects(()=>issue(f),generic);assert.equal(methods(f).filter(method=>method==='verify-order').length,1);assert.equal(methods(f).filter(method=>method==='billing').length,1);
});

test('only authoritative owner recovery can prove a competing payment and permanently retain the first financial identity',async()=>{
 const f=fixture(),{callback}=await issue(f);await receive(f,callback);const before=f.db.record();assert.equal(await recover(f,'not-a-real-order'),id);assert.deepEqual(f.db.record(),before,'An unverified owner hint cannot downgrade ACTIVE');
 const verify=f.pos.verifyOrder;f.pos.verifyOrder=async(attempt,orderId)=>{if(orderId!=='other-valid-order')return verify(attempt,orderId);f.calls.push({method:'verify-order',orderId});const first=structuredClone(f.db.ledger.get(id).proof);return {...first,orderId,paymentId:'other-valid-payment',card:{token:'must-not-retain-card-data'},customer:{email:'must-not-retain@example.invalid'},accessToken:'must-not-retain-provider-secret'}};
 assert.equal(await recover(f,'other-valid-order'),id);assert(f.db.record().posConflictAt);assert.equal(f.db.record().status,'setup_review');assert.equal(f.db.record().paymentId,'payment-one');assert.equal(f.db.ledger.get(id).payment_id,'payment-one');assert.equal(f.db.ledger.get(id).order_id,'order-one');assert.equal(inserts(f,'samson_enrollment_initial_payments').length,1);assert.equal(methods(f).filter(method=>method==='billing').length,1);
 const audit=f.db.attempts.get(f.db.record().posAttemptId).competing_proofs;assert.equal(audit.length,1);assert.equal(audit[0].paymentId,'other-valid-payment');assert.equal(audit[0].orderId,'other-valid-order');assert.deepEqual(Object.keys(audit[0]).sort(),['attemptId','enrollmentId','reference','orderId','paymentId','customerId','merchantId','locationId','applicationId','environment','amountCents','currency','paidAt','verifiedAt'].sort());assert(!JSON.stringify(audit).includes('must-not-retain'));assert(!('receiptUrl'in audit[0]));assert(!('entryMethod'in audit[0]));await assert.rejects(()=>recover(f),generic);await assert.rejects(()=>issue(f),generic);
});

test('a wrong public order hint stays review-only until an owner corrects it and prior hints remain bounded history',async()=>{
 const f=fixture(),{callback}=await issue(f);await receive(f,{...callback,transaction_id:'wrong-public-order'});assert.equal(f.db.record().status,'setup_review');assert.equal(f.db.record().posConflictAt,undefined);assert.equal(f.db.ledger.size,0);const attemptId=f.db.record().posAttemptId;assert.equal(f.db.attempts.get(attemptId).callback_order_id,'wrong-public-order');const before=f.db.record();await receive(f,callback);assert.deepEqual(f.db.record(),before);assert.equal(methods(f).filter(method=>method==='verify-order').length,1);
 assert.equal(await recover(f),id);assert.equal(f.db.record().status,'active');assert.deepEqual(f.db.attempts.get(attemptId).callback_order_history,['wrong-public-order']);assert.equal(f.db.attempts.get(attemptId).callback_order_id,'order-one');assert.equal(f.db.ledger.size,1);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);assert.equal(methods(f).filter(method=>method==='billing').length,1);await assert.rejects(()=>issue(f),generic);
 const full=fixture(),issued=await issue(full);await receive(full,{...issued.callback,transaction_id:'last-wrong-order'});full.db.attempts.get(full.db.record().posAttemptId).callback_order_history=Array.from({length:16},(_,index)=>'prior-order-'+index);await assert.rejects(()=>recover(full),generic);assert.equal(full.db.ledger.size,0);assert.equal(full.db.attempts.get(full.db.record().posAttemptId).callback_order_history.length,16);assert.equal(methods(full).filter(method=>method==='verify-order').length,1);
});

test('a failed competing-proof transaction rolls back its audit and review without altering the first payment',async()=>{
 const f=fixture(),{callback}=await issue(f);await receive(f,callback);const before=f.db.record(),ledger=structuredClone(f.db.ledger.get(id));
 f.pos.verifyOrder=async()=>({...structuredClone(ledger.proof),orderId:'second-order',paymentId:'second-payment'});f.db.fail('record');await assert.rejects(()=>recover(f,'second-order'),generic);
 assert.deepEqual(f.db.record(),before);assert.deepEqual(f.db.ledger.get(id),ledger);assert.equal(f.db.attempts.get(before.posAttemptId).competing_proofs,undefined);assert.equal(f.db.attempts.get(before.posAttemptId).status,'verified');assert.equal(f.db.record().status,'active');assert.equal(f.db.record().posConflictAt,undefined);assert.equal(methods(f).filter(method=>method==='billing').length,1);assert.equal(f.db.inTransaction(),false);assert.equal(f.db.events.filter(event=>event.query==='ROLLBACK').length,1);
});

test('cancelled and failed public callbacks consume state into review without trusting an order or charging',async()=>{
 const f=fixture(),{callback}=await issue(f);assert.equal(await receive(f,{state:callback.state,status:'error',error_code:'payment_canceled'}),id);assert.equal(f.db.record().status,'setup_review');const attempt=f.db.attempts.get(f.db.record().posAttemptId);assert(attempt.consumed_at);assert.equal(attempt.callback_order_id,null);assert.equal(f.db.ledger.size,0);assert(!methods(f).includes('verify-order'));assert.match(f.db.record().lastError,/Do not pay again/);await receive(f,callback);assert(!methods(f).includes('verify-order'));await assert.rejects(()=>issue(f),generic);
 assert.equal(await recover(f),id);assert.equal(f.db.record().status,'active');assert.equal(f.db.ledger.size,1);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);
});

test('a lost claim commit is never retried publicly and owner recovery reads the durable consumed state',async()=>{
 const f=fixture(),{callback}=await issue(f);f.db.fail('claim-commit-after');assert.equal(await receive(f,callback),id);assert.equal(f.db.record().status,'setup_review');assert(f.db.attempts.get(f.db.record().posAttemptId).consumed_at);assert(!methods(f).includes('verify-order'));await receive(f,callback);assert(!methods(f).includes('verify-order'));assert.equal(await recover(f),id);assert.equal(f.db.record().status,'active');assert.equal(inserts(f,'samson_enrollment_initial_payments').length,1);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);
});

test('a lost proof commit response reloads committed payment identity before billing instead of saving stale state',async()=>{
 const f=fixture(),{callback}=await issue(f);f.db.fail('proof-commit-after');assert.equal(await receive(f,callback),id);assert.equal(f.db.record().status,'active');assert.equal(f.db.record().paymentId,'payment-one');assert.equal(f.db.record().receiptUrl,'https://squareup.com/receipt/preview/fictional');assert.equal(f.db.record().lastError,undefined);assert.equal(f.calls.find(call=>call.method==='billing').record.paymentId,'payment-one');assert.equal(inserts(f,'samson_enrollment_initial_payments').length,1);await receive(f,callback);assert.equal(methods(f).filter(method=>method==='billing').length,1);assert.equal(f.db.inTransaction(),false);
});

test('duplicate callbacks with a busy owner lock return only an already durable result without verifying or billing again',async()=>{
 const f=fixture(),{callback}=await issue(f);await receive(f,callback);const before=f.db.record();f.db.holdLock(true);assert.equal(await receive(f,callback),id);assert.deepEqual(f.db.record(),before);assert.equal(methods(f).filter(method=>method==='verify-order').length,1);assert.equal(methods(f).filter(method=>method==='billing').length,1);f.db.holdLock(false);
 const consumed=fixture(),issued=await issue(consumed);await receive(consumed,{state:issued.callback.state,status:'error',error_code:'canceled'});consumed.db.holdLock(true);assert.equal(await receive(consumed,issued.callback),id);assert(!methods(consumed).includes('verify-order'));assert(!methods(consumed).includes('billing'));consumed.db.holdLock(false);
 const unused=fixture(),pending=await issue(unused);unused.db.holdLock(true);await assert.rejects(()=>receive(unused,pending.callback),generic);assert.equal(unused.db.record().status,'processing');assert(!methods(unused).includes('verify-order'));assert.equal(unused.db.attempts.get(unused.db.record().posAttemptId).consumed_at,undefined);unused.db.holdLock(false);
});

test('rechecking the known payment after a refund or verification failure retains proof and marks paid review',async()=>{
 const f=fixture(),{callback}=await issue(f);await receive(f,callback);f.pos.verifyOrder=async()=>{f.calls.push({method:'verify-order'});throw Error('Fictional known payment is now refunded or uncertain')};assert.equal(await recover(f),id);assert.equal(f.db.record().status,'setup_review');assert.equal(f.db.record().paymentId,'payment-one');assert.equal(f.db.record().posConflictAt,undefined);assert.match(f.db.record().lastError,/initial payment was received/);assert.equal(f.db.attempts.get(f.db.record().posAttemptId).status,'verified');assert.equal(f.db.ledger.size,1);assert.equal(methods(f).filter(method=>method==='billing').length,1);assert.equal(inserts(f,'samson_enrollment_initial_payments').length,1);await assert.rejects(()=>issue(f),generic);
});

test('interrupted proof persistence retains one-shot issuance and can only reconcile the same attempt',async()=>{
 const f=fixture(),{callback}=await issue(f);f.db.fail('proof-commit-before');assert.equal(await receive(f,callback),id);assert.equal(f.db.record().status,'setup_review');assert.equal(f.db.record().paymentId,undefined);assert.equal(f.db.ledger.size,0);assert(f.db.record().posAttemptId);assert(!methods(f).includes('billing'));await receive(f,callback);assert.equal(methods(f).filter(method=>method==='verify-order').length,1);assert.equal(await recover(f),id);assert.equal(f.db.record().status,'active');assert.equal(f.db.ledger.size,1);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);
});

test('owner recovery accepts an expired callback state but still requires confirmation, exact hash and authoritative proof',async()=>{
 const f=fixture(),{callback}=await issue(f);f.setNow(start+1800001);await assert.rejects(()=>receive(f,callback),generic);for(const patch of [{confirmed:false},{hash:'0'.repeat(64)},{orderId:'../unsafe'}])await assert.rejects(()=>recover(f,'order-one',patch));assert(!methods(f).includes('verify-order'));assert.equal(await recover(f),id);assert.equal(f.db.record().status,'active');assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1);assert.equal(f.db.ledger.size,1);await assert.rejects(()=>issue(f),generic);
});

test('received payment survives disabled readiness or billing failure and never invites a second initial payment',async()=>{
 for(const disable of [true,false]){const f=fixture({hooks:disable?{}:{billing:async()=>{throw Error('Fictional recurring billing failure')}}}),{callback}=await issue(f);if(disable)f.setReady(false);assert.equal(await receive(f,callback),id);assert.equal(f.db.record().status,'setup_review');assert.equal(f.db.record().paymentId,'payment-one');assert.match(f.db.record().lastError,/initial payment was received/);assert.match(f.db.record().lastError,/Do not pay again/);assert.equal(f.db.ledger.size,1);assert.equal(inserts(f,'samson_enrollment_initial_payments').length,1);await assert.rejects(()=>issue(f),generic);assert.equal(inserts(f,'samson_enrollment_pos_attempts').length,1)}
});

function routeFixture({probeError=false}={}){const calls=[],probeCalls=[],route=compile('app/api/checkout/pos-return/route.ts',{'../../../checkout/enrollment-access':{enrollmentLink:reference=>origin+'/storefront/enroll/'+reference+'#access=fictional-private-link'},'../../../checkout/enrollment-pos-service':{receiveEnrollmentPosCallback:async value=>{calls.push(value);return id}},'../../../checkout/reader-probe-service':{receiveReaderProbeCallback:async value=>{probeCalls.push(value);if(probeError)throw Error('Unverified test state');return id}},'../../../checkout/security':{checkoutOrigin:()=>origin,privateHeaders:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}},'../../../checkout/request-origin':load('app/checkout/request-origin.ts')});return {route,calls,probeCalls}}
const routeCallback=JSON.stringify({state:'fictional-enrollment-state',status:'ok',transaction_id:'order-one'});
const request=(url=origin+'/api/checkout/pos-return?data='+encodeURIComponent(routeCallback),options={})=>new Request(url,{headers:{host:new URL(origin).host},...options});

test('the public callback route permits only exact HTTPS host/path and one bounded data parameter',async()=>{
 const f=routeFixture(),result=await f.route.GET(request());assert.equal(result.status,303);assert.equal(result.headers.get('location'),origin+'/storefront/enroll/'+id+'#access=fictional-private-link');assert.equal(result.headers.get('cache-control'),'no-store');assert.equal(result.headers.get('referrer-policy'),'no-referrer');assert.deepEqual(f.calls,[routeCallback]);assert.deepEqual(f.probeCalls,[]);
 const invalid=[request(origin+'/api/checkout/pos-return?data=one&data=two'),request(origin+'/api/checkout/pos-return?data=one&next=bad'),request(origin+'/api/checkout/pos-return?data='),request(origin+'/api/checkout/pos-return?data='+encodeURIComponent('x'.repeat(8193))),request(origin+'/api/checkout/pos-return?data='+encodeURIComponent('x'.repeat(20000))),request('http://onsite.example/api/checkout/pos-return?data=one'),request('https://wrong.example/api/checkout/pos-return?data=one'),request(origin+'/other?data=one'),request(origin+'/api/checkout/pos-return?data=one#fragment'),request(undefined,{headers:{host:'wrong.example'}}),request(undefined,{method:'POST'}),request(undefined,{method:'HEAD'})];
 for(const bad of invalid){const before=f.calls.length,response=await f.route.GET(bad);assert.equal(response.status,403,bad.method+' '+bad.url);assert.equal(f.calls.length,before)}
});

test('explicit HEAD handling never consumes one-shot state or delegates to GET',async()=>{
 const f=routeFixture(),result=await f.route.HEAD();assert.equal(result.status,405);assert.equal(result.headers.get('allow'),'GET');assert.equal(result.headers.get('cache-control'),'no-store');assert.deepEqual(f.calls,[]);
});

test('a probe callback dispatches only to its isolated verifier and returns to an owner-protected result',async()=>{
 const raw=JSON.stringify({state:'reader-probe-v1.'+'a'.repeat(48)+'.1798000000.'+'b'.repeat(43),status:'ok',transaction_id:'probe-order'}),f=routeFixture();
 const response=await f.route.GET(request(origin+'/api/checkout/pos-return?data='+encodeURIComponent(raw)));
 assert.equal(response.status,303);assert.equal(response.headers.get('location'),origin+'/storefront/onsite/reader-test?attempt='+id);assert.deepEqual(f.probeCalls,[raw]);assert.deepEqual(f.calls,[]);assert(!response.headers.get('location').includes('#access='));
 const denied=routeFixture({probeError:true});assert.equal((await denied.route.GET(request(origin+'/api/checkout/pos-return?data='+encodeURIComponent(raw)))).status,403);assert.deepEqual(denied.calls,[]);
 for(const value of [{state:'reader-probe-v2.future'},null,[],{status:'ok'}]){const current=routeFixture();assert.equal((await current.route.GET(request(origin+'/api/checkout/pos-return?data='+encodeURIComponent(JSON.stringify(value))))).status,403);assert.deepEqual(current.calls,[]);assert.deepEqual(current.probeCalls,[])}
});

test('Render bind URLs preserve callback purpose checks and only redirect to the canonical public origin',async()=>{
 const old={RENDER:process.env.RENDER,PORT:process.env.PORT};process.env.RENDER='true';process.env.PORT='10000';
 try{
  for(const data of [routeCallback,JSON.stringify({state:'reader-probe-v1.'+'a'.repeat(48)+'.1798000000.'+'b'.repeat(43),status:'ok',transaction_id:'probe-order'})]){
   const f=routeFixture(),result=await f.route.GET(new Request('https://0.0.0.0:10000/api/checkout/pos-return?data='+encodeURIComponent(data),{headers:{host:new URL(origin).host,'x-forwarded-proto':'https'}}));
   assert.equal(result.status,303);assert(result.headers.get('location').startsWith(origin+'/'));assert(!result.headers.get('location').includes('0.0.0.0'));
  }
  for(const extra of [{host:'evil.invalid','x-forwarded-host':new URL(origin).host,'x-forwarded-proto':'https'},{host:new URL(origin).host,'x-forwarded-proto':'http'},{host:new URL(origin).host,'x-forwarded-proto':'https,http'}]){const f=routeFixture();assert.equal((await f.route.GET(new Request('https://0.0.0.0:10000/api/checkout/pos-return?data='+encodeURIComponent(routeCallback),{headers:extra}))).status,403);assert.deepEqual(f.calls,[]);assert.deepEqual(f.probeCalls,[])}
 }finally{for(const [name,value]of Object.entries(old))if(value===undefined)delete process.env[name];else process.env[name]=value}
});
