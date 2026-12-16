import {createHash,randomBytes} from 'node:crypto';
import {buildEnrollmentPosLaunch,normalizeEnrollmentPosAttempt,parseEnrollmentPosCallback,type EnrollmentPos} from './enrollment-pos';
import {assertReaderProbeAccount,liveReaderProbe,readerProbeEnabled,resolveReaderProbeOwner} from './reader-probe-provider';
import {assertReaderProbe,commitReaderProbeProof,consumeReaderProbe,correctReaderProbeHint,insertReaderProbe,markReaderProbeReview,readAccountReaderProbe,readReaderProbe,readerProbeAccountKey,readerProbeOrderId,readerProbeProblem,readerProbeState,readReaderProbeState,recordReaderProbeConflict,restoreReaderProbeVerified,withReaderProbeLock,type ReaderProbe,type ReaderProbeSql} from './reader-probe-store';
import {sharedDatabase} from '../zoho-trial/runtime-store';

export type ReaderProbeStatus={enabled:boolean;ready:boolean;ownerLabel?:string;message:string;attempt?:{id:string;reference:string;status:'issued'|'review'|'verified';amountCents:100;currency:'USD';createdAt:string;orderId?:string;paymentId?:string;entryMethod?:string;paidAt?:string;message:string}};
export type ReaderProbeRuntime={pos?:EnrollmentPos;database?:ReaderProbeSql;now?:()=>number;enabled?:()=>boolean;resolveOwner?:(pos:EnrollmentPos)=>Promise<{customerId:string;displayName:string}>};
const enabled=(runtime:ReaderProbeRuntime)=>(runtime.enabled||readerProbeEnabled)();
const provider=(runtime:ReaderProbeRuntime)=>{const pos=runtime.pos||liveReaderProbe();assertReaderProbeAccount(pos.config);return pos};
const database=(runtime:ReaderProbeRuntime)=>runtime.database||sharedDatabase();
const now=(runtime:ReaderProbeRuntime)=>(runtime.now||Date.now)();
function owner(value:{customerId:string;displayName:string}){
 const customerId=readerProbeOrderId(value?.customerId),label=value?.displayName;
 if(typeof label!=='string'||!label.trim()||label.trim().length>160||/[\x00-\x1f\x7f]/.test(label))throw readerProbeProblem();
 return {customerId,displayName:label.trim()};
}
function status(saved:ReaderProbe|null,isEnabled:boolean,label?:string):ReaderProbeStatus{
 const message=saved?(saved.conflictAt?'A competing probe payment needs owner review. The first payment remains recorded. Do not pay again.':saved.status==='verified'?'The $1 Reader probe is verified. No further probe is available.':'This probe was already issued. Do not request or reopen another payment. Recover its existing Square order.'):isEnabled?'Reader connection and owner identity need confirmation.':'Reader probe issuance is disabled.';
 return {enabled:isEnabled,ready:false,...(saved?.ownerLabel||label?{ownerLabel:saved?.ownerLabel||label}:{}),message,...(saved?{attempt:{id:saved.attempt.id,reference:saved.attempt.reference,status:saved.status,amountCents:100,currency:'USD',createdAt:saved.attempt.createdAt,...(saved.proof?{orderId:saved.proof.orderId,paymentId:saved.proof.paymentId,entryMethod:saved.proof.entryMethod,paidAt:saved.proof.paidAt}:{}),message}}:{})};
}

/** All callers must enforce owner authentication; this status never issues a URL. */
export async function getReaderProbeStatus(runtime:ReaderProbeRuntime={}):Promise<ReaderProbeStatus>{
 let isEnabled=false;try{isEnabled=enabled(runtime)}catch{}
 try{
  const pos=provider(runtime),sql=database(runtime),saved=await readAccountReaderProbe(readerProbeAccountKey(pos.config),sql,now(runtime));
  if(saved){assertReaderProbe(saved,pos.config);return status(saved,isEnabled)}
  const verified=owner(await (runtime.resolveOwner||resolveReaderProbeOwner)(pos));
  return {...status(null,isEnabled,verified.displayName),ready:isEnabled,message:isEnabled?'Ready for one explicitly confirmed $1 USD production Reader probe. No payment has been requested.':'Reader connection and owner profile are confirmed. Probe issuance is disabled.'};
 }catch{return {enabled:isEnabled,ready:false,message:'Reader probe connection or owner identity needs review. Existing issuance markers are retained; do not request another payment.'}}
}

/** Preparation code only: the protected caller and operator control the off-by-default flag. */
export async function issueReaderProbe(input:{confirmed?:unknown},runtime:ReaderProbeRuntime={}):Promise<ReaderProbeStatus&{id:string;launchUrl:string}>{
 if(input?.confirmed!==true||!enabled(runtime))throw readerProbeProblem();
 const pos=provider(runtime),sql=database(runtime),accountKey=readerProbeAccountKey(pos.config);
 return withReaderProbeLock(accountKey,async locked=>{
  if(await readAccountReaderProbe(accountKey,locked,now(runtime)))throw readerProbeProblem();
  // The provider validates the fixed production account and reads only the
  // existing owner profile. It never creates or updates a customer.
  const verified=owner(await (runtime.resolveOwner||resolveReaderProbeOwner)(pos));
  if(!enabled(runtime))throw readerProbeProblem();
  const created=now(runtime),createdAt=new Date(created).toISOString(),id=randomBytes(24).toString('hex'),state=readerProbeState(id,created),auth=readReaderProbeState(state,created);
  const attempt=normalizeEnrollmentPosAttempt({id,enrollmentId:id,reference:'READER-PROBE-'+createHash('sha256').update('samson-reader-probe-v1:'+id).digest('hex').slice(0,32),customerId:verified.customerId,amountCents:100,createdAt},created);
  const saved:ReaderProbe={attempt,accountKey,merchantId:pos.config.merchantId,applicationId:pos.config.applicationId,locationId:pos.config.locationId,ownerLabel:verified.displayName,stateHash:auth.stateHash,expiresAt:auth.expiresAt,status:'issued',hintHistory:[],competingProofs:[]};
  // A lost COMMIT response never exposes a URL. The durable unique account row
  // then prevents every retry, timeout, cancellation and configuration rotation.
  await insertReaderProbe(saved,locked);
  return {...status(saved,true),id,launchUrl:buildEnrollmentPosLaunch(attempt,state,pos.config,created)};
 },sql);
}

async function verify(saved:ReaderProbe,candidate:string,pos:EnrollmentPos,sql:ReaderProbeSql,runtime:ReaderProbeRuntime){
 let proof;
 try{proof=await pos.verifyOrder(saved.attempt,candidate)}catch{
  if(!saved.proof||candidate===saved.proof.orderId)await markReaderProbeReview(saved,sql);
  return;
 }
 if(saved.proof){
  if(proof.orderId!==saved.proof.orderId||proof.paymentId!==saved.proof.paymentId)await recordReaderProbeConflict(saved,proof,sql,pos.config,now(runtime));
  else try{await restoreReaderProbeVerified(saved,proof,sql,pos.config)}catch{await markReaderProbeReview(saved,sql)}
  return;
 }
 try{await commitReaderProbeProof(saved,proof,sql,pos.config)}catch{
  // Never overwrite an uncertain committed result from the stale input.
  const current=await readReaderProbe(saved.attempt.id,sql,now(runtime));
  if(!current.proof)await markReaderProbeReview(current,sql);
 }
}

/** Owner-only, read-only Square reconciliation. No expiry override is public. */
export async function recoverReaderProbe(input:{id?:unknown;orderId?:unknown},runtime:ReaderProbeRuntime={}):Promise<ReaderProbeStatus>{
 const candidate=readerProbeOrderId(input?.orderId),sql=database(runtime),first=await readReaderProbe(input?.id as string,sql,now(runtime)),pos=provider(runtime);
 return withReaderProbeLock(first.accountKey,async locked=>{
  let saved=await readReaderProbe(first.attempt.id,locked,now(runtime));assertReaderProbe(saved,pos.config);
  if(!saved.proof){
   if(!saved.consumedAt)await consumeReaderProbe(saved,candidate,locked,now(runtime));
   else if(saved.callbackOrderId!==candidate)await correctReaderProbeHint(saved,candidate,locked);
   saved=await readReaderProbe(saved.attempt.id,locked,now(runtime));
  }
  await verify(saved,candidate,pos,locked,runtime);
  return status(await readReaderProbe(saved.attempt.id,locked,now(runtime)),enabled(runtime));
 },sql);
}

/** Public callback authentication happens before database/provider construction. */
export async function receiveReaderProbeCallback(rawData:unknown,runtime:ReaderProbeRuntime={}):Promise<string>{
 let value=rawData;
 if(typeof rawData==='string'){if(rawData.length>8192)throw readerProbeProblem();try{value=JSON.parse(rawData)}catch{throw readerProbeProblem()}}
 if(!value||typeof value!=='object'||Array.isArray(value))throw readerProbeProblem();
 const payload=value as Record<string,unknown>,auth=readReaderProbeState(payload.state,now(runtime)),sql=database(runtime),first=await readReaderProbe(auth.id,sql,now(runtime));
 const action=async()=>withReaderProbeLock(first.accountKey,async locked=>{
  let saved=await readReaderProbe(first.attempt.id,locked,now(runtime));const pos=provider(runtime);assertReaderProbe(saved,pos.config);
  if(saved.stateHash!==auth.stateHash||saved.expiresAt!==auth.expiresAt||Date.parse(saved.expiresAt)<now(runtime))throw readerProbeProblem();
  // Even a forged different hint cannot alter an existing verified payment.
  if(saved.proof||saved.consumedAt)return saved.attempt.id;
  let candidate:string|undefined;try{candidate=parseEnrollmentPosCallback(payload,payload.state as string).orderId}catch{}
  try{await consumeReaderProbe(saved,candidate,locked,now(runtime))}catch{
   const current=await readReaderProbe(saved.attempt.id,locked,now(runtime));if(!current.consumedAt)throw readerProbeProblem();return current.attempt.id;
  }
  saved=await readReaderProbe(saved.attempt.id,locked,now(runtime));
  if(candidate)await verify(saved,candidate,pos,locked,runtime);
  return saved.attempt.id;
 },sql);
 try{return await action()}catch{
  const current=await readReaderProbe(first.attempt.id,sql,now(runtime)),pos=provider(runtime);assertReaderProbe(current,pos.config);
  if(current.stateHash!==auth.stateHash||current.expiresAt!==auth.expiresAt||Date.parse(current.expiresAt)<now(runtime)||(!current.consumedAt&&!current.proof))throw readerProbeProblem();
  return current.attempt.id;
 }
}
