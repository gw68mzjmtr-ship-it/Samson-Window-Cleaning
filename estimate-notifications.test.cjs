const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const vm=require('node:vm');
const load=require('./scripts/test-module-loader.cjs');
const estimates=load('app/residential-estimate/estimate-model.ts');
const signups=load('app/storefront-signup-model.ts');
const assessments=load('app/commercial-assessment/assessment-model.ts');
const callbacks=load('app/checkout/callback-model.ts');
const exteriorServices=load('app/estimate-services.ts'),estimateConsents=load('app/estimate-square-consent.ts');
const moduleForTest=new Module('estimate-notifications');
moduleForTest.require=name=>{
 if(name==='../zoho-trial/runtime-store')return {sharedDatabase:()=>{throw Error('Unexpected live database access')}};
 if(name==='../residential-estimate/estimate-model')return estimates;
 if(name==='../storefront-signup-model')return signups;
 if(name==='../commercial-assessment/assessment-model')return assessments;
 if(name==='./callback-model')return callbacks;
 if(name==='./enrollment-access')return {reviewLink:id=>'https://review.example/storefront/review#id='+id+'&access=fictional-owner-review-capability',residentialReviewLink:id=>'https://review.example/residential-estimate/review#id='+id+'&access=fictional-residential-review-capability',commercialReviewLink:id=>'https://review.example/commercial-assessment/review#id='+id+'&access=fictional-commercial-review-capability'};
 throw Error('Unexpected dependency '+name);
};
moduleForTest._compile(ts.transpileModule(fs.readFileSync('app/checkout/estimate-notifications.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'estimate-notifications.js');
const {drainEstimateNotifications:drain}=moduleForTest.exports;
const relay='https://script.google.com/macros/s/fictional-deployment/exec';
const createdAt='2026-12-11T14:00:00.000Z';
const customer={name:'Sample Owner',email:'sample@example.invalid',phone:'2025550100',street:'123 Sample Street',city:'Concord',state:'North Carolina',zip:'28025'};
const residential={...estimates.prepareResidentialEstimate({requestKey:'45fce2b4-9639-4478-8917-532fcabcb3fe',website:'',customer,scope:'exterior',details:'Two stories',contactConsent:true}),id:'a'.repeat(48),createdAt,status:'new',fingerprint:'a'.repeat(64)};
const storefront={...signups.prepareStorefrontSignup({requestKey:'22fce2b4-9639-4478-8917-532fcabcb3fe',website:'',customer:{...customer,businessName:'Sample Shop'},selection:{kind:'storefront',planIndex:0,scheduleIndex:0,quantities:[0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false},contactConsent:true}),id:'b'.repeat(48),createdAt,status:'new',fingerprint:'b'.repeat(64)};
const commercial={...assessments.prepareCommercialAssessment({requestKey:'12fce2b4-9639-4478-8917-532fcabcb3fe',website:'',contactConsent:true,name:customer.name,email:customer.email,phone:customer.phone,organization:'Sample HOA',address:'100 Fictional Street, Concord NC 28025',type:'HOA / community',scope:'HOA clubhouse / common areas',frequency:'Quarterly / seasonal',details:'Review clubhouse and two shared facilities.'}),id:'c'.repeat(48),createdAt,status:'new',fingerprint:'c'.repeat(64)};
const callback={...callbacks.prepareCallbackRequest({requestKey:'32fce2b4-9639-4478-8917-532fcabcb3fe',website:'',name:customer.name,email:customer.email,phone:customer.phone,message:'Please call about cleaning.',source:'footer',consentVersion:callbacks.callbackConsentVersion}),id:'d'.repeat(48),createdAt,status:'new',fingerprint:'d'.repeat(64)};
const response=(id,status='sent',url='https://script.googleusercontent.com/macros/echo')=>({ok:true,url,json:async()=>({id,status})});
const postgresLease=(timestamp,microseconds=123)=>new Date(timestamp).toISOString().replace('T',' ').replace(/(\.\d{3})Z$/,(_match,milliseconds)=>milliseconds+String(microseconds).padStart(3,'0')+'+00');

function database(records=[residential]){
 let clock=Date.parse(createdAt),failFinish=false,leaseSequence=0;
 const rows=records.map(record=>({table:record.id===storefront.id?'samson_storefront_signups':record.id===commercial.id?'samson_commercial_assessments':record.id===callback.id?'samson_callback_requests':'samson_residential_estimates',record:structuredClone(record),status:'queued',attempts:0,nextAt:clock,lease:null,lastError:null,sentAt:null}));
 const due=row=>row.status==='queued'&&row.nextAt<=clock||row.status==='sending'&&Date.parse(row.lease)<=clock-120000;
 const sql=(strings,...values)=>{
  if(typeof strings==='string')return {identifier:strings};
  let statement=strings[0],bound=[];
  values.forEach((value,index)=>{if(value?.identifier)statement+=value.identifier;else{statement+='?';bound.push(value)}statement+=strings[index+1]});
  statement=statement.replace(/\s+/g,' ').trim();
  const table=statement.match(/(?:UPDATE|FROM) (samson_[a-z_]+)/)?.[1];
  assert(['samson_residential_estimates','samson_storefront_signups','samson_commercial_assessments','samson_callback_requests'].includes(table),'Unexpected table '+table);
  const own=rows.filter(row=>row.table===table);
  if(statement.includes('WHERE notification_attempts>=10')){
   return own.filter(row=>row.attempts>=10&&due(row)).map(row=>{row.status='review_required';row.lease=null;return {id:row.record.id}});
  }
  if(statement.startsWith('WITH due AS')){
   assert.match(statement,/FOR UPDATE SKIP LOCKED LIMIT 5/);
   assert.match(statement,/notification_lease_at::text AS lease$/);
   return own.filter(row=>row.attempts<10&&due(row)).slice(0,5).map(row=>{
    row.status='sending';row.attempts++;row.lease=postgresLease(clock,++leaseSequence);
    return {id:row.record.id,record:structuredClone(row.record),attempts:row.attempts,lease:row.lease};
   });
  }
  assert.match(statement,/notification_attempts=\? AND notification_lease_at::text=\?/);
  if(failFinish){failFinish=false;throw Error('Fictional interrupted result save')}
  const [status,nextAt,sentAt,error,id,attempts,lease]=bound;
  assert.match(lease,/\.\d{6}\+00$/,'The full PostgreSQL lease text must remain the completion token');
  const row=own.find(row=>row.record.id===id&&row.status==='sending'&&row.attempts===attempts&&row.lease===lease);
  if(!row)return [];
  Object.assign(row,{status,nextAt:Date.parse(nextAt),sentAt,lastError:error,lease:null});
  return [{id}];
 };
 return {sql,rows,now:()=>clock,advance:milliseconds=>{clock+=milliseconds},failNextFinish:()=>{failFinish=true}};
}

(async()=>{
 assert.deepEqual(await drain({webhookUrl:''}),{configured:false,sent:0,retry:0,reviewRequired:0});
 for(const url of ['http://script.google.com/macros/s/demo/exec','https://elsewhere.example/macros/s/demo/exec',relay+'?to=other',relay+'#fragment','https://script.google.com/macros/s/demo/dev'])await assert.rejects(drain({webhookUrl:url}));

 const both=database([residential,storefront]),payloads=[];
 both.rows[1].record.estimate.monthlyCents=12345;
 const options={webhookUrl:relay,sql:both.sql,now:both.now,fetch:async(url,init)=>{
  assert.equal(url,relay);assert.equal(init.method,'POST');assert.equal(init.redirect,'follow');assert(init.signal);
  const body=JSON.parse(init.body);payloads.push(body);
  assert.equal(body.to,undefined);assert.equal(body.from,undefined);assert.equal(body.recipient,undefined);
  return response(body.id);
 }};
 assert.equal((await drain(options)).sent,2);
 assert.equal(both.rows.every(row=>row.status==='sent'&&row.attempts===1),true);
 assert.deepEqual(Object.keys(payloads[0]).sort(),['createdAt','customer','details','id','kind','scope']);
 assert.equal(payloads[0].kind,'residential-estimate');
 assert.equal(payloads[1].kind,'storefront-signup');
 assert.equal(payloads[1].ownerReviewUrl,'https://review.example/storefront/review#id='+storefront.id+'&access=fictional-owner-review-capability');
 assert.equal(payloads[0].ownerReviewUrl,undefined);
 assert(payloads[0].details.startsWith('Two stories'));
 assert(payloads[0].details.includes('https://review.example/residential-estimate/review#id='+residential.id));
 assert(payloads[0].details.length<=2000);
 assert.equal(payloads[1].monthlyCents,12345);
 assert.deepEqual(payloads[1].services,storefront.estimate.services);
 assert.equal((await drain(options)).sent,0);
 assert.equal(payloads.length,2);
 const commercialDb=database([commercial]);let commercialPayload;
 assert.equal((await drain({webhookUrl:relay,sql:commercialDb.sql,now:commercialDb.now,fetch:async(_url,init)=>{commercialPayload=JSON.parse(init.body);return response(commercialPayload.id)}})).sent,1);
 assert.equal(commercialPayload.kind,'commercial-assessment');
 assert.deepEqual(commercialPayload.customer,{name:customer.name,email:customer.email,phone:customer.phone});
 assert.equal(commercialPayload.assessment.organization,commercial.organization);assert.equal(commercialPayload.assessment.address,commercial.address);assert.equal(commercialPayload.assessment.scope,commercial.scope);assert.equal(commercialPayload.assessment.details,commercial.details);
 assert.equal(commercialPayload.ownerReviewUrl,'https://review.example/commercial-assessment/review#id='+commercial.id+'&access=fictional-commercial-review-capability');
 assert(!Object.hasOwn(commercialPayload,'to'));assert(!Object.hasOwn(commercialPayload,'recipient'));assert(!Object.hasOwn(commercialPayload,'photos'));assert(!Object.hasOwn(commercialPayload,'payment'));
 assert.equal(commercialDb.rows[0].status,'sent');assert.equal(commercialDb.rows[0].attempts,1);
 for(const service of exteriorServices.exteriorEstimateServices){
  const consent=estimateConsents.residentialConsentForScope(service.slug),homeDb=database([{...residential,scope:service.slug,consentVersion:consent.version,consentText:consent.text}]);let outgoing;
  const props=new Map();let held=false;
  const relayContext={JSON,Date,Number,Object,Array,Error,isFinite,LockService:{getScriptLock:()=>({tryLock(){held=true;return true},hasLock:()=>held,releaseLock(){held=false}})},PropertiesService:{getScriptProperties:()=>({getProperty:key=>props.get(key)||null,setProperty:(key,value)=>props.set(key,value)})},MailApp:{getRemainingDailyQuota:()=>10,sendEmail:value=>{outgoing=value}},ContentService:{MimeType:{JSON:'application/json'},createTextOutput(text){return {text,setMimeType(){return this}}}},Utilities:{formatDate:()=> 'Fictional Eastern time'}};
  vm.runInNewContext(fs.readFileSync('scripts/estimate-mail-relay.gs','utf8'),relayContext);
  assert.equal((await drain({webhookUrl:relay,sql:homeDb.sql,now:homeDb.now,fetch:async(_url,init)=>{const result=JSON.parse(relayContext.doPost({postData:{contents:init.body}}).text);return {ok:true,url:'https://script.googleusercontent.com/macros/echo',json:async()=>result}}})).sent,1);
  assert.equal(outgoing.to,'zach@samsonwindowcleaning.com');assert(outgoing.body.includes('Requested cleaning: '+service.label));assert(outgoing.body.includes(customer.street));assert(outgoing.body.includes('/residential-estimate/review#id='+residential.id));assert.equal(outgoing.htmlBody,undefined);assert.equal(homeDb.rows[0].status,'sent');
  const businessConsent=estimateConsents.commercialConsentForScope(service.label),businessDb=database([{...commercial,scope:service.label,consentVersion:businessConsent.version,consentText:businessConsent.text}]);let commercialServicePayload;
  assert.equal((await drain({webhookUrl:relay,sql:businessDb.sql,now:businessDb.now,fetch:async(_url,init)=>{commercialServicePayload=JSON.parse(init.body);return response(commercial.id)}})).sent,1);assert.equal(commercialServicePayload.assessment.scope,service.label);assert.equal(commercialServicePayload.assessment.address,commercial.address);
 }
 const callbackDb=database([callback]);let callbackPayload;
 assert.equal((await drain({webhookUrl:relay,sql:callbackDb.sql,now:callbackDb.now,fetch:async(_url,init)=>{callbackPayload=JSON.parse(init.body);return response(callbackPayload.id)}})).sent,1);
 assert.deepEqual(callbackPayload,{id:callback.id,kind:'callback-request',customer:{name:callback.name,email:callback.email,phone:callback.phone},message:callback.message,source:'footer',consentVersion:callbacks.callbackConsentVersion,createdAt});
 assert.equal(callbackDb.rows[0].status,'sent');assert.equal(callbackDb.rows[0].attempts,1);
 for(const forbidden of ['ownerReviewUrl','scope','services','monthlyCents','assessment','payment','recipient'])assert(!Object.hasOwn(callbackPayload,forbidden));
 const invalidCallback=database([{...callback,consentVersion:'old-version'}]);let invalidSends=0;
 assert.equal((await drain({webhookUrl:relay,sql:invalidCallback.sql,now:invalidCallback.now,fetch:async()=>{invalidSends++;throw Error('Must not deliver invalid saved consent')}})).reviewRequired,1);assert.equal(invalidSends,0);
 const callbackRetry=database([callback]);let callbackSends=0;
 const callbackOptions={webhookUrl:relay,sql:callbackRetry.sql,now:callbackRetry.now,fetch:async()=>{callbackSends++;if(callbackSends===1)throw Error('Fictional lost relay response');return response(callback.id)}};
 assert.equal((await drain(callbackOptions)).retry,1);assert.equal(callbackRetry.rows[0].status,'queued');callbackRetry.advance(60000);
 assert.equal((await drain(callbackOptions)).sent,1);assert.equal(callbackSends,2);assert.equal((await drain(callbackOptions)).sent,0);
 const largestCommercial=database([{...commercial,name:'"'.repeat(100),email:'"'.repeat(194)+'@a.aa',phone:'1'.repeat(15),organization:'"'.repeat(160),address:'"'.repeat(500),buildings:'"'.repeat(200),timing:'"'.repeat(200),role:'"'.repeat(200),media:'"'.repeat(1000),details:'"'.repeat(2000)}]);let largestCommercialPayload;
 assert.equal((await drain({webhookUrl:relay,sql:largestCommercial.sql,now:largestCommercial.now,fetch:async(_url,init)=>{assert(init.body.length<=10000,'Commercial notifications must fit the existing relay request cap');largestCommercialPayload=JSON.parse(init.body);return response(largestCommercialPayload.id)}})).sent,1);
 assert(largestCommercialPayload.assessment.details.includes('Full notes'));assert.equal(largestCommercial.rows[0].record.details.length,2000);
 const longNotes=database([{...residential,details:'x'.repeat(2000)}]);let longPayload;
 assert.equal((await drain({webhookUrl:relay,sql:longNotes.sql,now:longNotes.now,fetch:async(_url,init)=>{longPayload=JSON.parse(init.body);return response(longPayload.id)}})).sent,1);
 assert(longPayload.details.length<=2000);assert(longPayload.details.includes('Full notes'));assert(longPayload.details.includes('/residential-estimate/review#id='));assert.equal(longNotes.rows[0].record.details.length,2000);

 const precision=database();let claimedLease;
 const precisionResult=await drain({webhookUrl:relay,sql:precision.sql,now:precision.now,fetch:async()=>{
  claimedLease=precision.rows[0].lease;
  assert.match(claimedLease,/\.000001\+00$/);
  assert.notEqual(claimedLease,postgresLease(precision.now(),0));
  assert.equal(Date.parse(claimedLease),Date.parse(postgresLease(precision.now(),0)),'A JavaScript Date loses the distinguishing microsecond');
  return response(residential.id);
 }});
 assert.equal(precisionResult.sent,1);
 assert.equal(precision.rows[0].status,'sent');assert.equal(precision.rows[0].attempts,1);
 assert.equal(precision.rows[0].lease,null);

 const replacedLease=database();let originalLease,replacementLease;
 const lateResult=await drain({webhookUrl:relay,sql:replacedLease.sql,now:replacedLease.now,fetch:async()=>{
  originalLease=replacedLease.rows[0].lease;
  replacementLease=postgresLease(replacedLease.now(),2);
  assert.notEqual(originalLease,replacementLease);assert.equal(Date.parse(originalLease),Date.parse(replacementLease));
  replacedLease.rows[0].lease=replacementLease;
  return response(residential.id);
 }});
 assert.equal(lateResult.sent,0,'A response for an older microsecond lease must not update the newer claim');
 assert.equal(replacedLease.rows[0].status,'sending');assert.equal(replacedLease.rows[0].lease,replacementLease);

 const retry=database(),ids=[];
 let calls=0;
 const retryOptions={webhookUrl:relay,sql:retry.sql,now:retry.now,fetch:async(_url,init)=>{
  const body=JSON.parse(init.body);ids.push(body.id);calls++;
  if(calls===1)throw Error('private-token-must-not-be-logged');
  return response(body.id);
 }};
 assert.equal((await drain(retryOptions)).retry,1);
 assert.equal(retry.rows[0].nextAt-retry.now(),60000);
 assert.doesNotMatch(retry.rows[0].lastError,/private-token/);
 await drain(retryOptions);assert.equal(calls,1);
 retry.advance(60000);await drain(retryOptions);
 assert.deepEqual(ids,[residential.id,residential.id]);

 const concurrent=database();let sends=0;
 const concurrentOptions={webhookUrl:relay,sql:concurrent.sql,now:concurrent.now,fetch:async()=>{sends++;return response(residential.id)}};
 await Promise.all([drain(concurrentOptions),drain(concurrentOptions)]);
 assert.equal(sends,1);

 const stale=database();Object.assign(stale.rows[0],{status:'sending',attempts:1,lease:postgresLease(stale.now()-120001,456)});
 await drain({webhookUrl:relay,sql:stale.sql,now:stale.now,fetch:async()=>response(residential.id)});
 assert.equal(stale.rows[0].attempts,2);assert.equal(stale.rows[0].status,'sent');

 const exhausted=database();exhausted.rows[0].attempts=9;
 await drain({webhookUrl:relay,sql:exhausted.sql,now:exhausted.now,fetch:async()=>response(residential.id,'retry')});
 assert.equal(exhausted.rows[0].attempts,10);assert.equal(exhausted.rows[0].status,'review_required');
 const crashed=database();Object.assign(crashed.rows[0],{status:'sending',attempts:10,lease:postgresLease(crashed.now()-120001,789)});
 await drain({webhookUrl:relay,sql:crashed.sql,now:crashed.now,fetch:async()=>{throw Error('Unexpected eleventh send')}});
 assert.equal(crashed.rows[0].status,'review_required');assert.equal(crashed.rows[0].attempts,10);

 for(const result of [response('wrong-id'),response(residential.id,'review_required'),response(residential.id,'sent','https://accounts.google.com/login')]){
  const review=database();await drain({webhookUrl:relay,sql:review.sql,now:review.now,fetch:async()=>result});
  assert.equal(review.rows[0].status,'review_required');
 }
 const invalid=database();invalid.rows[0].record.details='x'.repeat(2001);
 await drain({webhookUrl:relay,sql:invalid.sql,now:invalid.now,fetch:async()=>{throw Error('Unexpected invalid-payload send')}});
 assert.equal(invalid.rows[0].status,'review_required');

 const interrupted=database();interrupted.failNextFinish();let repeated=0;
 const interruptedOptions={webhookUrl:relay,sql:interrupted.sql,now:interrupted.now,fetch:async()=>{repeated++;return response(residential.id)}};
 await assert.rejects(drain(interruptedOptions));
 assert.equal(interrupted.rows[0].status,'sending');
 interrupted.advance(120001);await drain(interruptedOptions);
 assert.equal(repeated,2);assert.equal(interrupted.rows[0].status,'sent');
 console.log('PASS: owner-only bounded payloads, stored signup prices, atomic concurrent claims, exact PostgreSQL microsecond lease text, stale-response rejection, retry delays, ten-attempt limit and interrupted-result recovery. No network or live database access.');
})().catch(error=>{console.error(error);process.exitCode=1});
