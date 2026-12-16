import {EnrollmentPos,type EnrollmentPosConfig} from './enrollment-pos';
import {liveSquareConfig} from './square';
import {checkoutOrigin} from './security';

const intended={applicationId:'sq0idp-GVzMFAwBeb-vf2uZF80dOw',merchantId:'ML6WX0A0HTGV2',locationId:'LZHEADM1EPGTB',callbackUrl:'https://www.samsonwindowcleaning.com/api/checkout/pos-return'} as const;
const ownerEmail='zach@samsonwindowcleaning.com',ownerPhone='+19802497738';
const excludedCustomer='5R6JTXE302FTTWP39RZS6CP9ZW';
const customerId=(value:unknown)=>{if(typeof value!=='string'||!/^[-A-Za-z0-9_:]{1,192}$/.test(value))throw problem();return value};
const normalizedEmail=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():'';
function normalizedPhone(value:unknown){if(typeof value!=='string'||value.length>40||!/^[+\d().\s-]+$/.test(value))return '';const digits=value.replace(/\D/g,'');return digits.length===10?'+1'+digits:digits.length===11&&digits.startsWith('1')?'+'+digits:''}
const problem=()=>Error('The existing Samson owner profile or Reader connection needs review. No customer profile was created.');
type Wire=Record<string,any>;
function object(value:unknown):Wire{if(!value||typeof value!=='object'||Array.isArray(value))throw problem();return value as Wire}

/** This diagnostic flag never enables customer checkout or automatic billing. */
export function readerProbeEnabled(){return process.env.SAMSON_READER_PROBE_ENABLED==='1'&&process.env.SAMSON_POS_CALLBACK_REGISTERED==='1'}
export function assertReaderProbeAccount(config:EnrollmentPosConfig){
 if(config.sandbox||config.applicationId!==intended.applicationId||config.merchantId!==intended.merchantId||config.locationId!==intended.locationId||config.callbackUrl!==intended.callbackUrl||checkoutOrigin()!=='https://www.samsonwindowcleaning.com')throw problem();
}
export function liveReaderProbe(){
 const config=liveSquareConfig();if(!config.applicationId)throw problem();
 const full={...config,applicationId:config.applicationId,callbackUrl:checkoutOrigin()+'/api/checkout/pos-return'};
 assertReaderProbeAccount(full);return new EnrollmentPos(full);
}

/**
 * Fixed read-only identity lookup. This deliberately cannot create or update a
 * customer, use a signup, save a card, create a payment, or start billing.
 * The known customer used by account-readiness checks is never a probe target.
 */
export async function resolveReaderProbeOwner(pos:Pick<EnrollmentPos,'config'|'confirmCapabilities'>,transport:typeof fetch=fetch){
 assertReaderProbeAccount(pos.config);await pos.confirmCapabilities();
 async function request(path:string,body?:object){
  if(body?path!=='/v2/customers/search':!/^\/v2\/customers\/[-A-Za-z0-9_%:]{1,576}$/.test(path))throw problem();
  try{
   const response=await transport('https://connect.squareup.com'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+pos.config.accessToken,'Square-Version':'2026-11-18','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)}),value=object(await response.json());
   if(!response.ok||(value.errors!==undefined&&(!Array.isArray(value.errors)||value.errors.length)))throw problem();return value;
  }catch{throw problem()}
 }
 const candidates=new Set<string>();
 for(const [field,value] of [['email_address',ownerEmail],['phone_number',ownerPhone]] as const){
  const response=await request('/v2/customers/search',{query:{filter:{[field]:{exact:value}}},limit:100});
  if((response.cursor!==undefined&&response.cursor!=='')||(response.customers!==undefined&&!Array.isArray(response.customers)))throw problem();
  for(const raw of response.customers||[]){
   const profile=object(raw),id=customerId(profile.id);
   if((field==='email_address'?normalizedEmail(profile.email_address):normalizedPhone(profile.phone_number))!==value||id===excludedCustomer)throw problem();
   candidates.add(id);if(candidates.size>1)throw problem();
  }
 }
 if(candidates.size!==1)throw problem();
 const id=[...candidates][0],profile=object((await request('/v2/customers/'+encodeURIComponent(id))).customer);
 if(profile.id!==id||id===excludedCustomer||normalizedEmail(profile.email_address)!==ownerEmail||normalizedPhone(profile.phone_number)!==ownerPhone)throw problem();
 const rawName=profile.company_name||[profile.given_name,profile.family_name].filter(value=>typeof value==='string').join(' '),displayName=typeof rawName==='string'?rawName.replace(/[\x00-\x1f\x7f-\x9f]/g,' ').replace(/\s+/g,' ').trim().slice(0,160):'';
 return Object.freeze({customerId:id,displayName:displayName||'Existing Samson owner profile'});
}
