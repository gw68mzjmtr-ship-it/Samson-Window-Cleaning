import {guardCheckout,privateHeaders} from '../../../checkout/security';
import {validPlanAccess} from '../../../checkout/enrollment-access';
import {readEnrollment} from '../../../checkout/enrollment-store';
import {agreementEmailMessage} from '../../../checkout/agreement-emails';
export const runtime='nodejs';
export async function GET(req:Request){try{
 await guardCheckout(req);const id=new URL(req.url).searchParams.get('id')||'';
 if(!validPlanAccess('email',id,req.headers.get('x-samson-agreement-mail-access')))throw Error();
 const record=await readEnrollment(id);if(record.status==='superseded')throw Error();
 return Response.json(agreementEmailMessage(record),{headers:privateHeaders});
 }catch{return Response.json({error:'This agreement email could not be verified.'},{status:403,headers:privateHeaders})}}
