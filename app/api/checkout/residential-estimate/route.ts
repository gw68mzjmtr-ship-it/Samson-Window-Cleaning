import {guardCheckout,checkoutJson,privateHeaders} from '../../../checkout/security';
import {limitCheckout} from '../../../checkout/engine';
import {createResidentialEstimate} from '../../../checkout/residential-estimates';
import {prepareResidentialEstimate} from '../../../residential-estimate/estimate-model';

export const runtime='nodejs';
export async function POST(req:Request){
 try{
  await guardCheckout(req,true);
  await limitCheckout(req,'create');
  const details=prepareResidentialEstimate(await checkoutJson(req));
  const zips=(process.env.SAMSON_SERVICE_ZIPS||'').split(',').map(value=>value.trim());
  if(!['NC','North Carolina'].includes(details.customer.state)||!zips.includes(details.customer.zip.slice(0,5)))throw Error('The service address needs review.');
  const estimate=await createResidentialEstimate(details);
  return Response.json({id:estimate.id},{headers:privateHeaders});
 }catch{
  return Response.json({error:'Your estimate request could not be saved. Review your contact details and service address, then try again. Contact Samson if the problem continues.'},{status:409,headers:privateHeaders});
 }
}
