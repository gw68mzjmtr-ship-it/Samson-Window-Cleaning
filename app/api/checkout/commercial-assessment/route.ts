import {guardCheckout,privateHeaders} from '../../../checkout/security';
import {limitCheckout} from '../../../checkout/engine';
import {createCommercialAssessment} from '../../../checkout/commercial-assessments';
import {prepareCommercialAssessment} from '../../../commercial-assessment/assessment-model';
import {boundedCommercialJson,normalizeCommercialPhotos} from '../../../checkout/commercial-photos';
import {syncSquareEstimate} from '../../../checkout/square-estimate-sync';
import {after} from 'next/server';
import {commercialConsentForScope} from '../../../estimate-square-consent';

export const runtime='nodejs';
export async function POST(req:Request){
 try{
  await guardCheckout(req,true);await limitCheckout(req,'create');
  const input=await boundedCommercialJson(req);
  const consent=commercialConsentForScope((input as Record<string,unknown>).scope);
  if(!consent||(input as Record<string,unknown>).consentVersion!==consent.version)throw Error('Refresh the form to review the current consent.');
  const details=prepareCommercialAssessment(input),photos=normalizeCommercialPhotos((input as Record<string,unknown>).photos??[]);
  const assessment=await createCommercialAssessment(details,photos);
  after(async()=>{try{await syncSquareEstimate('commercial',assessment.id)}catch{/* The durable worker retries independently. */}});
  return Response.json({id:assessment.id},{headers:privateHeaders});
 }catch{return Response.json({error:'Your assessment request could not be saved. Review your contact details, property information and photos, then try again. Contact Samson if the problem continues.'},{status:409,headers:privateHeaders})}
}
