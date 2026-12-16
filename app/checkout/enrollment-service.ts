import {verifyApprovedPlan} from './approved-plan-model';
import {readEnrollment,saveEnrollment,withSignupLock,type Enrollment,type EnrollmentSql} from './enrollment-store';
import {liveEnrollmentSquare,requireFutureEnrollmentStart,type EnrollmentSquare} from './enrollment-square';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {liveSquareConfig} from './square';
import {verifiedSignupCustomer} from './square-customer-sync';
import {SquareCustomerDirectory} from './square-customer-directory';

export function enrollmentCheckoutReady(){return process.env.SAMSON_APPROVED_PLAN_CHECKOUT==='1'}
function futurePlan(record:Enrollment){verifyApprovedPlan(record.plan,record.planHash);requireFutureEnrollmentStart(record.plan.nextBillingDate)}
function signedPlan(record:Enrollment){if(!record.signed||record.signed.planHash!==record.planHash||!record.signed.electronicConsent||!record.signed.automaticBillingConsent)throw Error('Sign this approved agreement before payment')}
function receipt(value:unknown){if(typeof value!=='string')return undefined;try{const url=new URL(value);return url.protocol==='https:'&&['squareup.com','www.squareup.com','square.link','receipts.squareup.com'].includes(url.hostname)&&!url.username&&!url.password?url.href:undefined}catch{return undefined}}

export function publicEnrollment(record:Enrollment){
 const safe={id:record.id,customer:{name:record.customer.name,businessName:record.customer.businessName},plan:record.plan,status:record.status,signed:record.signed,receiptUrl:record.receiptUrl,notice:record.lastError};
 if(!['approved','signed'].includes(record.status)||!enrollmentCheckoutReady())return safe;
 try{const config=liveSquareConfig();return {...safe,square:{applicationId:config.applicationId,locationId:config.locationId},billingContact:{givenName:record.customer.name.split(' ')[0],familyName:record.customer.name.split(' ').slice(1).join(' '),email:record.customer.email,phone:record.customer.phone,addressLines:[record.customer.street],city:record.customer.city,state:'NC',countryCode:'US',postalCode:record.customer.zip}}}catch{return safe}
}
export async function signEnrollment(id:string,input:Record<string,unknown>){
 const existing=await readEnrollment(id);
 return withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(id,sql);futurePlan(record);
  if(input.hash!==record.planHash||input.electronicConsent!==true||input.automaticBillingConsent!==true||typeof input.signerName!=='string'||input.signerName.trim().length<2||input.signerName.length>160||/[\u0000-\u001f\u007f-\u009f]/.test(input.signerName))throw Error('Complete the agreement and billing authorization');
  if(!['approved','signed'].includes(record.status))return publicEnrollment(record);
  if(record.signed){if(record.signed.signerName!==input.signerName.trim())throw Error('This agreement is already signed. Contact Samson to change it.');return publicEnrollment(record)}
  record.signed={signerName:input.signerName.trim(),acceptedAt:new Date().toISOString(),planHash:record.planHash,electronicConsent:true,automaticBillingConsent:true};record.status='signed';await saveEnrollment(record,sql);return publicEnrollment(record);
 });
}

async function authorizeMappedCustomer(record:Enrollment,sql:EnrollmentSql,square:EnrollmentSquare){
 if(record.customerSource!=='signup')return;
 const mapped=await verifiedSignupCustomer(record,sql,new SquareCustomerDirectory(square.config).accountKey);
 if(!mapped||mapped!==record.customerId)throw Error('The Square customer link needs review.');
 await square.authorizeSignupCustomer(record.id,mapped,record.customer);
}
async function completeBilling(record:Enrollment,sql:EnrollmentSql,square:EnrollmentSquare){
 signedPlan(record);if(!record.subscriptionAttemptedAt&&!record.subscriptionId)futurePlan(record);
 if(!record.paymentId||!record.customerId)throw Error('The first payment needs review');
 await authorizeMappedCustomer(record,sql,square);
 await square.verifyPayment(record.id,record.paymentId,record.customerId,record.plan.initialTotalCents);
 if(!record.cardId){record.cardId=await square.createCard(record.id,record.paymentId,record.customerId,record.customer.name,record.plan.initialTotalCents);await saveEnrollment(record,sql)}
 if(!record.planId){record.planId=await square.createPlan(record.id);await saveEnrollment(record,sql)}
 if(!record.variationId){record.variationId=await square.createMonthlyVariation(record.plan.monthlyTotalCents,record.planId);await saveEnrollment(record,sql)}
 const expected={customerId:record.customerId,cardId:record.cardId,variationId:record.variationId,startDate:record.plan.nextBillingDate,monthlyCents:record.plan.monthlyTotalCents};
 if(!record.subscriptionId){
  let subscription;
  if(record.subscriptionAttemptedAt){subscription=await square.recoverSubscription(expected)}
  else{futurePlan(record);record.subscriptionAttemptedAt=new Date().toISOString();await saveEnrollment(record,sql);subscription=await square.createSubscription(record.id,expected)}
  record.subscriptionId=subscription.id;record.subscriptionStatus=subscription.status;await saveEnrollment(record,sql);
 }
 const subscription=await square.verifySubscription(record.subscriptionId!,expected);record.subscriptionStatus=subscription.status;record.lastProviderCheck=new Date().toISOString();record.status='active';delete record.lastError;await saveEnrollment(record,sql);return record;
}

export async function payEnrollment(id:string,input:Record<string,unknown>,square:EnrollmentSquare=liveEnrollmentSquare()){
 if(!enrollmentCheckoutReady())throw Error('Secure payment setup is being finalized. Contact Samson.');
 const existing=await readEnrollment(id);
 return withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(id,sql);
  if(input.hash!==record.planHash)throw Error('Your approved plan changed. Review and sign the current agreement.');
  if(!['signed'].includes(record.status)||record.paymentAttemptedAt)return publicEnrollment(record);
  signedPlan(record);futurePlan(record);
  if(typeof input.sourceId!=='string'||input.sourceId.length<5||input.sourceId.length>1000||!/^[-A-Za-z0-9_:./+=]+$/.test(input.sourceId))throw Error('Secure card verification is required');
  await square.confirmCapabilities();
  // The raw one-time card token is never stored. After an uncertain payment,
  // only the verified Square response/webhook can advance this enrollment.
  try{
   if(!record.customerId){
    const mapped=await verifiedSignupCustomer(record,sql,new SquareCustomerDirectory(square.config).accountKey);
    if(mapped){record.customerId=mapped;record.customerSource='signup'}
    else record.customerId=await square.createCustomer(record.id,record.customer);
    await saveEnrollment(record,sql);
   }
   await authorizeMappedCustomer(record,sql,square);
   record.status='processing';record.paymentAttemptedAt=new Date().toISOString();await saveEnrollment(record,sql);
   const payment=await square.createInitialPayment(record.id,input.sourceId,record.customerId,record.plan.initialTotalCents);
   record.paymentId=payment.id;record.receiptUrl=receipt(payment.receipt_url);await saveEnrollment(record,sql);
   await completeBilling(record,sql,square);
  }catch{
   if(record.paymentAttemptedAt){record.status='setup_review';record.lastError=record.paymentId?'Your initial payment was received. Monthly billing setup is being checked. Do not pay again.':'Your payment result needs review. Check with Samson before making another payment.';await saveEnrollment(record,sql)}
   else throw Error('Secure payment setup could not start. Refresh and try again.');
  }
  return publicEnrollment(record);
 });
}

export async function recoverEnrollmentPayment(payment:{id?:string;reference_id?:string}){
 if(!payment.id||!payment.reference_id?.startsWith('ENROLL-'))return false;
 const db=sharedDatabase(),rows=await db`SELECT id FROM samson_plan_enrollments WHERE record->>'paymentReference'=${payment.reference_id}`;
 if(rows.length!==1)throw Error('Enrollment payment reference needs review');
 const existing=await readEnrollment(rows[0].id),square=liveEnrollmentSquare();
 await withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(existing.id,sql);signedPlan(record);
  if(!record.paymentAttemptedAt||!record.customerId||record.status==='superseded')throw Error('Payment was not requested');
  const verified=await square.verifyPayment(record.id,payment.id!,record.customerId,record.plan.initialTotalCents);
  if(record.paymentId&&record.paymentId!==verified.id)throw Error('Conflicting payment reference');
  record.paymentId=verified.id;record.receiptUrl=receipt(verified.receipt_url);if(record.status!=='active')record.status='processing';await saveEnrollment(record,sql);
 });return true;
}

export async function resumeEnrollmentSetups(){
 if(!enrollmentCheckoutReady())return;
 const sql=sharedDatabase(),rows=await sql`SELECT id FROM samson_plan_enrollments WHERE status IN ('processing','setup_review') AND record->>'paymentId' IS NOT NULL ORDER BY updated_at LIMIT 5`;
 for(const row of rows)try{const existing=await readEnrollment(row.id);await withSignupLock(existing.signupId,async locked=>{
  const record=await readEnrollment(existing.id,locked);if(!['processing','setup_review'].includes(record.status)||!record.paymentId)return;
  try{await completeBilling(record,locked,liveEnrollmentSquare())}catch{record.status='setup_review';record.lastError='Your initial payment was received. Monthly billing setup needs Samson review. Do not pay again.';await saveEnrollment(record,locked)}
 })}catch{console.warn('An approved-plan billing setup needs owner review.')}
}
