import {guardCheckout,checkoutJson,privateHeaders} from '../../../checkout/security';
import {validPlanAccess,enrollmentLink} from '../../../checkout/enrollment-access';
import {approvePlan,readSignup,currentEnrollment} from '../../../checkout/enrollment-store';
import {sharedDatabase} from '../../../zoho-trial/runtime-store';
import {limitCheckout} from '../../../checkout/engine';
import {liveEnrollmentSquare} from '../../../checkout/enrollment-square';
import {agreementEmailStatus,drainAgreementEmails} from '../../../checkout/agreement-emails';
import {squareCustomerSyncStatus} from '../../../checkout/square-customer-sync';
import {squarePlanStatus} from '../../../checkout/square-plan-sync';
export const runtime='nodejs';
export async function GET(req:Request){try{
 await guardCheckout(req);const params=new URL(req.url).searchParams,id=params.get('id')||'';if(!validPlanAccess('review',id,req.headers.get('x-samson-review-access')))throw Error();
 const signup=await readSignup(id),sql=sharedDatabase(),photo=params.get('photo');
 if(params.get('check')==='square'){try{await liveEnrollmentSquare().confirmCapabilities();return Response.json({ready:true},{headers:privateHeaders})}catch{return Response.json({ready:false,error:'The Square connection needs review before taking payments.'},{status:503,headers:privateHeaders})}}
 if(photo){if(!/^[a-f0-9]{48}$/.test(photo))throw Error();const rows=await sql`SELECT mime,bytes FROM samson_storefront_photos WHERE signup_id=${id} AND id=${photo}`;if(rows.length!==1)throw Error();return new Response(new Uint8Array(rows[0].bytes),{headers:{...privateHeaders,'Content-Type':rows[0].mime,'X-Content-Type-Options':'nosniff','Content-Disposition':'inline'}})}
 const photos=await sql`SELECT id,mime,sort_order FROM samson_storefront_photos WHERE signup_id=${id} ORDER BY sort_order`,enrollment=await currentEnrollment(id),email=enrollment?await agreementEmailStatus(enrollment.id):null;
 return Response.json({signup,photos,squarePlan:enrollment?await squarePlanStatus(enrollment,sql):undefined,squareCustomer:await squareCustomerSyncStatus(id,sql),enrollment:enrollment?{id:enrollment.id,status:enrollment.status,plan:enrollment.plan,signed:enrollment.signed,subscriptionId:enrollment.subscriptionId,paymentId:enrollment.paymentId,notice:enrollment.lastError,link:enrollmentLink(enrollment.id),emailStatus:email?.status,emailSentAt:email?.sentAt}:null},{headers:privateHeaders});
 }catch{return Response.json({error:'The private signup review link could not be opened. Use the link from your Samson notification email.'},{status:403,headers:privateHeaders})}}
export async function POST(req:Request){try{
 await guardCheckout(req,true);await limitCheckout(req,'plan-approval');const input=await checkoutJson(req);if(input.confirmed!==true||!validPlanAccess('review',input.signupId,req.headers.get('x-samson-review-access')))throw Error('Owner confirmation required');
 const result=await approvePlan(input);try{await drainAgreementEmails()}catch{/* The durable queued email can be retried by the worker. */}
 const email=await agreementEmailStatus(result.id);return Response.json({...result,emailStatus:email.status},{headers:privateHeaders});
 }catch{return Response.json({error:'The approved plan could not be saved. Check the totals and future first-of-month date. Existing payment setups must be reviewed in Square before changing their price.'},{status:409,headers:privateHeaders})}}
