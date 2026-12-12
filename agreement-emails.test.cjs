const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const load=require('./scripts/test-module-loader.cjs'),plans=load('app/checkout/approved-plan-model.ts');
let linkOverride,accessFailure=false;
const isolated=new Module('agreement-emails');
isolated.require=name=>{
 if(name==='../zoho-trial/runtime-store')return {sharedDatabase:()=>{throw Error('Unexpected live database access')}};
 if(name==='./approved-plan-model')return plans;
 if(name==='./enrollment-access')return {agreementEmailAccess:id=>{if(accessFailure)throw Error('private-mail-key');return 'fictional-mail-access-'+id},enrollmentLink:id=>linkOverride||'https://www.samsonwindowcleaning.com/storefront/enroll?id='+id+'#access=fictional-customer-capability'};
 throw Error('Unexpected dependency '+name);
};
isolated._compile(ts.transpileModule(fs.readFileSync('app/checkout/agreement-emails.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'agreement-emails.js');
const {agreementEmailMessage:message,drainAgreementEmails:drain,agreementEmailStatus:status}=isolated.exports;
const id='a'.repeat(48),signupId='b'.repeat(48),relay='https://script.google.com/macros/s/fictional-deployment/exec',clockStart=Date.parse('2026-12-12T05:00:00.000Z');
const plan=plans.normalizeApprovedPlan({version:plans.approvedPlanVersion,signupId,planName:'Approved Starter Exterior',serviceSummary:'Exterior storefront glass only.',initialServiceCents:3900,monthlyServiceCents:3900,nextBillingDate:'2099-01-01'});
const enrollment={id,signupId,planHash:plan.hash,plan:structuredClone(plan),status:'approved',customer:{name:'Example Owner',businessName:'Example Shop',email:'example@example.invalid',phone:'704-555-0100',street:'100 Test Only',city:'Charlotte',state:'NC',zip:'28202'},createdAt:'2026-12-12T05:00:00Z',approvedAt:'2026-12-12T05:00:00Z',paymentReference:'ENROLL-'+('f'.repeat(32)),customerId:'private-square-customer',cardId:'ccof:private-card',paymentId:'private-square-payment',subscriptionId:'private-square-subscription'};
const response=(requestId=id,state='sent',url='https://script.googleusercontent.com/macros/echo')=>({ok:true,url,json:async()=>({id:requestId,status:state})});
const postgresLease=(time,microseconds=1)=>new Date(time).toISOString().replace('T',' ').replace(/(\.\d{3})Z$/,(_match,milliseconds)=>milliseconds+String(microseconds).padStart(3,'0')+'+00');
function database(descriptors=[{id}]){
 let clock=clockStart,sequence=0,failFinish=false;
 const rows=descriptors.map(entry=>({id:entry.id,recordStatus:entry.recordStatus||'approved',status:entry.status||'queued',attempts:entry.attempts||0,nextAt:clock,lease:null,lastError:null,sentAt:null,...entry}));
 const due=row=>row.status==='queued'&&row.nextAt<=clock||row.status==='sending'&&Date.parse(row.lease)<=clock-120000;
 const sql=async(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();
  if(statement.startsWith('SELECT agreement_email_status')){assert.equal(values.length,1);const row=rows.find(r=>r.id===values[0]);return row?[{status:row.status,sent_at:row.sentAt,error:row.lastError}]:[]}
  assert.match(statement,/samson_plan_enrollments/);
  if(statement.includes("WHERE status<>'superseded' AND agreement_email_attempts>=10"))return rows.filter(row=>row.recordStatus!=='superseded'&&row.attempts>=10&&due(row)).map(row=>{row.status='review_required';row.lease=null;return {id:row.id}});
  if(statement.startsWith('WITH due AS')){
   assert.match(statement,/WHERE status<>'superseded' AND agreement_email_attempts<10/);assert.match(statement,/FOR UPDATE SKIP LOCKED LIMIT 5/);assert.match(statement,/agreement_email_lease_at::text AS lease$/);assert(!statement.includes('enrollment.record'));
   return rows.filter(row=>row.recordStatus!=='superseded'&&row.attempts<10&&due(row)).slice(0,5).map(row=>{row.status='sending';row.attempts++;row.lease=postgresLease(clock,++sequence);return {id:row.id,attempts:row.attempts,lease:row.lease}});
  }
  assert.match(statement,/status<>'superseded' AND agreement_email_status='sending'/);assert.match(statement,/agreement_email_attempts=\? AND agreement_email_lease_at::text=\?/);
  if(failFinish){failFinish=false;throw Error('Fictional interrupted result save')}
  const [state,nextAt,sentAt,error,requestId,attempts,lease]=values;
  assert.match(lease,/\.\d{6}\+00$/,'Do not round the PostgreSQL lease to JavaScript Date precision');
  const row=rows.find(row=>row.id===requestId&&row.recordStatus!=='superseded'&&row.status==='sending'&&row.attempts===attempts&&row.lease===lease);
  if(!row)return [];
  Object.assign(row,{status:state,nextAt:Date.parse(nextAt),sentAt,lastError:error,lease:null});return [{id:row.id}];
 };
 return {sql,rows,now:()=>clock,advance:ms=>{clock+=ms},failNextFinish:()=>{failFinish=true}};
}
const options=(db,request)=>({webhookUrl:relay,sql:db.sql,now:db.now,fetch:request||(async()=>response())});

test('the customer message contains the exact frozen approved agreement and only the customer enrollment link',()=>{
 const result=message(enrollment),money=value=>(value/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
 assert.deepEqual(Object.keys(result).sort(),['body','id','recipient','subject']);assert.equal(result.recipient,enrollment.customer.email);assert.equal(result.id,id);assert(result.body.includes(plan.agreementText));assert(result.body.includes(money(plan.initialTotalCents)));assert(result.body.includes(money(plan.initialTaxCents)));assert(result.body.includes(money(plan.monthlyTotalCents)));assert(result.body.includes('January 1, 2099'));assert(result.body.includes('1st of each month'));assert(result.body.includes('/storefront/enroll?id='+id+'#access=fictional-customer-capability'));
 assert(!result.body.includes('/storefront/review'));assert(!/[\r\n]/.test(result.subject));assert(Buffer.byteLength(result.body,'utf8')<14000);
 for(const value of [enrollment.paymentReference,enrollment.customerId,enrollment.cardId,enrollment.paymentId,enrollment.subscriptionId,'mailAccess'])assert(!JSON.stringify(result).includes(value));
});

test('changed terms, unsafe recipients, superseded approvals and private owner links are rejected',()=>{
 const changed=structuredClone(enrollment);changed.plan.initialTotalCents++;assert.throws(()=>message(changed),/approved/);
 for(const email of ['user@example.invalid\r\nBcc: other@example.invalid','other@example.invalid, victim@example.invalid','local,part@example.invalid','user@example.invalid;other','<user@example.invalid>','missing-domain',' user@example.invalid'])assert.throws(()=>message({...enrollment,customer:{...enrollment.customer,email}}));
 assert.throws(()=>message({...enrollment,status:'superseded'}));
 const privatePlan=plans.normalizeApprovedPlan({version:plans.approvedPlanVersion,signupId,planName:'Starter',serviceSummary:'See https://www.samsonwindowcleaning.com/storefront/review#access=private-owner-link',initialServiceCents:3900,monthlyServiceCents:3900,nextBillingDate:'2099-01-01'});assert.throws(()=>message({...enrollment,plan:privatePlan,planHash:privatePlan.hash}),/email needs review/);
 linkOverride='https://www.samsonwindowcleaning.com/'+('x'.repeat(14000));try{assert.throws(()=>message(enrollment),/email needs review/)}finally{linkOverride=undefined}
});

test('relay configuration is strict and missing configuration leaves all rows untouched',async()=>{
 assert.deepEqual(await drain({webhookUrl:''}),{configured:false,sent:0,retry:0,reviewRequired:0});
 for(const url of ['http://script.google.com/macros/s/demo/exec','https://evil.example/macros/s/demo/exec',relay+'?recipient=other',relay+'#fragment','https://script.google.com/macros/s/demo/dev','https://name@script.google.com/macros/s/demo/exec'])await assert.rejects(()=>drain({webhookUrl:url}));
});

test('runtime delivery stays paused without the separate readiness flag and consumes no queued attempts',async()=>{
 const previousFlag=process.env.SAMSON_AGREEMENT_EMAIL_READY,previousUrl=process.env.SAMSON_ESTIMATE_MAIL_WEBHOOK_URL;
 try{
  delete process.env.SAMSON_AGREEMENT_EMAIL_READY;process.env.SAMSON_ESTIMATE_MAIL_WEBHOOK_URL=relay;
  const db=database();let reads=0,sends=0;
  const paused={sql:async(...args)=>{reads++;return db.sql(...args)},now:db.now,fetch:async()=>{sends++;return response()}};
  assert.deepEqual(await drain(paused),{configured:false,sent:0,retry:0,reviewRequired:0});assert.equal(reads,0);assert.equal(sends,0);assert.equal(db.rows[0].status,'queued');assert.equal(db.rows[0].attempts,0);
  process.env.SAMSON_AGREEMENT_EMAIL_READY='true';assert.equal((await drain(paused)).configured,false);assert.equal(reads,0);assert.equal(sends,0);
  process.env.SAMSON_AGREEMENT_EMAIL_READY='1';assert.equal((await drain(paused)).sent,1);assert.equal(db.rows[0].status,'sent');assert.equal(db.rows[0].attempts,1);assert.equal(sends,1);
 }finally{if(previousFlag===undefined)delete process.env.SAMSON_AGREEMENT_EMAIL_READY;else process.env.SAMSON_AGREEMENT_EMAIL_READY=previousFlag;if(previousUrl===undefined)delete process.env.SAMSON_ESTIMATE_MAIL_WEBHOOK_URL;else process.env.SAMSON_ESTIMATE_MAIL_WEBHOOK_URL=previousUrl}
});

test('legacy none rows and superseded approvals are never sent; approved claims send only an ID and mail capability',async()=>{
 const db=database([{id},{id:'c'.repeat(48),status:'none'},{id:'d'.repeat(48),recordStatus:'superseded'}]),sent=[];
 const result=await drain(options(db,async(url,init)=>{assert.equal(url,relay);assert.equal(init.method,'POST');assert.equal(init.redirect,'follow');assert(init.signal);const payload=JSON.parse(init.body);sent.push(payload);assert.deepEqual(Object.keys(payload).sort(),['id','kind','mailAccess']);assert.equal(payload.kind,'approved-plan');assert.equal(payload.mailAccess,'fictional-mail-access-'+id);assert(!JSON.stringify(payload).includes(enrollment.customer.email));assert(!JSON.stringify(payload).includes('recipient'));return response(payload.id)}));
 assert.equal(result.sent,1);assert.equal(sent.length,1);assert.equal(db.rows[0].status,'sent');assert.equal(db.rows[0].attempts,1);assert.equal(db.rows[1].status,'none');assert.equal(db.rows[1].attempts,0);assert.equal(db.rows[2].attempts,0);assert.equal((await drain(options(db))).sent,0);
});

test('claims are limited to five and concurrent drains cannot claim the same agreement twice',async()=>{
 const db=database(Array.from({length:7},(_,index)=>({id:(index+1).toString(16).padStart(48,'0')}))),sent=[];
 const request=async(_url,init)=>{const payload=JSON.parse(init.body);sent.push(payload.id);return response(payload.id)};
 assert.equal((await drain(options(db,request))).sent,5);assert.equal(sent.length,5);assert.equal((await drain(options(db,request))).sent,2);
 const concurrent=database();let count=0;await Promise.all([drain(options(concurrent,async()=>{count++;return response()})),drain(options(concurrent,async()=>{count++;return response()}))]);assert.equal(count,1);
});

test('PostgreSQL microsecond lease text is retained exactly and stale completions cannot overwrite a newer claim',async()=>{
 const db=database();await drain(options(db,async()=>{assert.match(db.rows[0].lease,/\.000001\+00$/);return response()}));assert.equal(db.rows[0].status,'sent');assert.equal(db.rows[0].lease,null);
 const stale=database();let replacement;
 const result=await drain(options(stale,async()=>{const original=stale.rows[0].lease;replacement=postgresLease(stale.now(),2);assert.notEqual(original,replacement);assert.equal(Date.parse(original),Date.parse(replacement));stale.rows[0].lease=replacement;return response()}));assert.equal(result.sent,0);assert.equal(stale.rows[0].status,'sending');assert.equal(stale.rows[0].lease,replacement);
});

test('uncertain delivery uses bounded backoff without storing provider details or replaying immediately',async()=>{
 const db=database();let count=0;const request=async()=>{count++;throw Error('private-token-from-provider')};
 assert.equal((await drain(options(db,request))).retry,1);assert.equal(db.rows[0].nextAt-db.now(),60000);assert(!db.rows[0].lastError.includes('private-token'));await drain(options(db,request));assert.equal(count,1);db.advance(60000);await drain(options(db,request));assert.equal(count,2);assert.equal(db.rows[0].nextAt-db.now(),120000);
 const capped=database([{id,attempts:8}]);await drain(options(capped,async()=>response(id,'retry')));assert.equal(capped.rows[0].nextAt-capped.now(),3600000);
});

test('ten attempts and explicit review responses stop automatic delivery, including an exhausted crashed lease',async()=>{
 let db=database([{id,attempts:9}]);await drain(options(db,async()=>response(id,'retry')));assert.equal(db.rows[0].attempts,10);assert.equal(db.rows[0].status,'review_required');
 db=database([{id,status:'sending',attempts:10,lease:postgresLease(clockStart-120001,222)}]);await drain(options(db,async()=>{throw Error('An eleventh send is forbidden')}));assert.equal(db.rows[0].attempts,10);assert.equal(db.rows[0].status,'review_required');
 for(const result of [response('b'.repeat(48)),response(id,'review_required'),response(id,'sent','https://accounts.google.com/login')]){db=database();await drain(options(db,async()=>result));assert.equal(db.rows[0].status,'review_required')}
 accessFailure=true;try{db=database();await drain(options(db,async()=>{throw Error('A missing authorization must not send')}));assert.equal(db.rows[0].status,'review_required');assert(!db.rows[0].lastError.includes('private-mail-key'))}finally{accessFailure=false}
});

test('interrupted completion is recoverable after lease expiry and a superseded in-flight approval cannot be marked sent',async()=>{
 const db=database();db.failNextFinish();let sends=0;const request=async()=>{sends++;return response()};await assert.rejects(()=>drain(options(db,request)),/update could not be saved/);assert.equal(db.rows[0].status,'sending');db.advance(120001);await drain(options(db,request));assert.equal(sends,2);assert.equal(db.rows[0].status,'sent');assert.equal(db.rows[0].attempts,2);
 const superseded=database();const result=await drain(options(superseded,async()=>{superseded.rows[0].recordStatus='superseded';return response()}));assert.equal(result.sent,0);assert.equal(superseded.rows[0].status,'sending');
});

test('owner delivery status excludes recipients and the migration does not queue historical approvals',async()=>{
 const db=database([{id,status:'sent',sentAt:'2026-12-12 05:00:00+00',lastError:null}]);assert.deepEqual(await status(id,db.sql),{status:'sent',sentAt:'2026-12-12 05:00:00+00'});db.rows[0].status='review_required';db.rows[0].lastError='Delivery needs review\nContact Samson';assert.deepEqual(await status(id,db.sql),{status:'review_required',sentAt:'2026-12-12 05:00:00+00',error:'Delivery needs review Contact Samson'});await assert.rejects(()=>status('invalid',db.sql));
 const migration=fs.readFileSync('database/011-agreement-emails.sql','utf8');assert.match(migration,/agreement_email_status text NOT NULL DEFAULT 'none'/);assert.match(migration,/agreement_email_attempts BETWEEN 0 AND 10/);assert(!/UPDATE\s+samson_plan_enrollments/i.test(migration));assert.match(migration,/status<>'superseded'/);
});
