import {sharedDatabase} from '../zoho-trial/runtime-store';
import {verifyApprovedPlan} from './approved-plan-model';
import {agreementEmailAccess,enrollmentLink} from './enrollment-access';
import type {Enrollment} from './enrollment-store';

export type AgreementEmailDeliveryStatus='none'|'queued'|'sending'|'sent'|'review_required';
type AgreementEmailClaim={id:string;attempts:number;lease:string};
type DrainOptions={webhookUrl?:string;sql?:ReturnType<typeof sharedDatabase>;fetch?:typeof fetch;now?:()=>number};
type RelayResult={status:'sent'|'retry'|'review_required';error?:string};
const statuses:AgreementEmailDeliveryStatus[]=['none','queued','sending','sent','review_required'];
const validId=(id:string)=>typeof id==='string'&&/^[a-f0-9]{48}$/.test(id);
const cleanHeader=(value:string)=>value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g,' ').replace(/\s+/g,' ').trim();

/** The relay receives a trusted message from this server, never a sender-supplied recipient. */
export function agreementEmailMessage(record:Enrollment){
 if(!validId(record.id)||record.status==='superseded'||record.plan.signupId!==record.signupId)throw Error('This approved agreement is not available for email.');
 const plan=verifyApprovedPlan(record.plan,record.planHash),recipient=record.customer.email;
 if(typeof recipient!=='string'||recipient.length>254||recipient!==recipient.trim()||/[\u0000-\u0020\u007f-\u009f<>,;:()[\]"\\]/.test(recipient)||!/^[^@]+@[^@]+\.[^@]+$/.test(recipient))throw Error('The approved customer email needs review.');
 const name=cleanHeader(record.customer.name||'').slice(0,200),subject=cleanHeader('Your Samson plan is ready — review and authorize automatic billing').slice(0,220);
 const money=(value:number)=>(value/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
 const firstDate=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(new Date(plan.nextBillingDate+'T12:00:00Z'));
 const link=enrollmentLink(record.id);
 const body=[
  name?'Hi '+name+',':'Hello,','',
  'Thank you for choosing Samson Professional Window Cleaning. Your reviewed service plan is ready.','',
  'Plan: '+plan.planName,
  'Initial payment: '+money(plan.initialTotalCents)+' ('+money(plan.initialServiceCents)+' service + '+money(plan.initialTaxCents)+' tax).',
  'Monthly payment: '+money(plan.monthlyTotalCents)+' ('+money(plan.monthlyServiceCents)+' service + '+money(plan.monthlyTaxCents)+' tax).',
  'First recurring payment: '+firstDate+'. Monthly billing is on the 1st of each month in America/New_York.','',
  'Use your secure link to review the agreement, authorize automatic billing and pay the initial amount. The page also shows any steps you have already completed.',
  link,'',
  'Your approved agreement:',
  plan.agreementText,'',
  'Samson will coordinate your cleaning directly with you. Questions? Reply to this email or contact '+plan.ownerEmail+'.','',
  'Thank you,',
  'Samson Professional Window Cleaning',
 ].join('\n');
 if(Buffer.byteLength(body,'utf8')>=14000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(body)||/\/storefront\/review(?:[/?#\s]|$)|ccof:/i.test(body))throw Error('The approved agreement email needs review.');
 return {id:record.id,recipient,subject,body};
}

function relayUrl(value:string){
 const url=new URL(value);
 if(url.origin!=='https://script.google.com'||url.username||url.password||url.search||url.hash||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname))throw Error('The agreement email relay is not configured correctly.');
 return url.href;
}
async function deliver(claim:AgreementEmailClaim,url:string,request:typeof fetch):Promise<RelayResult>{
 let payload:object;
 try{
  if(!validId(claim.id)||!Number.isSafeInteger(claim.attempts)||claim.attempts<1||claim.attempts>10||typeof claim.lease!=='string'||!claim.lease||claim.lease.length>100)throw Error();
  const mailAccess=agreementEmailAccess(claim.id);
  if(typeof mailAccess!=='string'||!/^[A-Za-z0-9_.-]{20,512}$/.test(mailAccess))throw Error();
  payload={id:claim.id,kind:'approved-plan',mailAccess};
 }catch{return {status:'review_required',error:'The saved agreement email authorization needs review.'}}
 try{
  const response=await request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'follow',signal:AbortSignal.timeout(20000)});
  const finalUrl=new URL(response.url);
  if(!['https://script.google.com','https://script.googleusercontent.com'].includes(finalUrl.origin)||finalUrl.username||finalUrl.password)return {status:'review_required',error:'The agreement email relay returned an unexpected destination.'};
  if(!response.ok)return {status:'retry',error:'The agreement email relay is temporarily unavailable.'};
  const result=await response.json();
  if(result?.id!==claim.id)return {status:'review_required',error:'The agreement email relay response did not match this agreement.'};
  if(!['sent','retry','review_required'].includes(result.status))return {status:'retry',error:'The agreement email relay returned an incomplete response.'};
  return {status:result.status,...(result.status==='retry'?{error:'The agreement email relay deferred delivery.'}:result.status==='review_required'?{error:'The agreement email relay requires owner review.'}:{})};
 }catch{return {status:'retry',error:'The agreement email relay could not confirm delivery.'}}
}

export async function drainAgreementEmails(options:DrainOptions={}){
 if(options.webhookUrl===undefined&&process.env.SAMSON_AGREEMENT_EMAIL_READY!=='1')return {configured:false,sent:0,retry:0,reviewRequired:0};
 const configured=options.webhookUrl??process.env.SAMSON_ESTIMATE_MAIL_WEBHOOK_URL??'';
 if(!configured)return {configured:false,sent:0,retry:0,reviewRequired:0};
 const url=relayUrl(configured),sql=options.sql??sharedDatabase(),request=options.fetch??fetch,now=options.now??Date.now;
 const exhausted=await sql`
  UPDATE samson_plan_enrollments
  SET agreement_email_status='review_required',agreement_email_lease_at=NULL,
      agreement_email_last_error=COALESCE(agreement_email_last_error,'Agreement email delivery requires review after ten attempts.')
  WHERE status<>'superseded' AND agreement_email_attempts>=10
    AND ((agreement_email_status='queued' AND agreement_email_next_at<=now())
      OR (agreement_email_status='sending' AND agreement_email_lease_at<=now()-interval '2 minutes'))
  RETURNING id
 `;
 const claims=await sql`
  WITH due AS (
   SELECT id FROM samson_plan_enrollments
   WHERE status<>'superseded' AND agreement_email_attempts<10
     AND ((agreement_email_status='queued' AND agreement_email_next_at<=now())
       OR (agreement_email_status='sending' AND agreement_email_lease_at<=now()-interval '2 minutes'))
   ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 5
  )
  UPDATE samson_plan_enrollments AS enrollment
  SET agreement_email_status='sending',agreement_email_attempts=enrollment.agreement_email_attempts+1,
      agreement_email_lease_at=now(),agreement_email_last_error=NULL
  FROM due WHERE enrollment.id=due.id
  RETURNING enrollment.id,enrollment.agreement_email_attempts AS attempts,enrollment.agreement_email_lease_at::text AS lease
 `;
 const summary={configured:true,sent:0,retry:0,reviewRequired:exhausted.length};
 const results=await Promise.allSettled(claims.map(async row=>{
  const claim=row as AgreementEmailClaim,result=await deliver(claim,url,request);
  const status:AgreementEmailDeliveryStatus=result.status==='sent'?'sent':result.status==='review_required'||claim.attempts>=10?'review_required':'queued';
  const nextAt=new Date(now()+Math.min(3600000,60000*2**(claim.attempts-1))).toISOString();
  const saved=await sql`
   UPDATE samson_plan_enrollments
   SET agreement_email_status=${status},agreement_email_next_at=${nextAt},
       agreement_email_sent_at=${status==='sent'?new Date(now()).toISOString():null},
       agreement_email_last_error=${result.error??null},agreement_email_lease_at=NULL
   WHERE id=${claim.id} AND status<>'superseded' AND agreement_email_status='sending'
     AND agreement_email_attempts=${claim.attempts} AND agreement_email_lease_at::text=${claim.lease}
   RETURNING id
  `;
  if(saved.length){if(status==='sent')summary.sent++;else if(status==='queued')summary.retry++;else summary.reviewRequired++}
 }));
 if(results.some(result=>result.status==='rejected'))throw Error('An agreement email delivery update could not be saved.');
 return summary;
}

export async function agreementEmailStatus(id:string,sql:ReturnType<typeof sharedDatabase>=sharedDatabase()){
 if(!validId(id))throw Error('Invalid approved agreement.');
 const rows=await sql`SELECT agreement_email_status AS status,agreement_email_sent_at::text AS sent_at,agreement_email_last_error AS error FROM samson_plan_enrollments WHERE id=${id}`;
 if(rows.length!==1||!statuses.includes(rows[0].status))throw Error('The agreement email status could not be read.');
 return {status:rows[0].status as AgreementEmailDeliveryStatus,sentAt:rows[0].sent_at as string|null,...(typeof rows[0].error==='string'&&rows[0].error?{error:cleanHeader(rows[0].error).slice(0,300)}:{})};
}
