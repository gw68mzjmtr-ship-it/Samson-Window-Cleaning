import {calculateCommercialQuote,interiorPanes} from './commercial-pricing';
import type {StorefrontSelection} from './storefront-model';
import {storefrontSignupConsentVersion} from './storefront-signup-consent';
import {validateIntakePhone} from './intake-phone';

export type StorefrontSignupCustomer={businessName:string;name:string;email:string;phone:string;street:string;city:string;state:string;zip:string};
export type StorefrontSignupPhoto={name:string;mime:'image/jpeg';base64:string};
export type StorefrontSignupDraft={customer:StorefrontSignupCustomer;selection:StorefrontSelection;contactConsent:boolean;website:string;photos:StorefrontSignupPhoto[]};
type Attempt={body:string;key:string};

export function storefrontExteriorSelection(selection:StorefrontSelection):StorefrontSelection{
 const quantities=interiorPanes.map(()=>0);calculateCommercialQuote(selection.planIndex,selection.scheduleIndex,quantities,'once',false);
 return {kind:'storefront',planIndex:selection.planIndex,scheduleIndex:selection.scheduleIndex,quantities,cadence:'once',ladder:false,...(selection.ladderChoice===undefined?{}:{ladderChoice:'' as const}),billingMode:'storefront-monthly',subscriptionConsent:false};
}

export function canonicalStorefrontSelection(selection:StorefrontSelection):StorefrontSelection{
 if(selection.kind!=='storefront'||selection.billingMode!=='storefront-monthly'||selection.subscriptionConsent!==false||typeof selection.ladder!=='boolean'||!Array.isArray(selection.quantities))throw Error('Review your selected services.');
 calculateCommercialQuote(selection.planIndex,selection.scheduleIndex,selection.quantities,selection.cadence,selection.ladder);
 if(selection.ladderChoice!==undefined&&(!['yes','no',''].includes(selection.ladderChoice)||selection.ladder!==(selection.ladderChoice==='yes')))throw Error('Review whether a step ladder is needed.');
 return selection.quantities.some(Boolean)?{kind:'storefront',planIndex:selection.planIndex,scheduleIndex:selection.scheduleIndex,quantities:[...selection.quantities],cadence:selection.cadence,ladder:selection.ladder,...(selection.ladderChoice===undefined?{}:{ladderChoice:selection.ladderChoice}),billingMode:'storefront-monthly',subscriptionConsent:false}:storefrontExteriorSelection(selection);
}

function freezeDraft(input:StorefrontSignupDraft){
 if(input.contactConsent!==true||input.website)throw Error('Allow Samson to contact you about your selected services.');
 const customer={} as StorefrontSignupCustomer;
 for(const key of ['businessName','name','email','phone','street','city','state','zip'] as const){
  const value=input.customer[key];if(typeof value!=='string'||!value.trim()||value.length>(key==='businessName'?160:200))throw Error('Complete your contact and service address.');customer[key]=value;
 }
 validateIntakePhone(customer.phone);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())||!/^\d{5}(?:-\d{4})?$/.test(customer.zip.trim()))throw Error('Check your email and ZIP code.');
 if(!Array.isArray(input.photos)||input.photos.length>3||input.photos.some(photo=>!photo||typeof photo.name!=='string'||!photo.name||photo.name.length>160||photo.mime!=='image/jpeg'||typeof photo.base64!=='string'||!photo.base64||photo.base64.length>1398104))throw Error('Review your storefront photos.');
 return JSON.stringify({customer,selection:canonicalStorefrontSelection(input.selection),contactConsent:true,consentVersion:storefrontSignupConsentVersion,website:'',photos:input.photos.map(({name,mime,base64})=>({name,mime,base64}))});
}

/** Keeps the final choice and request identity stable across uncertain responses. */
export class StorefrontSignupFlow{
 private attempt:Attempt|null=null;
 private pending:Promise<string>|null=null;
 private savedId:string|null=null;
 constructor(private newKey:()=>string=()=>crypto.randomUUID()){}
 get awaitingConfirmation(){return this.attempt!==null&&this.savedId===null}
 submitDraft(input:StorefrontSignupDraft,send:(requestBody:string)=>Promise<string>):Promise<string>{
  if(this.savedId)return Promise.resolve(this.savedId);
  let body:string;
  try{body=freezeDraft(input)}catch(error){return Promise.reject(error)}
  if(this.attempt&&this.attempt.body!==body)return Promise.reject(Error('The previous signup result is unconfirmed. Retry the same request or contact Samson before changing its details.'));
  if(this.pending)return this.pending;
  if(!this.attempt)this.attempt={body,key:this.newKey()};
  const requestBody=JSON.stringify({...JSON.parse(this.attempt.body),requestKey:this.attempt.key});
  this.pending=Promise.resolve().then(()=>send(requestBody)).then(id=>{
   if(typeof id!=='string'||!/^[a-f0-9]{48}$/.test(id))throw Error('Your signup could not be confirmed. Please try again or contact Samson.');
   this.savedId=id;return id;
  }).finally(()=>{this.pending=null});
  return this.pending;
 }
}
