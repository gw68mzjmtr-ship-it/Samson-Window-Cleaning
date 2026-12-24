import {sharedDatabase} from '../zoho-trial/runtime-store';
import {prepareResidentialEstimate,type ResidentialEstimate} from '../residential-estimate/estimate-model';
import {prepareStorefrontSignup,type StorefrontSignup} from '../storefront-signup-model';
import {prepareCommercialAssessment,type CommercialAssessment} from '../commercial-assessment/assessment-model';
import {reviewLink,residentialReviewLink,commercialReviewLink} from './enrollment-access';
import {prepareCallbackRequest,type CallbackRequest} from './callback-model';

export type EstimateNotificationStatus='queued'|'sending'|'sent'|'review_required';
const sources=[
 {kind:'residential-estimate',table:'samson_residential_estimates'},
 {kind:'storefront-signup',table:'samson_storefront_signups'},
 {kind:'commercial-assessment',table:'samson_commercial_assessments'},
 {kind:'callback-request',table:'samson_callback_requests'},
] as const;
type Source=typeof sources[number];
type Claim={id:string;record:ResidentialEstimate|StorefrontSignup|CommercialAssessment|CallbackRequest;attempts:number;lease:string};
type RelayResult={status:'sent'|'retry'|'review_required';error?:string};
type DrainOptions={webhookUrl?:string;sql?:ReturnType<typeof sharedDatabase>;fetch?:typeof fetch;now?:()=>number};

function relayUrl(value:string){
 const url=new URL(value);
 if(url.origin!=='https://script.google.com'||url.username||url.password||url.search||url.hash||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname))throw Error('The estimate email relay is not configured correctly.');
 return url.href;
}

async function deliver(claim:Claim,kind:Source['kind'],url:string,request:typeof fetch):Promise<RelayResult>{
 let payload:object;
 try{
  const record=claim.record;
  if(record.id!==claim.id||!/^[a-f0-9]{48}$/.test(record.id)||typeof record.createdAt!=='string'||record.createdAt.length>40||!Number.isFinite(Date.parse(record.createdAt)))throw Error();
  if(kind==='callback-request'){
   const callback=record as CallbackRequest;
   const details=prepareCallbackRequest({requestKey:callback.requestKey,name:callback.name,email:callback.email,phone:callback.phone,message:callback.message,source:callback.source,website:'',consentVersion:callback.consentVersion});
   if(callback.consentText!==details.consentText||callback.status!=='new')throw Error();
   payload={id:record.id,kind,customer:{name:details.name,email:details.email,phone:details.phone},message:details.message,source:details.source,consentVersion:details.consentVersion,createdAt:record.createdAt};
  }else if(kind==='residential-estimate'){
   const details=prepareResidentialEstimate(record);
   const notes=details.details.length>1500?details.details.slice(0,1500)+'\n(Full notes are available in the private estimate review.)':details.details;
   payload={id:record.id,kind,customer:details.customer,scope:details.scope,details:notes+'\n\nPrivate estimate review and optional house photos: '+residentialReviewLink(record.id),createdAt:record.createdAt};
  }else if(kind==='storefront-signup'){
   const details=prepareStorefrontSignup(record),estimate=(record as StorefrontSignup).estimate;
   if(!Array.isArray(estimate?.services)||estimate.services.length>10||estimate.services.some(service=>typeof service!=='string'||service.length>500)||![estimate.monthlyCents,estimate.oneTimeCents].every(amount=>Number.isSafeInteger(amount)&&amount>=0))throw Error();
   payload={id:record.id,kind,customer:details.customer,services:estimate.services,monthlyCents:estimate.monthlyCents,oneTimeCents:estimate.oneTimeCents,createdAt:record.createdAt,ownerReviewUrl:reviewLink(record.id)};
  }else{
   const details=prepareCommercialAssessment(record),{name,email,phone,organization,address,type,buildings,scope,frequency,timing,role,media}=details;
   const notes=details.details.length>1500?details.details.slice(0,1500)+'\n(Full notes are available in the private assessment review.)':details.details;
   payload={id:record.id,kind,customer:{name,email,phone},assessment:{organization,address,type,buildings,scope,frequency,timing,role,media,details:notes},createdAt:record.createdAt,ownerReviewUrl:commercialReviewLink(record.id)};
  }
 }catch{return {status:'review_required',error:'The saved request details require review.'}}
 try{
  const response=await request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'follow',signal:AbortSignal.timeout(20000)});
  if(response.url){
   const finalUrl=new URL(response.url);
   if(!['https://script.google.com','https://script.googleusercontent.com'].includes(finalUrl.origin)||finalUrl.username||finalUrl.password)return {status:'review_required',error:'The email relay returned an unexpected destination.'};
  }
  if(!response.ok)return {status:'retry',error:'The email relay is temporarily unavailable.'};
  const result=await response.json();
  if(result.id!==claim.id)return {status:'review_required',error:'The email relay response did not match this request.'};
  if(!['sent','retry','review_required'].includes(result.status))return {status:'retry',error:'The email relay returned an incomplete response.'};
  return {status:result.status,...(result.status==='retry'?{error:'The email relay deferred delivery.'}:result.status==='review_required'?{error:'The email relay requires owner review.'}:{})};
 }catch{return {status:'retry',error:'The email relay could not confirm delivery.'}}
}

async function drainSource(source:Source,url:string,sql:ReturnType<typeof sharedDatabase>,request:typeof fetch,now:()=>number){
 const exhausted=await sql`
  UPDATE ${sql(source.table)}
  SET notification_status='review_required',notification_lease_at=NULL,
      notification_last_error=COALESCE(notification_last_error,'Email delivery requires review after ten attempts.')
  WHERE notification_attempts>=10
    AND ((notification_status='queued' AND notification_next_at<=now())
      OR (notification_status='sending' AND notification_lease_at<=now()-interval '2 minutes'))
  RETURNING id
 `;
 const claims=await sql`
  WITH due AS (
   SELECT id FROM ${sql(source.table)}
   WHERE notification_attempts<10
     AND ((notification_status='queued' AND notification_next_at<=now())
       OR (notification_status='sending' AND notification_lease_at<=now()-interval '2 minutes'))
   ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 5
  )
  UPDATE ${sql(source.table)} AS estimate
  SET notification_status='sending',notification_attempts=estimate.notification_attempts+1,
      notification_lease_at=now(),notification_last_error=NULL
  FROM due WHERE estimate.id=due.id
  RETURNING estimate.id,estimate.record,estimate.notification_attempts AS attempts,estimate.notification_lease_at::text AS lease
 `;
 const summary={sent:0,retry:0,reviewRequired:exhausted.length};
 const results=await Promise.allSettled(claims.map(async row=>{
  const claim=row as Claim,result=await deliver(claim,source.kind,url,request);
  const status:EstimateNotificationStatus=result.status==='sent'?'sent':result.status==='review_required'||claim.attempts>=10?'review_required':'queued';
  const nextAt=new Date(now()+Math.min(3600000,60000*2**(claim.attempts-1))).toISOString();
  const saved=await sql`
   UPDATE ${sql(source.table)}
   SET notification_status=${status},notification_next_at=${nextAt},
       notification_sent_at=${status==='sent'?new Date(now()).toISOString():null},
       notification_last_error=${result.error??null},notification_lease_at=NULL
   WHERE id=${claim.id} AND notification_status='sending'
     AND notification_attempts=${claim.attempts} AND notification_lease_at::text=${claim.lease}
   RETURNING id
  `;
  if(saved.length){if(status==='sent')summary.sent++;else if(status==='queued')summary.retry++;else summary.reviewRequired++}
 }));
 if(results.some(result=>result.status==='rejected'))throw Error('An estimate email delivery update could not be saved.');
 return summary;
}

export async function drainEstimateNotifications(options:DrainOptions={}){
 const configured=options.webhookUrl??process.env.SAMSON_ESTIMATE_MAIL_WEBHOOK_URL??'';
 if(!configured)return {configured:false,sent:0,retry:0,reviewRequired:0};
 const url=relayUrl(configured),sql=options.sql??sharedDatabase(),request=options.fetch??fetch,now=options.now??Date.now;
 const results=await Promise.allSettled(sources.map(source=>drainSource(source,url,sql,request,now)));
 const summary={configured:true,sent:0,retry:0,reviewRequired:0};
 for(const result of results){
  if(result.status==='fulfilled'){
   summary.sent+=result.value.sent;
   summary.retry+=result.value.retry;
   summary.reviewRequired+=result.value.reviewRequired;
  }
 }
 if(results.some(result=>result.status==='rejected'))throw Error('A request notification check could not finish.');
 return summary;
}
