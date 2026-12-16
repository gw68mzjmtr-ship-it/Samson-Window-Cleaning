const test=require('node:test'),assert=require('node:assert/strict'),load=require('./scripts/test-module-loader.cjs');
const {normalizeApprovedPlan,approvedPlanVersion}=load('app/checkout/approved-plan-model.ts');
const {squarePlanSummary,squarePlanStatus,drainSquarePlanSync}=load('app/checkout/square-plan-sync.ts');
const {verifiedSignupCustomer}=load('app/checkout/square-customer-sync.ts');
const signupId='a'.repeat(48),id='b'.repeat(48);
function approved(){
 const plan=normalizeApprovedPlan({version:approvedPlanVersion,signupId,planName:'Starter',serviceSummary:'Front glass monthly. One interior cleaning. https://private.invalid/token /storefront/enroll#access=hidden 4111 1111 1111 1111 cnon:secret',initialServiceCents:5900,monthlyServiceCents:4900,nextBillingDate:'2099-02-01'});
 return {id,signupId,plan,planHash:plan.hash,requiresSignupLink:true,status:'approved',delivery:'onsite',customer:{name:'Hidden Name'},receiptUrl:'private-uri',lastError:'private-error',regularCardConsent:{text:'private-text'},photos:['private-photo']};
}
function signed(){const row=approved();return {...row,status:'signed',signed:{signerName:'private-signature',electronicConsent:true,automaticBillingConsent:true,planHash:row.planHash}}}
test('authorized directory update uses exact tax-inclusive prices and a minimal allowlist',()=>{
 const row=approved(),summary=squarePlanSummary(row);
 assert.match(summary,/Awaiting customer signature/);
 for(const phrase of ['Starter','Front glass monthly','One interior cleaning','$63.28','$4.28','$52.55','$3.55','2099-02-01','In-person'])assert(summary.includes(phrase));
 assert(!/4111|cnon:|secret|access=|https:|private-|Hidden Name|token|hidden|Samson Professional Window Cleaning/i.test(summary));
 assert.throws(()=>squarePlanSummary({...row,plan:{...row.plan,monthlyTotalCents:1}}));
 assert.throws(()=>squarePlanSummary({...row,status:'superseded'}));
});
test('signing alone never reports payment, and the active milestone requires verified setup',()=>{
 assert.match(squarePlanSummary(signed()),/not been confirmed/);
 assert.match(squarePlanSummary({...signed(),status:'processing'}),/in progress/);
 assert.match(squarePlanSummary({...signed(),status:'setup_review'}),/Check payment/);
 assert.throws(()=>squarePlanSummary({...approved(),status:'signed'}));
 const active={...signed(),status:'active',paymentId:'private-payment',cardId:'private-card',subscriptionId:'private-subscription',lastProviderCheck:'2026-12-15T20:00:00Z'};
 for(const key of ['lastProviderCheck','subscriptionId','paymentId','signed'])assert.throws(()=>squarePlanSummary({...active,[key]:undefined}));
 const text=squarePlanSummary(active);assert.match(text,/Initial payment verified/);
 assert(!/private-|hidden|signature|cnon|4111|access=/.test(text));
});
test('new enrollment without a signup link fails closed while legacy fallback remains available',async()=>{
 const empty=async()=>[];
 await assert.rejects(verifiedSignupCustomer(approved(),empty,'f'.repeat(64)),/owner review/);
 assert.equal(await verifiedSignupCustomer({...approved(),requiresSignupLink:undefined},empty,'f'.repeat(64)),null);
});
test('owner review distinguishes initial contact from a queued, synced, paused or failed plan update',async()=>{
 const previous=process.env.SAMSON_SQUARE_CUSTOMER_SYNC;
 try{
  delete process.env.SAMSON_SQUARE_CUSTOMER_SYNC;
  assert.equal(await squarePlanStatus(signed()),'paused');
  assert.equal((await drainSquarePlanSync()).configured,false);
  process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1';
  const lookup=patch=>async()=>[{enrollment_id:id,stage:'signed',status:'synced',...patch}];
  assert.equal(await squarePlanStatus(signed(),lookup({})),'synced');
  assert.equal(await squarePlanStatus(signed(),lookup({enrollment_id:'c'.repeat(48)})),'queued');
  assert.equal(await squarePlanStatus(signed(),lookup({stage:'approved'})),'queued');
  assert.equal(await squarePlanStatus(signed(),lookup({status:'review_required'})),'review_required');
  assert.equal(await squarePlanStatus(signed(),async()=>{throw Error()}),'unavailable');
  assert.equal(await squarePlanStatus({...signed(),requiresSignupLink:undefined}),undefined);
 }finally{if(previous===undefined)delete process.env.SAMSON_SQUARE_CUSTOMER_SYNC;else process.env.SAMSON_SQUARE_CUSTOMER_SYNC=previous}
});
