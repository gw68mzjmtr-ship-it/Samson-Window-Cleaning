import {enrollmentLink} from '../../../checkout/enrollment-access';
import {receiveEnrollmentPosCallback} from '../../../checkout/enrollment-pos-service';
import {receiveReaderProbeCallback} from '../../../checkout/reader-probe-service';
import {checkoutOrigin,privateHeaders} from '../../../checkout/security';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={...privateHeaders,'X-Robots-Tag':'noindex, nofollow'};
export async function GET(req:Request){
 try{
  if(req.method!=='GET'||req.url.length>20000)throw Error();
  const url=new URL(req.url),origin=checkoutOrigin();
  if(url.origin!==origin||req.headers.get('host')!==new URL(origin).host||url.pathname!=='/api/checkout/pos-return'||url.hash||url.searchParams.getAll('data').length!==1||[...url.searchParams.keys()].some(key=>key!=='data'))throw Error();
  const data=url.searchParams.get('data');if(!data||data.length>8192)throw Error();
  const payload=JSON.parse(data);
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||typeof payload.state!=='string')throw Error();
  if(payload.state.startsWith('reader-probe-v1.')){
   const id=await receiveReaderProbeCallback(data);if(!/^[a-f0-9]{48}$/.test(id))throw Error();
   return new Response(null,{status:303,headers:{...headers,Location:origin+'/storefront/onsite/reader-test?attempt='+id}});
  }
  if(payload.state.startsWith('reader-probe-'))throw Error();
  const id=await receiveEnrollmentPosCallback(data);
  return new Response(null,{status:303,headers:{...headers,Location:enrollmentLink(id)}});
 }catch{return Response.json({error:'This in-person payment result needs Samson review. Do not make another payment.'},{status:403,headers})}
}
// Next otherwise derives HEAD from GET, which must not consume a POS callback.
export async function HEAD(){return new Response(null,{status:405,headers:{...headers,Allow:'GET'}})}
