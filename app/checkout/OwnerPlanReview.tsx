'use client';
import {useState,type FormEvent} from 'react';
import {useCheckoutApproval} from './useCheckoutApproval';
import '../storefront/enroll/enrollment.css';

type Signup={id:string;customer:{businessName:string;name:string};estimate:{planName:string;services:string[];monthlyCents:number;firstEstimateCents:number}};
type Fields={planName:string;serviceSummary:string;initialService:string;initialTax:string;monthlyService:string;monthlyTax:string;nextBillingDate:string};
const dollars=(cents:number)=>(cents/100).toFixed(2),money=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
function nextMonth(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).formatToParts(new Date()),year=Number(parts.find(part=>part.type==='year')!.value),month=Number(parts.find(part=>part.type==='month')!.value);return String(month===12?year+1:year)+'-'+String(month===12?1:month+1).padStart(2,'0')+'-01'}
function cents(value:string){if(!/^(?:0|[1-9]\d{0,4})(?:\.\d{1,2})?$/.test(value.trim()))throw Error('Enter dollar amounts with up to two decimal places. Enter 0.00 when no tax is due.');const [whole,decimal='']=value.trim().split('.');return Number(whole)*100+Number(decimal.padEnd(2,'0'))}

export default function OwnerPlanReview({signup,access='',onApproved}:{signup:Signup;access?:string;onApproved?:(value:{link:string})=>void}){
 const [fields,setFields]=useState<Fields>({planName:signup.estimate.planName,serviceSummary:signup.estimate.services.join('; '),initialService:dollars(signup.estimate.firstEstimateCents),initialTax:'',monthlyService:dollars(signup.estimate.monthlyCents),monthlyTax:'',nextBillingDate:nextMonth()}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[link,setLink]=useState(''),[copied,setCopied]=useState(false);
 const [confirmed,setConfirmed]=useCheckoutApproval(JSON.stringify(fields));
 function change<K extends keyof Fields>(key:K,value:Fields[K]){setFields(current=>({...current,[key]:value}));setLink('');setCopied(false)}
 let initialTotal:number|null=null,monthlyTotal:number|null=null;try{initialTotal=cents(fields.initialService)+cents(fields.initialTax);monthlyTotal=cents(fields.monthlyService)+cents(fields.monthlyTax)}catch{}
 async function approve(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||!confirmed)return;setBusy(true);setError('');setCopied(false);
  try{
   if(!/^\d{4}-(?:0[1-9]|1[0-2])-01$/.test(fields.nextBillingDate))throw Error('Choose the first day of a future month for recurring billing.');
   const body={confirmed:true,version:'storefront-approved-plan-2026-12-11-v1',signupId:signup.id,planName:fields.planName.trim(),serviceSummary:fields.serviceSummary.trim().replace(/\s+/g,' '),initialServiceCents:cents(fields.initialService),initialTaxCents:cents(fields.initialTax),monthlyServiceCents:cents(fields.monthlyService),monthlyTaxCents:cents(fields.monthlyTax),nextBillingDate:fields.nextBillingDate};
   const response=await fetch('/api/checkout/review',{method:'POST',headers:{'Content-Type':'application/json','X-Samson-Review-Access':access},body:JSON.stringify(body)}),value=await response.json();
   if(!response.ok||typeof value.link!=='string')throw Error(value.error||'The approved plan could not be saved. Check the request before creating another link.');
   const approvedLink=new URL(value.link,window.location.origin);if(approvedLink.protocol!=='https:'&&approvedLink.hostname!=='localhost')throw Error('Your customer link needs review.');
   setLink(approvedLink.href);onApproved?.({link:approvedLink.href});
  }catch(failure){setError(failure instanceof Error?failure.message:'Your approval could not be saved.')}finally{setBusy(false)}
 }
 async function copy(){try{await navigator.clipboard.writeText(link);setCopied(true)}catch{setError('Copy the private link shown below and send it to the customer.')}}
 return <section className="sfOwnerReview" aria-labelledby={'owner-approval-'+signup.id}>
  <h3 id={'owner-approval-'+signup.id}>Confirm this customer’s plan</h3><p>Review {signup.customer.businessName}’s storefront and requested services. Confirm the initial amount, recurring price and applicable tax before creating the customer’s agreement and payment link.</p>
  <form onSubmit={event=>void approve(event)}>
   <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <label>Approved plan name<input required maxLength={160} value={fields.planName} onChange={event=>change('planName',event.target.value)}/></label>
    <label>Agreed services and what the first payment covers<textarea required maxLength={2000} value={fields.serviceSummary} onChange={event=>change('serviceSummary',event.target.value)}/></label>
    <div className="sfOwnerFields">
     <label>Initial service amount ($)<input required type="text" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={fields.initialService} onChange={event=>change('initialService',event.target.value)}/></label>
     <label>Initial sales tax ($)<input required type="text" inputMode="decimal" placeholder="Confirm tax amount, or 0.00" pattern="[0-9]+(\.[0-9]{1,2})?" value={fields.initialTax} onChange={event=>change('initialTax',event.target.value)}/></label>
     <label>Monthly service amount ($)<input required type="text" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={fields.monthlyService} onChange={event=>change('monthlyService',event.target.value)}/></label>
     <label>Monthly sales tax ($)<input required type="text" inputMode="decimal" placeholder="Confirm tax amount, or 0.00" pattern="[0-9]+(\.[0-9]{1,2})?" value={fields.monthlyTax} onChange={event=>change('monthlyTax',event.target.value)}/></label>
     <label>First automatic monthly billing date<input required type="date" min={nextMonth()} value={fields.nextBillingDate} onChange={event=>change('nextBillingDate',event.target.value)}/></label>
    </div>
    <p>The first payment is due when the customer pays. Automatic monthly billing starts on the future first-of-month date you choose. Set the initial amount to the exact agreed charge, including any one-time work or agreed partial period.</p>
    <div className="sfOwnerTotals"><p>Initial charge including tax <strong>{initialTotal===null?'Enter confirmed amounts':money(initialTotal)}</strong></p><p>Monthly charge including tax <strong>{monthlyTotal===null?'Enter confirmed amounts':money(monthlyTotal)}</strong></p></div>
    <label className="sfEnrollCheck"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/><span>I have reviewed the storefront and confirmed this scope, initial charge, tax, recurring charge, and billing date. The customer must sign and authorize these exact terms before payment.</span></label>
    <button className="sfOwnerPrimary" type="submit" disabled={!confirmed||busy||initialTotal===null||monthlyTotal===null}>{busy?'Saving the approved plan…':'Approve plan and create customer link'}</button>
   </fieldset>
  </form>
  {error&&<p role="alert">{error}</p>}
  {link&&<div className="sfOwnerLink" role="status"><strong>The approved plan is ready for the customer.</strong><p>Send this private link to {signup.customer.name}. They will review and sign their personalized agreement, then pay through Square and set up automatic monthly billing.</p><a href={link} target="_blank" rel="noreferrer">{link}</a><button className="sfEnrollSecondary" type="button" onClick={()=>void copy()}>{copied?'Link copied':'Copy private customer link'}</button><p>This link has not been sent automatically. Keep it private.</p></div>}
 </section>;
}
