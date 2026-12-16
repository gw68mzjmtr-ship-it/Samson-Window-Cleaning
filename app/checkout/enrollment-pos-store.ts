import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {checkoutOrigin} from './security';
import {liveSquareConfig} from './square';
import {EnrollmentPos,type EnrollmentPosAttempt,type EnrollmentPosConfig,type EnrollmentPosProof} from './enrollment-pos';
import type {Enrollment,EnrollmentSql} from './enrollment-store';
import {saveEnrollment} from './enrollment-store';

export const posCallbackPath='/api/checkout/pos-return';
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const problem=()=>Error('The saved in-person payment needs Samson review. Do not make another payment.');
function stateKey(){const key=process.env.SAMSON_CHECKOUT_ACCESS_KEY;if(!key||key.length<43)throw problem();return key}
export function posAccountKey(config:EnrollmentPosConfig){return digest(JSON.stringify([config.sandbox?'sandbox':'production',config.merchantId,config.applicationId,config.locationId,config.callbackUrl]))}
export function liveEnrollmentPos(){const config=liveSquareConfig();if(!config.applicationId)throw problem();return new EnrollmentPos({...config,applicationId:config.applicationId,callbackUrl:checkoutOrigin()+posCallbackPath})}
export function posState(attemptId:string,now=Date.now()){
 if(!/^[a-f0-9]{48}$/.test(attemptId))throw problem();
 const expiry=String(Math.floor(now/1000)+1800),body=attemptId+'.'+expiry;
 return body+'.'+createHmac('sha256',stateKey()).update('samson-pos-return-v1:'+body).digest('base64url');
}
export function readPosState(value:unknown,now=Date.now()){
 if(typeof value!=='string'||!/^([a-f0-9]{48})\.(\d{10})\.([A-Za-z0-9_-]{43})$/.test(value))throw problem();
 const [attemptId,expiry,signature]=value.split('.');
 if(Number(expiry)<now/1000||Number(expiry)>now/1000+1801)throw problem();
 const expected=createHmac('sha256',stateKey()).update('samson-pos-return-v1:'+attemptId+'.'+expiry).digest(),actual=Buffer.from(signature,'base64url');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw problem();
 return {attemptId,expiresAt:new Date(Number(expiry)*1000).toISOString(),stateHash:digest(value)};
}
export type PosCompetingProof=Pick<EnrollmentPosProof,'attemptId'|'enrollmentId'|'reference'|'orderId'|'paymentId'|'customerId'|'merchantId'|'locationId'|'applicationId'|'amountCents'|'currency'|'paidAt'|'verifiedAt'>&{environment:'production'|'sandbox'};
export type SavedPosAttempt={attempt:EnrollmentPosAttempt;accountKey:string;stateHash:string;expiresAt:string;status:'issued'|'review'|'verified';callbackOrderId?:string;consumedAt?:string;callbackOrderHistory?:string[];competingProofs?:PosCompetingProof[]};
export async function readPosAttempt(id:string,sql:EnrollmentSql):Promise<SavedPosAttempt>{
 if(!/^[a-f0-9]{48}$/.test(id))throw problem();
 const rows=await sql`SELECT record,account_key,state_hash,expires_at,status,callback_order_id,consumed_at,callback_order_history,competing_proofs FROM samson_enrollment_pos_attempts WHERE id=${id}`;
 if(rows.length!==1||rows[0].record.id!==id)throw problem();
 const history=rows[0].callback_order_history;
 if(history!==undefined&&(!Array.isArray(history)||history.length>16||history.some(value=>typeof value!=='string'||!/^[-A-Za-z0-9_:]{1,192}$/.test(value))))throw problem();
 const proofs=rows[0].competing_proofs;
 if(proofs!==undefined&&(!Array.isArray(proofs)||proofs.length>4))throw problem();
 return {attempt:rows[0].record,accountKey:rows[0].account_key,stateHash:rows[0].state_hash,expiresAt:new Date(rows[0].expires_at).toISOString(),status:rows[0].status,...(rows[0].callback_order_id?{callbackOrderId:rows[0].callback_order_id}:{}),...(rows[0].consumed_at?{consumedAt:new Date(rows[0].consumed_at).toISOString()}:{}),...(history?.length?{callbackOrderHistory:[...history]}:{}),...(proofs?.length?{competingProofs:proofs}: {})};
}
export function assertPosAttempt(record:Enrollment,saved:SavedPosAttempt,config:EnrollmentPosConfig){
 if(!['processing','setup_review','active'].includes(record.status)||record.posConflictAt||record.initialRoute!=='pos'||record.delivery!=='onsite'||record.posAttemptId!==saved.attempt.id||record.id!==saved.attempt.enrollmentId||record.customerId!==saved.attempt.customerId||record.plan.initialTotalCents!==saved.attempt.amountCents||saved.accountKey!==posAccountKey(config)||!record.posAttemptedAt||record.posAttemptedAt!==saved.attempt.createdAt)throw problem();
}
export async function markPosReview(record:Enrollment,sql:EnrollmentSql){
 record.status='setup_review';record.lastError='Your in-person payment result needs Samson review. Do not pay again or reopen the Square payment link.';
 if(record.posAttemptId)await sql`UPDATE samson_enrollment_pos_attempts SET status='review',updated_at=now() WHERE id=${record.posAttemptId} AND status<>'verified'`;
 await saveEnrollment(record,sql);
}
/** Proof and the enrollment's payment identity are one transaction; issuance is never rolled back here. */
export async function commitPosProof(record:Enrollment,saved:SavedPosAttempt,proof:EnrollmentPosProof,sql:EnrollmentSql,config:EnrollmentPosConfig){
 assertPosAttempt(record,saved,config);
 if(proof.attemptId!==saved.attempt.id||proof.enrollmentId!==record.id||proof.customerId!==record.customerId||proof.amountCents!==record.plan.initialTotalCents||proof.reference!==saved.attempt.reference||proof.merchantId!==config.merchantId||proof.locationId!==config.locationId||proof.applicationId!==config.applicationId||proof.currency!=='USD'||!['EMV','SWIPED','CONTACTLESS'].includes(proof.entryMethod)||!/^[-A-Za-z0-9_:]{1,192}$/.test(proof.orderId)||!/^[-A-Za-z0-9_:]{1,192}$/.test(proof.paymentId)||(record.paymentId&&record.paymentId!==proof.paymentId)||(saved.callbackOrderId&&saved.callbackOrderId!==proof.orderId))throw problem();
 await sql.unsafe('BEGIN');
 try{
  const prior=await sql`SELECT environment,merchant_id,payment_id,order_id FROM samson_enrollment_initial_payments WHERE enrollment_id=${record.id}`;
  if(prior.length){if(prior.length!==1||prior[0].environment!==(config.sandbox?'sandbox':'production')||prior[0].merchant_id!==config.merchantId||prior[0].payment_id!==proof.paymentId||prior[0].order_id!==proof.orderId)throw problem()}
  else await sql`INSERT INTO samson_enrollment_initial_payments(enrollment_id,environment,merchant_id,payment_id,order_id,proof) VALUES(${record.id},${config.sandbox?'sandbox':'production'},${config.merchantId},${proof.paymentId},${proof.orderId},${sql.json(proof)})`;
  const next:Enrollment={...record,paymentId:proof.paymentId,receiptUrl:proof.receiptUrl,status:record.status==='active'?'active':'processing'};delete next.lastError;
  await saveEnrollment(next,sql);
  await sql`UPDATE samson_enrollment_pos_attempts SET status='verified',updated_at=now() WHERE id=${saved.attempt.id}`;
  await sql.unsafe('COMMIT');
  Object.assign(record,next);delete record.lastError;
 }catch(error){await sql.unsafe('ROLLBACK');throw error}
}
export async function verifyRecordedPosPayment(record:Enrollment,sql:EnrollmentSql,pos=liveEnrollmentPos()){
 if(!record.posAttemptId||!record.paymentId)throw problem();
 const saved=await readPosAttempt(record.posAttemptId,sql);assertPosAttempt(record,saved,pos.config);
 const rows=await sql`SELECT environment,merchant_id,payment_id,order_id FROM samson_enrollment_initial_payments WHERE enrollment_id=${record.id}`;
 if(saved.status!=='verified'||rows.length!==1||rows[0].environment!==(pos.config.sandbox?'sandbox':'production')||rows[0].merchant_id!==pos.config.merchantId||rows[0].payment_id!==record.paymentId)throw problem();
 const proof=await pos.verifyOrder(saved.attempt,rows[0].order_id);if(proof.paymentId!==record.paymentId)throw problem();return proof;
}
