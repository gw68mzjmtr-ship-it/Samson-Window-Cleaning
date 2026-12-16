import {createHash} from 'node:crypto';
import {liveSquareConfig} from './square';
import type {EnrollmentSquareConfig,EnrollmentSquareCustomer} from './enrollment-square';

type Wire=Record<string,any>;
export type SquareDirectoryContact={name:string;email:string;phone:string;businessName?:string;address?:{address_line_1:string;locality?:string;administrative_district_level_1?:string;postal_code?:string;country:'US'}};
export type SquareDirectoryReviewReason='invalid_contact'|'invalid_source'|'invalid_customer'|'search_mismatch'|'search_incomplete'|'identity_conflict'|'customer_missing'|'note_capacity'|'note_changed'|'binding_changed'|'binding_missing';
export class SquareCustomerDirectoryReviewError extends Error{
 constructor(readonly reason:SquareDirectoryReviewReason){super('The Square customer directory match needs owner review.');this.name='SquareCustomerDirectoryReviewError'}
}
const review=(reason:SquareDirectoryReviewReason):never=>{throw new SquareCustomerDirectoryReviewError(reason)};
const problem=()=>Error('The Square customer directory operation could not be confirmed. Keep the saved request for a safe retry or owner review.');
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
function clean(value:unknown,max:number){if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x1f\x7f]/.test(value))return review('invalid_contact');return value.trim().normalize('NFKC').replace(/\s+/g,' ')}
function phone(value:unknown){if(typeof value!=='string'||value.length>40||!/^[+\d().\s-]+$/.test(value))return '';const digits=value.replace(/\D/g,'');return digits.length===10?'+1'+digits:digits.length===11&&digits.startsWith('1')?'+'+digits:''}
function email(value:unknown){return typeof value==='string'?value.trim().toLowerCase():''}
function comparable(value:unknown){return typeof value==='string'?value.trim().normalize('NFKC').replace(/\s+/g,' ').toLowerCase():''}
function sourceId(value:string){if(typeof value!=='string'||!/^[a-f0-9]{48}$/.test(value))review('invalid_source');return value}
function customerId(value:unknown){if(typeof value!=='string'||!/^[A-Za-z0-9_:\-]{1,192}$/.test(value))return review('invalid_customer');return value}
function normalizedContact(value:EnrollmentSquareCustomer|SquareDirectoryContact):SquareDirectoryContact{
 if(!value||typeof value!=='object')return review('invalid_contact');
 const name=clean(value.name,300),normalizedEmail=email(clean(value.email,254)),normalizedPhone=phone(value.phone),businessName=value.businessName?clean(value.businessName,500):undefined;
 if(!/^\S+@\S+\.\S+$/.test(normalizedEmail)||!normalizedPhone)review('invalid_contact');
 let address:SquareDirectoryContact['address'];
 if('address'in value&&value.address){const a=value.address;address={address_line_1:clean(a.address_line_1,500),...(a.locality!==undefined?{locality:clean(a.locality,300)}:{}),...(a.administrative_district_level_1!==undefined?{administrative_district_level_1:clean(a.administrative_district_level_1,200)}:{}),...(a.postal_code!==undefined?{postal_code:clean(a.postal_code,12)}:{}),country:'US'};if(a.country!=='US')review('invalid_contact')}
 else if('street'in value||'city'in value||'state'in value||'zip'in value){const c=value as EnrollmentSquareCustomer;if([c.street,c.city,c.state,c.zip].some(Boolean))address={address_line_1:clean(c.street,500),...(c.city!==undefined?{locality:clean(c.city,300)}:{}),...(c.state!==undefined?{administrative_district_level_1:clean(c.state,200)}:{}),...(c.zip!==undefined?{postal_code:clean(c.zip,12)}:{}),country:'US'}}
 return {name,email:normalizedEmail,phone:normalizedPhone,...(businessName?{businessName}:{}),...(address?{address}:{})};
}
export const normalizeSquareDirectoryContact=normalizedContact;

/** Directory-only access: never creates cards, charges, invoices, or subscriptions. */
export class SquareCustomerDirectory{
 readonly accountKey:string;
 constructor(readonly config:EnrollmentSquareConfig=liveSquareConfig(),private transport:typeof fetch=fetch,private now:()=>number=Date.now){
  this.accountKey=digest('samson-square-directory-account-v1:'+JSON.stringify([config.sandbox===true?'sandbox':'production',config.merchantId,config.applicationId||'',config.locationId]));
 }
 static normalizeContact=normalizedContact;
 private base(){return this.config.sandbox?'https://connect.squareupsandbox.com':'https://connect.squareup.com'}
 private async request(endpoint:string,method:'GET'|'POST'|'PUT',body?:object):Promise<Wire>{
  const valid=method==='GET'?/^(?:locations|customers)\/[A-Za-z0-9_%:\-]+$/.test(endpoint):method==='POST'?['customers','customers/search'].includes(endpoint):/^customers\/[A-Za-z0-9_%:\-]+$/.test(endpoint);
  if(!valid||!this.config.accessToken||!this.config.merchantId||!this.config.locationId)throw problem();
  try{
   const response=await this.transport(this.base()+'/v2/'+endpoint,{method,headers:{Authorization:'Bearer '+this.config.accessToken,'Square-Version':'2026-11-18','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)}),value=await response.json();
   if(!response.ok||!value||typeof value!=='object'||Array.isArray(value)||(value.errors&&(!Array.isArray(value.errors)||value.errors.length)))throw problem();
   return value;
  }catch{throw problem()}
 }
 async confirmCapabilities(){
  try{
   if(!this.config.applicationId||!this.config.accessToken||!this.config.merchantId||!this.config.locationId)throw problem();
   // Sandbox personal access tokens are verified by their sandbox location/merchant.
   if(!this.config.sandbox){
    const response=await this.transport(this.base()+'/oauth2/token/status',{method:'POST',headers:{Authorization:'Bearer '+this.config.accessToken,'Square-Version':'2026-11-18','Content-Type':'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)}),value=await response.json();
    if(!response.ok||!value||typeof value!=='object'||Array.isArray(value)||value.client_id!==this.config.applicationId||value.merchant_id!==this.config.merchantId||!Array.isArray(value.scopes)||['CUSTOMERS_READ','CUSTOMERS_WRITE','MERCHANT_PROFILE_READ'].some(scope=>!value.scopes.includes(scope))||(value.errors&&(!Array.isArray(value.errors)||value.errors.length)))throw problem();
    if(value.expires_at!==undefined&&value.expires_at!==''&&(typeof value.expires_at!=='string'||!Number.isFinite(Date.parse(value.expires_at))||Date.parse(value.expires_at)<=this.now()))throw problem();
   }
   const location=(await this.request('locations/'+encodeURIComponent(customerId(this.config.locationId)),'GET')).location;
   if(location?.id!==this.config.locationId||location.merchant_id!==this.config.merchantId||location.status!=='ACTIVE'||location.currency!=='USD'||location.country!=='US')throw problem();
  }catch{throw problem()}
 }
 async retrieveCustomer(id:string){
  const validId=customerId(id),value=(await this.request('customers/'+encodeURIComponent(validId),'GET')).customer;
  if(!value||typeof value!=='object'||Array.isArray(value)||value.id!==validId)review('invalid_customer');return value as Wire;
 }
 private matches(value:Wire,contact:SquareDirectoryContact){
  if(email(value.email_address)!==contact.email||phone(value.phone_number)!==contact.phone)review('identity_conflict');
  const name=comparable([value.given_name,value.family_name].filter(part=>typeof part==='string'&&part.trim()).join(' ')),business=comparable(value.company_name);
  if((name&&name!==comparable(contact.name))||(business&&contact.businessName&&business!==comparable(contact.businessName)))review('identity_conflict');
  return value;
 }
 async verifyCustomer(id:string,contact:EnrollmentSquareCustomer|SquareDirectoryContact){return this.matches(await this.retrieveCustomer(id),normalizedContact(contact))}
 private async search(field:'email_address'|'phone_number',value:string){
  const found=new Map<string,Wire>(),seen=new Set<string>();let cursor:string|undefined;
  for(let page=0;page<10;page++){
   const response=await this.request('customers/search','POST',{query:{filter:{[field]:{exact:value}}},limit:100,...(cursor?{cursor}:{})});
   if(response.customers!==undefined&&!Array.isArray(response.customers))review('search_incomplete');
   for(const customer of response.customers||[]){if(!customer||typeof customer!=='object'||Array.isArray(customer))review('search_incomplete');const id=customerId(customer.id);if((field==='email_address'?email(customer.email_address):phone(customer.phone_number))!==value)review('search_mismatch');found.set(id,customer);if(found.size>2000)review('search_incomplete')}
   const nextCursor:unknown=response.cursor;if(nextCursor===undefined||nextCursor==='')return found;
   if(typeof nextCursor!=='string'||nextCursor.length>2048||seen.has(nextCursor))return review('search_incomplete');
   cursor=nextCursor;seen.add(nextCursor);
  }
  return review('search_incomplete');
 }
 private reference(source:string){return 'SIGNUP-'+digest('samson-square-directory-reference-v1:'+this.accountKey+':'+sourceId(source)).slice(0,32)}
 async resolveCustomer(source:string,contact:EnrollmentSquareCustomer|SquareDirectoryContact,options:{allowCreate?:boolean}={}){
  sourceId(source);const normalized=normalizedContact(contact);
  const emails=await this.search('email_address',normalized.email),phones=await this.search('phone_number',normalized.phone),ids=new Set([...emails.keys(),...phones.keys()]);
  if(ids.size>1)review('identity_conflict');
  if(ids.size===1){const id=[...ids][0];await this.verifyCustomer(id,normalized);return {customerId:id,created:false}}
  if(options.allowCreate===false)review('customer_missing');
  const [given,...family]=normalized.name.split(' '),reference=this.reference(source),body={idempotency_key:digest('samson-square-directory-create-v1:'+this.accountKey+':'+source).slice(0,40),given_name:given,...(family.length?{family_name:family.join(' ')}:{}),...(normalized.businessName?{company_name:normalized.businessName}:{}),email_address:normalized.email,phone_number:normalized.phone,...(normalized.address?{address:normalized.address}:{}),reference_id:reference};
  const value=(await this.request('customers','POST',body)).customer,id=customerId(value?.id);
  if(value.reference_id!==reference)review('invalid_customer');this.matches(value,normalized);
  const verified=await this.verifyCustomer(id,normalized);if(verified.reference_id!==reference)review('invalid_customer');
  return {customerId:id,created:true};
 }
 async appendSignupNote(id:string,source:string,contact:EnrollmentSquareCustomer|SquareDirectoryContact,summary:string){
  sourceId(source);if(typeof summary!=='string'||!summary.trim()||summary.length>6000||/[\x00-\x08\x0b-\x1f\x7f]/.test(summary))review('note_capacity');
  const profile=await this.verifyCustomer(id,contact),old=profile.note===undefined?'':profile.note;
  if(typeof old!=='string')review('note_changed');
  const marker='[Samson website signup '+this.reference(source)+']';if(old.includes(marker))return;
  const addition=marker+'\n'+summary.trim()+'\nAt submission only: Unsigned service request; no payment or automatic billing authorized.',note=old+(old?'\n\n':'')+addition;
  await this.writeNote(id,contact,profile,note);
 }
 // Replace only a complete, unedited Samson section for this one request.
 // A retry after a lost response observes the same text and issues no PUT.
 async updatePlanNote(id:string,source:string,contact:EnrollmentSquareCustomer,summary:string){
  const reference=this.reference(source);
  if(!summary.trim()||summary.length>4000||/[\x00-\x09\x0b-\x1f\x7f]/.test(summary))review('note_capacity');
  const profile=await this.verifyCustomer(id,contact),old=profile.note;
  if(typeof old!=='string'||!old.includes('[Samson website signup '+reference+']'))review('note_changed');
  const key=reference.slice(-16),start='[Samson plan '+key+' ',end='[/Samson plan '+key+']';
  const block=start+digest(summary).slice(0,24)+']\n'+summary+'\n'+end;
  const a=old.indexOf(start),b=old.indexOf(end);
  let note:string;
  if(a===-1&&b===-1)note=block+'\n\n'+old;
  else{
   if(a<0||b<a||old.lastIndexOf(start)!==a||old.lastIndexOf(end)!==b)review('note_changed');
   const previous=old.slice(a+start.length,b);
   const body=previous.slice(previous.indexOf(']\n')+2,-1);
   if(previous!==digest(body).slice(0,24)+']\n'+body+'\n')review('note_changed');
   note=old.slice(0,a)+block+old.slice(b+end.length);
  }
  if(note===old)return;
  await this.writeNote(id,contact,profile,note);
 }
 private async writeNote(id:string,contact:EnrollmentSquareCustomer|SquareDirectoryContact,profile:Wire,note:string){
  if(note.length>12000)review('note_capacity');
  if(!Number.isSafeInteger(profile.version)||profile.version<0)review('invalid_customer');
  const updated=(await this.request('customers/'+encodeURIComponent(customerId(id)),'PUT',{version:profile.version,note})).customer;
  if(updated?.id!==id||updated.note!==note||!Number.isSafeInteger(updated.version)||updated.version<=profile.version)review('note_changed');this.matches(updated,normalizedContact(contact));
  const verified=await this.verifyCustomer(id,contact);if(typeof verified.note!=='string'||!verified.note.startsWith(note)||!Number.isSafeInteger(verified.version)||verified.version<updated.version)review('note_changed');
 }
}
