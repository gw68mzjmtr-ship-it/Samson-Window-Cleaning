'use strict';

// Explicit fictional Square Sandbox check. Never loads production config or local secret files.
const {createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const sandboxOrigin='https://connect.squareupsandbox.com';
const traces=[];
let phase='safety-check',sandboxToken='';
const knownCodes=new Set(['UNAUTHORIZED','ACCESS_TOKEN_EXPIRED','ACCESS_TOKEN_REVOKED','FORBIDDEN','INSUFFICIENT_SCOPES','APPLICATION_DISABLED','CLIENT_DISABLED','INVALID_REQUEST_ERROR','BAD_REQUEST','MISSING_REQUIRED_PARAMETER','INVALID_VALUE','INVALID_DATE','INVALID_CARD','INVALID_CARD_DATA','INVALID_EMAIL_ADDRESS','INVALID_PHONE_NUMBER','INVALID_LOCATION','LOCATION_MISMATCH','CARD_PROCESSING_NOT_ENABLED','CUSTOMER_NOT_FOUND','CUSTOMER_MISSING_EMAIL','SOURCE_EXPIRED','SOURCE_USED','CARD_TOKEN_EXPIRED','CARD_TOKEN_USED','CARD_DECLINED','GENERIC_DECLINE','VERIFY_CVV_FAILURE','VERIFY_AVS_FAILURE','CARD_DECLINED_VERIFICATION_REQUIRED','PAYMENT_AMOUNT_MISMATCH','IDEMPOTENCY_KEY_REUSED','NOT_FOUND','CONFLICT','RATE_LIMITED','INTERNAL_SERVER_ERROR','SERVICE_UNAVAILABLE','SANDBOX_NOT_SUPPORTED']);
const safeId=value=>typeof value==='string'&&/^[A-Za-z0-9_:\-]{1,192}$/.test(value)&&(!sandboxToken||!value.includes(sandboxToken))?value:undefined;
const safeDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:undefined;
const enumValue=(value,allowed)=>allowed.includes(value)?value:undefined;
const amount=value=>Number.isSafeInteger(value)&&value>=0?value:undefined;
function safeObject(value){
 if(!value||typeof value!=='object')return undefined;
 const phase=value.subscription_plan_variation_data?.phases?.[0];
 return Object.fromEntries(Object.entries({
  id:safeId(value.id),status:enumValue(value.status,['ACTIVE','INACTIVE','PENDING','COMPLETED','FAILED','CANCELED','PAUSED','DEACTIVATED']),
  type:enumValue(value.type,['SUBSCRIPTION_PLAN','SUBSCRIPTION_PLAN_VARIATION']),
  locationId:safeId(value.location_id),merchantId:safeId(value.merchant_id),customerId:safeId(value.customer_id),cardId:safeId(value.card_id),variationId:safeId(value.plan_variation_id),
  referenceId:typeof value.reference_id==='string'&&/^ENROLL-[a-f0-9]{32}$/.test(value.reference_id)?value.reference_id:undefined,
  sourceType:enumValue(value.source_type,['CARD','WALLET','CASH','EXTERNAL']),cardStatus:enumValue(value.card_details?.status,['CAPTURED','AUTHORIZED','VOIDED','FAILED']),entryMethod:enumValue(value.card_details?.entry_method,['KEYED','ON_FILE','SWIPED','EMV','CONTACTLESS']),
  amountCents:amount(value.amount_money?.amount??value.price_override_money?.amount),currency:enumValue(value.amount_money?.currency??value.price_override_money?.currency??value.currency,['USD','CAD','GBP','AUD','JPY','EUR']),
  enabled:typeof value.enabled==='boolean'?value.enabled:undefined,startDate:safeDate(value.start_date),
  timezone:enumValue(value.timezone,['America/New_York','UTC']),invoiceCount:Array.isArray(value.invoice_ids)?value.invoice_ids.length:undefined,
  billingAnchor:amount(value.monthly_billing_anchor_date??value.subscription_plan_variation_data?.monthly_billing_anchor_date),
  canProrate:typeof value.subscription_plan_variation_data?.can_prorate==='boolean'?value.subscription_plan_variation_data.can_prorate:undefined,
  phaseCount:Array.isArray(value.subscription_plan_variation_data?.phases)?value.subscription_plan_variation_data.phases.length:undefined,
  cadence:enumValue(phase?.cadence,['MONTHLY']),pricing:enumValue(phase?.pricing?.type,['STATIC','RELATIVE']),phaseAmountCents:amount(phase?.pricing?.price?.amount),
 }).filter(([,entry])=>entry!==undefined));
}
async function sandboxFetch(url,options={}){
 const target=new URL(String(url));
 if(target.origin!==sandboxOrigin||target.username||target.password||target.search||target.hash||sandboxToken&&target.href.includes(sandboxToken)||!/^\/v2\/(?:locations|customers|payments|cards|catalog\/object|subscriptions)(?:\/[A-Za-z0-9_%:\-]+)?$/.test(target.pathname))throw Error('Only the fixed Square Sandbox API is permitted');
 const trace={path:target.pathname,method:options.method||'GET'};traces.push(trace);
 try{
  const response=await fetch(target.href,{...options,redirect:'error'});trace.status=response.status;
  try{
   const body=await response.clone().json();
   if(Array.isArray(body.errors))trace.errorCodes=body.errors.map(error=>knownCodes.has(error?.code)?error.code:'UNRECOGNIZED_ERROR_CODE');
   for(const key of ['location','customer','payment','card','catalog_object','object','subscription'])if(body[key])trace[key]=safeObject(body[key]);
   if(Array.isArray(body.subscriptions))trace.subscriptions=body.subscriptions.map(safeObject);
   if(body.cursor)trace.hasMoreResults=true;
  }catch{trace.responseFormat='not-json'}
  return response;
 }catch{trace.transport='unconfirmed';throw Error('The Square Sandbox request was not confirmed')}
}
function loadSandboxProvider(){
 const ts=require('typescript'),filename=path.resolve(__dirname,'../app/checkout/enrollment-square.ts'),m=new Module(filename,module);
 m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));
 m.require=name=>{
  if(name==='./square')return {liveSquareConfig:()=>{throw Error('Production configuration is unavailable to this sandbox script')}};
  if(name==='node:crypto')return require('node:crypto');
  throw Error('Unexpected dependency in the isolated sandbox provider');
 };
 const compiled=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 m._compile(compiled,filename);return m.exports;
}
function nextFirstOfMonth(now=Date.now()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).formatToParts(now),year=Number(parts.find(p=>p.type==='year').value),month=Number(parts.find(p=>p.type==='month').value);
 return (month===12?year+1:year)+'-'+String(month===12?1:month+1).padStart(2,'0')+'-01';
}
(async()=>{
 if(process.argv.length!==3||process.argv[2]!=='--sandbox-only')throw Error('Run only with the explicit --sandbox-only argument');
 phase='sandbox-configuration';
 const config=JSON.parse(process.env.SAMSON_SQUARE_SANDBOX_JSON||'{}');
 if(config.environment!=='sandbox'||typeof config.applicationId!=='string'||!/^sandbox-sq0idb-[A-Za-z0-9_-]+$/.test(config.applicationId)||typeof config.accessToken!=='string'||!config.accessToken||config.accessToken.length>4096)throw Error('A complete sandbox-only environment setting is required');
 sandboxToken=config.accessToken;
 if(!safeId(config.locationId))throw Error('A valid sandbox-only location is required');
 phase='sandbox-location';
 const response=await sandboxFetch(sandboxOrigin+'/v2/locations/'+encodeURIComponent(config.locationId),{headers:{Authorization:'Bearer '+sandboxToken,'Square-Version':'2026-11-18','Content-Type':'application/json'},cache:'no-store',signal:AbortSignal.timeout(20000)}),location=(await response.json()).location;
 if(!response.ok||location?.id!==config.locationId||!safeId(location.merchant_id)||location.status!=='ACTIVE'||location.country!=='US'||location.currency!=='USD'||!location.capabilities?.includes('CREDIT_CARD_PROCESSING'))throw Error('Sandbox location could not be verified');
 const {EnrollmentSquare}=loadSandboxProvider(),provider=new EnrollmentSquare({applicationId:config.applicationId,accessToken:sandboxToken,locationId:config.locationId,merchantId:location.merchant_id,sandbox:true},sandboxFetch);
 const enrollmentId=createHash('sha256').update('samson-approved-square-sandbox-verification-v1').digest('hex').slice(0,48),startDate=nextFirstOfMonth();
 const customer={name:'Samson Enrollment Sandbox Test',email:'samson-enrollment-test@example.invalid',phone:'704-555-0100',businessName:'SAMSON ENROLLMENT SANDBOX TEST',street:'SANDBOX TEST ONLY — NOT A SERVICE ADDRESS',city:'Charlotte',state:'NC',zip:'28202'};
 await provider.confirmLocation();
 phase='fictitious-customer';const customerId=await provider.createCustomer(enrollmentId,customer);
 phase='sandbox-initial-payment';const payment=await provider.createInitialPayment(enrollmentId,'cnon:card-nonce-ok',customerId,100);
 phase='sandbox-saved-card';const cardId=await provider.createCard(enrollmentId,payment.id,customerId,customer.name,100);
 phase='sandbox-catalog-plan';const planId=await provider.createPlan(enrollmentId);
 phase='sandbox-monthly-variation';const variationId=await provider.createMonthlyVariation(100,planId);
 const expected={customerId,cardId,variationId,startDate,monthlyCents:100};
 phase='sandbox-native-subscription';const created=await provider.createSubscription(enrollmentId,expected);
 phase='sandbox-subscription-read';const verified=await provider.verifySubscription(created.id,expected);
 phase='sandbox-subscription-search';const recovered=await provider.recoverSubscription(expected);
 if(recovered.id!==verified.id||verified.status!=='PENDING')throw Error('The native sandbox enrollment could not be matched');
 process.stdout.write(JSON.stringify({environment:'sandbox',result:'verified',testVersion:'v1',enrollmentId,customerId:safeId(customerId),payment:{id:safeId(payment.id),status:'COMPLETED',amountCents:100,currency:'USD'},cardId:safeId(cardId),planId:safeId(planId),variationId:safeId(variationId),subscription:{id:safeId(verified.id),status:verified.status,startDate,monthlyCents:100,currency:'USD'},searchMatched:true,notice:'Fictitious Square Sandbox records only. No live charge, real customer, appointment, date hold, or Zoho record.'})+'\n');
})().catch(()=>{process.stderr.write(JSON.stringify({environment:'sandbox',result:'not-verified',phase,message:'The sandbox verification did not complete. No production API is permitted by this script.',trace:traces})+'\n');process.exitCode=1});
