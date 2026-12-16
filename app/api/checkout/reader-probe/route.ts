import {guardCheckout,checkoutOrigin,checkoutJson,privateHeaders} from '../../../checkout/security';
import {limitCheckout} from '../../../checkout/engine';
import {readerProbeEnabled} from '../../../checkout/reader-probe-provider';
import {getReaderProbeStatus,issueReaderProbe,recoverReaderProbe} from '../../../checkout/reader-probe-service';
import {checkoutRequestUrl} from '../../../checkout/request-origin';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={...privateHeaders,'X-Robots-Tag':'noindex, nofollow'};
const probeId=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{48}$/.test(value);
const orderId=(value:unknown)=>typeof value==='string'&&/^[-A-Za-z0-9_:]{1,192}$/.test(value);
function canonical(req:Request,method:string){if(req.method!==method)throw Error();const url=checkoutRequestUrl(req,checkoutOrigin(),'/api/checkout/reader-probe');if(url.search||url.hash)throw Error()}
function text(value:unknown,max:number){if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw Error();return value}
function safeStatus(input:unknown){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error();const value=input as Record<string,unknown>;
 if(typeof value.enabled!=='boolean'||typeof value.ready!=='boolean')throw Error();
 const safe:{enabled:boolean;ready:boolean;ownerLabel?:string;message?:string;attempt?:Record<string,unknown>}={enabled:value.enabled,ready:value.ready};
 if(value.ownerLabel!==undefined)safe.ownerLabel=text(value.ownerLabel,160);if(value.message!==undefined)safe.message=text(value.message,600);
 if(value.attempt!==undefined){
  if(!value.attempt||typeof value.attempt!=='object'||Array.isArray(value.attempt))throw Error();const attempt=value.attempt as Record<string,unknown>;
  if(!probeId(attempt.id)||!orderId(attempt.reference)||!['issued','review','verified'].includes(attempt.status as string)||attempt.amountCents!==100||attempt.currency!=='USD'||typeof attempt.createdAt!=='string'||!Number.isFinite(Date.parse(attempt.createdAt)))throw Error();
  safe.attempt={id:attempt.id,reference:attempt.reference,status:attempt.status,amountCents:100,currency:'USD',createdAt:new Date(attempt.createdAt).toISOString()};
  for(const key of ['orderId','paymentId'] as const)if(attempt[key]!==undefined){if(!orderId(attempt[key]))throw Error();safe.attempt[key]=attempt[key]}
  if(attempt.entryMethod!==undefined){if(!['EMV','SWIPED','CONTACTLESS'].includes(attempt.entryMethod as string))throw Error();safe.attempt.entryMethod=attempt.entryMethod}
  if(attempt.paidAt!==undefined){if(typeof attempt.paidAt!=='string'||!Number.isFinite(Date.parse(attempt.paidAt)))throw Error();safe.attempt.paidAt=new Date(attempt.paidAt).toISOString()}
  if(attempt.message!==undefined)safe.attempt.message=text(attempt.message,600);
 }
 return safe;
}
function launch(value:unknown){
 if(typeof value!=='string')throw Error();const url=new URL(value);
 if(url.protocol!=='square-commerce-v1:'||url.hostname!=='payment'||url.pathname!=='/create'||url.username||url.password||url.port||url.hash||url.searchParams.getAll('data').length!==1||[...url.searchParams.keys()].some(key=>key!=='data'))throw Error();
 const data=JSON.parse(url.searchParams.get('data')||'');
 if(data?.amount_money?.amount!==100||data.amount_money.currency_code!=='USD'||data.callback_url!==checkoutOrigin()+'/api/checkout/pos-return')throw Error();
 return url.href;
}
export async function GET(req:Request){
 try{await guardCheckout(req,false,true);canonical(req,'GET')}catch{return Response.json({error:'Owner sign-in is required to check the Reader test.'},{status:403,headers})}
 try{return Response.json(safeStatus(await getReaderProbeStatus()),{headers})}catch{return Response.json({error:'The Reader test status could not be confirmed. Do not start another payment.'},{status:409,headers})}
}
export async function HEAD(){return new Response(null,{status:405,headers:{...headers,Allow:'GET, POST'}})}
export async function POST(req:Request){
 try{await guardCheckout(req,true,true);canonical(req,'POST')}catch{return Response.json({error:'Owner sign-in is required for the Reader test.'},{status:403,headers})}
 try{
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw Error();
  const value=await checkoutJson(req);if(!value||typeof value!=='object'||Array.isArray(value))throw Error();const input=value as Record<string,unknown>;
  if(input.action==='issue'){
   if(Object.keys(input).sort().join(',')!=='action,confirmed'||input.confirmed!==true||!readerProbeEnabled())throw Error();
   await limitCheckout(req,'payment');const result=await issueReaderProbe({confirmed:true});if(!probeId(result.id))throw Error();
   return Response.json({id:result.id,launchUrl:launch(result.launchUrl)},{headers});
  }
  if(input.action==='recover'){
   if(Object.keys(input).sort().join(',')!=='action,id,orderId'||!probeId(input.id)||!orderId(input.orderId))throw Error();
   await limitCheckout(req,'payment');return Response.json(safeStatus(await recoverReaderProbe({id:input.id as string,orderId:input.orderId as string})),{headers});
  }
  throw Error();
 }catch{return Response.json({error:'The Reader test request needs review. Check its status before taking another payment.'},{status:409,headers})}
}
