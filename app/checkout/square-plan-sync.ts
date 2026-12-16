import {sharedDatabase} from '../zoho-trial/runtime-store';
import {storefrontSignupConsentVersion,storefrontSignupContactText} from '../storefront-signup-consent';
import {readEnrollment,readSignup,type Enrollment,type EnrollmentSql} from './enrollment-store';
import {squareContactIdentity,squareCustomerSyncEnabled,verifiedSignupCustomer,withIdentityLocks} from './square-customer-sync';
import {SquareCustomerDirectory,SquareCustomerDirectoryReviewError} from './square-customer-directory';
import {verifyApprovedPlan} from './approved-plan-model';

type Options={sql?:EnrollmentSql;directory?:SquareCustomerDirectory};
type Candidate={signup_id:string;enrollment_id:string;stage:string};
function review():never{throw new SquareCustomerDirectoryReviewError('binding_changed')}
const money=(cents:number)=>'$'+(cents/100).toFixed(2);
function serviceText(value:string){
 return value.replace(/(?:https?:\/\/|www\.|\/\/|\/(?:storefront|checkout|api|commercial-assessment|residential-estimate)\/|\b(?:access|token|key)=|\b(?:cnon|ccof|verf):)\S*/gi,'(private detail omitted)')
  .replace(/(?:\d[ -]?){13,19}/g,'(number omitted)').replace(/[\[\]]/g,'');
}

// Only approved service fields and milestones. Never serialize customer,
// agreement, card, payment or error objects into a directory note.
export function squarePlanSummary(record:Enrollment){
 const plan=record.plan;
 verifyApprovedPlan(plan,record.planHash);
 if(record.status==='superseded'||plan.signupId!==record.signupId)return review();
 if(record.status!=='approved'&&(!record.signed?.electronicConsent||!record.signed.automaticBillingConsent||record.signed.planHash!==record.planHash))return review();
 if(record.status==='active'&&(!record.paymentId||!record.subscriptionId||!record.lastProviderCheck))return review();
 const progress={
  approved:'Approved by Samson. Awaiting customer signature.',
  signed:'Agreement signed. Payment and monthly setup have not been confirmed.',
  processing:'Agreement signed. Payment and billing setup in progress. Check Square before taking payment.',
  setup_review:'Agreement signed. Check payment and billing setup in Square before taking further action.',
  active:'Agreement signed. Initial payment verified and monthly billing set up. Check Square for current subscription status.'
 };
 return [
  'Website enrollment — '+serviceText(plan.planName),
  progress[record.status],
  'Approved scope: '+serviceText(plan.serviceSummary),
  'Initial: '+money(plan.initialTotalCents)+' including '+money(plan.initialTaxCents)+' tax.',
  'Monthly: '+money(plan.monthlyTotalCents)+' including '+money(plan.monthlyTaxCents)+' tax. First monthly billing date on agreement: '+plan.nextBillingDate+'.',
  record.delivery==='onsite'?'In-person approval.':'Online approval.'
 ].join('\n');
}

export async function squarePlanStatus(record:Enrollment,sql:EnrollmentSql){
 if(!record.requiresSignupLink)return;
 if(!squareCustomerSyncEnabled())return 'paused';
 try{
  const [row]=await sql`SELECT status, enrollment_id, stage FROM samson_square_plan_sync WHERE signup_id=${record.signupId}`;
  if(row?.status==='review_required')return 'review_required';
  if(row?.enrollment_id===record.id&&row.stage===record.status&&row.status==='synced')return 'synced';
  return 'queued';
 }catch{return 'unavailable'}
}

// A directory-only worker. The latest approved plan replaces earlier revisions.
// The durable source of truth is the enrollment, not a best-effort callback.
async function deliver(candidate:Candidate,sql:EnrollmentSql,directory:SquareCustomerDirectory){
 const {signup_id:id,enrollment_id:enrollmentId,stage}=candidate;
 const [job]=await sql`
  INSERT INTO samson_square_plan_sync AS jobs (signup_id,enrollment_id,stage,status,attempts,next_at)
  SELECT signup_id,id,status,'syncing',1,now()+interval '2 minutes'
  FROM samson_plan_enrollments WHERE signup_id=${id} AND id=${enrollmentId} AND status=${stage} AND status<>'superseded'
  ON CONFLICT(signup_id) DO UPDATE SET enrollment_id=excluded.enrollment_id,stage=excluded.stage,
    status='syncing',next_at=excluded.next_at,synced_at=NULL,
    attempts=CASE WHEN (jobs.enrollment_id,jobs.stage) IS DISTINCT FROM (excluded.enrollment_id,excluded.stage)
      THEN 1 ELSE least(10,jobs.attempts+1) END
  WHERE jobs.status<>'review_required' AND (
    (jobs.enrollment_id,jobs.stage) IS DISTINCT FROM (excluded.enrollment_id,excluded.stage)
    OR (jobs.status IN ('queued','syncing') AND jobs.next_at<=now()))
  RETURNING attempts`;
 if(!job)return;
 try{
  const signup=await readSignup(id,sql),record=await readEnrollment(enrollmentId,sql);
  if(record.status!==stage)return; // a newer stage will be picked up on the next pass
  if(signup.id!==id||record.signupId!==id||record.id!==enrollmentId||!record.requiresSignupLink||
    signup.consentVersion!==storefrontSignupConsentVersion||signup.consentText!==storefrontSignupContactText||
    signup.contactConsent!==true||signup.selection.subscriptionConsent!==false)return review();
  const summary=squarePlanSummary(record);
  const customer=await verifiedSignupCustomer(record,sql,directory.accountKey);
  if(!customer||record.customerId&&record.customerSource!=='signup')return review();
  const {emailKey,phoneKey}=squareContactIdentity(signup.customer);
  await directory.confirmCapabilities();
  await withIdentityLocks(sql,directory.accountKey,[emailKey,phoneKey],async()=>{
   await directory.updatePlanNote(customer,id,signup.customer,summary);
  });
  await sql`UPDATE samson_square_plan_sync SET status='synced',synced_at=now() WHERE signup_id=${id}`;
 }catch(error){
  const stop=error instanceof SquareCustomerDirectoryReviewError||job.attempts>=10;
  const seconds=Math.min(3600,60*2**(job.attempts-1));
  await sql`UPDATE samson_square_plan_sync SET status=${stop?'review_required':'queued'},
    next_at=now()+${seconds}::integer*interval '1 second' WHERE signup_id=${id}`;
 }
}
export async function drainSquarePlanSync(options:Options={}){
 if(!squareCustomerSyncEnabled())return {configured:false,checked:0};
 const db=options.sql??sharedDatabase();
 const due=await db`
  SELECT e.signup_id,e.id AS enrollment_id,e.status AS stage
  FROM samson_plan_enrollments e
  JOIN samson_square_customer_sync c ON c.signup_id=e.signup_id AND c.status='synced'
  LEFT JOIN samson_square_plan_sync p ON p.signup_id=e.signup_id
  WHERE e.status<>'superseded' AND e.record->>'requiresSignupLink'='true'
   AND (p.signup_id IS NULL OR (p.status<>'review_required' AND (
    (p.enrollment_id,p.stage) IS DISTINCT FROM (e.id,e.status)
    OR (p.status IN ('queued','syncing') AND p.next_at<=now()))))
  ORDER BY e.updated_at,e.id LIMIT 5`;
 for(const row of due){
  const reserved=await db.reserve(),sql=reserved as unknown as EnrollmentSql;
  try{
   // Do not take checkout's signup lock while calling the directory.
   await withIdentityLocks(sql,'plan-sync',[row.signup_id],()=>deliver(row as Candidate,sql,options.directory??new SquareCustomerDirectory()));
  }catch{console.warn('A Square plan update is awaiting a retry.')}
  finally{reserved.release()}
 }
 return {configured:true,checked:due.length};
}
