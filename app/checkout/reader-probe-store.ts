import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {normalizeEnrollmentPosAttempt,type EnrollmentPosAttempt,type EnrollmentPosConfig,type EnrollmentPosProof} from './enrollment-pos';
import type {sharedDatabase} from '../zoho-trial/runtime-store';

export type ReaderProbeSql=ReturnType<typeof sharedDatabase>;
export type ReaderProbeProof=Omit<EnrollmentPosProof,'receiptUrl'>;
export type ReaderProbe={attempt:EnrollmentPosAttempt;accountKey:string;merchantId:string;applicationId:string;locationId:string;ownerLabel:string;stateHash:string;expiresAt:string;status:'issued'|'review'|'verified';callbackOrderId?:string;consumedAt?:string;hintHistory:string[];proof?:ReaderProbeProof;competingProofs:ReaderProbeProof[];conflictAt?:string};
export const readerProbeProblem=()=>Error('The saved Reader probe needs owner review. Do not request or reopen another payment.');
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const requireId=(value:unknown)=>{if(typeof value!=='string'||!/^[a-f0-9]{48}$/.test(value))throw readerProbeProblem();return value};
export const readerProbeOrderId=(value:unknown)=>{if(typeof value!=='string'||!/^[-A-Za-z0-9_:]{1,192}$/.test(value))throw readerProbeProblem();return value};
function key(){const value=process.env.SAMSON_CHECKOUT_ACCESS_KEY;if(!value||value.length<43)throw readerProbeProblem();return value}
export function readerProbeAccountKey(config:EnrollmentPosConfig){if(config.sandbox)throw readerProbeProblem();return hash(JSON.stringify(['production',config.merchantId,config.applicationId,config.locationId]))}
export function readerProbeState(id:string,now=Date.now()){
 requireId(id);if(!Number.isSafeInteger(now)||now<0)throw readerProbeProblem();
 const body='reader-probe-v1.'+id+'.'+(Math.floor(now/1000)+1800);
 return body+'.'+createHmac('sha256',key()).update('samson-reader-probe-return-v1:'+body).digest('base64url');
}
export function readReaderProbeState(value:unknown,now=Date.now()){
 if(typeof value!=='string'||!/^reader-probe-v1\.[a-f0-9]{48}\.\d{10}\.[A-Za-z0-9_-]{43}$/.test(value))throw readerProbeProblem();
 const [,id,expiry,signature]=value.split('.'),body='reader-probe-v1.'+id+'.'+expiry;
 if(Number(expiry)<now/1000||Number(expiry)>now/1000+1801)throw readerProbeProblem();
 const expected=createHmac('sha256',key()).update('samson-reader-probe-return-v1:'+body).digest(),actual=Buffer.from(signature,'base64url');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw readerProbeProblem();
 return {id,expiresAt:new Date(Number(expiry)*1000).toISOString(),stateHash:hash(value)};
}
export function sanitizeReaderProbeProof(value:EnrollmentPosProof):ReaderProbeProof{
 return {attemptId:value.attemptId,enrollmentId:value.enrollmentId,reference:value.reference,orderId:value.orderId,paymentId:value.paymentId,customerId:value.customerId,locationId:value.locationId,merchantId:value.merchantId,applicationId:value.applicationId,amountCents:value.amountCents,currency:value.currency,entryMethod:value.entryMethod,paidAt:value.paidAt,verifiedAt:value.verifiedAt};
}
function parse(row:Record<string,any>,now:number):ReaderProbe{
 const attempt=normalizeEnrollmentPosAttempt(row.record,now),history=row.callback_order_history||[],competing=row.competing_proofs||[];
 if(attempt.id!==row.id||attempt.enrollmentId!==row.id||attempt.amountCents!==100||row.environment!=='production'||row.currency!=='USD'||row.amount_cents!==100||attempt.customerId!==row.customer_id||typeof row.owner_label!=='string'||!row.owner_label.trim()||row.owner_label.length>160||/[\x00-\x1f\x7f]/.test(row.owner_label)||!Array.isArray(history)||history.length>16||!Array.isArray(competing)||competing.length>4||!['issued','review','verified'].includes(row.status))throw readerProbeProblem();
 history.forEach(readerProbeOrderId);
 if(row.status==='verified'&&!row.proof)throw readerProbeProblem();
 return {attempt,accountKey:row.account_key,merchantId:row.merchant_id,applicationId:row.application_id,locationId:row.location_id,ownerLabel:row.owner_label,stateHash:row.state_hash,expiresAt:new Date(row.expires_at).toISOString(),status:row.status,hintHistory:[...history],competingProofs:competing.map(sanitizeReaderProbeProof),...(row.callback_order_id?{callbackOrderId:row.callback_order_id}:{}),...(row.consumed_at?{consumedAt:new Date(row.consumed_at).toISOString()}:{}),...(row.proof?{proof:sanitizeReaderProbeProof(row.proof)}:{}),...(row.conflict_at?{conflictAt:new Date(row.conflict_at).toISOString()}:{})};
}
export async function readReaderProbe(id:string,sql:ReaderProbeSql,now=Date.now()){
 requireId(id);const rows=await sql`SELECT * FROM samson_reader_probes WHERE id=${id}`;if(rows.length!==1)throw readerProbeProblem();return parse(rows[0],now);
}
export async function readAccountReaderProbe(accountKey:string,sql:ReaderProbeSql,now=Date.now()){
 if(!/^[a-f0-9]{64}$/.test(accountKey))throw readerProbeProblem();const rows=await sql`SELECT * FROM samson_reader_probes WHERE account_key=${accountKey}`;if(rows.length>1)throw readerProbeProblem();return rows.length?parse(rows[0],now):null;
}
export function assertReaderProbe(saved:ReaderProbe,config:EnrollmentPosConfig){
 if(config.sandbox||saved.accountKey!==readerProbeAccountKey(config)||saved.merchantId!==config.merchantId||saved.applicationId!==config.applicationId||saved.locationId!==config.locationId||saved.attempt.enrollmentId!==saved.attempt.id||saved.attempt.amountCents!==100)throw readerProbeProblem();
}
export async function withReaderProbeLock<T>(accountKey:string,action:(sql:ReaderProbeSql)=>Promise<T>,database:ReaderProbeSql):Promise<T>{
 if(!/^[a-f0-9]{64}$/.test(accountKey))throw readerProbeProblem();const sql=await database.reserve();let held=false;
 try{const [row]=await sql`SELECT pg_try_advisory_lock(715235705,hashtext(${accountKey})) AS held`;held=!!row.held;if(!held)throw readerProbeProblem();return await action(sql as unknown as ReaderProbeSql)}finally{try{if(held)await sql`SELECT pg_advisory_unlock(715235705,hashtext(${accountKey}))`}finally{sql.release()}}
}
const rollback=async(sql:ReaderProbeSql)=>{try{await sql.unsafe('ROLLBACK')}catch{}};
export async function insertReaderProbe(saved:ReaderProbe,sql:ReaderProbeSql){
 await sql.unsafe('BEGIN');try{
  await sql`INSERT INTO samson_reader_probes(id,account_key,environment,merchant_id,application_id,location_id,customer_id,owner_label,amount_cents,currency,record,state_hash,expires_at,status,created_at) VALUES(${saved.attempt.id},${saved.accountKey},'production',${saved.merchantId},${saved.applicationId},${saved.locationId},${saved.attempt.customerId},${saved.ownerLabel},100,'USD',${sql.json(saved.attempt)},${saved.stateHash},${saved.expiresAt},'issued',${saved.attempt.createdAt})`;
  await sql.unsafe('COMMIT');
 }catch{await rollback(sql);throw readerProbeProblem()}
}
export async function consumeReaderProbe(saved:ReaderProbe,candidate:string|undefined,sql:ReaderProbeSql,now:number){
 const rows=await sql`UPDATE samson_reader_probes SET callback_order_id=${candidate||null},consumed_at=${new Date(now).toISOString()},status='review',updated_at=now() WHERE id=${saved.attempt.id} AND consumed_at IS NULL AND proof IS NULL RETURNING id`;
 if(rows.length!==1)throw readerProbeProblem();
}
export async function correctReaderProbeHint(saved:ReaderProbe,candidate:string,sql:ReaderProbeSql){
 if(saved.proof)throw readerProbeProblem();readerProbeOrderId(candidate);
 const history=[...saved.hintHistory];if(saved.callbackOrderId&&saved.callbackOrderId!==candidate&&!history.includes(saved.callbackOrderId))history.push(saved.callbackOrderId);
 if(history.length>16)throw readerProbeProblem();
 const rows=await sql`UPDATE samson_reader_probes SET callback_order_id=${candidate},callback_order_history=${sql.json(history)},status='review',updated_at=now() WHERE id=${saved.attempt.id} AND proof IS NULL RETURNING id`;
 if(rows.length!==1)throw readerProbeProblem();
}
export async function markReaderProbeReview(saved:ReaderProbe,sql:ReaderProbeSql){await sql`UPDATE samson_reader_probes SET status='review',updated_at=now() WHERE id=${saved.attempt.id}`}
function assertProof(saved:ReaderProbe,proof:EnrollmentPosProof,config:EnrollmentPosConfig){
 assertReaderProbe(saved,config);
 if(proof.attemptId!==saved.attempt.id||proof.enrollmentId!==saved.attempt.id||proof.reference!==saved.attempt.reference||proof.customerId!==saved.attempt.customerId||proof.amountCents!==100||proof.currency!=='USD'||proof.merchantId!==saved.merchantId||proof.applicationId!==saved.applicationId||proof.locationId!==saved.locationId||!['EMV','SWIPED','CONTACTLESS'].includes(proof.entryMethod))throw readerProbeProblem();
 readerProbeOrderId(proof.orderId);readerProbeOrderId(proof.paymentId);
}
export async function commitReaderProbeProof(saved:ReaderProbe,proof:EnrollmentPosProof,sql:ReaderProbeSql,config:EnrollmentPosConfig){
 assertProof(saved,proof,config);if(saved.proof||saved.conflictAt||saved.callbackOrderId!==proof.orderId)throw readerProbeProblem();
 const clean=sanitizeReaderProbeProof(proof);
 await sql.unsafe('BEGIN');try{
  await sql`SELECT public.samson_claim_square_payment('reader-probe',${saved.attempt.id},'production',${saved.merchantId},${proof.paymentId},${proof.orderId})`;
  const rows=await sql`UPDATE samson_reader_probes SET proof=${sql.json(clean)},status='verified',updated_at=now() WHERE id=${saved.attempt.id} AND proof IS NULL RETURNING id`;
  if(rows.length!==1)throw readerProbeProblem();await sql.unsafe('COMMIT');
 }catch{await rollback(sql);throw readerProbeProblem()}
}
export async function recordReaderProbeConflict(saved:ReaderProbe,proof:EnrollmentPosProof,sql:ReaderProbeSql,config:EnrollmentPosConfig,now:number){
 assertProof(saved,proof,config);if(!saved.proof)throw readerProbeProblem();
 const proofs=[...saved.competingProofs];if(!proofs.some(item=>item.paymentId===proof.paymentId&&item.orderId===proof.orderId)&&proofs.length<4)proofs.push(sanitizeReaderProbeProof(proof));
 const rows=await sql`UPDATE samson_reader_probes SET competing_proofs=${sql.json(proofs)},conflict_at=COALESCE(conflict_at,${new Date(now).toISOString()}::timestamptz),status='review',updated_at=now() WHERE id=${saved.attempt.id} AND proof IS NOT NULL RETURNING id`;
 if(rows.length!==1)throw readerProbeProblem();
}
/** A fresh matching read may restore status; the original proof is never rewritten. */
export async function restoreReaderProbeVerified(saved:ReaderProbe,proof:EnrollmentPosProof,sql:ReaderProbeSql,config:EnrollmentPosConfig){
 assertProof(saved,proof,config);if(!saved.proof||saved.conflictAt)return;
 for(const key of ['attemptId','enrollmentId','reference','customerId','amountCents','currency','merchantId','applicationId','locationId','orderId','paymentId','entryMethod','paidAt'] as const)if(proof[key]!==saved.proof[key])throw readerProbeProblem();
 const rows=await sql`UPDATE samson_reader_probes SET status='verified',updated_at=now() WHERE id=${saved.attempt.id} AND conflict_at IS NULL AND proof IS NOT NULL RETURNING id`;
 if(rows.length!==1)throw readerProbeProblem();
}
