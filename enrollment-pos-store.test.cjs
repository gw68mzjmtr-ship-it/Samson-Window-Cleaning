const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript'),{createHash,createHmac}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs'),plans=load('app/checkout/approved-plan-model.ts'),enrollmentStore=load('app/checkout/enrollment-store.ts');
const target=new Module('enrollment-pos-store');target.require=name=>{if(name==='node:crypto')return require(name);if(name==='./security')return {checkoutOrigin:()=>{throw Error('Unexpected runtime origin access')}};if(name==='./square')return {liveSquareConfig:()=>{throw Error('Unexpected live Square configuration access')}};if(name==='./enrollment-pos')return {EnrollmentPos:class{constructor(){throw Error('Unexpected live POS construction')}}};if(name==='./enrollment-store')return {saveEnrollment:enrollmentStore.saveEnrollment};throw Error('Unexpected dependency '+name)};target._compile(ts.transpileModule(fs.readFileSync('app/checkout/enrollment-pos-store.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'enrollment-pos-store.js');
const store=target.exports,id='a'.repeat(48),attemptId='b'.repeat(48),signupId='c'.repeat(48),now=Date.parse('2026-12-16T15:00:00Z'),createdAt=new Date(now).toISOString(),fakeKey='fictional-test-only-key-'.repeat(4),generic=/saved in-person payment needs Samson review/;
const config={accessToken:'fictional-no-provider-token',applicationId:'sq0idp-fictional',locationId:'location-one',merchantId:'merchant-one',callbackUrl:'https://onsite.example/api/checkout/pos-return'};
const previousKey=process.env.SAMSON_CHECKOUT_ACCESS_KEY;test.before(()=>{process.env.SAMSON_CHECKOUT_ACCESS_KEY=fakeKey});test.after(()=>{if(previousKey===undefined)delete process.env.SAMSON_CHECKOUT_ACCESS_KEY;else process.env.SAMSON_CHECKOUT_ACCESS_KEY=previousKey});
function fixture({reference=id,attemptReference=attemptId,account=config}={}){
 const plan=plans.normalizeApprovedPlan({version:plans.approvedPlanVersion,signupId:reference===id?signupId:'f'.repeat(48),planName:'Fictional accepted storefront',serviceSummary:'Monthly exterior service with one-time interior work.',initialServiceCents:5900,monthlyServiceCents:4900,nextBillingDate:'2099-01-01'}),attempt={id:attemptReference,enrollmentId:reference,reference:'POS-'+attemptReference.slice(0,32),customerId:'customer-one',amountCents:plan.initialTotalCents,createdAt},state=store.posState(attemptReference,now),stateData=store.readPosState(state,now);
 const record={id:reference,signupId:plan.signupId,planHash:plan.hash,plan,customer:{businessName:'Fictional Shop',name:'Fictional Owner',email:'fictional@example.invalid',phone:'7045550100',street:'100 Fictional',city:'Charlotte',state:'NC',zip:'28202'},status:'processing',createdAt,approvedAt:createdAt,paymentReference:'ENROLL-'+reference.slice(0,32),delivery:'onsite',initialRoute:'pos',initialRouteReservedAt:createdAt,customerId:attempt.customerId,posAttemptId:attempt.id,posAttemptedAt:createdAt,paymentAttemptedAt:createdAt,signed:{signerName:'Fictional Owner',acceptedAt:createdAt,planHash:plan.hash,electronicConsent:true,automaticBillingConsent:true},lastError:'Unconfirmed result'};
 const saved={attempt,accountKey:store.posAccountKey(account),stateHash:stateData.stateHash,expiresAt:stateData.expiresAt,status:'issued'},proof={attemptId:attempt.id,enrollmentId:reference,reference:attempt.reference,orderId:'order-one',paymentId:'payment-one',customerId:attempt.customerId,locationId:account.locationId,merchantId:account.merchantId,applicationId:account.applicationId,amountCents:plan.initialTotalCents,currency:'USD',entryMethod:'CONTACTLESS',paidAt:new Date(now+1000).toISOString(),verifiedAt:new Date(now+2000).toISOString(),receiptUrl:'https://squareup.com/receipt/preview/fictional'};
 return {record,saved,proof,state,config:account};
}
function database(fixtures=[fixture()]){
 const records=new Map(fixtures.map(f=>[f.record.id,{record:structuredClone(f.record),plan_hash:f.record.planHash,status:f.record.status}])),attempts=new Map(fixtures.map(f=>[f.saved.attempt.id,{record:structuredClone(f.saved.attempt),account_key:f.saved.accountKey,state_hash:f.saved.stateHash,expires_at:f.saved.expiresAt,status:f.saved.status}])),ledger=new Map(),events=[];let snapshot=null,failStage=null;
 function fail(stage){if(failStage===stage){failStage=null;throw Error('Fictional '+stage+' failure')}}
 const sql=async(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();events.push({statement,values:structuredClone(values)});
  if(statement.startsWith('SELECT record,account_key,state_hash,expires_at,status')&&statement.includes('FROM samson_enrollment_pos_attempts'))return attempts.has(values[0])?[structuredClone(attempts.get(values[0]))]:[];
  if(statement.startsWith('SELECT record,plan_hash FROM samson_plan_enrollments'))return records.has(values[0])?[structuredClone(records.get(values[0]))]:[];
  if(statement.startsWith('SELECT ')&&statement.includes('FROM samson_enrollment_initial_payments WHERE enrollment_id='))return ledger.has(values[0])?[structuredClone(ledger.get(values[0]))]:[];
  if(statement.startsWith('INSERT INTO samson_enrollment_initial_payments')){
   assert(snapshot,'Proof insertion must share a transaction');fail('ledger');const [enrollment_id,environment,merchant_id,payment_id,order_id,proof]=values;
   assert(!ledger.has(enrollment_id),'One initial proof per enrollment');if([...ledger.values()].some(row=>row.environment===environment&&row.merchant_id===merchant_id&&(row.payment_id===payment_id||row.order_id===order_id)))throw Error('Fictional unique payment or order violation');ledger.set(enrollment_id,{enrollment_id,environment,merchant_id,payment_id,order_id,proof});return [];
  }
  if(statement.startsWith('UPDATE samson_plan_enrollments SET status=')){
   fail('record');const [status,record,reference,hash]=values,row=records.get(reference);if(!row||row.plan_hash!==hash)return [];assert.equal(record.id,reference);assert.equal(record.planHash,hash);records.set(reference,{...row,status,record:structuredClone(record)});return [{id:reference}];
  }
  if(statement.startsWith('UPDATE samson_enrollment_pos_attempts SET status=')){
   if(statement.includes("status='verified'")){assert(snapshot,'Attempt verification must share the proof transaction');fail('attempt');const row=attempts.get(values[0]);if(row)row.status='verified'}
   else if(statement.includes("status='review'")){const row=attempts.get(values[0]);if(row&&row.status!=='verified')row.status='review'}else throw Error('Unexpected attempt update');return [];
  }
  throw Error('Unexpected POS store SQL '+statement);
 };
 sql.json=value=>structuredClone(value);sql.unsafe=async statement=>{events.push({statement,values:[]});if(statement==='BEGIN'){assert(!snapshot);snapshot={records:structuredClone([...records]),attempts:structuredClone([...attempts]),ledger:structuredClone([...ledger])}}
  else if(statement==='COMMIT'){assert(snapshot);fail('commit-before');snapshot=null;fail('commit-after')}
  else if(statement==='ROLLBACK'){if(snapshot){for(const [map,values]of [[records,snapshot.records],[attempts,snapshot.attempts],[ledger,snapshot.ledger]]){map.clear();for(const [key,value]of values)map.set(key,value)}snapshot=null}}
  else throw Error('Unexpected raw SQL')};
 return {sql,records,attempts,ledger,events,fail:stage=>failStage=stage,inTransaction:()=>!!snapshot};
}
const writes=db=>db.events.filter(event=>/^(?:INSERT|UPDATE)/.test(event.statement));
function signedState(reference,expiry,purpose='samson-pos-return-v1:'){const body=reference+'.'+expiry;return body+'.'+createHmac('sha256',fakeKey).update(purpose+body).digest('base64url')}

test('POS state authenticates its purpose exact attempt expiry and maximum future lifetime',()=>{
 const state=store.posState(attemptId,now),data=store.readPosState(state,now);assert.equal(data.attemptId,attemptId);assert.equal(data.expiresAt,new Date(now+1800000).toISOString());assert.equal(data.stateHash,createHash('sha256').update(state).digest('hex'));
 for(const value of [state.replace(attemptId,'d'.repeat(48)),state.slice(0,-1)+(state.endsWith('A')?'B':'A'),signedState(attemptId,Math.floor(now/1000)+1800,'samson-approved-plan-v1:enrollment:'),signedState(attemptId,Math.floor(now/1000)+1802),null,'bad'])assert.throws(()=>store.readPosState(value,now),generic);
 assert.throws(()=>store.readPosState(state,now+1800001),generic);assert.throws(()=>store.posState('bad',now),generic);assert.doesNotThrow(()=>store.readPosState(state,now+1800000));
 process.env.SAMSON_CHECKOUT_ACCESS_KEY='another-fictional-key-'.repeat(4);try{assert.throws(()=>store.readPosState(state,now),generic)}finally{process.env.SAMSON_CHECKOUT_ACCESS_KEY=fakeKey}
});

test('account key binds the environment merchant app location callback without binding token rotation',()=>{
 const key=store.posAccountKey(config);assert.match(key,/^[a-f0-9]{64}$/);assert.equal(key,store.posAccountKey({...config,accessToken:'rotated-fictional-token'}));for(const patch of [{sandbox:true},{merchantId:'other'},{applicationId:'other'},{locationId:'other'},{callbackUrl:'https://onsite.example/other'}])assert.notEqual(key,store.posAccountKey({...config,...patch}));
});

test('attempt binding checks enrollment customer approved gross route account and exact issuance timestamp',async()=>{
 const f=fixture(),db=database([f]);assert.deepEqual(await store.readPosAttempt(attemptId,db.sql),f.saved);assert.doesNotThrow(()=>store.assertPosAttempt(f.record,f.saved,config));
 for(const patch of [{initialRoute:'online-card'},{delivery:'email'},{posAttemptId:'d'.repeat(48)},{id:'d'.repeat(48)},{customerId:'other'},{plan:{...f.record.plan,initialTotalCents:1}},{posAttemptedAt:undefined},{posAttemptedAt:new Date(now-1).toISOString()},{posConflictAt:createdAt}])assert.throws(()=>store.assertPosAttempt({...f.record,...patch},f.saved,config),generic);
 for(const patch of [{accountKey:'0'.repeat(64)},{attempt:{...f.saved.attempt,enrollmentId:'d'.repeat(48)}},{attempt:{...f.saved.attempt,customerId:'other'}},{attempt:{...f.saved.attempt,createdAt:new Date(now+1).toISOString()}}])assert.throws(()=>store.assertPosAttempt(f.record,{...f.saved,...patch},config),generic);
 const before=db.events.length;await assert.rejects(()=>store.readPosAttempt('invalid',db.sql),generic);assert.equal(db.events.length,before);await assert.rejects(()=>store.readPosAttempt('e'.repeat(48),db.sql),generic);assert.equal(writes(db).length,0);
 Object.assign(db.attempts.get(attemptId),{callback_order_id:'order-one',consumed_at:new Date(now+1000).toISOString()});const consumed=await store.readPosAttempt(attemptId,db.sql);assert.equal(consumed.callbackOrderId,'order-one');assert.equal(consumed.consumedAt,new Date(now+1000).toISOString());assert.deepEqual(consumed.attempt,f.saved.attempt);
});

test('proof identity mismatch is rejected before any transaction or durable mutation',async()=>{
 for(const patch of [{attemptId:'d'.repeat(48)},{enrollmentId:'d'.repeat(48)},{customerId:'other'},{amountCents:1},{reference:'other'},{merchantId:'other'},{locationId:'other'},{applicationId:'other'},{currency:'CAD'},{entryMethod:'KEYED'},{orderId:'invalid/order'},{paymentId:'invalid/payment'}]){const f=fixture(),db=database([f]);await assert.rejects(()=>store.commitPosProof(f.record,f.saved,{...f.proof,...patch},db.sql,config),generic);assert.equal(db.events.length,0);assert.equal(db.ledger.size,0)}
 const f=fixture(),db=database([f]);f.record.paymentId='already-other';await assert.rejects(()=>store.commitPosProof(f.record,f.saved,f.proof,db.sql,config),generic);assert.equal(db.events.length,0);
 const replaced=fixture(),replacedDb=database([replaced]);replaced.record.status='superseded';await assert.rejects(()=>store.commitPosProof(replaced.record,replaced.saved,replaced.proof,replacedDb.sql,config),generic);assert.equal(replacedDb.events.length,0);
 const conflict=fixture(),conflictDb=database([conflict]);conflict.saved.callbackOrderId='another-order';await assert.rejects(()=>store.commitPosProof(conflict.record,conflict.saved,conflict.proof,conflictDb.sql,config),generic);assert.equal(conflictDb.events.length,0);
});

test('proof ledger enrollment record and verified attempt commit atomically and exact retries create no duplicate ledger',async()=>{
 const f=fixture(),db=database([f]);await store.commitPosProof(f.record,f.saved,f.proof,db.sql,config);assert.equal(db.ledger.size,1);assert.equal(db.ledger.get(id).payment_id,f.proof.paymentId);assert.equal(db.ledger.get(id).order_id,f.proof.orderId);assert.equal(db.attempts.get(attemptId).status,'verified');assert.equal(db.records.get(id).record.paymentId,f.proof.paymentId);assert.equal(f.record.paymentId,f.proof.paymentId);assert.equal(f.record.receiptUrl,f.proof.receiptUrl);assert.equal(f.record.lastError,undefined);assert.equal(db.inTransaction(),false);
 const sequence=db.events.map(event=>event.statement);assert(sequence.indexOf('BEGIN')<sequence.findIndex(sql=>sql.startsWith('INSERT INTO samson_enrollment_initial_payments')));assert(sequence.findIndex(sql=>sql.startsWith('UPDATE samson_plan_enrollments'))<sequence.findIndex(sql=>sql.includes("status='verified'")));assert.equal(sequence.at(-1),'COMMIT');const before=structuredClone(db.records.get(id).record);await store.commitPosProof(f.record,f.saved,f.proof,db.sql,config);assert.equal(db.events.filter(e=>e.statement.startsWith('INSERT INTO samson_enrollment_initial_payments')).length,1);assert.deepEqual(db.records.get(id).record,before);
});

test('every interrupted transaction rolls back all proof data while leaving issuance durable',async()=>{
 for(const stage of ['ledger','record','attempt','commit-before']){const f=fixture(),db=database([f]),original=structuredClone(f.record);db.fail(stage);await assert.rejects(()=>store.commitPosProof(f.record,f.saved,f.proof,db.sql,config),/Fictional/);assert.equal(db.ledger.size,0);assert.equal(db.attempts.get(attemptId).status,'issued');assert.deepEqual(db.records.get(id).record,original);assert.deepEqual(f.record,original);assert.equal(db.inTransaction(),false);assert.equal(db.events.at(-1).statement,'ROLLBACK')}
});

test('a lost commit response requires an authoritative reread and never repeats payment or creates another proof',async()=>{
 const f=fixture(),db=database([f]);db.fail('commit-after');await assert.rejects(()=>store.commitPosProof(f.record,f.saved,f.proof,db.sql,config),/commit-after/);assert.equal(f.record.paymentId,undefined,'The caller must not assume a commit whose response was lost');assert.equal(db.ledger.size,1);assert.equal(db.attempts.get(attemptId).status,'verified');const current=await enrollmentStore.readEnrollment(id,db.sql);assert.equal(current.paymentId,'payment-one');await store.commitPosProof(current,await store.readPosAttempt(attemptId,db.sql),f.proof,db.sql,config);assert.equal(db.ledger.size,1);assert.equal(db.events.filter(e=>e.statement.startsWith('INSERT INTO samson_enrollment_initial_payments')).length,1);assert.equal(db.inTransaction(),false);
});

test('payment and order uniqueness prevent proof reuse across enrollments within a merchant and environment',async()=>{
 for(const patch of [{orderId:'another-order'},{paymentId:'another-payment'},{}]){const a=fixture(),b=fixture({reference:'d'.repeat(48),attemptReference:'e'.repeat(48)}),db=database([a,b]);await store.commitPosProof(a.record,a.saved,a.proof,db.sql,config);await assert.rejects(()=>store.commitPosProof(b.record,b.saved,{...b.proof,...patch},db.sql,config),/unique payment or order/);assert.equal(db.ledger.size,1);assert.equal(db.records.get(b.record.id).record.paymentId,undefined);assert.equal(db.attempts.get(b.saved.attempt.id).status,'issued');assert.equal(db.ledger.get(a.record.id).payment_id,a.proof.paymentId)}
 const migration=fs.readFileSync('database/016-enrollment-pos.sql','utf8');assert.match(migration,/UNIQUE\(environment,merchant_id,payment_id\)/);assert.match(migration,/UNIQUE\(environment,merchant_id,order_id\)/);
});

test('existing proof cannot be silently reused under another environment or merchant',async()=>{
 for(const patch of [{environment:'sandbox'},{merchant_id:'another-merchant'},{payment_id:'other'},{order_id:'other'}]){const f=fixture(),db=database([f]);db.ledger.set(id,{enrollment_id:id,environment:'production',merchant_id:config.merchantId,payment_id:f.proof.paymentId,order_id:f.proof.orderId,proof:f.proof,...patch});await assert.rejects(()=>store.commitPosProof(f.record,f.saved,f.proof,db.sql,config),generic);assert.equal(db.attempts.get(attemptId).status,'issued');assert.equal(db.records.get(id).record.paymentId,undefined)}
});

test('ledger uniqueness is scoped to environment and merchant rather than unrelated accounts',async()=>{
 for(const account of [{...config,merchantId:'another-merchant'},{...config,sandbox:true}]){const a=fixture(),b=fixture({reference:'d'.repeat(48),attemptReference:'e'.repeat(48),account}),db=database([a,b]);await store.commitPosProof(a.record,a.saved,a.proof,db.sql,config);await store.commitPosProof(b.record,b.saved,b.proof,db.sql,account);assert.equal(db.ledger.size,2);assert.equal(db.ledger.get(b.record.id).merchant_id,account.merchantId);assert.equal(db.ledger.get(b.record.id).environment,account.sandbox?'sandbox':'production')}
});

test('a duplicate verified proof cannot downgrade an already active enrollment',async()=>{
 const f=fixture(),db=database([f]);await store.commitPosProof(f.record,f.saved,f.proof,db.sql,config);f.record.status='active';f.record.cardId='ccof:existing';f.record.subscriptionId='subscription-existing';db.records.get(id).record=structuredClone(f.record);db.records.get(id).status='active';await store.commitPosProof(f.record,await store.readPosAttempt(attemptId,db.sql),f.proof,db.sql,config);assert.equal(f.record.status,'active');assert.equal(db.records.get(id).record.status,'active');assert.equal(f.record.subscriptionId,'subscription-existing');assert.equal(db.ledger.size,1);
});

test('recorded POS payments are rechecked authoritatively on each use and refunded or changed results fail closed',async()=>{
 const f=fixture(),db=database([f]);await store.commitPosProof(f.record,f.saved,f.proof,db.sql,config);const calls=[],pos={config,verifyOrder:async(attempt,orderId)=>{calls.push({attempt:structuredClone(attempt),orderId});return f.proof}};assert.deepEqual(await store.verifyRecordedPosPayment(f.record,db.sql,pos),f.proof);assert.deepEqual(await store.verifyRecordedPosPayment(f.record,db.sql,pos),f.proof);assert.equal(calls.length,2);assert.deepEqual(calls[0],{attempt:f.saved.attempt,orderId:f.proof.orderId});const before=writes(db).length;
 await assert.rejects(()=>store.verifyRecordedPosPayment(f.record,db.sql,{config,verifyOrder:async()=>{throw Error('Fictional freshly refunded payment')}}),/refunded/);await assert.rejects(()=>store.verifyRecordedPosPayment(f.record,db.sql,{config,verifyOrder:async()=>({...f.proof,paymentId:'other'})}),generic);assert.equal(writes(db).length,before);assert.equal(db.ledger.size,1);
 for(const patch of [{environment:'sandbox'},{merchant_id:'other'},{payment_id:'other'}]){const old=structuredClone(db.ledger.get(id));Object.assign(db.ledger.get(id),patch);let read=0;await assert.rejects(()=>store.verifyRecordedPosPayment(f.record,db.sql,{config,verifyOrder:async()=>{read++;return f.proof}}),generic);assert.equal(read,0);db.ledger.set(id,old)}
 db.attempts.get(attemptId).status='review';await assert.rejects(()=>store.verifyRecordedPosPayment(f.record,db.sql,pos),generic);assert.equal(calls.length,2);assert(writes(db).every(e=>/^(?:INSERT INTO|UPDATE) (?:samson_enrollment_initial_payments|samson_enrollment_pos_attempts|samson_plan_enrollments)\b/.test(e.statement)));
});

test('marking an uncertain result retains verified proof and prevents instructions to pay again',async()=>{
 const f=fixture(),db=database([f]);await store.markPosReview(f.record,db.sql);assert.equal(f.record.status,'setup_review');assert.match(f.record.lastError,/Do not pay again/);assert.equal(db.attempts.get(attemptId).status,'review');db.attempts.get(attemptId).status='verified';await store.markPosReview(f.record,db.sql);assert.equal(db.attempts.get(attemptId).status,'verified');assert.equal(db.ledger.size,0);
});
