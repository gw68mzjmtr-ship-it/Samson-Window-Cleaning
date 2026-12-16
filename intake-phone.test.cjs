const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./scripts/test-module-loader.cjs');
const {intakePhone}=load('app/intake-phone.ts');
const {StorefrontSignupFlow}=load('app/storefront-signup-flow.ts');
const {prepareStorefrontSignup}=load('app/storefront-signup-model.ts');
const {prepareResidentialEstimate}=load('app/residential-estimate/estimate-model.ts');
const {prepareCommercialAssessment}=load('app/commercial-assessment/assessment-model.ts');
const {normalizeSquareDirectoryContact}=load('app/checkout/square-customer-directory.ts');

const base={requestKey:'20e2780c-5cb7-42fb-bba2-e7d35e975253',contactConsent:true,website:''};
const customer={name:'Sample Contact',email:'contact@example.invalid',businessName:'Sample Shop',street:'100 Sample Street',city:'Concord',state:'NC',zip:'28025'};
const draft=phone=>({...base,customer:{...customer,phone},selection:{kind:'storefront',planIndex:0,scheduleIndex:0,quantities:[0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false},photos:[]});
const intake=[
 phone=>prepareStorefrontSignup(draft(phone)).customer.phone,
 phone=>prepareResidentialEstimate({...base,customer:{...customer,phone},scope:'exterior',details:''}).customer.phone,
 phone=>prepareCommercialAssessment({...base,name:customer.name,email:customer.email,phone,organization:customer.businessName,address:customer.street,type:'HOA / community',scope:'HOA clubhouse / common areas'}).phone
];

test('new contacts preserve formatting and resolve to the same Square phone on each intake path',()=>{
 for(const phone of ['7045550100','(704) 555-0100','1.704.555.0100','+1 (704) 555-0100']){
  assert.deepEqual(intakePhone(phone),{review:false});
  for(const prepare of intake){
   const saved=prepare(phone);
   assert.equal(saved,phone);
   assert.equal(normalizeSquareDirectoryContact({...customer,phone:saved}).phone,'+17045550100');
  }
 }
});

test('international leads for manual review retain the full phone and cannot create a US directory identity',()=>{
 for(const phone of ['+44 20 7946 0123','+123456789012345','44207946012']){
  assert.deepEqual(intakePhone(phone),{review:true});
  for(const prepare of intake){
   const saved=prepare(phone);
   assert.equal(saved,phone);
   assert.throws(()=>normalizeSquareDirectoryContact({...customer,phone:saved}),{reason:'invalid_contact'});
  }
 }
});

test('invalid or ambiguous numbers fail before a storefront request is frozen and can be corrected',async()=>{
 for(const phone of ['123','704-555-0100 ext 2','7045550100+','1234567890123456','+47 12345678','+1 704555010','++1 7045550100']){
  const error=intakePhone(phone).error;
  assert.match(error,/phone/i);
  for(const prepare of intake)assert.throws(()=>prepare(phone),{message:error});
  let keys=0;
  const flow=new StorefrontSignupFlow(()=>{keys++;return base.requestKey});
  await assert.rejects(flow.submitDraft(draft(phone),async()=>assert.fail('Unexpected submission')),{message:error});
  assert.equal(keys,0);
  assert.equal(flow.awaitingConfirmation,false);
  await flow.submitDraft(draft('7045550100'),async()=> 'a'.repeat(48));
  assert.equal(keys,1);
 }
});
