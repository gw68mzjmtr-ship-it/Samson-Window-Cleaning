const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript'),crypto=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs'),pure=load('app/checkout/enrollment-pos.ts');
const fakeKey='fictional-reader-probe-key-'.repeat(4),stamp=Date.parse('2026-12-16T18:00:00Z');
const config={accessToken:'fictional-reader-token-do-not-output',applicationId:'sq0idp-reader-fictional',merchantId:'merchant-fictional',locationId:'location-fictional',callbackUrl:'https://probe.example/api/checkout/pos-return'};
const target=new Module('reader-probe-store');target.require=name=>name==='node:crypto'?crypto:name==='./enrollment-pos'?pure:(()=>{throw Error('Unexpected store dependency '+name)})();
target._compile('const process={env:{SAMSON_CHECKOUT_ACCESS_KEY:'+JSON.stringify(fakeKey)+'}};'+ts.transpileModule(fs.readFileSync('app/checkout/reader-probe-store.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'reader-probe-store.js');
const store=target.exports,generic=/Reader probe needs owner review/;
function fixture(id='a'.repeat(48)){
 const state=store.readerProbeState(id,stamp),auth=store.readReaderProbeState(state,stamp),createdAt=new Date(stamp).toISOString(),attempt={id,enrollmentId:id,reference:'READER-PROBE-'+id.slice(0,32),customerId:'OWNER-FICTIONAL',amountCents:100,createdAt};
 return {state,saved:{attempt,accountKey:store.readerProbeAccountKey(config),merchantId:config.merchantId,applicationId:config.applicationId,locationId:config.locationId,ownerLabel:'Fictional owner',stateHash:auth.stateHash,expiresAt:auth.expiresAt,status:'issued',hintHistory:[],competingProofs:[]}};
}
function proof(saved,paymentId='payment-one',orderId='order-one'){
 return {attemptId:saved.attempt.id,enrollmentId:saved.attempt.id,reference:saved.attempt.reference,customerId:saved.attempt.customerId,amountCents:100,currency:'USD',merchantId:config.merchantId,applicationId:config.applicationId,locationId:config.locationId,paymentId,orderId,entryMethod:'CONTACTLESS',paidAt:new Date(stamp+1000).toISOString(),verifiedAt:new Date(stamp+2000).toISOString(),receiptUrl:'https://squareup.com/receipt/preview/private-fixture',card:{fingerprint:'private-fingerprint-do-not-retain'}};
}
function database(){
 const rows=new Map(),claims=new Map(),enrollments=new Map(),events=[];let snapshot,held=false,failStage;
 const fail=stage=>{if(failStage===stage){failStage=undefined;throw Error('Fictional '+stage+' error')}};
 function claim(kind,id,environment,merchant,payment,order){
  fail('claim');const key=kind+':'+id,prior=claims.get(key),next={owner_kind:kind,owner_id:id,environment,merchant_id:merchant,payment_id:payment,order_id:order};
  if(prior){assert.deepEqual(prior,next,'Existing owner must retain full tuple');return}
  if([...claims.values()].some(row=>row.environment===environment&&row.merchant_id===merchant&&(row.payment_id===payment||row.order_id===order)))throw Error('Fictional global payment/order collision');
  claims.set(key,next);
 }
 const sql=async(strings,...values)=>{
  const query=strings.join('?').replace(/\s+/g,' ').trim();events.push({query,values:structuredClone(values)});
  if(query.startsWith('SELECT pg_try_advisory_lock')){const result=!held;if(result)held=true;return [{held:result}]}
  if(query.startsWith('SELECT pg_advisory_unlock')){held=false;return []}
  if(query.startsWith('SELECT * FROM samson_reader_probes WHERE id='))return rows.has(values[0])?[structuredClone(rows.get(values[0]))]:[];
  if(query.startsWith('SELECT * FROM samson_reader_probes WHERE account_key='))return [...rows.values()].filter(row=>row.account_key===values[0]).map(row=>structuredClone(row));
  if(query.startsWith('INSERT INTO samson_reader_probes')){
   assert(snapshot,'Issuance must commit atomically');fail('insert');const [id,accountKey,merchant,application,location,customer,label,record,stateHash,expires,created]=values;
   if(rows.has(id)||[...rows.values()].some(row=>row.account_key===accountKey||row.merchant_id===merchant&&row.application_id===application&&row.location_id===location))throw Error('Fictional one-shot account collision');
   rows.set(id,{id,account_key:accountKey,environment:'production',merchant_id:merchant,application_id:application,location_id:location,customer_id:customer,owner_label:label,amount_cents:100,currency:'USD',record,state_hash:stateHash,expires_at:expires,status:'issued',created_at:created,callback_order_history:[],competing_proofs:[]});return [];
  }
  if(query.startsWith("SELECT public.samson_claim_square_payment('reader-probe'")){assert(snapshot,'Claim and proof share transaction');claim('reader-probe',values[0],'production',values[1],values[2],values[3]);return []}
  if(query.startsWith('INSERT INTO samson_enrollment_initial_payments')){const [id,environment,merchant,payment,order]=values;claim('enrollment',id,environment,merchant,payment,order);enrollments.set(id,{environment,merchant,payment,order});return []}
  if(query.startsWith('UPDATE samson_reader_probes')){
   if(query.includes('SET callback_order_id=')&&query.includes('consumed_at=')){
    const [candidate,at,id]=values,row=rows.get(id);if(!row||row.consumed_at||row.proof)return [];row.callback_order_id=candidate;row.consumed_at=at;row.status='review';fail('consume-after');return [{id}];
   }
   if(query.includes('SET callback_order_id=')){
    const [candidate,history,id]=values,row=rows.get(id);if(!row||row.proof)return [];row.callback_order_id=candidate;row.callback_order_history=history;row.status='review';return [{id}];
   }
   if(query.includes('SET proof=')){
    assert(snapshot);fail('proof');const [next,id]=values,row=rows.get(id);if(!row||row.proof)return [];const bound=claims.get('reader-probe:'+id);assert(bound&&bound.payment_id===next.paymentId&&bound.order_id===next.orderId);row.proof=next;row.status='verified';return [{id}];
   }
   if(query.includes('SET competing_proofs=')){
    const [entries,at,id]=values,row=rows.get(id);if(!row||!row.proof)return [];row.competing_proofs=entries;row.conflict_at=row.conflict_at||at;row.status='review';return [{id}];
   }
   if(query.includes("SET status='review'")){const row=rows.get(values[0]);if(row)row.status='review';return []}
   if(query.includes("SET status='verified'")){const row=rows.get(values[0]);if(!row||!row.proof||row.conflict_at)return [];row.status='verified';return [{id:values[0]}]}
  }
  throw Error('Unexpected mock-only probe SQL '+query);
 };
 sql.json=value=>structuredClone(value);sql.reserve=async()=>sql;sql.release=()=>{};
 sql.unsafe=async query=>{
  events.push({query,values:[]});if(query==='BEGIN'){assert(!snapshot);snapshot={rows:structuredClone([...rows]),claims:structuredClone([...claims]),enrollments:structuredClone([...enrollments])}}
  else if(query==='COMMIT'){assert(snapshot);fail('commit-before');snapshot=undefined;fail('commit-after')}
  else if(query==='ROLLBACK'){if(snapshot){for(const [map,key]of [[rows,'rows'],[claims,'claims'],[enrollments,'enrollments']]){map.clear();for(const [id,row]of snapshot[key])map.set(id,row)}snapshot=undefined}}
  else throw Error('Unexpected raw SQL');
 };
 return {sql,rows,claims,enrollments,events,claim,fail:stage=>failStage=stage,hold:value=>held=value};
}
module.exports={store,pure,config,stamp,fixture,proof,database,fakeKey,generic};

if(require.main===module){
test('probe state purpose rejects enrollment state, tampering, expiry and key confusion',()=>{
 const f=fixture(),auth=store.readReaderProbeState(f.state,stamp);assert.equal(auth.id,f.saved.attempt.id);assert.match(f.state,/^reader-probe-v1\./);assert.equal(auth.stateHash,f.saved.stateHash);
 for(const value of [f.state.replace('reader-probe-v1','samson-pos-return-v1'),f.state.replace('a'.repeat(48),'b'.repeat(48)),f.state.slice(0,-1)+'!',f.state.split('.').slice(1).join('.'),null])assert.throws(()=>store.readReaderProbeState(value,stamp),generic);
 assert.throws(()=>store.readReaderProbeState(f.state,stamp+1800001),generic);assert.throws(()=>store.readerProbeState('bad',stamp),generic);
});
test('one-shot account identity survives token and callback rotation but isolates account fields',()=>{
 const value=store.readerProbeAccountKey(config);assert.equal(value,store.readerProbeAccountKey({...config,accessToken:'rotated',callbackUrl:'https://other.example/callback'}));for(const patch of [{merchantId:'other'},{applicationId:'other'},{locationId:'other'}])assert.notEqual(value,store.readerProbeAccountKey({...config,...patch}));assert.throws(()=>store.readerProbeAccountKey({...config,sandbox:true}),generic);
});
test('durable issuance and proof are fixed $1/self identity and keep only safe provider proof fields',async()=>{
 const db=database(),f=fixture();await store.insertReaderProbe(f.saved,db.sql);let current=await store.readReaderProbe(f.saved.attempt.id,db.sql,stamp);assert.equal(current.attempt.amountCents,100);assert.equal(current.attempt.id,current.attempt.enrollmentId);await store.consumeReaderProbe(current,'order-one',db.sql,stamp);current=await store.readReaderProbe(f.saved.attempt.id,db.sql,stamp);await store.commitReaderProbeProof(current,proof(current),db.sql,config);current=await store.readReaderProbe(f.saved.attempt.id,db.sql,stamp);assert.equal(current.status,'verified');assert.equal(db.claims.size,1);assert.equal(current.proof.receiptUrl,undefined);assert.equal(current.proof.card,undefined);assert(!JSON.stringify(current.proof).includes('fingerprint'));
});
test('proof rejects wrong customer gross account route method or candidate before a transaction',async()=>{
 for(const patch of [{amountCents:101},{currency:'CAD'},{customerId:'OTHER'},{enrollmentId:'c'.repeat(48)},{reference:'OTHER'},{merchantId:'OTHER'},{entryMethod:'KEYED'},{orderId:'../other'}]){const db=database(),f=fixture();await store.insertReaderProbe(f.saved,db.sql);await store.consumeReaderProbe(f.saved,'order-one',db.sql,stamp);const current=await store.readReaderProbe(f.saved.attempt.id,db.sql,stamp),before=db.events.length;await assert.rejects(()=>store.commitReaderProbeProof(current,{...proof(current),...patch},db.sql,config),generic);assert.equal(db.events.length,before);assert.equal(db.claims.size,0)}
});
test('failed claim or proof and pre-commit failures roll back both ownership and probe proof',async()=>{
 for(const stage of ['claim','proof','commit-before']){const db=database(),f=fixture();await store.insertReaderProbe(f.saved,db.sql);await store.consumeReaderProbe(f.saved,'order-one',db.sql,stamp);db.fail(stage);const current=await store.readReaderProbe(f.saved.attempt.id,db.sql,stamp);await assert.rejects(()=>store.commitReaderProbeProof(current,proof(current),db.sql,config),generic);assert.equal(db.claims.size,0);assert.equal(db.rows.get(current.attempt.id).proof,undefined);assert.equal(db.rows.get(current.attempt.id).status,'review')}
});
test('lost proof COMMIT response leaves one authoritative claim and durable verified proof',async()=>{
 const db=database(),f=fixture();await store.insertReaderProbe(f.saved,db.sql);await store.consumeReaderProbe(f.saved,'order-one',db.sql,stamp);const current=await store.readReaderProbe(f.saved.attempt.id,db.sql,stamp);db.fail('commit-after');await assert.rejects(()=>store.commitReaderProbeProof(current,proof(current),db.sql,config),generic);assert.equal(db.claims.size,1);assert.equal((await store.readReaderProbe(current.attempt.id,db.sql,stamp)).status,'verified');assert.equal(current.proof,undefined);
});
test('a malformed verified row without retained proof is rejected rather than displayed as verified',async()=>{
 const db=database(),f=fixture();await store.insertReaderProbe(f.saved,db.sql);db.rows.get(f.saved.attempt.id).status='verified';
 await assert.rejects(()=>store.readReaderProbe(f.saved.attempt.id,db.sql,stamp),generic);await assert.rejects(()=>store.readAccountReaderProbe(f.saved.accountKey,db.sql,stamp),generic);
});
test('enrollment insertion trigger simulation prevents cross-owner payment or order reuse in both directions',async()=>{
 for(const enrollmentFirst of [true,false])for(const shared of ['payment','order']){
  const db=database(),f=fixture();await store.insertReaderProbe(f.saved,db.sql);await store.consumeReaderProbe(f.saved,'order-one',db.sql,stamp);const current=await store.readReaderProbe(f.saved.attempt.id,db.sql,stamp),p=proof(current),payment=shared==='payment'?p.paymentId:'different-payment',order=shared==='order'?p.orderId:'different-order',enrollment='c'.repeat(48);
  if(enrollmentFirst){await db.sql`INSERT INTO samson_enrollment_initial_payments VALUES(${enrollment},${'production'},${config.merchantId},${payment},${order})`;await assert.rejects(()=>store.commitReaderProbeProof(current,p,db.sql,config),generic);assert.equal(db.rows.get(current.attempt.id).proof,undefined)}
  else{await store.commitReaderProbeProof(current,p,db.sql,config);await assert.rejects(()=>db.sql`INSERT INTO samson_enrollment_initial_payments VALUES(${enrollment},${'production'},${config.merchantId},${payment},${order})`,/collision/)}
  assert.equal(db.claims.size,1);
 }
});
test('migration atomically locks/backfills and guards all claim ownership and probe issuance transitions',()=>{
 const migrationSource=fs.readFileSync('database/017-reader-probe.sql','utf8');
 assert.match(migrationSource,/amountCents'\)::integer=100\) IS TRUE/);
 assert.match(migrationSource,/amountCents'\)::integer=100\) IS NOT TRUE THEN/);
 const sql=fs.readFileSync('database/017-reader-probe.sql','utf8');assert.match(sql,/\bBEGIN;/);assert.match(sql,/COMMIT;\s*$/);assert.match(sql,/pg_advisory_xact_lock/);assert(sql.indexOf('LOCK TABLE public.samson_enrollment_initial_payments')<sql.indexOf('-- Backfill'));assert(sql.indexOf('samson_enrollment_initial_payment_claim BEFORE INSERT')<sql.lastIndexOf('COMMIT;'));
 for(const text of ['PRIMARY KEY(owner_kind,owner_id)','UNIQUE(environment,merchant_id,payment_id)','UNIQUE(environment,merchant_id,order_id)','UNIQUE(environment,merchant_id,application_id,location_id)','ON CONFLICT(owner_kind,owner_id) DO NOTHING'])assert(sql.includes(text));assert(!/DO\s+UPDATE/i.test(sql));for(const field of ['environment','merchant_id','payment_id','order_id'])assert(sql.includes('existing.'+field+' IS DISTINCT FROM'));
 assert.match(sql,/BEFORE UPDATE OR DELETE ON public.samson_square_payment_claims/);assert.match(sql,/BEFORE UPDATE OR DELETE ON public.samson_enrollment_initial_payments/);assert.match(sql,/BEFORE INSERT OR UPDATE OR DELETE ON public.samson_reader_probes/);assert.match(sql,/BEFORE TRUNCATE ON public.samson_square_payment_claims/);assert.match(sql,/A reader probe must start as one unused issuance/);assert.match(sql,/Reader probe proof has no matching payment claim/);assert.match(sql,/CHECK \(status<>'verified' OR proof IS NOT NULL\)/);assert.match(sql,/NEW\.status='verified' AND NEW\.proof IS NULL/);assert.match(sql,/Verified reader probe requires retained proof/);
});
}
