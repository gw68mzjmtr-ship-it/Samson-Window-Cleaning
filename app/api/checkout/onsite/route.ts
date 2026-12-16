import {guardCheckout,privateHeaders} from '../../../checkout/security';
import {limitCheckout} from '../../../checkout/engine';
import {boundedSignupJson,normalizeStorefrontPhotos} from '../../../checkout/storefront-photos';
import {prepareStorefrontSignup} from '../../../storefront-signup-model';
import {storefrontSignupConsentVersion} from '../../../storefront-signup-consent';
import {createStorefrontSignup} from '../../../checkout/storefront-signups';
import {approvePlan} from '../../../checkout/enrollment-store';
import {syncStorefrontCustomer} from '../../../checkout/square-customer-sync';
import {after} from 'next/server';
import {validPlanAccess} from '../../../checkout/enrollment-access';
import {posCheckoutReady} from '../../../checkout/enrollment-features';
import {launchEnrollmentPos,recoverEnrollmentPos} from '../../../checkout/enrollment-pos-service';
import {readEnrollment} from '../../../checkout/enrollment-store';
import {publicEnrollment} from '../../../checkout/enrollment-service';
import {inspectEnrollmentReadiness} from '../../../checkout/enrollment-readiness';

export const runtime='nodejs';
export async function GET(req:Request){
 try{
  await guardCheckout(req,false,true);
  const params=new URL(req.url).searchParams;
  if(params.getAll('check').length!==1||params.get('check')!=='ready'||[...params.keys()].some(key=>key!=='check'))throw Error();
  return Response.json(await inspectEnrollmentReadiness(),{headers:privateHeaders});
 }catch{return Response.json({error:'Owner sign-in is required to check the connection.'},{status:403,headers:privateHeaders})}
}
export async function HEAD(){return new Response(null,{status:405,headers:{...privateHeaders,Allow:'GET, POST'}})}
export async function POST(req:Request){
 try{await guardCheckout(req,true,true)}catch{return Response.json({error:'Owner sign-in is required for on-site checkout.'},{status:403,headers:privateHeaders})}
 if(process.env.SAMSON_ONSITE_CHECKOUT!=='1')return Response.json({error:'On-site checkout is not available.'},{status:404,headers:privateHeaders});
 try{
  const value=await boundedSignupJson(req);if(!value||typeof value!=='object'||Array.isArray(value))throw Error();
  const input=value as Record<string,unknown>;
  if(input.action==='signup'){
   await limitCheckout(req,'create');
   if(input.consentVersion!==storefrontSignupConsentVersion)throw Error();
   const details=prepareStorefrontSignup(input),photos=normalizeStorefrontPhotos(input.photos??[]);
   const zips=(process.env.SAMSON_SERVICE_ZIPS||'').split(',').map(zip=>zip.trim());
   if(!['NC','North Carolina'].includes(details.customer.state)||!zips.includes(details.customer.zip.slice(0,5)))throw Error();
   const signup=await createStorefrontSignup(details,photos);
   after(async()=>{try{await syncStorefrontCustomer(signup.id)}catch{/* The durable contact queue retries separately. */}});
   return Response.json({id:signup.id,signup},{headers:privateHeaders});
  }
  if(input.action==='approve'){
   await limitCheckout(req,'plan-approval');
   if(Buffer.byteLength(JSON.stringify(input),'utf8')>16384||input.confirmed!==true||!['online-card','pos'].includes(input.initialRoute as string))throw Error();
   const initialRoute=input.initialRoute as 'online-card'|'pos';
   if(initialRoute==='pos'&&!posCheckoutReady())throw Error();
   // A private in-person handoff deliberately does not queue or drain email.
   const result=await approvePlan(input,{delivery:'onsite',initialRoute});
   return Response.json({...result,emailStatus:'none'},{headers:privateHeaders});
  }
  if(input.action==='launch'||input.action==='recover-pos'){
   await limitCheckout(req,'payment');
   if(Buffer.byteLength(JSON.stringify(input),'utf8')>16384||!validPlanAccess('enrollment',input.id as string,req.headers.get('x-samson-enrollment-access')))throw Error();
   if(input.action==='launch')return Response.json(await launchEnrollmentPos(input.id as string,input),{headers:privateHeaders});
   await recoverEnrollmentPos(input.id as string,input);return Response.json(publicEnrollment(await readEnrollment(input.id as string)),{headers:privateHeaders});
  }
  throw Error();
 }catch{return Response.json({error:'The on-site request or approval could not be confirmed. Review the customer, selected services, amounts and future billing date before trying again.'},{status:409,headers:privateHeaders})}
}
