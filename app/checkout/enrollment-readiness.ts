import {open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {applePayCheckoutReady,onsiteCheckoutReady,posCheckoutReady} from './enrollment-features';
import {EnrollmentSquare,type EnrollmentSquareConfig} from './enrollment-square';
import {EnrollmentPos,type EnrollmentPosConfig} from './enrollment-pos';
import {checkoutOrigin} from './security';
import {liveSquareConfig} from './square';
import {SquareCustomerDirectory} from './square-customer-directory';

export type EnrollmentReadinessFlags={approvedPlanCheckout:boolean;squareCustomerSync:boolean;squareEstimateSync:boolean;onsiteCheckout:boolean;posCheckout:boolean;posCallbackRegistered:boolean;posBindingVerified:boolean;applePayCheckout:boolean;applePayDomainVerified:boolean;onsiteReady:boolean;posReady:boolean;applePayReady:boolean};
type LocalAssociation={present:boolean;bytes?:Uint8Array};
type SquareReader=Pick<EnrollmentSquare,'config'|'confirmCapabilities'|'customer'>;
type PosReader=Pick<EnrollmentPos,'config'|'confirmCapabilities'>;
type DirectoryReader=Pick<SquareCustomerDirectory,'config'|'confirmCapabilities'|'retrieveCustomer'>;
type ReadinessAccountProof={customerId:string;emailDigest:string};
export type EnrollmentReadinessDependencies={readConfig?:()=>EnrollmentSquareConfig;readFlags?:()=>EnrollmentReadinessFlags;readProof?:()=>ReadinessAccountProof;origin?:()=>string;createSquare?:(config:EnrollmentSquareConfig)=>SquareReader;createPos?:(config:EnrollmentPosConfig)=>PosReader;createDirectory?:(config:EnrollmentSquareConfig)=>DirectoryReader;readAssociation?:()=>Promise<LocalAssociation>;transport?:typeof fetch};
export type EnrollmentReadiness={environment:'unconfigured'|'production'|'sandbox';flags:EnrollmentReadinessFlags;checks:{configurationValid:boolean;futureBillingPermissionsVerified:boolean;posReadPermissionsVerified:boolean;directoryPermissionsVerified:boolean;accountMetadataVerified:boolean;intendedAccountVerified:boolean;applePayAssociationFilePresent:boolean;applePayAssociationFileValid:boolean;applePayAssociationPubliclyVerified:boolean};posPreflightPassed:boolean;applePayPreflightPassed:boolean;applicationId?:string;locationId?:string;merchantId?:string};

const associationName='apple-developer-merchantid-domain-association';
const maxAssociationBytes=65536;
const intendedLocation='LZHEADM1EPGTB';
const intendedCustomer='5R6JTXE302FTTWP39RZS6CP9ZW';
const intendedEmailDigest='8f3ffe13a2418fed311774806c824142e2290c332d88c611874215580210119f';
const flagKeys=['approvedPlanCheckout','squareCustomerSync','squareEstimateSync','onsiteCheckout','posCheckout','posCallbackRegistered','posBindingVerified','applePayCheckout','applePayDomainVerified','onsiteReady','posReady','applePayReady'] as const;
function flags():EnrollmentReadinessFlags{
 const approvedPlanCheckout=process.env.SAMSON_APPROVED_PLAN_CHECKOUT==='1';
 const squareCustomerSync=process.env.SAMSON_SQUARE_CUSTOMER_SYNC==='1';
 const onsiteCheckout=onsiteCheckoutReady();
 return {
  approvedPlanCheckout,squareCustomerSync,onsiteCheckout,
  squareEstimateSync:squareCustomerSync&&process.env.SAMSON_SQUARE_ESTIMATE_SYNC==='1',
  posCheckout:process.env.SAMSON_POS_CHECKOUT==='1',
  posCallbackRegistered:process.env.SAMSON_POS_CALLBACK_REGISTERED==='1',
  posBindingVerified:process.env.SAMSON_POS_BINDING_VERIFIED==='1',
  applePayCheckout:process.env.SAMSON_APPLE_PAY_CHECKOUT==='1',
  applePayDomainVerified:process.env.SAMSON_APPLE_PAY_DOMAIN_VERIFIED==='1',
  onsiteReady:onsiteCheckout&&approvedPlanCheckout&&squareCustomerSync,
  posReady:posCheckoutReady(),applePayReady:applePayCheckoutReady(),
 };
}
function safeFlags(read:()=>EnrollmentReadinessFlags){
 const result=Object.fromEntries(flagKeys.map(key=>[key,false])) as EnrollmentReadinessFlags;
 try{const value=read();for(const key of flagKeys)result[key]=value[key]===true}catch{}
 result.squareEstimateSync=result.squareCustomerSync&&result.squareEstimateSync;
 result.onsiteReady=result.onsiteReady&&result.approvedPlanCheckout&&result.squareCustomerSync&&result.onsiteCheckout;
 return result;
}
function checkedConfig(value:EnrollmentSquareConfig):EnrollmentSquareConfig&{applicationId:string}{
 if(!value||typeof value!=='object'||(value.sandbox!==undefined&&typeof value.sandbox!=='boolean'))throw Error();
 const sandbox=value.sandbox===true,applicationId=value.applicationId;
 if(typeof applicationId!=='string'||!(sandbox?/^(?:sandbox-)?sq0id[bp]-[A-Za-z0-9_-]{1,160}$/:/^sq0idp-[A-Za-z0-9_-]{1,160}$/).test(applicationId)||typeof value.accessToken!=='string'||!/^[\x21-\x7e]{20,10000}$/.test(value.accessToken)||typeof value.locationId!=='string'||!/^[A-Za-z0-9_:\-]{1,192}$/.test(value.locationId)||typeof value.merchantId!=='string'||!/^[A-Za-z0-9_:\-]{1,192}$/.test(value.merchantId))throw Error();
 return Object.freeze({applicationId,accessToken:value.accessToken,locationId:value.locationId,merchantId:value.merchantId,sandbox});
}
function sameConfig(value:EnrollmentSquareConfig,expected:EnrollmentSquareConfig){return !!value&&value.applicationId===expected.applicationId&&value.locationId===expected.locationId&&value.merchantId===expected.merchantId&&value.accessToken===expected.accessToken&&!!value.sandbox===!!expected.sandbox}
function accountProof(read:()=>ReadinessAccountProof){
 const proof=read();
 if(!proof||typeof proof.customerId!=='string'||!/^[A-Za-z0-9_:\-]{1,192}$/.test(proof.customerId)||typeof proof.emailDigest!=='string'||!/^[a-f0-9]{64}$/.test(proof.emailDigest))throw Error();
 return {customerId:proof.customerId,emailDigest:proof.emailDigest};
}
function canonicalOrigin(read:()=>string){
 try{const value=read(),url=new URL(value);if(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/'&&url.origin===value)return value}catch{}
 return undefined;
}
async function localAssociation():Promise<LocalAssociation>{
 let file:Awaited<ReturnType<typeof open>>|undefined;
 try{
  file=await open(join(process.cwd(),'public','.well-known',associationName),'r');
  const details=await file.stat();if(!details.isFile()||details.size<1||details.size>maxAssociationBytes)return {present:true};
  // Read one extra byte so a growing/replaced file cannot escape the bound.
  const bytes=Buffer.alloc(maxAssociationBytes+1),read=await file.read(bytes,0,bytes.length,0);
  return {present:true,bytes:bytes.subarray(0,read.bytesRead)};
 }catch{return {present:false}}finally{try{await file?.close()}catch{}}
}
async function associationMatches(url:string,expected:Uint8Array,transport:typeof fetch){
 try{
  const response=await transport(url,{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',headers:{Accept:'application/octet-stream'},signal:AbortSignal.timeout(10000)});
  if(response.status!==200||!response.ok||response.redirected||response.url!==url){await response.body?.cancel();return false}
  const declared=response.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxAssociationBytes||Number(declared)!==expected.length)){await response.body?.cancel();return false}
  const reader=response.body?.getReader();if(!reader)return false;
  let offset=0;
  try{
   for(;;){
    const chunk=await reader.read();if(chunk.done)break;
    if(!(chunk.value instanceof Uint8Array)||offset+chunk.value.byteLength>maxAssociationBytes||offset+chunk.value.byteLength>expected.length){await reader.cancel();return false}
    for(let index=0;index<chunk.value.byteLength;index++)if(chunk.value[index]!==expected[offset+index]){await reader.cancel();return false}
    offset+=chunk.value.byteLength;
   }
   return offset===expected.length;
  }finally{reader.releaseLock()}
 }catch{return false}
}

/**
 * PRIVATE OWNER PREFLIGHT: the caller must authenticate the owner before calling.
 * Expected proof overrides are trusted server/test dependencies, never HTTP input.
 * Activation flags deliberately do not suppress read-only permission checks.
 * No customer/card attachment, payment, subscription, registration or flag writes.
 */
export async function inspectEnrollmentReadiness(dependencies:EnrollmentReadinessDependencies={}):Promise<EnrollmentReadiness>{
 const currentFlags=safeFlags(dependencies.readFlags||flags),result:EnrollmentReadiness={environment:'unconfigured',flags:currentFlags,checks:{configurationValid:false,futureBillingPermissionsVerified:false,posReadPermissionsVerified:false,directoryPermissionsVerified:false,accountMetadataVerified:false,intendedAccountVerified:false,applePayAssociationFilePresent:false,applePayAssociationFileValid:false,applePayAssociationPubliclyVerified:false},posPreflightPassed:false,applePayPreflightPassed:false};
 const origin=canonicalOrigin(dependencies.origin||checkoutOrigin);
 const association=(async()=>{
  try{
   const local=await (dependencies.readAssociation||localAssociation)();
   result.checks.applePayAssociationFilePresent=local.present===true;
   const bytes=local.bytes;
   if(local.present!==true||!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>maxAssociationBytes)return;
   result.checks.applePayAssociationFileValid=true;
   if(origin)result.checks.applePayAssociationPubliclyVerified=await associationMatches(origin+'/.well-known/'+associationName,bytes,dependencies.transport||fetch);
  }catch{}
 })();
 try{
  const config=checkedConfig((dependencies.readConfig||liveSquareConfig)());
  result.environment=config.sandbox?'sandbox':'production';result.checks.configurationValid=true;
  let square:SquareReader|undefined,pos:PosReader|undefined,directory:DirectoryReader|undefined;
  try{const candidate=dependencies.createSquare?dependencies.createSquare(config):new EnrollmentSquare(config);if(sameConfig(candidate.config,config))square=candidate}catch{}
  try{const candidate=dependencies.createDirectory?dependencies.createDirectory(config):new SquareCustomerDirectory(config);if(sameConfig(candidate.config,config))directory=candidate}catch{}
  if(origin)try{
   const expected={...config,applicationId:config.applicationId,callbackUrl:origin+'/api/checkout/pos-return'},candidate=dependencies.createPos?dependencies.createPos(expected):new EnrollmentPos(expected);
   if(sameConfig(candidate.config,config)&&candidate.config.callbackUrl===expected.callbackUrl)pos=candidate;
  }catch{}
  const permissions=await Promise.allSettled([Promise.resolve().then(()=>{if(!square)throw Error();return square.confirmCapabilities()}),Promise.resolve().then(()=>{if(!pos)throw Error();return pos.confirmCapabilities()}),Promise.resolve().then(()=>{if(!directory)throw Error();return directory.confirmCapabilities()})]);
  result.checks.futureBillingPermissionsVerified=permissions[0].status==='fulfilled';result.checks.posReadPermissionsVerified=permissions[1].status==='fulfilled';
  result.checks.directoryPermissionsVerified=permissions[2].status==='fulfilled';
  // Directory sandbox verification checks location/merchant without OAuth app
  // introspection; it cannot alone authenticate the configured application ID.
  result.checks.accountMetadataVerified=result.checks.futureBillingPermissionsVerified||result.checks.posReadPermissionsVerified||(!config.sandbox&&result.checks.directoryPermissionsVerified);
  // IDs are exposed only after an authoritative app/merchant/location check.
  if(result.checks.accountMetadataVerified){result.applicationId=config.applicationId;result.locationId=config.locationId;result.merchantId=config.merchantId}
  if(!config.sandbox&&config.locationId===intendedLocation&&result.checks.accountMetadataVerified&&(square||directory))try{
   const proof=accountProof(dependencies.readProof||(()=>({customerId:intendedCustomer,emailDigest:intendedEmailDigest})));
   const customer=directory&&result.checks.directoryPermissionsVerified?await directory.retrieveCustomer(proof.customerId):square?await square.customer(proof.customerId):undefined;
   result.checks.intendedAccountVerified=customer?.id===proof.customerId&&typeof customer.email_address==='string'&&customer.email_address.length<=254&&createHash('sha256').update(customer.email_address.trim().toLowerCase()).digest('hex')===proof.emailDigest;
  }catch{}
 }catch{}
 await association;
 const production=result.environment==='production'&&result.checks.configurationValid&&result.checks.intendedAccountVerified&&result.checks.directoryPermissionsVerified&&result.checks.futureBillingPermissionsVerified;
 result.posPreflightPassed=production&&result.checks.posReadPermissionsVerified&&currentFlags.approvedPlanCheckout&&currentFlags.squareCustomerSync&&currentFlags.onsiteCheckout&&currentFlags.posCheckout&&currentFlags.posCallbackRegistered&&currentFlags.posBindingVerified&&currentFlags.posReady;
 result.applePayPreflightPassed=production&&result.checks.applePayAssociationPubliclyVerified&&currentFlags.approvedPlanCheckout&&currentFlags.squareCustomerSync&&currentFlags.applePayCheckout&&currentFlags.applePayDomainVerified&&currentFlags.applePayReady;
 return result;
}
