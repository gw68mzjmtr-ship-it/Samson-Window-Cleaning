const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const {createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const model=load('app/checkout/approved-plan-model.ts');
let currentDatabase;
const storeModule=new Module('enrollment-store');
storeModule.require=name=>{
 if(name==='node:crypto')return require(name);
 if(name==='../zoho-trial/runtime-store')return {sharedDatabase:()=>{assert(currentDatabase,'Unexpected live database access');return currentDatabase.sql}};
 if(name==='../storefront-signup-consent')return load('app/storefront-signup-consent.ts');
 if(name==='./approved-plan-model')return model;
 if(name==='./enrollment-access')return {enrollmentLink:id=>'https://plans.example/storefront/enroll?id='+id+'#access=fictional-enrollment-access'};
 if(name==='./enrollment-square')return {enrollmentPaymentReference:id=>'ENROLL-'+createHash('sha256').update(id).digest('hex').slice(0,32)};
 throw Error('Unexpected dependency '+name);
};
storeModule._compile(ts.transpileModule(fs.readFileSync('app/checkout/enrollment-store.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'enrollment-store.js');
const store=storeModule.exports;
const signupId='a'.repeat(48),otherSignupId='b'.repeat(48);
const approvedInput={version:model.approvedPlanVersion,signupId,planName:'Approved monthly storefront',serviceSummary:'Exterior glass on the agreed monthly route.',initialServiceCents:8900,monthlyServiceCents:4900,nextBillingDate:'2099-01-01'};
const signup=id=>({id,customer:{businessName:'Sample Shop',name:'Sample Owner',email:'sample@example.invalid',phone:'2025550100',street:'123 Sample Street',city:'Concord',state:'North Carolina',zip:'28025'}});
const cloneRows=rows=>new Map([...rows].map(([id,row])=>[id,structuredClone(row)]));

function database(){
 let rows=new Map(),connectionNumber=0,failInsert=false,failCommit=false,commitThenThrow=false;
 const signups=new Map([[signupId,signup(signupId)],[otherSignupId,signup(otherSignupId)]]),locks=new Map(),connections=[],events=[];
 function connection(reserved=false){
  const state={number:++connectionNumber,reserved,released:false,transaction:null};
  connections.push(state);
  const sql=async(strings,...values)=>{
   assert(!state.released,'Query used a released connection');
   const statement=strings.join('?').replace(/\s+/g,' ').trim(),active=state.transaction||rows;
   events.push({connection:state.number,statement});
   if(statement.startsWith('SELECT pg_try_advisory_lock')){
    assert(reserved);const id=values[0],held=!locks.has(id);
    if(held)locks.set(id,state.number);
    return [{held}];
   }
   if(statement.startsWith('SELECT pg_advisory_unlock')){
    assert.equal(locks.get(values[0]),state.number,'A connection tried to release another lock');
    locks.delete(values[0]);return [{pg_advisory_unlock:true}];
   }
   if(statement.startsWith('SELECT record FROM samson_storefront_signups'))return signups.has(values[0])?[{record:structuredClone(signups.get(values[0]))}]:[];
   if(statement.startsWith('SELECT record,plan_hash FROM samson_plan_enrollments')){
    const row=active.get(values[0]);return row?[{record:structuredClone(row.record),plan_hash:row.plan_hash}]:[];
   }
   if(statement.startsWith('SELECT id FROM samson_plan_enrollments'))return [...active.values()].filter(row=>row.signup_id===values[0]&&row.status!=='superseded').map(row=>({id:row.id}));
   if(statement.startsWith("UPDATE samson_plan_enrollments SET status='superseded'")){
    assert(state.transaction,'Superseding an agreement requires a transaction');
    const row=active.get(values[0]);assert.equal(locks.get(row.signup_id),state.number);
    if(!['approved','signed'].includes(row.status))return [];
    row.status='superseded';row.record.status='superseded';return [];
   }
   if(statement.startsWith('INSERT INTO samson_plan_enrollments')){
    assert(state.transaction,'Creating an agreement requires a transaction');
    assert.match(statement,/created_at,agreement_email_status\) VALUES\(\?,\?,\?,\?,\?,\?,'queued'\)$/,'Approval must queue its customer agreement email atomically');
    const [id,signup_id,plan_hash,status,record,created_at]=values;
    assert.equal(locks.get(signup_id),state.number);
    if(failInsert){failInsert=false;throw Error('Fictional insert failure')}
    assert(!active.has(id));assert(![...active.values()].some(row=>row.signup_id===signup_id&&row.status!=='superseded'),'Multiple current agreements');
    active.set(id,{id,signup_id,plan_hash,status,record:structuredClone(record),created_at,agreement_email_status:'queued'});return [];
   }
   if(statement.startsWith('UPDATE samson_plan_enrollments SET status=')){
    const [status,record,id,hash]=values,row=active.get(id);
    if(!row||row.plan_hash!==hash)return [];
    assert.equal(locks.get(row.signup_id),state.number);
    row.status=status;row.record=structuredClone(record);return [{id}];
   }
   throw Error('Unexpected database operation '+statement);
  };
  sql.json=value=>structuredClone(value);
  sql.unsafe=async statement=>{
   events.push({connection:state.number,statement});
   if(statement==='BEGIN'){assert.equal(state.transaction,null);state.transaction=cloneRows(rows);return []}
   if(statement==='ROLLBACK'){state.transaction=null;return []}
   assert.equal(statement,'COMMIT');assert(state.transaction);
   if(failCommit){failCommit=false;throw Error('Fictional commit failure')}
   rows=state.transaction;state.transaction=null;
   if(commitThenThrow){commitThenThrow=false;throw Error('Fictional lost commit response')}
   return [];
  };
  sql.release=()=>{assert(!state.released);assert(![...locks.values()].includes(state.number));state.released=true};
  sql.reserve=async()=>connection(true);
  return sql;
 }
 const fixture={sql:connection(),events,locks,connections,rows:()=>rows,failNextInsert:()=>{failInsert=true},failNextCommit:()=>{failCommit=true},loseNextCommitResponse:()=>{commitThenThrow=true}};
 currentDatabase=fixture;
 return fixture;
}

async function changeStatus(id,status,extra={}){
 const record=await store.readEnrollment(id);
 await store.withSignupLock(record.signupId,async sql=>store.saveEnrollment({...record,status,...extra},sql));
}

test('owner approval freezes the canonical quote and exact replay returns its original agreement',async()=>{
 const db=database(),result=await store.approvePlan(approvedInput),record=await store.readEnrollment(result.id);
 assert.match(result.id,/^[a-f0-9]{48}$/);assert.equal(result.status,'approved');assert.match(result.link,/#access=fictional/);
 assert.equal(record.signupId,signupId);assert.equal(record.customer.email,'sample@example.invalid');assert.equal(record.planHash,model.normalizeApprovedPlan(approvedInput).hash);
 assert.equal(record.plan.initialTaxCents,645);assert.equal(record.plan.initialTotalCents,9545);assert.equal(record.plan.monthlyTaxCents,355);assert.equal(record.plan.monthlyTotalCents,5255);assert.equal(record.signed,undefined);
 assert.equal(db.rows().get(result.id).agreement_email_status,'queued');
 assert.equal(record.paymentAttemptedAt,undefined);assert.equal(record.paymentId,undefined);assert.equal(record.subscriptionId,undefined);
 const before=structuredClone(db.rows().get(result.id));
 assert.deepEqual(await store.approvePlan({...approvedInput}),result);assert.deepEqual(db.rows().get(result.id),before);assert.equal(db.rows().size,1);
 assert.equal(db.locks.size,0);assert(db.connections.filter(connection=>connection.reserved).every(connection=>connection.released));
});

test('owner approval rejects incorrect manual tax before opening a transaction or queueing an email',async()=>{
 for(const patch of [{initialTaxCents:0},{monthlyTaxCents:0},{initialTaxCents:646},{monthlyTaxCents:354},{taxRateBasisPoints:0}]){
  const db=database();await assert.rejects(store.approvePlan({...approvedInput,...patch}),/Tax must match|approved plan summary or totals do not match/);
  assert.equal(db.rows().size,0);assert.equal(db.events.length,0);assert.equal(db.locks.size,0);
 }
 const db=database(),approved=await store.approvePlan({...approvedInput,initialTaxCents:645,monthlyTaxCents:355,taxRateBasisPoints:725});
 assert.equal(db.rows().get(approved.id).agreement_email_status,'queued');
});

test('a changed approved or signed quote gets a new identity and requires a new signature',async()=>{
 for(const priorStatus of ['approved','signed']){
  const db=database(),prior=await store.approvePlan(approvedInput);
  const signed={signerName:'Sample Owner',acceptedAt:'2026-12-11T14:00:00Z',planHash:db.rows().get(prior.id).plan_hash,electronicConsent:true,automaticBillingConsent:true};
  if(priorStatus==='signed')await changeStatus(prior.id,'signed',{signed});
  const replacement=await store.approvePlan({...approvedInput,monthlyServiceCents:5900});
  assert.notEqual(replacement.id,prior.id);assert.equal(db.rows().size,2);
  const old=await store.readEnrollment(prior.id),current=await store.currentEnrollment(signupId);
  assert.equal(old.status,'superseded');assert.equal(current.id,replacement.id);assert.notEqual(current.planHash,old.planHash);
  assert.equal(current.status,'approved');assert.equal(current.signed,undefined);assert.equal(current.paymentId,undefined);
  if(priorStatus==='signed')assert.deepEqual(old.signed,signed);
 }
});

test('owner price changes stop once payment or billing setup begins, while an exact approval replay stays idempotent',async()=>{
 for(const status of ['processing','setup_review','active']){
  const db=database(),prior=await store.approvePlan(approvedInput);
  await changeStatus(prior.id,status,{paymentAttemptedAt:'2026-12-11T14:01:00Z',...(status==='active'?{paymentId:'payment-fixture',subscriptionId:'subscription-fixture'}:{})});
  const before=structuredClone(db.rows().get(prior.id));
  await assert.rejects(store.approvePlan({...approvedInput,initialServiceCents:9900}),/payment or billing setup already exists/);
  assert.deepEqual(db.rows().get(prior.id),before);assert.equal(db.rows().size,1);
  const repeated=await store.approvePlan(approvedInput);assert.equal(repeated.id,prior.id);assert.equal(repeated.status,status);
 }
});

test('failed insertion or commit restores the previous current signed agreement',async()=>{
 for(const failure of ['failNextInsert','failNextCommit']){
  const db=database(),prior=await store.approvePlan(approvedInput),record=await store.readEnrollment(prior.id);
  await changeStatus(prior.id,'signed',{signed:{signerName:'Sample Owner',acceptedAt:'2026-12-11T14:00:00Z',planHash:record.planHash,electronicConsent:true,automaticBillingConsent:true}});
  const before=structuredClone(db.rows().get(prior.id));db[failure]();
  await assert.rejects(store.approvePlan({...approvedInput,monthlyServiceCents:5900}),/Fictional/);
  assert.equal(db.rows().size,1);assert.deepEqual(db.rows().get(prior.id),before);assert.equal((await store.currentEnrollment(signupId)).id,prior.id);
  assert(db.events.some(event=>event.statement==='ROLLBACK'));assert.equal(db.locks.size,0);
 }
});

test('a lost successful commit response is recovered by exact replay without another agreement',async()=>{
 const db=database();db.loseNextCommitResponse();
 await assert.rejects(store.approvePlan(approvedInput),/lost commit response/);
 assert.equal(db.rows().size,1);const stored=[...db.rows().values()][0];
 const repeated=await store.approvePlan(approvedInput);assert.equal(repeated.id,stored.id);assert.equal(db.rows().size,1);
});

test('the shared signup advisory lock blocks a concurrent update and always releases its own connection',async()=>{
 const db=database();let releaseFirst,enteredFirst;
 const entered=new Promise(resolve=>{enteredFirst=resolve}),blocked=new Promise(resolve=>{releaseFirst=resolve});
 const first=store.withSignupLock(signupId,async()=>{enteredFirst();await blocked;return 'first'});
 await entered;let secondRan=false;
 await assert.rejects(store.withSignupLock(signupId,async()=>{secondRan=true}),/already running/);assert.equal(secondRan,false);assert.equal(db.locks.size,1);
 assert.equal(await store.withSignupLock(otherSignupId,async()=> 'other'),'other');assert.equal(db.locks.size,1);
 releaseFirst();assert.equal(await first,'first');assert.equal(db.locks.size,0);
 await assert.rejects(store.withSignupLock(signupId,async()=>{throw Error('Fictional action failure')}),/action failure/);
 assert.equal(await store.withSignupLock(signupId,async()=> 'recovered'),'recovered');
 assert.equal(db.locks.size,0);assert(db.connections.filter(connection=>connection.reserved).every(connection=>connection.released));
});

test('trusted database hashes reject quote tampering before a read or save can use the plan',async()=>{
 for(const tamper of [
  row=>{row.record.plan.monthlyServiceCents++},
  row=>{row.record.planHash='f'.repeat(64)},
  row=>{row.plan_hash='f'.repeat(64)},
  row=>{const altered=model.normalizeApprovedPlan({...approvedInput,signupId:otherSignupId});row.record.plan=structuredClone(altered);row.record.planHash=altered.hash;row.plan_hash=altered.hash},
 ]){
  const db=database(),approved=await store.approvePlan(approvedInput);tamper(db.rows().get(approved.id));
  await assert.rejects(store.readEnrollment(approved.id));
 }
 const db=database(),approved=await store.approvePlan(approvedInput),record=await store.readEnrollment(approved.id);
 record.plan.monthlyTotalCents=1;const writes=db.events.length;
 await assert.rejects(store.saveEnrollment(record,db.sql));assert.equal(db.events.length,writes);
 await assert.rejects(store.readSignup('invalid-reference'));await assert.rejects(store.withSignupLock('invalid-reference',async()=>{}));
});
