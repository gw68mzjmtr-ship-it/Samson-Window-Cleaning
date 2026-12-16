'use client';
import {useState,type FormEvent} from 'react';
import {useCheckoutApproval} from './useCheckoutApproval';
import {approvedPlanTaxCents,approvedPlanTaxRateLabel} from './approved-plan-tax';
import {approvedPlanVersion} from './approved-plan-version';
import {buildCurrentApprovedPlanTerms} from './approved-plan-terms';
import '../storefront/enroll/enrollment.css';

type Signup={id:string;customer:{businessName:string;name:string;email?:string;street?:string;city?:string;state?:string;zip?:string};estimate:{planName:string;services:string[];monthlyCents:number;firstEstimateCents:number}};
export type AgreementEmailStatus='queued'|'sending'|'sent'|'review_required'|'none';
export function agreementEmailStatusText(status:string|undefined){return status==='sent'?'Agreement email sent.':status==='queued'?'Agreement email queued for delivery.':status==='sending'?'Agreement email is sending.':status==='review_required'?'Agreement email needs review. You can use the private link below to follow up.':'Agreement email delivery is not yet confirmed. Refresh this review to check its status.'}
function emailStatus(value:unknown):AgreementEmailStatus{return typeof value==='string'&&['queued','sending','sent','review_required','none'].includes(value)?value as AgreementEmailStatus:'none'}
type Fields={planName:string;serviceSummary:string;initialService:string;monthlyService:string;nextBillingDate:string};
const dollars=(cents:number)=>(cents/100).toFixed(2),money=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
function nextMonth(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).formatToParts(new Date()),year=Number(parts.find(part=>part.type==='year')!.value),month=Number(parts.find(part=>part.type==='month')!.value);return String(month===12?year+1:year)+'-'+String(month===12?1:month+1).padStart(2,'0')+'-01'}
function cents(value:string){if(!/^(?:0|[1-9]\d{0,4})(?:\.\d{1,2})?$/.test(value.trim()))throw Error('Enter service amounts with up to two decimal places.');const [whole,decimal='']=value.trim().split('.');return Number(whole)*100+Number(decimal.padEnd(2,'0'))}
function initialScope(signup:Signup){const address=[signup.customer.street,signup.customer.city,signup.customer.state,signup.customer.zip].filter(Boolean).join(', ');return (address?'Service location: '+signup.customer.businessName+', '+address+'; ':'')+signup.estimate.services.join('; ')}

type Props={signup:Signup;access?:string;onApproved?:(value:{link:string;emailStatus?:AgreementEmailStatus})=>void;mode?:'email'|'onsite';onsiteRoute?:'pos'|'online-card'};
export default function OwnerPlanReview(props:Props){return <OwnerPlanReviewForm key={props.signup.id} {...props}/>}
function OwnerPlanReviewForm({signup,access='',onApproved,mode='email',onsiteRoute='online-card'}:Props){
 const onsite=mode==='onsite';
 const [fields,setFields]=useState<Fields>({planName:signup.estimate.planName,serviceSummary:initialScope(signup),initialService:dollars(signup.estimate.firstEstimateCents),monthlyService:dollars(signup.estimate.monthlyCents),nextBillingDate:nextMonth()}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[link,setLink]=useState(''),[copied,setCopied]=useState(false),[delivery,setDelivery]=useState<AgreementEmailStatus>('none');
 const [confirmed,setConfirmed]=useCheckoutApproval(JSON.stringify({version:approvedPlanVersion,signupId:signup.id,fields,mode,onsiteRoute}));
 function change<K extends keyof Fields>(key:K,value:Fields[K]){setFields(current=>({...current,[key]:value}));setLink('');setCopied(false);setDelivery('none')}
 let initialTax:number|null=null,monthlyTax:number|null=null,initialTotal:number|null=null,monthlyTotal:number|null=null;
 try{initialTax=approvedPlanTaxCents(cents(fields.initialService));initialTotal=cents(fields.initialService)+initialTax}catch{}
 try{monthlyTax=approvedPlanTaxCents(cents(fields.monthlyService));monthlyTotal=cents(fields.monthlyService)+monthlyTax}catch{}
 let termsText='';
 try{if(initialTotal!==null&&initialTotal>0&&monthlyTotal!==null&&monthlyTotal>0&&/^\d{4}-(?:0[1-9]|1[0-2])-01$/.test(fields.nextBillingDate))termsText=buildCurrentApprovedPlanTerms({planName:fields.planName.trim(),serviceSummary:fields.serviceSummary.trim().replace(/\s+/g,' '),initialServiceCents:cents(fields.initialService),initialTaxCents:initialTax!,monthlyServiceCents:cents(fields.monthlyService),monthlyTaxCents:monthlyTax!,nextBillingDate:fields.nextBillingDate})}catch{}
 async function approve(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||!confirmed)return;setBusy(true);setError('');setCopied(false);
  try{
   if(!/^\d{4}-(?:0[1-9]|1[0-2])-01$/.test(fields.nextBillingDate))throw Error('Choose the first day of a future month for recurring billing.');
   const initialServiceCents=cents(fields.initialService),monthlyServiceCents=cents(fields.monthlyService);
   const body={confirmed:true,version:approvedPlanVersion,signupId:signup.id,planName:fields.planName.trim(),serviceSummary:fields.serviceSummary.trim().replace(/\s+/g,' '),initialServiceCents,initialTaxCents:approvedPlanTaxCents(initialServiceCents),monthlyServiceCents,monthlyTaxCents:approvedPlanTaxCents(monthlyServiceCents),nextBillingDate:fields.nextBillingDate};
   const response=await fetch(onsite?'/api/checkout/onsite':'/api/checkout/review',{method:'POST',headers:{'Content-Type':'application/json','X-Samson-Review-Access':access},body:JSON.stringify(onsite?{...body,action:'approve',initialRoute:onsiteRoute}:body)}),value=await response.json();
   if(!response.ok||typeof value.link!=='string')throw Error(value.error||'The approved plan could not be saved. Check the request before creating another link.');
   const approvedLink=new URL(value.link,window.location.origin);if(approvedLink.protocol!=='https:'&&approvedLink.hostname!=='localhost')throw Error('Your customer link needs review.');
   const status=emailStatus(value.emailStatus);setLink(approvedLink.href);setDelivery(status);onApproved?.(onsite?{link:approvedLink.href}:{link:approvedLink.href,emailStatus:status});
  }catch(failure){setError(failure instanceof Error?failure.message:'Your approval could not be saved.')}finally{setBusy(false)}
 }
 async function copy(){try{await navigator.clipboard.writeText(link);setCopied(true)}catch{setError(onsite?'Open the private Subscription link below to continue on this device.':'Copy the private link shown below and send it to the customer.')}}
 return <section className="sfOwnerReview" aria-labelledby={'owner-approval-'+signup.id}>
  <h3 id={'owner-approval-'+signup.id}>{onsite?'Confirm this customer’s Subscription':'Confirm this customer’s plan'}</h3><p>Review {signup.customer.businessName}’s storefront and requested services. Confirm the initial service amount and recurring service price. Sales tax of {approvedPlanTaxRateLabel} is calculated automatically before creating {onsite?'the customer’s Subscription for review and signature on this device.':'the customer’s agreement and payment link.'}</p>
  <form onSubmit={event=>void approve(event)}>
   <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <label>Approved plan name<input required maxLength={160} value={fields.planName} onChange={event=>change('planName',event.target.value)}/></label>
    <label>Agreed services, location, exclusions and what the first payment covers<textarea required maxLength={2000} value={fields.serviceSummary} onChange={event=>change('serviceSummary',event.target.value)}/></label>
    <div className="sfOwnerFields">
     <label>Initial service amount ($)<input required type="text" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={fields.initialService} onChange={event=>change('initialService',event.target.value)}/></label>
     <label>Initial sales tax ({approvedPlanTaxRateLabel})<input readOnly type="text" value={initialTax===null?'':dollars(initialTax)} aria-label={'Initial sales tax ('+approvedPlanTaxRateLabel+')'}/></label>
     <label>Monthly service amount ($)<input required type="text" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={fields.monthlyService} onChange={event=>change('monthlyService',event.target.value)}/></label>
     <label>Monthly sales tax ({approvedPlanTaxRateLabel})<input readOnly type="text" value={monthlyTax===null?'':dollars(monthlyTax)} aria-label={'Monthly sales tax ('+approvedPlanTaxRateLabel+')'}/></label>
     <label>First automatic monthly billing date<input required type="date" min={nextMonth()} value={fields.nextBillingDate} onChange={event=>change('nextBillingDate',event.target.value)}/></label>
    </div>
    <p>The first payment is due when the customer pays. Automatic monthly billing starts on the future first-of-month date you choose. Set the initial service amount to the agreed charge before tax, including any one-time work or agreed partial period. Sales tax recalculates when either service amount changes.</p>
    <div className="sfOwnerTotals"><p>Initial charge including tax <strong>{initialTotal===null?'Enter confirmed amounts':money(initialTotal)}</strong></p><p>Monthly charge including tax <strong>{monthlyTotal===null?'Enter confirmed amounts':money(monthlyTotal)}</strong></p></div>
    {termsText&&<section aria-labelledby={'owner-terms-'+signup.id}><h4 id={'owner-terms-'+signup.id}>Subscription the customer will sign</h4><p>Confirm the location, cleaning frequency, included glass, exclusions and selected interiors above. This is the current wording for this new approval.</p><pre className="sfEnrollAgreement" tabIndex={0}>{termsText}</pre></section>}
    <label className="sfEnrollCheck"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/><span>I have reviewed the storefront and confirmed this scope, initial charge, tax, recurring charge, and billing date. {onsite?<>I approve these exact Subscription terms for the customer to review and sign on this device before authorizing card storage or making a payment.</>:<>I authorize emailing the personalized agreement and secure Square payment link to <strong>{signup.customer.email||'the customer email on this request'}</strong>. The customer must sign and authorize these exact terms before payment.</>}</span></label>
    <button className="sfOwnerPrimary" type="submit" disabled={!confirmed||busy||initialTotal===null||monthlyTotal===null}>{onsite?(busy?'Approving the Subscription…':'Approve Subscription and continue'):(busy?'Approving and preparing the agreement email…':'Approve and email agreement')}</button>
   </fieldset>
  </form>
  {error&&<p role="alert">{error}</p>}
  {link&&<div className="sfOwnerLink" role="status"><strong>The approved {onsite?'Subscription':'plan'} is ready for {signup.customer.name}.</strong>{onsite?<p>Continue on this device so the customer can review and sign the Subscription, authorize automatic monthly billing, and complete the first payment through Square.</p>:<><p>{agreementEmailStatusText(delivery)}</p><p>The customer’s personalized link lets them sign the agreement, pay through Square and set up automatic monthly billing.</p></>}<a href={link} target={onsite?undefined:'_blank'} rel={onsite?undefined:'noreferrer'}>{onsite?'Continue to the customer’s Subscription':link}</a><button className="sfEnrollSecondary" type="button" onClick={()=>void copy()}>{copied?'Link copied':'Copy private customer link'}</button><p>{onsite?'Keep this Subscription link private.':'Keep this link for follow-up. Your owner review link stays private.'}</p></div>}
 </section>;
}
