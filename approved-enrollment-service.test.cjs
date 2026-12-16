const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./scripts/test-module-loader.cjs');
const store=load('app/checkout/enrollment-store.ts'),runtime=load('app/zoho-trial/runtime-store.ts'),squareModule=load('app/checkout/enrollment-square.ts'),liveConfig=load('app/checkout/square.ts');
const {normalizeApprovedPlan,approvedPlanVersion}=load('app/checkout/approved-plan-model.ts');
const access=load('app/checkout/enrollment-access.ts');
const service=load('app/checkout/enrollment-service.ts');
const customerSync=load('app/checkout/square-customer-sync.ts');
const id='d'.repeat(48),signupId='e'.repeat(48),sourceToken='cnon:fictional-one-time-test-token',now=Date.parse('2026-12-11T20:00:00Z');
const plan=normalizeApprovedPlan({version:approvedPlanVersion,signupId,planName:'Starter monthly exterior',serviceSummary:'Exterior storefront glass only, agreed scope.',initialServiceCents:3900,initialTaxCents:283,monthlyServiceCents:3900,monthlyTaxCents:283,nextBillingDate:'2099-01-01'});
const savedEnv={ready:process.env.SAMSON_APPROVED_PLAN_CHECKOUT,key:process.env.SAMSON_CHECKOUT_ACCESS_KEY,origin:process.env.SAMSON_CHECKOUT_ORIGIN};
const original={read:store.readEnrollment,save:store.saveEnrollment,lock:store.withSignupLock,db:runtime.sharedDatabase,square:squareModule.liveEnrollmentSquare,config:liveConfig.liveSquareConfig,mapping:customerSync.verifiedSignupCustomer};
test.after(()=>{
 store.readEnrollment=original.read;store.saveEnrollment=original.save;store.withSignupLock=original.lock;runtime.sharedDatabase=original.db;squareModule.liveEnrollmentSquare=original.square;liveConfig.liveSquareConfig=original.config;
 customerSync.verifiedSignupCustomer=original.mapping;
 for(const [key,value] of [['SAMSON_APPROVED_PLAN_CHECKOUT',savedEnv.ready],['SAMSON_CHECKOUT_ACCESS_KEY',savedEnv.key],['SAMSON_CHECKOUT_ORIGIN',savedEnv.origin]]){if(value===undefined)delete process.env[key];else process.env[key]=value}
});
function base(status='signed'){
 return {id,signupId,planHash:plan.hash,plan:structuredClone(plan),customer:{name:'Example Owner',businessName:'Example Shop',email:'customer@example.invalid',phone:'704-555-0100',street:'100 Fictional Street',city:'Charlotte',state:'North Carolina',zip:'28202'},status,createdAt:'2026-12-11T20:00:00Z',approvedAt:'2026-12-11T20:00:00Z',paymentReference:squareModule.enrollmentPaymentReference(id),...(status==='approved'?{}:{signed:{signerName:'Example Owner',acceptedAt:'2026-12-11T20:01:00Z',planHash:plan.hash,electronicConsent:true,automaticBillingConsent:true}})};
}
function fixture(record=base(),hooks={}){
 let saved=structuredClone(record),lockTail=Promise.resolve();const snapshots=[],calls=[],ledger=new Map();
 const sql=async(strings,...values)=>{
  const query=strings.join('?');calls.push({method:'database-read',query,values});
  if(query.includes("record->>'paymentReference'"))return hooks.referenceRows??[{id}];
  if(query.includes("status IN ('processing','setup_review')"))return ['processing','setup_review'].includes(saved.status)&&saved.paymentId?[{id}]:[];
  if(query.startsWith('SELECT environment,merchant_id,payment_id,order_id,proof FROM samson_enrollment_initial_payments'))return ledger.has(values[0])?[structuredClone(ledger.get(values[0]))]:[];
  if(query.startsWith('INSERT INTO samson_enrollment_initial_payments')){const [enrollmentId,environment,merchant_id,payment_id,order_id,proof]=values;assert(!ledger.has(enrollmentId));ledger.set(enrollmentId,{environment,merchant_id,payment_id,order_id,proof});return []}
  throw Error('Unexpected mock database read');
 };
 sql.json=value=>structuredClone(value);
 store.readEnrollment=async expected=>{assert.equal(expected,id);return structuredClone(saved)};
 store.saveEnrollment=async value=>{saved=structuredClone(value);snapshots.push(structuredClone(value))};
 store.withSignupLock=async(expected,action)=>{assert.equal(expected,signupId);const current=lockTail.then(()=>action(sql));lockTail=current.catch(()=>{});return current};
 runtime.sharedDatabase=()=>sql;
 customerSync.verifiedSignupCustomer=async record=>{calls.push({method:'customer-mapping',customerId:record.customerId});if(hooks.mapping)return hooks.mapping(record);return null};
 const provider={
  config:{locationId:'location-test',merchantId:'merchant-test'},
  confirmCapabilities:async()=>{calls.push({method:'capabilities'});if(hooks.capabilities)await hooks.capabilities()},
  confirmLocation:async()=>{calls.push({method:'location'});if(hooks.location)await hooks.location()},
  createCustomer:async(enrollmentId,customer)=>{calls.push({method:'customer',enrollmentId,customer});return 'customer-private'},
  authorizeSignupCustomer:async(enrollmentId,customerId,customer)=>{calls.push({method:'authorize-mapping',enrollmentId,customerId,customer});if(hooks.authorizeMapping)await hooks.authorizeMapping()},
  createInitialPayment:async(enrollmentId,token,customerId,amount)=>{calls.push({method:'initial',enrollmentId,customerId,amount});assert.equal(token,sourceToken);if(hooks.initial)return hooks.initial();return {id:'payment-private',receipt_url:'https://squareup.com/receipt/preview/payment-private'}},
  verifyPayment:async(enrollmentId,paymentId,customerId,amount)=>{calls.push({method:'verify-payment',enrollmentId,paymentId,customerId,amount});if(hooks.verifyPayment)return hooks.verifyPayment({paymentId});return {id:paymentId,order_id:'order-'+paymentId,receipt_url:'https://squareup.com/receipt/preview/'+paymentId}},
  createCard:async(enrollmentId,paymentId,customerId,name,amount)=>{calls.push({method:'card',enrollmentId,paymentId,customerId,name,amount});if(hooks.card)return hooks.card();return 'ccof:card-private'},
  createPlan:async enrollmentId=>{calls.push({method:'plan',enrollmentId});return 'catalog-plan-private'},
  createMonthlyVariation:async(amount,planId)=>{calls.push({method:'variation',amount,planId});return 'catalog-variation-private'},
  createSubscription:async(enrollmentId,expected)=>{calls.push({method:'subscription',enrollmentId,expected});if(hooks.subscription)return hooks.subscription();return {id:'subscription-private',status:'PENDING'}},
  recoverSubscription:async expected=>{calls.push({method:'recover-subscription',expected});if(hooks.recoverSubscription)return hooks.recoverSubscription();return {id:'subscription-private',status:'PENDING'}},
  verifySubscription:async(subscriptionId,expected)=>{calls.push({method:'verify-subscription',subscriptionId,expected});return {id:subscriptionId,status:'PENDING'}},
 };
 squareModule.liveEnrollmentSquare=()=>provider;
 liveConfig.liveSquareConfig=()=>({applicationId:'sq0idp-public-test-app',locationId:'location-test',accessToken:'private-config-marker',merchantId:'merchant-private'});
 process.env.SAMSON_APPROVED_PLAN_CHECKOUT='1';process.env.SAMSON_CHECKOUT_ACCESS_KEY='test-only-capability-key-'.repeat(3);process.env.SAMSON_CHECKOUT_ORIGIN='https://www.samsonwindowcleaning.com';
 return {provider,calls,snapshots,record:()=>structuredClone(saved),set:value=>saved=structuredClone(value)};
}
const methods=f=>f.calls.map(call=>call.method).filter(name=>!['database-read','customer-mapping'].includes(name));
const input=()=>({hash:plan.hash,sourceId:sourceToken});

test('payment stays closed without a current signature, exact hash, both consents and activation flag',async()=>{
 for(const patch of [{status:'approved',signed:undefined},{signed:{...base().signed,planHash:'0'.repeat(64)}},{signed:{...base().signed,electronicConsent:false}},{signed:{...base().signed,automaticBillingConsent:false}}]){
  const f=fixture({...base(),...patch});await service.payEnrollment(id,input(),f.provider).catch(()=>{});assert.deepEqual(methods(f),[]);assert.equal(f.snapshots.length,0);
 }
 let f=fixture();await assert.rejects(()=>service.payEnrollment(id,{...input(),hash:'0'.repeat(64)},f.provider),/plan changed/);assert.deepEqual(methods(f),[]);
 f=fixture();delete process.env.SAMSON_APPROVED_PLAN_CHECKOUT;await assert.rejects(()=>service.payEnrollment(id,input(),f.provider),/setup is being finalized/);assert.deepEqual(methods(f),[]);
});

test('signing binds the saved approved plan hash and cannot silently change a signer or accept old terms',async()=>{
 const f=fixture(base('approved'));
 for(const patch of [{hash:'0'.repeat(64)},{electronicConsent:false},{automaticBillingConsent:false},{signerName:'Bad\nName'}]){await assert.rejects(()=>service.signEnrollment(id,{hash:plan.hash,electronicConsent:true,automaticBillingConsent:true,signerName:'Example Owner',...patch}),/Complete the agreement/);assert.equal(f.snapshots.length,0)}
 const signed=await service.signEnrollment(id,{hash:plan.hash,electronicConsent:true,automaticBillingConsent:true,signerName:' Example Owner '});assert.equal(signed.status,'signed');assert.equal(f.record().signed.planHash,plan.hash);assert.equal(f.record().signed.signerName,'Example Owner');assert.equal(f.snapshots.length,1);
 await service.signEnrollment(id,{hash:plan.hash,electronicConsent:true,automaticBillingConsent:true,signerName:'Example Owner'});assert.equal(f.snapshots.length,1);
 await assert.rejects(()=>service.signEnrollment(id,{hash:plan.hash,electronicConsent:true,automaticBillingConsent:true,signerName:'Other Owner'}),/already signed/);assert.equal(f.snapshots.length,1);assert.deepEqual(methods(f),[]);
});

test('the exact initial charge precedes card saving and future subscription setup, and no source token is persisted',async()=>{
 const f=fixture(),result=await service.payEnrollment(id,input(),f.provider);
 assert.deepEqual(methods(f),['capabilities','customer','initial','verify-payment','card','plan','variation','subscription','verify-subscription']);
 const charge=f.calls.find(c=>c.method==='initial'),subscription=f.calls.find(c=>c.method==='subscription');assert.equal(charge.amount,4183);assert.equal(charge.customerId,'customer-private');assert.equal(subscription.expected.monthlyCents,4183);assert.equal(subscription.expected.startDate,'2099-01-01');
 assert.equal(f.record().status,'active');assert.equal(f.record().subscriptionStatus,'PENDING');assert.equal(result.receiptUrl,'https://squareup.com/receipt/preview/payment-private');assert(!JSON.stringify(f.snapshots).includes(sourceToken));assert(!JSON.stringify(result).includes(sourceToken));
 assert(f.snapshots.some(record=>record.paymentAttemptedAt&&!record.paymentId));assert(f.snapshots.some(record=>record.paymentId==='payment-private'&&!record.cardId));
});

test('lost initial-payment responses cannot trigger another charge or store the one-time card token',async()=>{
 const f=fixture(base(),{initial:async()=>{throw Error('possible-payment-provider-secret')}});
 const result=await service.payEnrollment(id,input(),f.provider);assert.equal(result.status,'setup_review');assert.match(result.notice,/before making another payment/);assert.equal(f.record().paymentId,undefined);assert(f.record().paymentAttemptedAt);
 await service.payEnrollment(id,input(),f.provider);await service.resumeEnrollmentSetups();assert.equal(f.calls.filter(c=>c.method==='initial').length,1);assert(!methods(f).includes('card'));assert(!JSON.stringify(f.snapshots).includes(sourceToken));assert(!JSON.stringify(result).includes('possible-payment-provider-secret'));
});

test('a synced migrated signup customer is reused through signing, payment and recovery without a second customer',async()=>{
 const f=fixture(base(),{mapping:async()=> 'migrated-customer'});
 const result=await service.payEnrollment(id,input(),f.provider);
 assert.equal(result.status,'active');assert.equal(f.record().customerId,'migrated-customer');assert.equal(f.record().customerSource,'signup');
 assert.equal(methods(f).filter(m=>m==='customer').length,0);
 assert(methods(f).includes('authorize-mapping'));
 for(const call of f.calls.filter(c=>['initial','verify-payment','card'].includes(c.method)))assert.equal(call.customerId,'migrated-customer');
 assert.equal(f.calls.find(c=>c.method==='subscription').expected.customerId,'migrated-customer');
 const recovering=fixture({...base(),customerId:'migrated-customer',customerSource:'signup',status:'setup_review',paymentAttemptedAt:new Date(now).toISOString(),paymentId:'payment-private'},{mapping:async()=> 'migrated-customer'});
 await service.resumeEnrollmentSetups();assert.equal(recovering.record().status,'active');assert(!methods(recovering).includes('customer'));assert(!methods(recovering).includes('initial'));assert(methods(recovering).includes('authorize-mapping'));
});

test('an ambiguous or changed directory binding blocks payment instead of creating a fallback customer',async()=>{
 for(const hooks of [{mapping:async()=>{throw Error('Needs owner review')}},{mapping:async()=> 'migrated-customer',authorizeMapping:async()=>{throw Error('Remote identity changed')}}]){
  const f=fixture(base(),hooks);await assert.rejects(()=>service.payEnrollment(id,input(),f.provider),/setup could not start/);
  assert(!methods(f).includes('customer'));assert(!methods(f).includes('initial'));assert(!f.record().paymentAttemptedAt);
 }
 const f=fixture({...base(),customerId:'prior-customer',customerSource:'signup'}, {mapping:async()=> 'other-customer'});
 await assert.rejects(()=>service.payEnrollment(id,input(),f.provider),/setup could not start/);assert(!methods(f).includes('initial'));assert.equal(f.record().customerId,'prior-customer');
});

test('a received initial payment plus card error recovers without charging again',async()=>{
 let attempts=0;const f=fixture(base(),{card:async()=>{if(++attempts===1)throw Error('temporary-card-provider-detail');return 'ccof:card-private'}});
 const result=await service.payEnrollment(id,input(),f.provider);assert.equal(result.status,'setup_review');assert.match(result.notice,/initial payment was received/);assert.equal(f.record().paymentId,'payment-private');assert.equal(f.record().cardId,undefined);
 await service.payEnrollment(id,input(),f.provider);assert.equal(f.calls.filter(c=>c.method==='initial').length,1);
 await service.resumeEnrollmentSetups();assert.equal(f.record().status,'active');assert.equal(f.calls.filter(c=>c.method==='initial').length,1);assert.equal(f.calls.filter(c=>c.method==='card').length,2);assert.equal(f.calls.filter(c=>c.method==='subscription').length,1);assert(!JSON.stringify(f.snapshots).includes(sourceToken));
});

test('missing payment permissions stop the flow before customer creation, payment intent or charge',async()=>{
 const f=fixture(base(),{capabilities:async()=>{throw Error('Square configuration needs review')}});await assert.rejects(()=>service.payEnrollment(id,input(),f.provider),/configuration needs review/);assert.deepEqual(methods(f),['capabilities']);assert.equal(f.snapshots.length,0);assert.equal(f.record().paymentAttemptedAt,undefined);
});

test('a lost subscription response is recovered by search only and never enrolls the customer twice',async()=>{
 const f=fixture(base(),{subscription:async()=>{throw Error('Subscription response lost after possible creation')}});
 const result=await service.payEnrollment(id,input(),f.provider);assert.equal(result.status,'setup_review');assert.equal(f.record().paymentId,'payment-private');assert(f.record().subscriptionAttemptedAt);assert.equal(f.record().subscriptionId,undefined);
 await service.resumeEnrollmentSetups();assert.equal(f.record().status,'active');assert.equal(f.calls.filter(c=>c.method==='initial').length,1);assert.equal(f.calls.filter(c=>c.method==='subscription').length,1);assert.equal(f.calls.filter(c=>c.method==='recover-subscription').length,1);assert.equal(f.record().subscriptionId,'subscription-private');assert(!JSON.stringify(f.snapshots).includes(sourceToken));
});

test('an older ambiguous enrollment never issues another create even when search cannot confirm a subscription',async()=>{
 const record={...base(),status:'setup_review',customerId:'customer-private',paymentAttemptedAt:'2026-12-11T20:05:00Z',paymentId:'payment-private',cardId:'ccof:card-private',planId:'catalog-plan-private',variationId:'catalog-variation-private',subscriptionAttemptedAt:'2000-01-01T00:00:00Z'};
 const f=fixture(record,{recoverSubscription:async()=>{throw Error('No unique existing subscription could be verified')}});
 await service.resumeEnrollmentSetups();await service.resumeEnrollmentSetups();assert.equal(f.record().status,'setup_review');assert.equal(f.record().subscriptionId,undefined);assert.equal(f.calls.filter(c=>c.method==='recover-subscription').length,2);assert.equal(f.calls.filter(c=>c.method==='subscription').length,0);assert.equal(f.calls.filter(c=>c.method==='initial').length,0);assert.equal(f.calls.filter(c=>c.method==='card').length,0);
});

test('active, superseded and attempted agreements cannot start a new provider charge',async()=>{
 for(const patch of [{status:'active',paymentId:'payment-private',cardId:'ccof:card-private',subscriptionId:'subscription-private'},{status:'superseded'},{status:'signed',paymentAttemptedAt:'2026-12-11T20:05:00Z'}]){const f=fixture({...base(),...patch});await service.payEnrollment(id,input(),f.provider);assert.deepEqual(methods(f),[]);assert.equal(f.snapshots.length,0)}
});

test('a webhook recovers an unknown payment once, while a conflicting payment ID cannot replace it',async()=>{
 const f=fixture({...base(),status:'setup_review',customerId:'customer-private',paymentAttemptedAt:'2026-12-11T20:05:00Z'});
 assert.equal(await service.recoverEnrollmentPayment({id:'payment-private',reference_id:f.record().paymentReference}),true);assert.equal(f.record().paymentId,'payment-private');assert.equal(f.record().status,'processing');assert(!methods(f).includes('initial'));
 await service.resumeEnrollmentSetups();assert.equal(f.record().status,'active');const prior=f.record(),saved=f.snapshots.length;
 await assert.rejects(()=>service.recoverEnrollmentPayment({id:'different-payment',reference_id:prior.paymentReference}),/Conflicting payment reference/);assert.equal(f.record().paymentId,'payment-private');assert.equal(f.snapshots.length,saved);
 assert.equal(await service.recoverEnrollmentPayment({id:'outside-payment',reference_id:'OTHER-reference'}),false);
});

test('a webhook cannot bypass signed terms or missing payment intent',async()=>{
 for(const patch of [{signed:{...base().signed,planHash:'0'.repeat(64)}},{signed:undefined},{paymentAttemptedAt:undefined},{status:'superseded'}]){
  const f=fixture({...base(),status:'setup_review',customerId:'customer-private',paymentAttemptedAt:'2026-12-11T20:05:00Z',...patch});await assert.rejects(()=>service.recoverEnrollmentPayment({id:'payment-private',reference_id:f.record().paymentReference}));assert.equal(f.snapshots.length,0);assert(!methods(f).includes('initial'));
 }
 const f=fixture(base(),{referenceRows:[{id},{id:'f'.repeat(48)}]});await assert.rejects(()=>service.recoverEnrollmentPayment({id:'payment-private',reference_id:f.record().paymentReference}),/reference needs review/);assert.deepEqual(methods(f),[]);
});

test('public enrollment output excludes provider card/customer/subscription IDs, capabilities and server credentials',()=>{
 const record={...base(),customerId:'customer-private',paymentId:'payment-private',cardId:'ccof:card-private',planId:'catalog-plan-private',variationId:'catalog-variation-private',subscriptionId:'subscription-private',paymentAttemptedAt:'2026-12-11T20:05:00Z',subscriptionAttemptedAt:'2026-12-11T20:06:00Z',lastError:'Owner review requested'};
 fixture(record);const result=service.publicEnrollment(record),json=JSON.stringify(result);for(const value of ['customer-private','payment-private','ccof:card-private','catalog-plan-private','catalog-variation-private','subscription-private','private-config-marker',process.env.SAMSON_CHECKOUT_ACCESS_KEY,record.paymentReference])assert(!json.includes(value));
 assert.equal(result.square.applicationId,'sq0idp-public-test-app');assert.equal(result.square.locationId,'location-test');assert.equal(result.billingContact.email,record.customer.email);assert.equal(result.plan.hash,plan.hash);
 const active=service.publicEnrollment({...record,status:'active'});assert(!('square'in active));assert(!('billingContact'in active));
});

test('a signed historical v2 enrollment reads and displays its pinned original terms without rewriting or provider operations',async()=>{
 // Captured before v3, independent of the current terms generator. Field order
 // and the expected digest are fixed historical evidence, not rebuilt via v3.
 const fields={version:'storefront-approved-plan-2026-12-12-v2',signupId:'a'.repeat(48),planName:'Small storefront',serviceSummary:'Exterior storefront glass monthly and selected interior panes on the first cleaning.',initialServiceCents:15000,initialTaxCents:1088,monthlyServiceCents:4900,monthlyTaxCents:355,taxRateBasisPoints:725,nextBillingDate:'2027-01-01',currency:'USD',ownerEmail:'zach@samsonwindowcleaning.com',timeZone:'America/New_York',billingDay:1,initialTotalCents:16088,monthlyTotalCents:5255};
 const agreementText='Samson Professional Window Cleaning\nPlan: Small storefront\nAgreed services: Exterior storefront glass monthly and selected interior panes on the first cleaning.\n\nInitial amount due now: $160.88 ($150.00 service + $10.88 tax).\nRecurring monthly amount: $52.55 ($49.00 service + $3.55 tax).\nSales tax is 7.25% of the approved initial and recurring service amounts.\nThe first recurring billing date is January 1, 2027. Recurring billing takes place on the 1st of each month in America/New_York.\n\nI authorize Samson Professional Window Cleaning to process the initial amount due now and to securely store my card with Square for the recurring monthly amount shown above. This authorization applies only to the agreed services and amounts. Changes require my approval.\nI will receive a receipt for each charge.\n\nTo cancel the next monthly service period, email zach@samsonwindowcleaning.com at least 7 calendar days before the next monthly billing date, which is the 1st of the month.\nI may withdraw automatic-payment authorization by emailing the same address. Withdrawal of payment authorization will stop future automatic charges; any remaining service obligation must be handled separately under the agreed terms.';
 const historical={...fields,agreementText,summary:JSON.stringify({...fields,agreementText}),hash:'39f3d4c872561312b6168c801833f088e90230bb71f3bec111c47c1d304d4cd1'};
 assert.equal(require('node:crypto').createHash('sha256').update(historical.summary).digest('hex'),historical.hash);
 const signature={signerName:'Example Owner',acceptedAt:'2026-12-12T14:03:00Z',planHash:historical.hash,electronicConsent:true,automaticBillingConsent:true};
 const record={...base(),signupId:fields.signupId,planHash:historical.hash,plan:historical,createdAt:'2026-12-12T14:00:00Z',approvedAt:'2026-12-12T14:00:00Z',signed:signature},f=fixture(record),reads=[];
 const readonlySql=async(strings,...values)=>{reads.push(strings.join('?'));assert.equal(reads.at(-1),'SELECT record,plan_hash FROM samson_plan_enrollments WHERE id=?');assert.deepEqual(values,[id]);return [{record:structuredClone(record),plan_hash:historical.hash}]};
 const restored=await original.read(id,readonlySql);service.assertSignedEnrollment(restored);const displayed=service.publicEnrollment(restored);
 assert.equal(reads.length,1);assert.equal(displayed.status,'signed');assert.equal(displayed.plan.version,'storefront-approved-plan-2026-12-12-v2');assert.equal(displayed.plan.hash,historical.hash);assert.deepEqual(Buffer.from(displayed.plan.agreementText),Buffer.from(agreementText));assert.equal(displayed.plan.summary,historical.summary);assert.deepEqual(displayed.signed,signature);assert.deepEqual(restored,record);assert.deepEqual(f.record(),record);assert.equal(f.snapshots.length,0);assert.deepEqual(methods(f),[]);
 assert.throws(()=>normalizeApprovedPlan(historical,Date.parse('2026-12-12T14:00:00Z')),/current approved plan version/);
});

test('review and enrollment capabilities are purpose-bound, ID-bound, time-limited and kept out of query strings',()=>{
 fixture();const review=new URL(access.reviewLink(signupId,now)),enrollment=new URL(access.enrollmentLink(id,now)),reviewHash=new URLSearchParams(review.hash.slice(1)),enrollmentHash=new URLSearchParams(enrollment.hash.slice(1)),reviewToken=reviewHash.get('access'),enrollmentToken=enrollmentHash.get('access');
 assert.equal(review.origin,'https://www.samsonwindowcleaning.com');assert.equal(review.search,'');assert.equal(enrollment.searchParams.get('id'),id);assert(!enrollment.searchParams.has('access'));assert.equal(reviewHash.get('id'),signupId);
 assert(access.validPlanAccess('review',signupId,reviewToken,now));assert(access.validPlanAccess('enrollment',id,enrollmentToken,now));assert(!access.validPlanAccess('enrollment',signupId,reviewToken,now));assert(!access.validPlanAccess('review',id,enrollmentToken,now));assert(!access.validPlanAccess('review',id,reviewToken,now));assert(!access.validPlanAccess('enrollment',id,reviewToken,now));
 assert(!access.validPlanAccess('review',signupId,reviewToken,now+7*86400000+1));assert(!access.validPlanAccess('review',signupId,reviewToken.slice(0,-1)+(reviewToken.endsWith('a')?'b':'a'),now));assert(!access.validPlanAccess('review',signupId,'bad-token',now));
 const futureToken=new URLSearchParams(new URL(access.reviewLink(signupId,now+2*86400000)).hash.slice(1)).get('access');assert(!access.validPlanAccess('review',signupId,futureToken,now));assert(!JSON.stringify({reviewToken,enrollmentToken}).includes(process.env.SAMSON_CHECKOUT_ACCESS_KEY));
});
