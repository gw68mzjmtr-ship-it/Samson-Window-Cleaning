import {createHash} from 'node:crypto';
import {liveSquareConfig} from './square';

export type EnrollmentSquareConfig={accessToken:string;locationId:string;merchantId:string;applicationId?:string;sandbox?:boolean};
export type EnrollmentSquareCustomer={name:string;email:string;phone:string;businessName?:string;street?:string;city?:string;state?:string;zip?:string};
export type EnrollmentSquarePayment={id:string;order_id?:string;status:string;source_type:string;location_id:string;customer_id:string;reference_id:string;amount_money:{amount:number;currency:string};created_at:string;refunded_money?:{amount?:number;currency?:string};total_money?:{amount:number;currency:string};card_details:{status:string;entry_method:string;card:{fingerprint:string;card_type?:string}};application_details?:{application_id?:string;square_product?:string};receipt_url?:string};
export type EnrollmentSubscriptionDetails={customerId:string;cardId:string;variationId:string;startDate:string;monthlyCents:number};
export type EnrollmentSquareSubscription={id:string;location_id:string;customer_id:string;card_id:string;plan_variation_id:string;start_date:string;timezone:string;status:string;price_override_money?:{amount:number;currency:string};tax_percentage?:string;monthly_billing_anchor_date?:number;invoice_ids?:string[];canceled_date?:string};
type Wire=Record<string,any>;

const problem=()=>Error('The Square enrollment operation could not be confirmed. Keep the saved request for review before trying again.');
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export const enrollmentSquareKey=(kind:string,value:string)=>digest('samson-enrollment-square-v1:'+kind+':'+value).slice(0,40);
export function enrollmentSquareReference(id:string){requireEnrollment(id);return 'ENROLL-'+digest('samson-enrollment-reference-v1:'+id).slice(0,32)}
export const enrollmentPaymentReference=enrollmentSquareReference;
function requireEnrollment(id:string){if(typeof id!=='string'||!/^[a-f0-9]{48}$/.test(id))throw problem()}
function requireMoney(amount:number){if(!Number.isSafeInteger(amount)||amount<1||amount>100000000)throw problem()}
function requireId(id:string){if(typeof id!=='string'||!/^[A-Za-z0-9_:\-]{1,192}$/.test(id))throw problem();return id}
const pathId=(id:string)=>encodeURIComponent(requireId(id));
const text=(value:unknown,max=200)=>{if(typeof value!=='string'||!value.trim()||value.length>max||/[\r\n\x00-\x1f]/.test(value))throw problem();return value.trim()};
const cents=(value:unknown,expected:number)=>!!value&&typeof value==='object'&&(value as Wire).amount===expected&&(value as Wire).currency==='USD';
const sameEmail=(a:unknown,b:string)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
function regularCardToken(value:string){if(typeof value!=='string'||value.length>2000||!/^cnon:[A-Za-z0-9_:/+=.\-]+$/.test(value))throw problem();return value}
function easternDate(now:number){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now),v=(type:string)=>p.find(part=>part.type===type)?.value;return v('year')+'-'+v('month')+'-'+v('day')}
function requireEnrollmentStart(startDate:string){
 if(typeof startDate!=='string'||!/^\d{4}-\d{2}-01$/.test(startDate)||!Number.isFinite(Date.parse(startDate+'T00:00:00Z'))||new Date(startDate+'T00:00:00Z').toISOString().slice(0,10)!==startDate)throw problem();
 return startDate;
}
export function requireFutureEnrollmentStart(startDate:string,now=Date.now()){
 requireEnrollmentStart(startDate);if(startDate<=easternDate(now))throw problem();
 return startDate;
}

/** New enrollments use native Square subscriptions, never the legacy renewal worker. */
export class EnrollmentSquare{
 private signupCustomers=new Map<string,{customerId:string;email:string;phone:string}>();
 constructor(readonly config:EnrollmentSquareConfig=liveSquareConfig(),private transport:typeof fetch=fetch,private now:()=>number=Date.now){}
 async confirmCapabilities(){
  try{
   if(!this.config.applicationId||!this.config.accessToken||!this.config.locationId||!this.config.merchantId)throw problem();
   const response=await this.transport((this.config.sandbox?'https://connect.squareupsandbox.com':'https://connect.squareup.com')+'/oauth2/token/status',{method:'POST',headers:{Authorization:'Bearer '+this.config.accessToken,'Square-Version':'2026-11-18','Content-Type':'application/json'},cache:'no-store',signal:AbortSignal.timeout(15000)}),status=await response.json();
   const scopes=['CUSTOMERS_READ','CUSTOMERS_WRITE','INVOICES_WRITE','ITEMS_READ','ITEMS_WRITE','MERCHANT_PROFILE_READ','ORDERS_WRITE','PAYMENTS_READ','PAYMENTS_WRITE','SUBSCRIPTIONS_READ','SUBSCRIPTIONS_WRITE'];
   if(!response.ok||!status||typeof status!=='object'||Array.isArray(status)||status.merchant_id!==this.config.merchantId||status.client_id!==this.config.applicationId||!Array.isArray(status.scopes)||scopes.some(scope=>!status.scopes.includes(scope))||(status.errors&&(!Array.isArray(status.errors)||status.errors.length)))throw problem();
   if(status.expires_at!==undefined&&status.expires_at!==''&&(typeof status.expires_at!=='string'||!Number.isFinite(Date.parse(status.expires_at))||Date.parse(status.expires_at)<=this.now()))throw problem();
   await this.confirmLocation();
  }catch{throw problem()}
 }
 private async request(endpoint:string,body?:object):Promise<Wire>{
  const boundedCardsQuery=/^cards\?customer_id=[A-Za-z0-9_%\-]{1,576}&reference_id=ENROLL-[a-f0-9]{32}&include_disabled=true$/.test(endpoint);
  if(!this.config.accessToken||!this.config.locationId||!this.config.merchantId||!(body?['customers','cards','payments','catalog/object','subscriptions','subscriptions/search'].includes(endpoint):boundedCardsQuery||/^(?:locations|customers|cards|payments|subscriptions|catalog\/object)\/[A-Za-z0-9_%:\-]+$/.test(endpoint)))throw problem();
  try{
   const response=await this.transport((this.config.sandbox?'https://connect.squareupsandbox.com':'https://connect.squareup.com')+'/v2/'+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+this.config.accessToken,'Square-Version':'2026-11-18','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(25000)}),value=await response.json();
   if(!response.ok||!value||typeof value!=='object'||Array.isArray(value)||(value.errors&&(!Array.isArray(value.errors)||value.errors.length)))throw problem();
   return value;
  }catch{throw problem()}
 }
 async confirmLocation(){
  const location=(await this.request('locations/'+pathId(this.config.locationId))).location;
  if(location?.id!==this.config.locationId||location.merchant_id!==this.config.merchantId||location.status!=='ACTIVE'||location.currency!=='USD'||location.country!=='US'||!Array.isArray(location.capabilities)||!location.capabilities.includes('CREDIT_CARD_PROCESSING'))throw problem();
 }
 async customer(customerId:string){const customer=(await this.request('customers/'+pathId(customerId))).customer;if(customer?.id!==customerId)throw problem();return customer as Wire}
 /** Called only after the service verifies the durable signup/customer mapping. */
 async authorizeSignupCustomer(id:string,customerId:string,expected:EnrollmentSquareCustomer){
  requireEnrollment(id);requireId(customerId);const digits=text(expected.phone,40).replace(/\D/g,''),phone=digits.length===10?'+1'+digits:digits.length===11&&digits.startsWith('1')?'+'+digits:'';
  if(!phone)throw problem();
  this.signupCustomers.set(id,{customerId,email:text(expected.email,254).toLowerCase(),phone});
  try{await this.ownedCustomer(id,customerId)}catch(error){this.signupCustomers.delete(id);throw error}
 }
 private async ownedCustomer(id:string,customerId:string){
  const customer=await this.customer(customerId),binding=this.signupCustomers.get(id),digits=typeof customer.phone_number==='string'?customer.phone_number.replace(/\D/g,''):'',phone=digits.length===10?'+1'+digits:digits.length===11&&digits.startsWith('1')?'+'+digits:'';
  const mapped=!!binding&&binding.customerId===customerId&&sameEmail(customer.email_address,binding.email)&&phone===binding.phone;
  if((binding?!mapped:customer.reference_id!==enrollmentSquareReference(id))||typeof customer.email_address!=='string'||!/^\S+@\S+\.\S+$/.test(customer.email_address))throw problem();return customer;
 }
 async card(cardId:string){const card=(await this.request('cards/'+pathId(cardId))).card;if(card?.id!==cardId)throw problem();return card as Wire}
 async payment(paymentId:string){const payment=(await this.request('payments/'+pathId(paymentId))).payment;if(payment?.id!==paymentId)throw problem();return payment as EnrollmentSquarePayment}
 async subscription(subscriptionId:string){const subscription=(await this.request('subscriptions/'+pathId(subscriptionId))).subscription;if(subscription?.id!==subscriptionId)throw problem();return subscription as EnrollmentSquareSubscription}
 async createCustomer(id:string,customer:EnrollmentSquareCustomer){
  requireEnrollment(id);const name=text(customer.name),email=text(customer.email,254),phone=text(customer.phone,40).replace(/\D/g,''),normalizedPhone=phone.length===10?'+1'+phone:phone.length===11&&phone.startsWith('1')?'+'+phone:'';
  if(!/^\S+@\S+\.\S+$/.test(email)||!normalizedPhone)throw problem();
  const [given,...family]=name.split(/\s+/),company=customer.businessName?text(customer.businessName):undefined;
  const hasAddress=[customer.street,customer.city,customer.state,customer.zip].some(Boolean),address=hasAddress?{address_line_1:text(customer.street),locality:text(customer.city),administrative_district_level_1:text(customer.state),postal_code:text(customer.zip,20),country:'US'}:undefined;
  await this.confirmLocation();
  const value=(await this.request('customers',{idempotency_key:enrollmentSquareKey('customer',id),given_name:given,family_name:family.join(' ')||undefined,company_name:company,email_address:email,phone_number:normalizedPhone,address,reference_id:enrollmentSquareReference(id)})).customer;
  if(!value?.id||value.reference_id!==enrollmentSquareReference(id)||!sameEmail(value.email_address,email))throw problem();
  return requireId(value.id);
 }
 async verifyPayment(id:string,paymentId:string,customerId:string,amount:number){
  requireEnrollment(id);requireMoney(amount);requireId(customerId);const payment=await this.payment(paymentId);
  if(payment.status!=='COMPLETED'||payment.source_type!=='CARD'||payment.location_id!==this.config.locationId||payment.customer_id!==customerId||payment.reference_id!==enrollmentSquareReference(id)||!cents(payment.amount_money,amount)||(payment.total_money&&!cents(payment.total_money,amount))||(payment.refunded_money?.amount??0)!==0||payment.card_details?.status!=='CAPTURED'||payment.card_details.entry_method!=='KEYED'||typeof payment.card_details.card?.fingerprint!=='string'||!payment.card_details.card.fingerprint||!Number.isFinite(Date.parse(payment.created_at)))throw problem();
  if(payment.receipt_url){try{const url=new URL(payment.receipt_url);if(url.protocol!=='https:'||!['squareup.com',...(this.config.sandbox?['squareupsandbox.com']:[])].includes(url.hostname)||url.username||url.password)throw problem()}catch{throw problem()}}
  return payment;
 }
 async createInitialPayment(id:string,sourceId:string,customerId:string,amount:number){
  requireEnrollment(id);requireMoney(amount);if(typeof sourceId!=='string'||!sourceId||sourceId.length>2000||/[\s\x00-\x1f]/.test(sourceId)||sourceId.startsWith('ccof:'))throw problem();
  await this.confirmLocation();const customer=await this.ownedCustomer(id,customerId);
  const payment=(await this.request('payments',{idempotency_key:enrollmentSquareKey('initial-payment',id),source_id:sourceId,customer_id:customerId,amount_money:{amount,currency:'USD'},location_id:this.config.locationId,reference_id:enrollmentSquareReference(id),autocomplete:true,buyer_email_address:customer.email_address,customer_details:{customer_initiated:true,seller_keyed_in:false},note:'Samson approved initial storefront service. Recurring billing starts separately on the agreed future date.'})).payment;
  if(!payment?.id)throw problem();
  return this.verifyPayment(id,requireId(payment.id),customerId,amount);
 }
 async createCard(id:string,paymentId:string,customerId:string,name:string,initialTotal:number){
  requireEnrollment(id);text(name);await this.confirmLocation();await this.ownedCustomer(id,customerId);const payment=await this.verifyPayment(id,paymentId,customerId,initialTotal),created=Date.parse(payment.created_at);
  if(created>this.now()+300000||created<this.now()-86400000)throw problem();
  const card=(await this.request('cards',{idempotency_key:enrollmentSquareKey('card',id),source_id:payment.id,card:{customer_id:customerId,cardholder_name:name.trim(),reference_id:enrollmentSquareReference(id)}})).card;
  if(!card?.id)throw problem();const verified=await this.card(requireId(card.id));
  if(!verified.id.startsWith('ccof:')||verified.customer_id!==customerId||verified.reference_id!==enrollmentSquareReference(id)||verified.enabled!==true||verified.fingerprint!==payment.card_details.card.fingerprint)throw problem();
  return verified.id as string;
 }
 /** A fresh ordinary-card STORE token is independent of the initial payment. */
 async createRecurringCard(id:string,sourceId:string,customerId:string,name:string){
  requireEnrollment(id);requireId(customerId);regularCardToken(sourceId);text(name);await this.confirmLocation();await this.ownedCustomer(id,customerId);
  const card=(await this.request('cards',{idempotency_key:enrollmentSquareKey('stored-recurring-card',id),source_id:sourceId,card:{customer_id:customerId,cardholder_name:name.trim(),reference_id:enrollmentSquareReference(id)}})).card;
  if(!card?.id)throw problem();return (await this.verifyRecurringCard(id,customerId,requireId(card.id))).id as string;
 }
 async verifyRecurringCard(id:string,customerId:string,cardId:string){
  requireEnrollment(id);requireId(customerId);requireId(cardId);if(!cardId.startsWith('ccof:'))throw problem();
  await this.confirmLocation();await this.ownedCustomer(id,customerId);const card=await this.card(cardId);
  if(card.customer_id!==customerId||card.reference_id!==enrollmentSquareReference(id)||card.enabled!==true||(card.merchant_id!==undefined&&card.merchant_id!==this.config.merchantId))throw problem();
  return card;
 }
 /** Ambiguous storage is reconciled with reads; it never reissues CreateCard. */
 async recoverRecurringCard(id:string,customerId:string){
  requireEnrollment(id);requireId(customerId);await this.confirmLocation();await this.ownedCustomer(id,customerId);
  const reference=enrollmentSquareReference(id),result=await this.request('cards?customer_id='+encodeURIComponent(customerId)+'&reference_id='+reference+'&include_disabled=true');
  if((result.cursor!=null&&result.cursor!=='')||!Array.isArray(result.cards)||result.cards.length!==1)throw problem();
  const card=result.cards[0];
  if(!card||card.customer_id!==customerId||card.reference_id!==reference||card.enabled!==true||(card.merchant_id!==undefined&&card.merchant_id!==this.config.merchantId))throw problem();
  return (await this.verifyRecurringCard(id,customerId,requireId(card.id))).id as string;
 }
 /** Verifies this application's initial API payment, without inferring wallet brand. */
 async verifyWalletPayment(id:string,paymentId:string,customerId:string,amount:number){
  requireEnrollment(id);requireMoney(amount);requireId(customerId);if(!this.config.applicationId)throw problem();
  await this.confirmLocation();await this.ownedCustomer(id,customerId);const payment=await this.payment(paymentId);
  if(payment.status!=='COMPLETED'||payment.source_type!=='CARD'||payment.location_id!==this.config.locationId||payment.customer_id!==customerId||payment.reference_id!==enrollmentSquareReference(id)||payment.application_details?.application_id!==this.config.applicationId||!cents(payment.amount_money,amount)||!cents(payment.total_money,amount)||(payment.refunded_money!==undefined&&!cents(payment.refunded_money,0))||payment.card_details?.status!=='CAPTURED'||payment.card_details.entry_method!=='KEYED'||!Number.isFinite(Date.parse(payment.created_at)))throw problem();
  if(payment.receipt_url){try{const url=new URL(payment.receipt_url);if(url.protocol!=='https:'||!['squareup.com',...(this.config.sandbox?['squareupsandbox.com']:[])].includes(url.hostname)||url.username||url.password)throw problem()}catch{throw problem()}}
  return payment;
 }
 async createWalletInitialPayment(id:string,sourceId:string,customerId:string,amount:number,verificationToken?:string){
  requireEnrollment(id);requireMoney(amount);requireId(customerId);regularCardToken(sourceId);if(!this.config.applicationId)throw problem();
  if(verificationToken!==undefined&&(typeof verificationToken!=='string'||!verificationToken||verificationToken.length>16384||/[^A-Za-z0-9_:/+=.\-]/.test(verificationToken)))throw problem();
  await this.confirmLocation();const customer=await this.ownedCustomer(id,customerId);
  const payment=(await this.request('payments',{idempotency_key:enrollmentSquareKey('initial-payment',id),source_id:sourceId,customer_id:customerId,amount_money:{amount,currency:'USD'},location_id:this.config.locationId,reference_id:enrollmentSquareReference(id),autocomplete:true,buyer_email_address:customer.email_address,customer_details:{customer_initiated:true,seller_keyed_in:false},note:'Samson approved initial storefront service. Recurring billing starts separately on the agreed future date.',...(verificationToken!==undefined?{verification_token:verificationToken}:{})})).payment;
  if(!payment?.id)throw problem();return this.verifyWalletPayment(id,requireId(payment.id),customerId,amount);
 }
 async createPlan(id:string){
  requireEnrollment(id);await this.confirmLocation();
  const object=(await this.request('catalog/object',{idempotency_key:enrollmentSquareKey('catalog-plan','monthly-exterior-v1:'+this.config.locationId),object:{id:'#samson-enrollment-monthly-exterior',type:'SUBSCRIPTION_PLAN',present_at_all_locations:true,subscription_plan_data:{name:'Samson Monthly Exterior Window Cleaning',all_items:true}}})).catalog_object;
  if(object?.type!=='SUBSCRIPTION_PLAN'||object.subscription_plan_data?.name!=='Samson Monthly Exterior Window Cleaning'||object.subscription_plan_data.all_items!==true)throw problem();return requireId(object.id);
 }
 private verifyVariation(object:Wire,monthlyCents:number,planId?:string){
  const data=object?.subscription_plan_variation_data,phase=data?.phases?.[0];
  if(object?.type!=='SUBSCRIPTION_PLAN_VARIATION'||(planId&&data?.subscription_plan_id!==planId)||data?.monthly_billing_anchor_date!==1||data.can_prorate!==false||!Array.isArray(data.phases)||data.phases.length!==1||phase?.ordinal!==0||phase.cadence!=='MONTHLY'||phase.periods!=null||phase.pricing?.type!=='STATIC'||!cents(phase.pricing.price,monthlyCents)||object.is_deleted===true||object.present_at_all_locations===false&&!object.present_at_location_ids?.includes(this.config.locationId))throw problem();
  return requireId(object.id);
 }
 async createMonthlyVariation(monthlyCents:number,planId:string){
  requireMoney(monthlyCents);requireId(planId);await this.confirmLocation();
  const object=(await this.request('catalog/object',{idempotency_key:enrollmentSquareKey('monthly-variation',planId+':'+monthlyCents+':USD:first-v1'),object:{id:'#samson-enrollment-monthly-'+monthlyCents,type:'SUBSCRIPTION_PLAN_VARIATION',present_at_all_locations:true,subscription_plan_variation_data:{name:'Monthly exterior — $'+(monthlyCents/100).toFixed(2),subscription_plan_id:planId,monthly_billing_anchor_date:1,can_prorate:false,phases:[{ordinal:0,cadence:'MONTHLY',pricing:{type:'STATIC',price:{amount:monthlyCents,currency:'USD'}}}]}}})).catalog_object;
  return this.verifyVariation(object,monthlyCents,planId);
 }
 private checkSubscription(subscription:EnrollmentSquareSubscription,expected:EnrollmentSubscriptionDetails){
  requireEnrollmentStart(expected.startDate);requireMoney(expected.monthlyCents);requireId(expected.customerId);requireId(expected.cardId);requireId(expected.variationId);
  const future=expected.startDate>easternDate(this.now());
  if(!subscription?.id||subscription.location_id!==this.config.locationId||subscription.customer_id!==expected.customerId||subscription.card_id!==expected.cardId||subscription.plan_variation_id!==expected.variationId||subscription.start_date!==expected.startDate||subscription.timezone!=='America/New_York'||subscription.status!==(future?'PENDING':'ACTIVE')||!cents(subscription.price_override_money,expected.monthlyCents)||(subscription.tax_percentage!=null&&Number(subscription.tax_percentage)!==0)||(subscription.monthly_billing_anchor_date!=null&&subscription.monthly_billing_anchor_date!==1)||(subscription.invoice_ids!=null&&!Array.isArray(subscription.invoice_ids))||(future&&(subscription.invoice_ids?.length??0)!==0)||!!subscription.canceled_date)throw problem();
  requireId(subscription.id);return subscription;
 }
 async verifySubscription(subscriptionId:string,expected:EnrollmentSubscriptionDetails){
  return this.checkSubscription(await this.subscription(subscriptionId),expected);
 }
 async recoverSubscription(expected:EnrollmentSubscriptionDetails){
  requireEnrollmentStart(expected.startDate);requireMoney(expected.monthlyCents);requireId(expected.customerId);requireId(expected.cardId);requireId(expected.variationId);
  const result=await this.request('subscriptions/search',{query:{filter:{customer_ids:[expected.customerId],location_ids:[this.config.locationId]}},limit:100});
  if((result.cursor!=null&&result.cursor!=='')||!Array.isArray(result.subscriptions)||result.subscriptions.length>100)throw problem();
  const matches=result.subscriptions.filter((candidate:EnrollmentSquareSubscription)=>{try{this.checkSubscription(candidate,expected);return true}catch{return false}});
  if(matches.length!==1)throw problem();
  return this.verifySubscription(matches[0].id,expected);
 }
 async createSubscription(id:string,details:EnrollmentSubscriptionDetails){
  requireEnrollment(id);requireFutureEnrollmentStart(details.startDate,this.now());requireMoney(details.monthlyCents);requireId(details.customerId);requireId(details.cardId);requireId(details.variationId);
  await this.confirmLocation();await this.ownedCustomer(id,details.customerId);const card=await this.card(details.cardId);
  if(!details.cardId.startsWith('ccof:')||card.customer_id!==details.customerId||card.reference_id!==enrollmentSquareReference(id)||card.enabled!==true)throw problem();
  const variation=(await this.request('catalog/object/'+pathId(details.variationId))).object;this.verifyVariation(variation,details.monthlyCents);
  // A gross STATIC amount includes the locally recorded service/tax split. Do not add tax_percentage.
  requireFutureEnrollmentStart(details.startDate,this.now());
  const subscription=(await this.request('subscriptions',{idempotency_key:enrollmentSquareKey('subscription',id),location_id:this.config.locationId,plan_variation_id:details.variationId,customer_id:details.customerId,card_id:details.cardId,start_date:details.startDate,timezone:'America/New_York',price_override_money:{amount:details.monthlyCents,currency:'USD'}})).subscription;
  this.checkSubscription(subscription,details);return this.verifySubscription(subscription.id,details);
 }
}
export const liveEnrollmentSquare=()=>new EnrollmentSquare(liveSquareConfig());
