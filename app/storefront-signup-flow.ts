import {calculateCommercialQuote} from './commercial-pricing';
import type {StorefrontSelection} from './storefront-model';
import {storefrontSignupConsentVersion} from './storefront-signup-consent';

export type StorefrontSignupCustomer={businessName:string;name:string;email:string;phone:string;street:string;city:string;state:string;zip:string};
export type StorefrontSignupPhoto={name:string;mime:'image/jpeg';base64:string};
export type StorefrontSignupDraft={customer:StorefrontSignupCustomer;selection:StorefrontSelection;contactConsent:boolean;website:string;photos:StorefrontSignupPhoto[]};
type Attempt={draftBody:string;body:string;key:string};

export function storefrontExteriorSelection(selection:StorefrontSelection):StorefrontSelection{
 calculateCommercialQuote(selection.planIndex,selection.scheduleIndex,[0,0,0,0,0],'once',false);
 return {kind:'storefront',planIndex:selection.planIndex,scheduleIndex:selection.scheduleIndex,quantities:[0,0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false};
}

function freezeDraft(input:StorefrontSignupDraft){
 if(input.contactConsent!==true||input.website)throw Error('Allow Samson to contact you about your selected services.');
 const customer={} as StorefrontSignupCustomer;
 for(const key of ['businessName','name','email','phone','street','city','state','zip'] as const){
  const value=input.customer[key];if(typeof value!=='string'||!value.trim()||value.length>(key==='businessName'?160:200))throw Error('Complete your contact and service address.');customer[key]=value;
 }
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())||customer.phone.replace(/\D/g,'').length<10||!/^\d{5}(?:-\d{4})?$/.test(customer.zip.trim()))throw Error('Check your email, phone and ZIP code.');
 if(!Array.isArray(input.photos)||input.photos.length>3||input.photos.some(photo=>!photo||typeof photo.name!=='string'||!photo.name||photo.name.length>160||photo.mime!=='image/jpeg'||typeof photo.base64!=='string'||!photo.base64||photo.base64.length>1398104))throw Error('Review your storefront photos.');
 return JSON.stringify({customer,selection:storefrontExteriorSelection(input.selection),contactConsent:true,consentVersion:storefrontSignupConsentVersion,website:'',photos:input.photos.map(({name,mime,base64})=>({name,mime,base64}))});
}

function chosenBody(draftBody:string,selection:StorefrontSelection){
 const draft=JSON.parse(draftBody) as StorefrontSignupDraft;
 if(selection.kind!=='storefront'||selection.billingMode!=='storefront-monthly'||selection.subscriptionConsent!==false||selection.planIndex!==draft.selection.planIndex||selection.scheduleIndex!==draft.selection.scheduleIndex||typeof selection.ladder!=='boolean'||!Array.isArray(selection.quantities))throw Error('Your plan changed. Close this window and review your selected plan.');
 calculateCommercialQuote(selection.planIndex,selection.scheduleIndex,selection.quantities,selection.cadence,selection.ladder);
 const selected:StorefrontSelection=selection.quantities.some(Boolean)?{...selection,quantities:[...selection.quantities]}:storefrontExteriorSelection(selection);
 return JSON.stringify({...draft,selection:selected});
}

/** Keeps the final choice and request identity stable across uncertain responses. */
export class StorefrontSignupFlow{
 private draftBody:string|null=null;
 private attempt:Attempt|null=null;
 private pending:Promise<string>|null=null;
 private savedId:string|null=null;
 constructor(private newKey:()=>string=()=>crypto.randomUUID()){}
 open(input:StorefrontSignupDraft):StorefrontSelection{
  if(this.pending||this.savedId)throw Error('This signup is already being submitted.');
  const body=freezeDraft(input);
  if(this.attempt?.draftBody!==body)this.attempt=null;
  this.draftBody=body;
  return JSON.parse(this.attempt?.body||body).selection;
 }
 close(){if(this.pending)return false;this.draftBody=null;return true}
 submit(selection:StorefrontSelection,send:(requestBody:string)=>Promise<string>):Promise<string>{
  if(this.savedId)return Promise.resolve(this.savedId);
  if(this.pending)return this.pending;
  if(!this.draftBody)return Promise.reject(Error('Review your details before finishing signup.'));
  let body:string;
  try{body=chosenBody(this.draftBody,selection)}catch(error){return Promise.reject(error)}
  if(this.attempt&&this.attempt.body!==body)return Promise.reject(Error('The previous signup result is unconfirmed. Retry the same selected services, or close this window to review your details.'));
  if(!this.attempt)this.attempt={draftBody:this.draftBody,body,key:this.newKey()};
  const requestBody=JSON.stringify({...JSON.parse(this.attempt.body),requestKey:this.attempt.key});
  this.pending=Promise.resolve().then(()=>send(requestBody)).then(id=>{
   if(typeof id!=='string'||!/^[a-f0-9]{48}$/.test(id))throw Error('Your signup could not be confirmed. Please try again or contact Samson.');
   this.savedId=id;return id;
  }).finally(()=>{this.pending=null});
  return this.pending;
 }
}
