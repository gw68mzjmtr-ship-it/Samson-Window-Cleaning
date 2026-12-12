import {guardCheckout,checkoutJson,privateHeaders} from '../../../checkout/security';
import {validPlanAccess} from '../../../checkout/enrollment-access';
import {readEnrollment} from '../../../checkout/enrollment-store';
import {publicEnrollment,signEnrollment,payEnrollment} from '../../../checkout/enrollment-service';
import {limitCheckout} from '../../../checkout/engine';
export const runtime='nodejs';
export async function GET(req:Request){try{await guardCheckout(req);const id=new URL(req.url).searchParams.get('id')||'';if(!validPlanAccess('enrollment',id,req.headers.get('x-samson-enrollment-access')))throw Error();return Response.json(publicEnrollment(await readEnrollment(id)),{headers:privateHeaders})}catch{return Response.json({error:'This private agreement link could not be opened. Ask Samson for a current link.'},{status:403,headers:privateHeaders})}}
export async function POST(req:Request){try{await guardCheckout(req,true);await limitCheckout(req,'payment');const input=await checkoutJson(req);if(!validPlanAccess('enrollment',input.id,req.headers.get('x-samson-enrollment-access')))throw Error('Private agreement access is required');const result=input.action==='sign'?await signEnrollment(input.id,input):input.action==='pay'?await payEnrollment(input.id,input):null;if(!result)throw Error('Invalid agreement action');return Response.json(result,{headers:privateHeaders})}catch{return Response.json({error:'This agreement or payment needs review. Refresh its status and contact Samson before paying again.'},{status:409,headers:privateHeaders})}}
