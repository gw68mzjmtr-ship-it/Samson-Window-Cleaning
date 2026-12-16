import {verifyApprovedPlan} from './approved-plan-model';
import {readEnrollment,saveEnrollment,withSignupLock,type Enrollment,type EnrollmentSql} from './enrollment-store';
import {liveEnrollmentSquare,requireFutureEnrollmentStart,type EnrollmentSquare} from './enrollment-square';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {liveSquareConfig} from './square';
import {verifiedSignupCustomer} from './square-customer-sync';
import {SquareCustomerDirectory} from './square-customer-directory';
import {posCheckoutReady,applePayCheckoutReady} from './enrollment-features';
import {recurringCardConsentVersion,recurringCardConsentText} from './enrollment-consent';
import {verifyRecordedPosPayment} from './enrollment-pos-store';
import {bindApiInitialPayment} from './enrollment-payment-ledger';

export function enrollmentCheckoutReady(){return process.env.SAMSON_APPROVED_PLAN_CHECKOUT==='1'}
function futurePlan(record:Enrollment){verifyApprovedPlan(record.plan,record.planHash);requireFutureEnrollmentStart(record.plan.nextBillingDate)}
function signedPlan(record:Enrollment){if(!record.signed||record.signed.planHash!==record.planHash||!record.signed.electronicConsent||!record.signed.automaticBillingConsent)throw Error('Sign this approved agreement before payment')}
export function assertSignedEnrollment(record:Enrollment){signedPlan(record);verifyApprovedPlan(record.plan,record.planHash)}
export function assertRecurringCardAuthorization(record:Enrollment){
 const consent=record.regularCardConsent;
 if(!record.customerId||!record.cardId||!record.cardStoreAttemptedAt||!record.initialRouteReservedAt||record.cardStoreReview||!consent||consent.version!==recurringCardConsentVersion||consent.text!==recurringCardConsentText(record.plan)||consent.planHash!==record.planHash||consent.monthlyTotalCents!==record.plan.monthlyTotalCents||consent.nextBillingDate!==record.plan.nextBillingDate||consent.customerId!==record.customerId||consent.cardId!==record.cardId||consent.acceptedAt!==record.cardStoreAttemptedAt)throw Error('The separate monthly billing card authorization needs review.');
}
function requireNewPaymentRoute(record:Enrollment){
 if(record.initialRoute==='pos'&&record.delivery==='onsite'&&posCheckoutReady())return;
 if(record.initialRoute==='apple-pay'&&record.delivery!=='onsite'&&applePayCheckoutReady())return;
 throw Error('This payment method is not available yet. Contact Samson.');
}
function secureToken(value:unknown){if(typeof value!=='string'||value.length<6||value.length>1000||!/^[-A-Za-z0-9_:./+=]+$/.test(value))throw Error('Secure card verification is required');return value}
function receipt(value:unknown){if(typeof value!=='string')return undefined;try{const url=new URL(value);return url.protocol==='https:'&&['squareup.com','www.squareup.com','square.link','receipts.squareup.com'].includes(url.hostname)&&!url.username&&!url.password?url.href:undefined}catch{return undefined}}

export function publicEnrollment(record:Enrollment){
 const safe={id:record.id,customer:{name:record.customer.name,businessName:record.customer.businessName},plan:record.plan,status:record.status,signed:record.signed,receiptUrl:record.receiptUrl,notice:record.lastError,initialRoute:record.initialRoute||'online-card',delivery:record.delivery||'email',cardStored:!!record.cardId&&!record.cardStoreReview,cardSaveReview:!!record.cardStoreReview||!!record.cardStoreAttemptedAt&&!record.cardId,posAttempted:!!record.posAttemptedAt,needsFutureCard:['pos','apple-pay'].includes(record.initialRoute||'')&&!record.cardId,paymentOptions:{pos:record.delivery==='onsite'&&record.initialRoute==='pos'&&posCheckoutReady(),applePay:record.delivery!=='onsite'&&applePayCheckoutReady()}};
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

/** Only the remote customer's Apple Pay route is selectable publicly. Reader is owner-approved. */
export async function chooseEnrollmentRoute(id:string,input:Record<string,unknown>){
 const existing=await readEnrollment(id);
 return withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(id,sql);
  if(input.hash!==record.planHash||input.route!=='apple-pay'||record.delivery==='onsite'||!applePayCheckoutReady())throw Error('This payment choice is not available.');
  assertSignedEnrollment(record);futurePlan(record);
  if(record.initialRoute==='apple-pay'&&record.initialRouteReservedAt)return publicEnrollment(record);
  if(record.status!=='signed'||record.initialRouteReservedAt||record.paymentAttemptedAt||record.cardStoreAttemptedAt||record.posAttemptedAt||record.cardId||record.initialRoute&&record.initialRoute!=='online-card')throw Error('The initial payment method has already been reserved. Check its status with Samson.');
  record.initialRoute='apple-pay';record.initialRouteReservedAt=new Date().toISOString();await saveEnrollment(record,sql);return publicEnrollment(record);
 });
}

export async function saveEnrollmentCard(id:string,input:Record<string,unknown>,square:EnrollmentSquare=liveEnrollmentSquare()){
 const existing=await readEnrollment(id);
 return withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(id,sql);requireNewPaymentRoute(record);
  if(input.hash!==record.planHash||input.regularCardConsent!==true||input.consentVersion!==recurringCardConsentVersion)throw Error('Review and authorize the monthly billing card.');
  assertSignedEnrollment(record);futurePlan(record);
  if(record.status!=='signed'||record.paymentAttemptedAt||record.posAttemptedAt||record.cardStoreAttemptedAt||record.cardId)return publicEnrollment(record);
  const token=secureToken(input.sourceId);if(!token.startsWith('cnon:'))throw Error('Enter a regular card through Square’s secure card form.');
  await square.confirmCapabilities();
  record.initialRouteReservedAt=record.initialRouteReservedAt||new Date().toISOString();await saveEnrollment(record,sql);
  await ensureMappedEnrollmentCustomer(record,sql,square);
  const acceptedAt=new Date().toISOString();record.cardStoreAttemptedAt=acceptedAt;
  record.regularCardConsent={acceptedAt,planHash:record.planHash,monthlyTotalCents:record.plan.monthlyTotalCents,nextBillingDate:record.plan.nextBillingDate,version:recurringCardConsentVersion,text:recurringCardConsentText(record.plan),customerId:record.customerId!};
  await saveEnrollment(record,sql);
  try{
   const cardId=await square.createRecurringCard(record.id,token,record.customerId!,record.customer.name);
   record.cardId=cardId;record.regularCardConsent.cardId=cardId;record.cardStoreReview=false;delete record.lastError;await saveEnrollment(record,sql);
  }catch{
   // A successful write may have lost its response. Never overwrite it from a stale draft.
   const fresh=await readEnrollment(id,sql);
   if(fresh.cardId&&!fresh.cardStoreReview)return publicEnrollment(fresh);
   fresh.cardStoreReview=true;fresh.lastError='Your card-saving result needs review. Check its status with Samson before entering another card or starting the initial payment.';await saveEnrollment(fresh,sql);return publicEnrollment(fresh);
  }
  return publicEnrollment(record);
 });
}

export async function recoverEnrollmentCard(id:string,square:EnrollmentSquare=liveEnrollmentSquare()){
 const existing=await readEnrollment(id);
 return withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(id,sql);requireNewPaymentRoute(record);assertSignedEnrollment(record);futurePlan(record);
  if(record.status!=='signed'||record.paymentAttemptedAt||record.posAttemptedAt||!record.cardStoreAttemptedAt)return publicEnrollment(record);
  if(record.cardId&&!record.cardStoreReview)return publicEnrollment(record);
  const consent=record.regularCardConsent;
  if(!consent||consent.version!==recurringCardConsentVersion||consent.text!==recurringCardConsentText(record.plan)||consent.planHash!==record.planHash||consent.customerId!==record.customerId||consent.monthlyTotalCents!==record.plan.monthlyTotalCents||consent.nextBillingDate!==record.plan.nextBillingDate||consent.acceptedAt!==record.cardStoreAttemptedAt)throw Error('The monthly billing card authorization needs review.');
  await ensureMappedEnrollmentCustomer(record,sql,square);
  const cardId=await square.recoverRecurringCard(record.id,record.customerId!);
  if(record.cardId&&record.cardId!==cardId)throw Error('Conflicting saved card results need review.');
  record.cardId=cardId;consent.cardId=cardId;record.cardStoreReview=false;delete record.lastError;await saveEnrollment(record,sql);return publicEnrollment(record);
 });
}

export async function payWalletEnrollment(id:string,input:Record<string,unknown>,square:EnrollmentSquare=liveEnrollmentSquare()){
 const existing=await readEnrollment(id);
 return withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(id,sql);requireNewPaymentRoute(record);
  if(record.initialRoute!=='apple-pay'||input.hash!==record.planHash)throw Error('Review your approved initial payment method.');
  if(record.status!=='signed'||record.paymentAttemptedAt||record.posAttemptedAt)return publicEnrollment(record);
  assertSignedEnrollment(record);futurePlan(record);assertRecurringCardAuthorization(record);
  const token=secureToken(input.sourceId),verification=input.verificationToken===undefined?undefined:secureToken(input.verificationToken);
  await square.confirmCapabilities();await ensureMappedEnrollmentCustomer(record,sql,square);await square.verifyRecurringCard(record.id,record.customerId!,record.cardId!);
  record.status='processing';record.paymentAttemptedAt=new Date().toISOString();await saveEnrollment(record,sql);
  try{
   const payment=await square.createWalletInitialPayment(record.id,token,record.customerId!,record.plan.initialTotalCents,verification);
   record.paymentId=payment.id;record.receiptUrl=receipt(payment.receipt_url);await saveEnrollment(record,sql);await completeEnrollmentBilling(record,sql,square);
  }catch{
   const fresh=await readEnrollment(id,sql);if(fresh.status==='active')return publicEnrollment(fresh);
   fresh.status='setup_review';fresh.lastError=fresh.paymentId?'Your initial payment was received. Monthly billing setup is being checked. Do not pay again.':'Your payment result needs review. Check with Samson before making another payment.';await saveEnrollment(fresh,sql);return publicEnrollment(fresh);
  }
  return publicEnrollment(record);
 });
}

export async function authorizeMappedCustomer(record:Enrollment,sql:EnrollmentSql,square:EnrollmentSquare){
 if(record.customerSource!=='signup')return;
 const mapped=await verifiedSignupCustomer(record,sql,new SquareCustomerDirectory(square.config).accountKey);
 if(!mapped||mapped!==record.customerId)throw Error('The Square customer link needs review.');
 await square.authorizeSignupCustomer(record.id,mapped,record.customer);
}
/** New multi-method routes require the existing verified signup customer; no fallback duplicate. */
export async function ensureMappedEnrollmentCustomer(record:Enrollment,sql:EnrollmentSql,square:EnrollmentSquare){
 const mapped=await verifiedSignupCustomer(record,sql,new SquareCustomerDirectory(square.config).accountKey);
 if(!mapped||(record.customerId&&record.customerId!==mapped)||(record.customerId&&record.customerSource!=='signup'))throw Error('The saved Square customer needs review before payment.');
 if(!record.customerId){record.customerId=mapped;record.customerSource='signup';await saveEnrollment(record,sql)}
 await authorizeMappedCustomer(record,sql,square);
}
export async function completeEnrollmentBilling(record:Enrollment,sql:EnrollmentSql,square:EnrollmentSquare){
 assertSignedEnrollment(record);if(record.posConflictAt)throw Error('Conflicting in-person payment results need owner review.');
 if(!record.subscriptionAttemptedAt&&!record.subscriptionId)futurePlan(record);
 if(!record.paymentId||!record.customerId)throw Error('The first payment needs review');
 await authorizeMappedCustomer(record,sql,square);
 if(record.initialRoute==='pos'||record.initialRoute==='apple-pay'){
  if(record.initialRoute==='pos'?!posCheckoutReady():!applePayCheckoutReady())throw Error('This payment method is awaiting Samson verification.');
  assertRecurringCardAuthorization(record);
  if(record.initialRoute==='pos')await verifyRecordedPosPayment(record,sql);
  else{const payment=await square.verifyWalletPayment(record.id,record.paymentId,record.customerId,record.plan.initialTotalCents);await bindApiInitialPayment(record,sql,square,payment)}
  await square.verifyRecurringCard(record.id,record.customerId,record.cardId!);
 }else{
  if(record.cardStoreAttemptedAt||record.posAttemptedAt)throw Error('The initial payment method needs review.');
  const payment=await square.verifyPayment(record.id,record.paymentId,record.customerId,record.plan.initialTotalCents);await bindApiInitialPayment(record,sql,square,payment);
  if(!record.cardId){record.cardId=await square.createCard(record.id,record.paymentId,record.customerId,record.customer.name,record.plan.initialTotalCents);await saveEnrollment(record,sql)}
 }
 if(!record.planId){record.planId=await square.createPlan(record.id);await saveEnrollment(record,sql)}
 if(!record.variationId){record.variationId=await square.createMonthlyVariation(record.plan.monthlyTotalCents,record.planId);await saveEnrollment(record,sql)}
 const expected={customerId:record.customerId,cardId:record.cardId!,variationId:record.variationId,startDate:record.plan.nextBillingDate,monthlyCents:record.plan.monthlyTotalCents};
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
  if(!['signed'].includes(record.status)||record.initialRouteReservedAt||record.paymentAttemptedAt||record.cardStoreAttemptedAt||record.posAttemptedAt||record.initialRoute&&record.initialRoute!=='online-card')return publicEnrollment(record);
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
   record.status='processing';record.initialRoute='online-card';record.paymentAttemptedAt=new Date().toISOString();record.initialRouteReservedAt=record.paymentAttemptedAt;await saveEnrollment(record,sql);
   const payment=await square.createInitialPayment(record.id,input.sourceId,record.customerId,record.plan.initialTotalCents);
   record.paymentId=payment.id;record.receiptUrl=receipt(payment.receipt_url);await saveEnrollment(record,sql);
   await completeEnrollmentBilling(record,sql,square);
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
 if(existing.initialRoute==='pos')return false;
 await withSignupLock(existing.signupId,async sql=>{
  const record=await readEnrollment(existing.id,sql);signedPlan(record);
  if(record.initialRoute==='pos')return;
  if(!record.paymentAttemptedAt||!record.customerId||record.status==='superseded')throw Error('Payment was not requested');
  await authorizeMappedCustomer(record,sql,square);
  if(record.initialRoute==='apple-pay')assertRecurringCardAuthorization(record);
  const verified=record.initialRoute==='apple-pay'?await square.verifyWalletPayment(record.id,payment.id!,record.customerId,record.plan.initialTotalCents):await square.verifyPayment(record.id,payment.id!,record.customerId,record.plan.initialTotalCents);
  if(record.paymentId&&record.paymentId!==verified.id)throw Error('Conflicting payment reference');
  record.paymentId=verified.id;record.receiptUrl=receipt(verified.receipt_url);if(record.status!=='active')record.status='processing';await saveEnrollment(record,sql);
 });return true;
}

export async function resumeEnrollmentSetups(){
 if(!enrollmentCheckoutReady())return;
 const sql=sharedDatabase(),rows=await sql`SELECT id FROM samson_plan_enrollments WHERE status IN ('processing','setup_review') AND record->>'paymentId' IS NOT NULL ORDER BY updated_at LIMIT 5`;
 for(const row of rows)try{const existing=await readEnrollment(row.id);await withSignupLock(existing.signupId,async locked=>{
  const record=await readEnrollment(existing.id,locked);if(!['processing','setup_review'].includes(record.status)||!record.paymentId)return;
  try{await completeEnrollmentBilling(record,locked,liveEnrollmentSquare())}catch{record.status='setup_review';record.lastError='Your initial payment was received. Monthly billing setup needs Samson review. Do not pay again.';await saveEnrollment(record,locked)}
 })}catch{console.warn('An approved-plan billing setup needs owner review.')}
 if(posCheckoutReady()||applePayCheckoutReady()){
  const pending=await sql`SELECT id FROM samson_plan_enrollments WHERE status='signed' AND record->>'cardStoreAttemptedAt' IS NOT NULL AND record->>'cardId' IS NULL ORDER BY updated_at LIMIT 5`;
  for(const row of pending)try{await recoverEnrollmentCard(row.id)}catch{/* Read-only lookup only; an uncertain card is never created again. */}
 }
}
