import {createHash} from 'node:crypto';
import {approvedPlanTaxCents,approvedPlanTaxRateBasisPoints,approvedPlanTaxRateLabel} from './approved-plan-tax';
import {approvedPlanVersion,taxedApprovedPlanVersion,legacyApprovedPlanVersion} from './approved-plan-version';
import {buildCurrentApprovedPlanTerms} from './approved-plan-terms';

export {approvedPlanVersion,taxedApprovedPlanVersion,legacyApprovedPlanVersion} from './approved-plan-version';
export const approvedPlanOwnerEmail='zach@samsonwindowcleaning.com';
export const approvedPlanTimeZone='America/New_York';
export const maxApprovedPlanTotalCents=2500000;

export type ApprovedPlanInput={
 version:typeof approvedPlanVersion;
 signupId:string;
 planName:string;
 serviceSummary:string;
 initialServiceCents:number;
 initialTaxCents?:number;
 monthlyServiceCents:number;
 monthlyTaxCents?:number;
 nextBillingDate:string;
 taxRateBasisPoints?:typeof approvedPlanTaxRateBasisPoints;
};
export type ApprovedPlan=Readonly<Omit<ApprovedPlanInput,'version'|'initialTaxCents'|'monthlyTaxCents'>&{
 version:typeof approvedPlanVersion|typeof taxedApprovedPlanVersion|typeof legacyApprovedPlanVersion;
 initialTaxCents:number;
 monthlyTaxCents:number;
 currency:'USD';
 ownerEmail:typeof approvedPlanOwnerEmail;
 timeZone:typeof approvedPlanTimeZone;
 billingDay:1;
 initialTotalCents:number;
 monthlyTotalCents:number;
 agreementText:string;
 summary:string;
 hash:string;
}>;

function easternDate(now:number){
 if(!Number.isFinite(now)||!Number.isFinite(new Date(now).getTime()))throw Error('Use a valid current time.');
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:approvedPlanTimeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));
 return parts.find(part=>part.type==='year')!.value+'-'+parts.find(part=>part.type==='month')!.value+'-'+parts.find(part=>part.type==='day')!.value;
}

export function nextFirstOfMonth(now=Date.now()){
 const [year,month]=easternDate(now).split('-').map(Number);
 return (month===12?year+1:year)+'-'+String(month===12?1:month+1).padStart(2,'0')+'-01';
}

function buildApprovedPlan(value:unknown):ApprovedPlan{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Enter an approved storefront plan.');
 const input=value as Record<string,unknown>;
 if(input.version!==approvedPlanVersion&&input.version!==taxedApprovedPlanVersion&&input.version!==legacyApprovedPlanVersion)throw Error('Use a recognized approved plan version.');
 const version=input.version;
 const taxed=version===approvedPlanVersion||version===taxedApprovedPlanVersion;
 if(version===legacyApprovedPlanVersion&&Object.hasOwn(input,'taxRateBasisPoints'))throw Error('The historical approved plan cannot include a new tax rate.');
 if(typeof input.signupId!=='string'||!/^[a-f0-9]{48}$/.test(input.signupId))throw Error('Use a valid storefront signup reference.');
 const text={} as Record<'planName'|'serviceSummary',string>;
 for(const [key,maximum] of [['planName',160],['serviceSummary',2000]] as const){
  const entry=input[key];
  if(typeof entry!=='string'||!entry.trim()||entry.length>maximum||/[\u0000-\u001f\u007f-\u009f]/.test(entry))throw Error('Use a valid plan name and service summary without control characters.');
  text[key]=entry.trim();
 }
 const cents={} as Record<'initialServiceCents'|'initialTaxCents'|'monthlyServiceCents'|'monthlyTaxCents',number>;
 for(const key of ['initialServiceCents','initialTaxCents','monthlyServiceCents','monthlyTaxCents'] as const){
  let amount=input[key];
  if(taxed&&(key==='initialTaxCents'||key==='monthlyTaxCents')){
   const expected=approvedPlanTaxCents(cents[key==='initialTaxCents'?'initialServiceCents':'monthlyServiceCents']);
   if(Object.hasOwn(input,key)&&amount!==expected)throw Error('Tax must match the approved 7.25% rate.');
   amount=expected;
  }
  if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<0||amount>maxApprovedPlanTotalCents)throw Error('Use nonnegative whole-cent service and tax amounts.');
  cents[key]=amount;
 }
 const initialTotalCents=cents.initialServiceCents+cents.initialTaxCents,monthlyTotalCents=cents.monthlyServiceCents+cents.monthlyTaxCents;
 if(initialTotalCents<=0||monthlyTotalCents<=0||initialTotalCents>maxApprovedPlanTotalCents||monthlyTotalCents>maxApprovedPlanTotalCents)throw Error('Initial and recurring totals must be positive and at most $25,000.');
 const nextBillingDate=input.nextBillingDate;
 if(typeof nextBillingDate!=='string'||!/^\d{4}-(?:0[1-9]|1[0-2])-01$/.test(nextBillingDate)||!Number.isFinite(Date.parse(nextBillingDate+'T12:00:00Z')))throw Error('Use the first day of a valid billing month.');
 const fields={version,signupId:input.signupId,planName:text.planName,serviceSummary:text.serviceSummary,...cents,...(taxed?{taxRateBasisPoints:approvedPlanTaxRateBasisPoints} as const:{}),nextBillingDate,currency:'USD',ownerEmail:approvedPlanOwnerEmail,timeZone:approvedPlanTimeZone,billingDay:1,initialTotalCents,monthlyTotalCents} as const;
 const money=(amount:number)=>(amount/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
 const firstDate=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'}).format(new Date(nextBillingDate+'T12:00:00Z'));
 const agreementText=version===approvedPlanVersion?buildCurrentApprovedPlanTerms({planName:fields.planName,serviceSummary:fields.serviceSummary,...cents,nextBillingDate}):[
  'Samson Professional Window Cleaning',
  'Plan: '+fields.planName,
  'Agreed services: '+fields.serviceSummary,
  '',
  'Initial amount due now: '+money(initialTotalCents)+' ('+money(cents.initialServiceCents)+' service + '+money(cents.initialTaxCents)+' tax).',
  'Recurring monthly amount: '+money(monthlyTotalCents)+' ('+money(cents.monthlyServiceCents)+' service + '+money(cents.monthlyTaxCents)+' tax).',
  ...(taxed?['Sales tax is '+approvedPlanTaxRateLabel+' of the approved initial and recurring service amounts.']:[]),
  'The first recurring billing date is '+firstDate+'. Recurring billing takes place on the 1st of each month in America/New_York.',
  '',
  'I authorize Samson Professional Window Cleaning to process the initial amount due now and to securely store my card with Square for the recurring monthly amount shown above. This authorization applies only to the agreed services and amounts. Changes require my approval.',
  'I will receive a receipt for each charge.',
  '',
  'To cancel the next monthly service period, email '+approvedPlanOwnerEmail+' at least 7 calendar days before the next monthly billing date, which is the 1st of the month.',
  'I may withdraw automatic-payment authorization by emailing the same address. Withdrawal of payment authorization will stop future automatic charges; any remaining service obligation must be handled separately under the agreed terms.',
 ].join('\n');
 const summary=JSON.stringify({...fields,agreementText});
 const hash=createHash('sha256').update(summary).digest('hex');
 const plan=Object.freeze({...fields,agreementText,summary,hash});
 for(const key of ['currency','ownerEmail','timeZone','billingDay','taxRateBasisPoints','initialTotalCents','monthlyTotalCents','agreementText','summary','hash'] as const){
  if(Object.hasOwn(input,key)&&input[key]!==plan[key])throw Error('The approved plan summary or totals do not match.');
 }
 return plan;
}

export function normalizeApprovedPlan(value:unknown,now=Date.now()):ApprovedPlan{
 const plan=buildApprovedPlan(value);
 if(plan.version!==approvedPlanVersion)throw Error('Use the current approved plan version for a new approval.');
 if(plan.nextBillingDate<=easternDate(now))throw Error('The first recurring billing date must be in the future.');
 return plan;
}

// expectedHash must come from the owner's trusted saved approval record.
export function verifyApprovedPlan(value:unknown,expectedHash:string):ApprovedPlan{
 const plan=buildApprovedPlan(value),input=value as Record<string,unknown>;
 if(!/^[a-f0-9]{64}$/.test(expectedHash)||plan.hash!==expectedHash||Object.keys(plan).some(key=>input[key]!==plan[key as keyof ApprovedPlan]))throw Error('The saved plan does not match the approved agreement.');
 return plan;
}
