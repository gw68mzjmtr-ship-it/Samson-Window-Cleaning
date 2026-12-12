import {guardCheckout,privateHeaders} from '../../../checkout/security';
import {limitCheckout} from '../../../checkout/engine';
import {createCommercialAssessment} from '../../../checkout/commercial-assessments';
import {prepareCommercialAssessment} from '../../../commercial-assessment/assessment-model';
import {boundedCommercialJson,normalizeCommercialPhotos} from '../../../checkout/commercial-photos';

export const runtime='nodejs';
export async function POST(req:Request){
 try{
  await guardCheckout(req,true);await limitCheckout(req,'create');
  const input=await boundedCommercialJson(req),details=prepareCommercialAssessment(input),photos=normalizeCommercialPhotos((input as Record<string,unknown>).photos??[]);
  const assessment=await createCommercialAssessment(details,photos);
  return Response.json({id:assessment.id},{headers:privateHeaders});
 }catch{return Response.json({error:'Your assessment request could not be saved. Review your contact details, property information and photos, then try again. Contact Samson if the problem continues.'},{status:409,headers:privateHeaders})}
}
