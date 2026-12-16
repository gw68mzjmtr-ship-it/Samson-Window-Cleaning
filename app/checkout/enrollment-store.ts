import {randomBytes} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import type {StorefrontSignup} from '../storefront-signup-model';
import {normalizeApprovedPlan,verifyApprovedPlan,type ApprovedPlan} from './approved-plan-model';
import {enrollmentLink} from './enrollment-access';
import {enrollmentPaymentReference} from './enrollment-square';

export type EnrollmentStatus='approved'|'signed'|'processing'|'active'|'setup_review'|'superseded';
export type Enrollment={id:string;signupId:string;planHash:string;plan:ApprovedPlan;customer:StorefrontSignup['customer'];status:EnrollmentStatus;createdAt:string;approvedAt:string;paymentReference:string;signed?:{signerName:string;acceptedAt:string;planHash:string;electronicConsent:true;automaticBillingConsent:true};customerId?:string;customerSource?:'signup';paymentAttemptedAt?:string;paymentId?:string;receiptUrl?:string;cardId?:string;planId?:string;variationId?:string;subscriptionAttemptedAt?:string;subscriptionId?:string;subscriptionStatus?:string;lastError?:string;lastProviderCheck?:string};
export type EnrollmentSql=ReturnType<typeof sharedDatabase>;
export async function readSignup(id:string,sql:EnrollmentSql=sharedDatabase()):Promise<StorefrontSignup>{
 if(!/^[a-f0-9]{48}$/.test(id))throw Error('Invalid request');
 const rows=await sql`SELECT record FROM samson_storefront_signups WHERE id=${id}`;if(rows.length!==1)throw Error('Signup not found');return rows[0].record as StorefrontSignup;
}
export async function readEnrollment(id:string,sql:EnrollmentSql=sharedDatabase()):Promise<Enrollment>{
 if(!/^[a-f0-9]{48}$/.test(id))throw Error('Invalid agreement');
 const rows=await sql`SELECT record,plan_hash FROM samson_plan_enrollments WHERE id=${id}`;if(rows.length!==1)throw Error('Agreement not found');
 const record=rows[0].record as Enrollment;verifyApprovedPlan(record.plan,rows[0].plan_hash);if(record.planHash!==rows[0].plan_hash||record.plan.signupId!==record.signupId)throw Error('Agreement needs review');return record;
}
export async function currentEnrollment(signupId:string,sql:EnrollmentSql=sharedDatabase()){
 const rows=await sql`SELECT id FROM samson_plan_enrollments WHERE signup_id=${signupId} AND status<>'superseded'`;return rows.length?readEnrollment(rows[0].id,sql):null;
}
export async function withSignupLock<T>(signupId:string,action:(sql:EnrollmentSql)=>Promise<T>,database:EnrollmentSql=sharedDatabase()):Promise<T>{
 if(!/^[a-f0-9]{48}$/.test(signupId))throw Error('Invalid signup');
 const reserved=await database.reserve();let held=false;
 try{const [result]=await reserved`SELECT pg_try_advisory_lock(715235701,hashtext(${signupId})) AS held`;held=!!result.held;if(!held)throw Error('An update is already running. Refresh to check its result.');return await action(reserved as unknown as EnrollmentSql)}
 finally{try{if(held)await reserved`SELECT pg_advisory_unlock(715235701,hashtext(${signupId}))`}finally{reserved.release()}}
}
export async function saveEnrollment(record:Enrollment,sql:EnrollmentSql){
 verifyApprovedPlan(record.plan,record.planHash);
 const rows=await sql`UPDATE samson_plan_enrollments SET status=${record.status},record=${sql.json(JSON.parse(JSON.stringify(record)))},updated_at=now() WHERE id=${record.id} AND plan_hash=${record.planHash} RETURNING id`;
 if(rows.length!==1)throw Error('The agreement update could not be saved');
}
export async function approvePlan(input:unknown){
 const plan=normalizeApprovedPlan(input);
 return withSignupLock(plan.signupId,async sql=>{
  const signup=await readSignup(plan.signupId,sql),prior=await currentEnrollment(plan.signupId,sql);
  if(prior?.planHash===plan.hash)return {id:prior.id,link:enrollmentLink(prior.id),status:prior.status};
  if(prior&&!['approved','signed'].includes(prior.status))throw Error('A payment or billing setup already exists. Review it in Square before changing this plan.');
  const id=randomBytes(24).toString('hex'),now=new Date().toISOString();
  const record:Enrollment={id,signupId:signup.id,planHash:plan.hash,plan,customer:signup.customer,status:'approved',createdAt:now,approvedAt:now,paymentReference:enrollmentPaymentReference(id)};
  await sql.unsafe('BEGIN');try{
   if(prior)await sql`UPDATE samson_plan_enrollments SET status='superseded',record=jsonb_set(record,'{status}','"superseded"'::jsonb),updated_at=now() WHERE id=${prior.id} AND status IN ('approved','signed')`;
   await sql`INSERT INTO samson_plan_enrollments(id,signup_id,plan_hash,status,record,created_at,agreement_email_status) VALUES(${id},${signup.id},${plan.hash},${record.status},${sql.json(record)},${now},'queued')`;
   await sql.unsafe('COMMIT');
  }catch(error){await sql.unsafe('ROLLBACK');throw error}
  return {id,link:enrollmentLink(id),status:record.status};
 });
}
