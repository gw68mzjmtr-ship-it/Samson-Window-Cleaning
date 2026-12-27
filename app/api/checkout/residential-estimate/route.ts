import {guardCheckout,privateHeaders} from '../../../checkout/security';
import {limitCheckout} from '../../../checkout/engine';
import {createResidentialEstimate} from '../../../checkout/residential-estimates';
import {prepareResidentialEstimate} from '../../../residential-estimate/estimate-model';
import {boundedResidentialJson,normalizeResidentialPhotos} from '../../../checkout/residential-photos';
import {syncSquareEstimate} from '../../../checkout/square-estimate-sync';
import {after} from 'next/server';
import {residentialConsentForScope} from '../../../estimate-square-consent';

export const runtime='nodejs';
export async function POST(req:Request){
 try{
  await guardCheckout(req,true);
  await limitCheckout(req,'create');
  const input=await boundedResidentialJson(req);
  const consent=residentialConsentForScope((input as Record<string,unknown>).scope);
  if(!consent||(input as Record<string,unknown>).consentVersion!==consent.version)throw Error('Refresh the form to review the current consent.');
  const details=prepareResidentialEstimate(input);
  const photos=normalizeResidentialPhotos((input as Record<string,unknown>).photos??[]);
  const zips=(process.env.SAMSON_SERVICE_ZIPS||'').split(',').map(value=>value.trim());
  if(!['NC','North Carolina'].includes(details.customer.state)||!zips.includes(details.customer.zip.slice(0,5)))throw Error('The service address needs review.');
  const estimate=await createResidentialEstimate(details,photos);
  after(async()=>{try{await syncSquareEstimate('residential',estimate.id)}catch{/* The durable worker retries independently. */}});
  return Response.json({id:estimate.id},{headers:privateHeaders});
 }catch{
  return Response.json({error:'Your estimate request could not be saved. Review your contact details and service address, then try again. Contact Samson if the problem continues.'},{status:409,headers:privateHeaders});
 }
}
