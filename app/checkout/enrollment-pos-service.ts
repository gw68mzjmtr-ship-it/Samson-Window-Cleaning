import {createHash,randomBytes} from 'node:crypto';
import {verifyApprovedPlan} from './approved-plan-model';
import {buildEnrollmentPosLaunch,normalizeEnrollmentPosAttempt,parseEnrollmentPosCallback,type EnrollmentPos,type EnrollmentPosProof} from './enrollment-pos';
import {assertPosAttempt,commitPosProof,liveEnrollmentPos,markPosReview,posAccountKey,posCallbackPath,posState,readPosAttempt,readPosState,type PosCompetingProof,type SavedPosAttempt} from './enrollment-pos-store';
import {assertRecurringCardAuthorization,assertSignedEnrollment,completeEnrollmentBilling,ensureMappedEnrollmentCustomer} from './enrollment-service';
import {readEnrollment,saveEnrollment,withSignupLock,type Enrollment,type EnrollmentSql} from './enrollment-store';
import {liveEnrollmentSquare,requireFutureEnrollmentStart,type EnrollmentSquare} from './enrollment-square';
import {posCheckoutReady} from './enrollment-features';
import {checkoutOrigin} from './security';
import {sharedDatabase} from '../zoho-trial/runtime-store';

export type EnrollmentPosRuntime={square?:EnrollmentSquare;now?:()=>number;database?:EnrollmentSql};
const problem=()=>Error('The saved in-person payment needs Samson review. Do not make another payment.');
const orderId=(value:unknown)=>{if(typeof value!=='string'||!/^[-A-Za-z0-9_:]{1,192}$/.test(value))throw problem();return value};
const rollback=async(sql:EnrollmentSql)=>{try{await sql.unsafe('ROLLBACK')}catch{}};
function sameAccount(pos:EnrollmentPos,square:EnrollmentSquare){
 if(!!pos.config.sandbox!==!!square.config.sandbox)throw problem();
 if(pos.config.applicationId!==square.config.applicationId||pos.config.locationId!==square.config.locationId||pos.config.merchantId!==square.config.merchantId||pos.config.callbackUrl!==checkoutOrigin()+posCallbackPath)throw problem();
}
function approved(record:Enrollment){verifyApprovedPlan(record.plan,record.planHash);assertSignedEnrollment(record);if(record.status==='superseded'||record.posConflictAt)throw problem()}
async function currentIdentity(record:Enrollment,sql:EnrollmentSql,pos:EnrollmentPos){
 const rows=await sql`SELECT environment,merchant_id,payment_id,order_id FROM samson_enrollment_initial_payments WHERE enrollment_id=${record.id}`;
 if(rows.length!==1||rows[0].environment!==(pos.config.sandbox?'sandbox':'production')||rows[0].merchant_id!==pos.config.merchantId||rows[0].payment_id!==record.paymentId)throw problem();
 return {paymentId:orderId(rows[0].payment_id),orderId:orderId(rows[0].order_id)};
}
async function conflict(record:Enrollment,saved:SavedPosAttempt,proof:EnrollmentPosProof,sql:EnrollmentSql,pos:EnrollmentPos,now:number){
 assertPosAttempt(record,saved,pos.config);
 if(saved.status!=='verified'||proof.attemptId!==saved.attempt.id||proof.enrollmentId!==record.id||proof.reference!==saved.attempt.reference||proof.customerId!==record.customerId||proof.amountCents!==record.plan.initialTotalCents||proof.currency!=='USD'||proof.merchantId!==pos.config.merchantId||proof.applicationId!==pos.config.applicationId||proof.locationId!==pos.config.locationId)throw problem();
 const entry:PosCompetingProof={attemptId:proof.attemptId,enrollmentId:proof.enrollmentId,reference:proof.reference,orderId:orderId(proof.orderId),paymentId:orderId(proof.paymentId),customerId:proof.customerId,merchantId:proof.merchantId,locationId:proof.locationId,applicationId:proof.applicationId,environment:pos.config.sandbox?'sandbox':'production',amountCents:proof.amountCents,currency:'USD',paidAt:proof.paidAt,verifiedAt:proof.verifiedAt};
 const entries=[...(saved.competingProofs||[])];
 if(!entries.some(item=>item.environment===entry.environment&&item.merchantId===entry.merchantId&&item.orderId===entry.orderId&&item.paymentId===entry.paymentId)&&entries.length<4)entries.push(entry);
 const next:Enrollment={...record,posConflictAt:new Date(now).toISOString(),status:'setup_review',lastError:'A second in-person payment was confirmed. Samson needs to review both payments. Do not pay again.'};
 await sql.unsafe('BEGIN');
 try{
  const rows=await sql`UPDATE samson_enrollment_pos_attempts SET competing_proofs=${sql.json(entries)},updated_at=now() WHERE id=${saved.attempt.id} AND status='verified' RETURNING id`;
  if(rows.length!==1)throw problem();
  await saveEnrollment(next,sql);await sql.unsafe('COMMIT');
 }catch{await rollback(sql);throw problem()}
}
async function reviewCurrent(id:string,sql:EnrollmentSql,paid=false){
 const record=await readEnrollment(id,sql);
 if(record.status==='superseded')throw problem();
 await markPosReview(record,sql);
 if(paid||record.paymentId){record.lastError='Your initial payment was received. Monthly billing setup needs Samson review. Do not pay again.';await saveEnrollment(record,sql)}
 return record;
}
async function finish(record:Enrollment,sql:EnrollmentSql,pos:EnrollmentPos,runtime:EnrollmentPosRuntime){
 if(record.status==='active')return;
 if(!posCheckoutReady()){await reviewCurrent(record.id,sql,true);return}
 try{
  approved(record);assertRecurringCardAuthorization(record);
  if(!record.subscriptionAttemptedAt&&!record.subscriptionId)requireFutureEnrollmentStart(record.plan.nextBillingDate,(runtime.now||Date.now)());
  const square=runtime.square||liveEnrollmentSquare();sameAccount(pos,square);
  await completeEnrollmentBilling(record,sql,square);
 }catch{
  const current=await readEnrollment(record.id,sql);
  if(current.status!=='active'||current.posConflictAt)await reviewCurrent(current.id,sql,true);
 }
}

/** Owner authorization and same-origin POST checks belong to the calling route. */
export async function launchEnrollmentPos(id:string,input:Record<string,unknown>,injectedPos?:EnrollmentPos,runtime:EnrollmentPosRuntime={}){
 if(!posCheckoutReady())throw problem();
 const database=runtime.database||sharedDatabase(),existing=await readEnrollment(id,database),now=runtime.now||Date.now;
 return withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(id,sql);approved(record);
  if(input.hash!==record.planHash||record.status!=='signed'||record.delivery!=='onsite'||record.initialRoute!=='pos'||record.posAttemptId||record.posAttemptedAt||record.paymentAttemptedAt||record.paymentId||record.subscriptionAttemptedAt||record.subscriptionId||record.cardStoreReview)throw problem();
  requireFutureEnrollmentStart(record.plan.nextBillingDate,now());assertRecurringCardAuthorization(record);
  if(!record.cardId)throw problem();
  const pos=injectedPos||liveEnrollmentPos(),square=runtime.square||liveEnrollmentSquare();sameAccount(pos,square);
  if(pos.config.sandbox)throw problem();
  await square.confirmCapabilities();
  await ensureMappedEnrollmentCustomer(record,sql,square);
  if(!record.customerId)throw problem();
  await square.verifyRecurringCard(record.id,record.customerId,record.cardId);
  await pos.confirmCapabilities();
  if(!posCheckoutReady())throw problem();
  requireFutureEnrollmentStart(record.plan.nextBillingDate,now());
  const at=now(),createdAt=new Date(at).toISOString(),attemptId=randomBytes(24).toString('hex'),state=posState(attemptId,at),stateData=readPosState(state,at);
  const attempt=normalizeEnrollmentPosAttempt({id:attemptId,enrollmentId:record.id,reference:'POS-'+createHash('sha256').update('samson-pos-attempt-v1:'+attemptId).digest('hex').slice(0,32),customerId:record.customerId,amountCents:record.plan.initialTotalCents,createdAt},at);
  const next:Enrollment={...record,initialRouteReservedAt:record.initialRouteReservedAt||createdAt,paymentAttemptedAt:createdAt,posAttemptId:attemptId,posAttemptedAt:createdAt,status:'processing'};delete next.lastError;
  await sql.unsafe('BEGIN');
  try{
   await sql`INSERT INTO samson_enrollment_pos_attempts(id,enrollment_id,account_key,state_hash,expires_at,status,record,created_at) VALUES(${attemptId},${record.id},${posAccountKey(pos.config)},${stateData.stateHash},${stateData.expiresAt},'issued',${sql.json(attempt)},${createdAt})`;
   await saveEnrollment(next,sql);
   await sql.unsafe('COMMIT');
  }catch{await rollback(sql);throw problem()}
  // A lost commit response never reaches this point and never returns the URL.
  // This method cannot reproduce a URL for a previously issued attempt.
  try{return {launchUrl:buildEnrollmentPosLaunch(attempt,state,pos.config,at)}}catch{await reviewCurrent(record.id,sql);throw problem()}
 },database);
}

async function claim(record:Enrollment,saved:SavedPosAttempt,candidate:string|undefined,sql:EnrollmentSql,now:number){
 await sql.unsafe('BEGIN');
 try{
  const rows=await sql`UPDATE samson_enrollment_pos_attempts SET callback_order_id=${candidate||null},consumed_at=${new Date(now).toISOString()},status='review',updated_at=now() WHERE id=${saved.attempt.id} AND consumed_at IS NULL RETURNING id`;
  if(rows.length!==1)throw problem();
  const next:Enrollment={...record,status:'setup_review',lastError:'Your in-person payment result needs Samson review. Do not pay again or reopen the Square payment link.'};
  await saveEnrollment(next,sql);await sql.unsafe('COMMIT');
  return next;
 }catch{await rollback(sql);throw problem()}
}

async function verifyAndBind(record:Enrollment,saved:SavedPosAttempt,candidate:string,sql:EnrollmentSql,pos:EnrollmentPos,runtime:EnrollmentPosRuntime){
 let proof:EnrollmentPosProof;
 try{proof=await pos.verifyOrder(saved.attempt,candidate)}catch{await reviewCurrent(record.id,sql);return record.id}
 try{await commitPosProof(record,saved,proof,sql,pos.config)}catch{
  // COMMIT may have succeeded even if its response was lost. Read the durable
  // record, attempt and ledger before deciding; never save the stale input.
  const current=await readEnrollment(record.id,sql),durable=await readPosAttempt(saved.attempt.id,sql);
  try{
   assertPosAttempt(current,durable,pos.config);
   const bound=await currentIdentity(current,sql,pos);
   if(durable.status!=='verified'||bound.orderId!==candidate||bound.paymentId!==proof.paymentId)throw problem();
   record=current;saved=durable;
  }catch{await reviewCurrent(current.id,sql);return current.id}
 }
 // Reload even after an acknowledged commit so future billing sees only the
 // committed payment/card/attempt state, including any persisted conflict.
 const current=await readEnrollment(record.id,sql),durable=await readPosAttempt(saved.attempt.id,sql);
 assertPosAttempt(current,durable,pos.config);
 const bound=await currentIdentity(current,sql,pos);
 if(durable.status!=='verified'||bound.orderId!==candidate||bound.paymentId!==proof.paymentId)throw problem();
 await finish(current,sql,pos,runtime);return current.id;
}

/** Public callback: the HMAC state is authenticated before any database lookup. */
export async function receiveEnrollmentPosCallback(input:unknown,injectedPos?:EnrollmentPos,runtime:EnrollmentPosRuntime={}):Promise<string>{
 let value=input;
 if(typeof input==='string'){
  if(input.length>8192)throw problem();
  try{value=JSON.parse(input)}catch{throw problem()}
 }
 if(!value||typeof value!=='object'||Array.isArray(value))throw problem();
 const callback=value as Record<string,unknown>,now=runtime.now||Date.now,authenticated=readPosState(callback.state,now());
 const database=runtime.database||sharedDatabase(),first=await readPosAttempt(authenticated.attemptId,database),existing=await readEnrollment(first.attempt.enrollmentId,database);
 try{return await withSignupLock(existing.signupId,async sql=>{
  let record=await readEnrollment(existing.id,sql),saved=await readPosAttempt(authenticated.attemptId,sql);
  const pos=injectedPos||liveEnrollmentPos();approved(record);assertPosAttempt(record,saved,pos.config);
  if(saved.stateHash!==authenticated.stateHash||saved.expiresAt!==authenticated.expiresAt||Date.parse(saved.expiresAt)<now())throw problem();
  let candidate:string|undefined;
  try{candidate=parseEnrollmentPosCallback(callback,callback.state as string).orderId}catch{}
  if(saved.status==='verified'){
   await currentIdentity(record,sql,pos);
   // A callback order ID is untrusted. Replaying a different hint must not
   // downgrade a verified enrollment or turn a forged ID into financial conflict.
   return record.id;
  }
  if(saved.consumedAt){
   return record.id;
  }
  try{record=await claim(record,saved,candidate,sql,now())}catch{
   // A consumed state can never be made launchable or retried through a public
   // callback after an uncertain claim commit. Only owner recovery can proceed.
   const durable=await readPosAttempt(saved.attempt.id,sql);
   if(!durable.consumedAt)throw problem();
   return (await readEnrollment(record.id,sql)).id;
  }
  saved=await readPosAttempt(saved.attempt.id,sql);
  if(!candidate)return record.id;
  return verifyAndBind(record,saved,candidate,sql,pos,runtime);
 },database)}catch{
  // A duplicate can arrive while the first request holds the signup lock, or a
  // connection can fail after a durable claim. A fresh read may report that
  // result, but never performs a second verification or billing operation.
  const saved=await readPosAttempt(authenticated.attemptId,database),record=await readEnrollment(existing.id,database),pos=injectedPos||liveEnrollmentPos();
  approved(record);assertPosAttempt(record,saved,pos.config);
  if(saved.stateHash!==authenticated.stateHash||saved.expiresAt!==authenticated.expiresAt||Date.parse(saved.expiresAt)<now()||(!saved.consumedAt&&saved.status!=='verified'))throw problem();
  return record.id;
 }
}

/** Owner-only reconciliation of an existing attempt; never launches or charges. */
export async function recoverEnrollmentPos(id:string,input:Record<string,unknown>,injectedPos?:EnrollmentPos,runtime:EnrollmentPosRuntime={}):Promise<string>{
 if(input.confirmed!==true)throw problem();
 const candidate=orderId(input.orderId),database=runtime.database||sharedDatabase(),existing=await readEnrollment(id,database),now=runtime.now||Date.now;
 return withSignupLock(existing.signupId,async sql=>{
  let record=await readEnrollment(id,sql);approved(record);
  if(input.hash!==record.planHash||!record.posAttemptId)throw problem();
  let saved=await readPosAttempt(record.posAttemptId,sql);const pos=injectedPos||liveEnrollmentPos();assertPosAttempt(record,saved,pos.config);
  if(saved.status==='verified'){
   const bound=await currentIdentity(record,sql,pos);
   let proof:EnrollmentPosProof;
   try{proof=await pos.verifyOrder(saved.attempt,candidate)}catch{
    // A wrong owner-entered ID is still only a hint. Keep the known financial
    // state unchanged; a failed verification cannot prove a second payment.
    if(candidate===bound.orderId)await reviewCurrent(record.id,sql,true);
    return record.id;
   }
   if(proof.orderId!==bound.orderId||proof.paymentId!==bound.paymentId){await conflict(record,saved,proof,sql,pos,now());return record.id}
   await finish(record,sql,pos,runtime);return record.id;
  }
  // Correction is owner-only and permitted only before any verified ledger.
  // Preserve each earlier hint while keeping the original launch lock intact.
  const prior=await sql`SELECT environment,merchant_id,payment_id,order_id FROM samson_enrollment_initial_payments WHERE enrollment_id=${record.id}`;
  if(prior.length||record.paymentId)throw problem();
  if(saved.consumedAt&&saved.callbackOrderId!==candidate){
   const history=[...(saved.callbackOrderHistory||[])];
   if(saved.callbackOrderId&&!history.includes(saved.callbackOrderId))history.push(saved.callbackOrderId);
   if(history.length>16)throw problem();
   const rows=await sql`UPDATE samson_enrollment_pos_attempts SET callback_order_id=${candidate},callback_order_history=${sql.json(history)},updated_at=now() WHERE id=${saved.attempt.id} AND status<>'verified' RETURNING id`;
   if(rows.length!==1)throw problem();
   saved=await readPosAttempt(saved.attempt.id,sql);
  }
  if(!saved.consumedAt){
   try{record=await claim(record,saved,candidate,sql,now())}catch{
    saved=await readPosAttempt(saved.attempt.id,sql);record=await readEnrollment(id,sql);
    if(!saved.consumedAt||saved.callbackOrderId!==candidate)throw problem();
   }
  }
  saved=await readPosAttempt(saved.attempt.id,sql);
  return verifyAndBind(record,saved,candidate,sql,pos,runtime);
 },database);
}
