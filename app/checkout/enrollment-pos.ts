/**
 * Inactive POS handoff preparation. This module never creates a payment, card,
 * customer, order, or subscription. The service must own one-use signed state,
 * the immutable attempt, and a unique binding for the verified payment ID.
 *
 * Official protocol: https://developer.squareup.com/docs/pos-api/web-technical-reference
 * Order lookup: https://developer.squareup.com/docs/pos-api/payments-integration
 * POS has no Sandbox support. Only injected/mock REST verification is testable
 * without a separately authorized real-device payment.
 */
export type EnrollmentPosAttempt=Readonly<{id:string;enrollmentId:string;reference:string;customerId:string;amountCents:number;createdAt:string}>;
export type EnrollmentPosConfig=Readonly<{accessToken:string;applicationId:string;locationId:string;merchantId:string;callbackUrl:string;sandbox?:boolean;orderSourceName?:string}>;
type PublicConfig=Omit<EnrollmentPosConfig,'accessToken'>;
export type EnrollmentPosProof=Readonly<{attemptId:string;enrollmentId:string;reference:string;orderId:string;paymentId:string;customerId:string;locationId:string;merchantId:string;applicationId:string;amountCents:number;currency:'USD';entryMethod:'SWIPED'|'EMV'|'CONTACTLESS';paidAt:string;verifiedAt:string;receiptUrl?:string}>;
type Wire=Record<string,any>;

const problem=()=>Error('The Square in-person payment could not be confirmed. Keep this attempt for review before trying another payment.');
const idPattern=/^[A-Za-z0-9_:\-]{1,192}$/;
const posMethods=new Set(['SWIPED','EMV','CONTACTLESS']);
const requiredScopes=['MERCHANT_PROFILE_READ','ORDERS_READ','PAYMENTS_READ'];
const record=(value:unknown):Wire=>{if(!value||typeof value!=='object'||Array.isArray(value))throw problem();return value as Wire};
const id=(value:unknown)=>{if(typeof value!=='string'||!idPattern.test(value))throw problem();return value};
const localId=(value:unknown)=>{if(typeof value!=='string'||!/^[a-f0-9]{48}$/.test(value))throw problem();return value};
const opaqueState=(value:unknown)=>{if(typeof value!=='string'||!/^[A-Za-z0-9._~\-]{16,2048}$/.test(value))throw problem();return value};
const reference=(value:unknown)=>{if(typeof value!=='string'||!/^[A-Za-z0-9_:\-]{1,100}$/.test(value))throw problem();return value};
function clock(now:number){if(!Number.isSafeInteger(now)||now<0)throw problem();return now}
/** Compare provider timestamps without truncating sub-millisecond precision. */
function instant(value:unknown){
 if(typeof value!=='string')throw problem();
 const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(value);
 if(!match)throw problem();
 const seconds=Date.parse(match[1]+'.000Z');
 if(!Number.isFinite(seconds)||seconds<0||new Date(seconds).toISOString().slice(0,19)!==match[1])throw problem();
 return BigInt(seconds)*BigInt(1000000)+BigInt((match[2]||'').padEnd(9,'0'));
}
function providerTime(value:unknown,attempt:EnrollmentPosAttempt,now:number){
 const time=instant(value);
 if(time<instant(attempt.createdAt)||time>BigInt(clock(now)+300000)*BigInt(1000000))throw problem();
 return value as string;
}
function configured(config:PublicConfig){
 id(config.applicationId);id(config.locationId);id(config.merchantId);
 if(config.sandbox!==undefined&&typeof config.sandbox!=='boolean')throw problem();
 if(config.orderSourceName!==undefined&&(typeof config.orderSourceName!=='string'||!config.orderSourceName.trim()||config.orderSourceName!==config.orderSourceName.trim()||config.orderSourceName.length>255||/[\x00-\x1f\x7f]/.test(config.orderSourceName)))throw problem();
 if(typeof config.callbackUrl!=='string'||config.callbackUrl.length>2048)throw problem();
 try{
  const url=new URL(config.callbackUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.href!==config.callbackUrl)throw problem();
 }catch{throw problem()}
 return config;
}
const money=(value:unknown,amount:number)=>{const v=record(value);if(v.amount!==amount||v.currency!=='USD')throw problem()};
const zeroMoney=(value:unknown)=>{if(value!==undefined)money(value,0)};
const emptyList=(value:unknown)=>{if(value!==undefined&&(!Array.isArray(value)||value.length))throw problem()};
function receipt(value:unknown,config:PublicConfig){
 if(value===undefined)return undefined;
 if(typeof value!=='string'||value.length>255)throw problem();
 try{
  const url=new URL(value),hosts=config.sandbox?['squareupsandbox.com']:['squareup.com'];
  if(url.protocol!=='https:'||!hosts.includes(url.hostname)||url.username||url.password||url.port||url.hash||url.href!==value||!url.pathname.startsWith('/receipt/'))throw problem();
 }catch{throw problem()}
 return value;
}

/** Copy only immutable server-owned attempt fields before any asynchronous work. */
export function normalizeEnrollmentPosAttempt(input:EnrollmentPosAttempt,now=Date.now()):EnrollmentPosAttempt{
 const v=record(input),createdAt=v.createdAt;
 if(!Number.isSafeInteger(v.amountCents)||v.amountCents<1||v.amountCents>2500000||instant(createdAt)>BigInt(clock(now)+300000)*BigInt(1000000))throw problem();
 return Object.freeze({id:localId(v.id),enrollmentId:localId(v.enrollmentId),reference:reference(v.reference),customerId:id(v.customerId),amountCents:v.amountCents,createdAt});
}

/**
 * iOS POS uses currency_code on this legacy wire; REST Money uses currency.
 * Calling this function does not launch an app. Its returned URL must only be
 * offered after the service has durably saved and authorized the attempt.
 */
export function buildEnrollmentPosLaunch(input:EnrollmentPosAttempt,state:string,config:PublicConfig,now=Date.now()){
 const attempt=normalizeEnrollmentPosAttempt(input,now);configured(config);opaqueState(state);
 if(config.sandbox)throw problem();
 const data={amount_money:{amount:attempt.amountCents,currency_code:'USD'},callback_url:config.callbackUrl,client_id:config.applicationId,version:'1.3',location_id:config.locationId,customer_id:attempt.customerId,state,notes:attempt.reference,options:{supported_tender_types:['CREDIT_CARD'],clear_default_fees:true,auto_return:true,skip_receipt:true}};
 return 'square-commerce-v1://payment/create?data='+encodeURIComponent(JSON.stringify(data));
}

/**
 * This parses a decoded iOS `data` value, not a browser URL. The HTTP handler
 * must reject duplicate data query parameters and authenticate/consume state.
 * Callback amounts, client transaction IDs, and success status are not proof.
 */
export function parseEnrollmentPosCallback(input:unknown,expectedState:string):Readonly<{orderId:string;state:string}>{
 opaqueState(expectedState);
 let value=input;
 if(typeof input==='string'){
  if(input.length>8192)throw problem();
  try{value=JSON.parse(input)}catch{throw problem()}
 }
 const v=record(value);
 if(v.status!=='ok'||v.state!==expectedState||v.error_code!==undefined||v.transaction_id===v.client_transaction_id)throw problem();
 return Object.freeze({orderId:id(v.transaction_id),state:opaqueState(v.state)});
}

/** Only pass authoritative RetrieveOrder/GetPayment responses into this validator. */
export function verifyEnrollmentPosRecords(input:EnrollmentPosAttempt,orderId:string,orderValue:unknown,paymentValue:unknown,config:PublicConfig,now=Date.now()):EnrollmentPosProof{
 const attempt=normalizeEnrollmentPosAttempt(input,now),order=record(orderValue),payment=record(paymentValue);configured(config);id(orderId);
 if(order.id!==orderId||order.location_id!==config.locationId||order.customer_id!==attempt.customerId||order.state!=='COMPLETED'||!Array.isArray(order.tenders)||order.tenders.length!==1)throw problem();
 money(order.total_money,attempt.amountCents);zeroMoney(order.total_tip_money);zeroMoney(order.total_tax_money);zeroMoney(order.total_discount_money);zeroMoney(order.total_service_charge_money);emptyList(order.refunds);emptyList(order.returns);
 providerTime(order.created_at,attempt,now);
 if(order.closed_at!==undefined)providerTime(order.closed_at,attempt,now);
 if(order.reference_id!==undefined&&order.reference_id!==attempt.reference)throw problem();
 // Order.source.name is a mutable display label, never a substitute for app ID.
 if(config.orderSourceName!==undefined&&order.source?.name!==config.orderSourceName)throw problem();
 const tender=record(order.tenders[0]),paymentId=id(tender.payment_id===undefined?tender.id:tender.payment_id);
 if(tender.location_id!==config.locationId||tender.transaction_id!==orderId||tender.type!=='CARD'||tender.card_details?.status!=='CAPTURED')throw problem();
 money(tender.amount_money,attempt.amountCents);zeroMoney(tender.tip_money);providerTime(tender.created_at,attempt,now);
 if(tender.note!==undefined&&tender.note!==attempt.reference)throw problem();
 if(payment.id!==paymentId||payment.order_id!==orderId||payment.customer_id!==attempt.customerId||payment.location_id!==config.locationId||payment.status!=='COMPLETED'||payment.source_type!=='CARD'||payment.card_details?.status!=='CAPTURED'||!posMethods.has(payment.card_details.entry_method))throw problem();
 if(tender.card_details.entry_method!==undefined&&tender.card_details.entry_method!==payment.card_details.entry_method)throw problem();
 money(payment.amount_money,attempt.amountCents);money(payment.total_money,attempt.amountCents);zeroMoney(payment.tip_money);zeroMoney(payment.refunded_money);zeroMoney(payment.app_fee_money);emptyList(payment.refund_ids);
 if(payment.approved_money!==undefined)money(payment.approved_money,attempt.amountCents);
 if(payment.is_offline_payment!==undefined&&payment.is_offline_payment!==false)throw problem();
 if(payment.offline_payment_details!==undefined||payment.buyer_currency_exchange!==undefined||payment.card_details.applied_card_surcharge_details!==undefined)throw problem();
 if(payment.card_details.wallet_type!==undefined&&(payment.card_details.wallet_type!=='APPLE_PAY'||payment.card_details.entry_method!=='CONTACTLESS'))throw problem();
 if(payment.reference_id!==undefined&&payment.reference_id!==attempt.reference)throw problem();
 // Current docs do not guarantee these two modern fields for the POS handoff.
 // Fail closed until an authorized real-device response establishes the binding;
 // never fall back to matching customer, amount, display source, or time alone.
 if(payment.note!==attempt.reference||payment.application_details?.square_product!=='SQUARE_POS'||payment.application_details.application_id!==config.applicationId)throw problem();
 const paidAt=providerTime(payment.created_at,attempt,now),receiptUrl=receipt(payment.receipt_url,config);
 return Object.freeze({attemptId:attempt.id,enrollmentId:attempt.enrollmentId,reference:attempt.reference,orderId,paymentId,customerId:attempt.customerId,locationId:config.locationId,merchantId:config.merchantId,applicationId:config.applicationId,amountCents:attempt.amountCents,currency:'USD',entryMethod:payment.card_details.entry_method,paidAt,verifiedAt:new Date(clock(now)).toISOString(),...(receiptUrl?{receiptUrl}:{})});
}

/** Read-only adapter. The sole POST is OAuth token introspection, with no body. */
export class EnrollmentPos{
 readonly config:EnrollmentPosConfig;
 constructor(config:EnrollmentPosConfig,private transport:typeof fetch=fetch,private now:()=>number=Date.now){
  configured(config);
  if(typeof config.accessToken!=='string'||!/^[\x21-\x7e]{1,10000}$/.test(config.accessToken))throw problem();
  this.config=Object.freeze({...config});
 }
 private async request(path:string):Promise<Wire>{
  if(path!=='/oauth2/token/status'&&!/^\/v2\/(?:locations|orders|payments)\/[A-Za-z0-9_%:\-]+$/.test(path))throw problem();
  try{
   const response=await this.transport((this.config.sandbox?'https://connect.squareupsandbox.com':'https://connect.squareup.com')+path,{method:path==='/oauth2/token/status'?'POST':'GET',headers:{Authorization:'Bearer '+this.config.accessToken,'Square-Version':'2026-11-18','Content-Type':'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)}),value=record(await response.json());
   if(!response.ok||(value.errors!==undefined&&(!Array.isArray(value.errors)||value.errors.length)))throw problem();
   return value;
  }catch{throw problem()}
 }
 async confirmCapabilities(){
  const status=await this.request('/oauth2/token/status');
  if(status.merchant_id!==this.config.merchantId||status.client_id!==this.config.applicationId||!Array.isArray(status.scopes)||requiredScopes.some(scope=>!status.scopes.includes(scope)))throw problem();
  if(status.expires_at!==undefined&&status.expires_at!==''&&(typeof status.expires_at!=='string'||!Number.isFinite(Date.parse(status.expires_at))||Date.parse(status.expires_at)<=clock(this.now())))throw problem();
  const location=record((await this.request('/v2/locations/'+encodeURIComponent(this.config.locationId))).location);
  if(location.id!==this.config.locationId||location.merchant_id!==this.config.merchantId||location.status!=='ACTIVE'||location.currency!=='USD'||location.country!=='US'||!Array.isArray(location.capabilities)||!location.capabilities.includes('CREDIT_CARD_PROCESSING'))throw problem();
 }
 async verifyOrder(input:EnrollmentPosAttempt,orderId:string):Promise<EnrollmentPosProof>{
  const attempt=normalizeEnrollmentPosAttempt(input,this.now());id(orderId);
  await this.confirmCapabilities();
  const order=record((await this.request('/v2/orders/'+encodeURIComponent(orderId))).order);
  if(order.id!==orderId||!Array.isArray(order.tenders)||order.tenders.length!==1)throw problem();
  const tender=record(order.tenders[0]),paymentId=id(tender.payment_id===undefined?tender.id:tender.payment_id),payment=(await this.request('/v2/payments/'+encodeURIComponent(paymentId))).payment;
  return verifyEnrollmentPosRecords(attempt,orderId,order,payment,this.config,this.now());
 }
}
