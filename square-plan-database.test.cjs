// Only connect to an isolated local test server, never a hosted database.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {randomUUID,randomBytes}=require('node:crypto'),postgres=require('postgres'),load=require('./scripts/test-module-loader.cjs');
const {drainSquarePlanSync,squarePlanStatus}=load('app/checkout/square-plan-sync.ts');
const {drainSquareCustomerSync}=load('app/checkout/square-customer-sync.ts');
const {SquareCustomerDirectory}=load('app/checkout/square-customer-directory.ts');
const {readEnrollment,saveEnrollment,approvePlan}=load('app/checkout/enrollment-store.ts');
const {createStorefrontSignup}=load('app/checkout/storefront-signups.ts');
const {approvedPlanVersion}=load('app/checkout/approved-plan-model.ts');
const runtime=load('app/zoho-trial/runtime-store.ts');
const path='.local-secrets/booking-db-test.env';
test('local PostgreSQL: signup, amended approval, lost response, restart, confirmation and conflict', {skip:!fs.existsSync(path)},async()=>{
 const password=fs.readFileSync(path,'utf8').match(/^POSTGRES_PASSWORD=(.+)$/m)[1];
 const schema='samson_plan_test_'+randomBytes(8).toString('hex');
 const sql=postgres({user:'samson_test',port:55432,host:'127.0.0.1',database:'samson_checkout_test',password,connection:{search_path:schema},onnotice:()=>{},connect_timeout:4});
 const previous=runtime.sharedDatabase,env={...process.env};
 let created=false;
 try{
  assert.equal((await sql`SELECT current_database() AS name`)[0].name,'samson_checkout_test');
  await sql`CREATE SCHEMA ${sql(schema)}`;created=true;
  for(const file of ['006-storefront-signups','007-residential-estimates','013-commercial-assessments','010-approved-plan-enrollments','011-agreement-emails','014-square-customer-sync','015-square-estimate-sync','018-square-plan-sync','018-square-plan-sync']){
   await sql.unsafe(fs.readFileSync('database/'+file+'.sql','utf8'));
  }
  runtime.sharedDatabase=()=>sql;
  process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1';
  process.env.SAMSON_CHECKOUT_ACCESS_KEY=randomBytes(48).toString('hex');
  process.env.SAMSON_CHECKOUT_ORIGIN='https://example.invalid';
  const customer={businessName:'Test business',name:'Test Owner',email:'shop@example.invalid',phone:'704-555-0123',street:'1 Fictional Way',city:'Concord',state:'NC',zip:'28025'};
  const input={requestKey:randomUUID(),contactConsent:true,customer,selection:{kind:'storefront',planIndex:1,scheduleIndex:0,quantities:[0,1,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false}};
  let profile,creates=0,writes=0,loseResponse=false;
  const directory=new SquareCustomerDirectory({sandbox:true,applicationId:'test',accessToken:'fictional',merchantId:'test-merchant',locationId:'test-location'},async(url,options)=>{
   const endpoint=new URL(url).pathname,body=options.body?JSON.parse(options.body):null;
   let value;
   if(endpoint==='/v2/locations/test-location')value={location:{id:'test-location',merchant_id:'test-merchant',country:'US',currency:'USD',status:'ACTIVE'}};
   else if(endpoint==='/v2/customers/search')value={customers:[]};
   else if(endpoint==='/v2/customers'&&options.method==='POST'){
    creates++;profile={...body,id:'test-profile',version:1,note:'Original staff note'};value={customer:profile};
   }else if(endpoint==='/v2/customers/test-profile'){
    if(options.method==='PUT'){
     assert.equal(body.version,profile.version);writes++;profile={...profile,note:body.note,version:profile.version+1};
     if(loseResponse){loseResponse=false;throw Error('Fictional network interruption')}
    }
    value={customer:profile};
   }else assert.fail('Only location and customer requests are permitted');
   return {ok:true,json:async()=>structuredClone(value)};
  });
  delete process.env.SAMSON_SQUARE_CUSTOMER_SYNC;
  const signup=await createStorefrontSignup(input);
  assert.equal((await sql`SELECT status FROM samson_square_customer_sync`)[0].status,'queued');
  assert.equal((await drainSquareCustomerSync({sql,directory})).configured,false);
  assert.equal(creates,0);
  process.env.SAMSON_SQUARE_CUSTOMER_SYNC='1';
  assert.equal((await createStorefrontSignup(input)).id,signup.id);
  const plan={version:approvedPlanVersion,signupId:signup.id,planName:'Starter',serviceSummary:'Front panes monthly',initialServiceCents:5900,monthlyServiceCents:4900,nextBillingDate:'2099-02-01'};
  const approve=details=>approvePlan(details,{delivery:'onsite'});
  const run=()=>drainSquarePlanSync({sql,directory});
  await approve(plan);
  assert.equal((await run()).checked,0);
  await drainSquareCustomerSync({sql,directory});
  assert.equal(creates,1);assert.equal(writes,1);
  assert.equal((await run()).checked,1);assert.match(profile.note,/Awaiting customer signature/);
  assert.equal((await run()).checked,0);
  const revised=await approve({...plan,planName:'Updated plan',monthlyServiceCents:6500});
  await run();assert.match(profile.note,/Updated plan/);assert.match(profile.note,/\$69\.71/);
  const record=await readEnrollment(revised.id,sql);
  assert.equal(record.requiresSignupLink,true);
  record.status='signed';record.signed={planHash:record.planHash,signerName:'Private signer',automaticBillingConsent:true,electronicConsent:true,acceptedAt:new Date().toISOString()};
  await saveEnrollment(record,sql);loseResponse=true;await run();
  assert.equal(await squarePlanStatus(record,sql),'queued');
  const count=writes;assert.equal((await run()).checked,0);
  await sql`UPDATE samson_square_plan_sync SET next_at=now()`;await run();
  assert.equal(writes,count);assert.equal(await squarePlanStatus(record,sql),'synced');
  Object.assign(record,{status:'active',customerId:'test-profile',customerSource:'signup',paymentId:'private-payment',subscriptionId:'private-billing',lastProviderCheck:new Date().toISOString()});
  await saveEnrollment(record,sql);await run();
  assert.equal(await squarePlanStatus(record,sql),'synced');assert.equal(creates,1);
  assert.match(profile.note,/Initial payment verified/);assert.match(profile.note,/Original staff note/);
  assert(!/Private signer|private-payment|private-billing|Awaiting customer signature|https:/.test(profile.note));
  const prior=writes;profile.phone_number='704-555-0129';record.status='setup_review';await saveEnrollment(record,sql);await run();
  assert.equal(writes,prior);assert.equal(await squarePlanStatus(record,sql),'review_required');assert.equal((await run()).checked,0);
 }finally{
  runtime.sharedDatabase=previous;
  for(const key of ['SAMSON_SQUARE_CUSTOMER_SYNC','SAMSON_CHECKOUT_ACCESS_KEY','SAMSON_CHECKOUT_ORIGIN'])if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];
  if(created)await sql`DROP SCHEMA ${sql(schema)} CASCADE`;
  await sql.end();
 }
});
