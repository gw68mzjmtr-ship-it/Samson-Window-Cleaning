import {randomBytes} from 'node:crypto';
import {checkoutOrigin,guardCheckout,privateHeaders} from '../../../checkout/security';
import {checkoutRequestUrl} from '../../../checkout/request-origin';
import {limitCheckout} from '../../../checkout/engine';
import {boundedCallbackJson,callbackEnvelope} from '../../../checkout/callback-model';
import {createCallbackRequest} from '../../../checkout/callback-requests';

export const runtime='nodejs';
const unavailable=()=>Response.json({error:'Callback requests are not available right now. Please call Samson directly.'},{status:503,headers:privateHeaders});
function canonical(req:Request,method:string){if(req.method!==method||checkoutRequestUrl(req,checkoutOrigin(),'/api/checkout/callback').search)throw Error('Wrong callback request.');}
export async function GET(req:Request){
 try{await guardCheckout(req);canonical(req,'GET');return Response.json({available:process.env.SAMSON_CALLBACK_REQUESTS_READY==='1'},{headers:privateHeaders})}
 catch{return Response.json({available:false},{status:403,headers:privateHeaders})}
}
export async function HEAD(){return new Response(null,{status:405,headers:{...privateHeaders,Allow:'GET, POST'}})}
export async function POST(req:Request){
 try{
  await guardCheckout(req,true);
  canonical(req,'POST');
  if(process.env.SAMSON_CALLBACK_REQUESTS_READY!=='1')return unavailable();
  await limitCheckout(req,'callback');
  const input=callbackEnvelope(await boundedCallbackJson(req));
  // Do not confirm to a bot that the hidden field was detected, and never save
  // or email its contents. Return a random non-authoritative acknowledgment.
  if(input.website)return Response.json({received:true,requestId:randomBytes(24).toString('hex')},{headers:privateHeaders});
  const saved=await createCallbackRequest(input);
  return Response.json({received:true,requestId:saved.id},{headers:privateHeaders});
 }catch{return Response.json({error:'Your callback request could not be saved. Review your name, email and U.S. phone number, then try again. Please call Samson if the problem continues.'},{status:409,headers:privateHeaders})}
}
