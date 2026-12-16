import {guardCheckout,privateHeaders} from '../../../checkout/security';
import {limitCheckout} from '../../../checkout/engine';
import {createStorefrontSignup} from '../../../checkout/storefront-signups';
import {prepareStorefrontSignup} from '../../../storefront-signup-model';
import {boundedSignupJson,normalizeStorefrontPhotos} from '../../../checkout/storefront-photos';
import {syncStorefrontCustomer} from '../../../checkout/square-customer-sync';
import {after} from 'next/server';
import {storefrontSignupConsentVersion} from '../../../storefront-signup-consent';

export const runtime='nodejs';
export async function POST(req:Request){
 try{
  await guardCheckout(req,true);
  await limitCheckout(req,'create');
  const input=await boundedSignupJson(req);
  if((input as Record<string,unknown>).consentVersion!==storefrontSignupConsentVersion)throw Error('Refresh the form to review the current consent.');
  const details=prepareStorefrontSignup(input),photos=normalizeStorefrontPhotos((input as {photos?:unknown}).photos??[]);
  const zips=(process.env.SAMSON_SERVICE_ZIPS||'').split(',').map(value=>value.trim());
  if(!['NC','North Carolina'].includes(details.customer.state)||!zips.includes(details.customer.zip.slice(0,5)))throw Error('The service address needs review.');
  const signup=await createStorefrontSignup(details,photos);
  // The response stays quick. The durable minute worker also recovers a lost task.
  after(async()=>{try{await syncStorefrontCustomer(signup.id)}catch{/* The saved request and durable retry queue remain available. */}});
  return Response.json({id:signup.id},{headers:privateHeaders});
 }catch{
  return Response.json({error:'Your signup could not be saved. Review your contact details, service address and photos, then try again. Contact Samson if the problem continues.'},{status:409,headers:privateHeaders});
 }
}
