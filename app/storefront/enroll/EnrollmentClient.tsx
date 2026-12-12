'use client';
import Script from 'next/script';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {useCheckoutApproval} from '../../checkout/useCheckoutApproval';
import './enrollment.css';

type EnrollmentPlan={planName:string;serviceSummary:string;initialServiceCents:number;initialTaxCents:number;monthlyServiceCents:number;monthlyTaxCents:number;initialTotalCents:number;monthlyTotalCents:number;taxRateBasisPoints?:number;nextBillingDate:string;agreementText:string;hash:string};
type Enrollment={id:string;customer:{name:string;businessName:string};plan:EnrollmentPlan;status:'approved'|'signed'|'processing'|'active'|'setup_review'|'cancelled'|'superseded';square?:{applicationId:string;locationId:string};billingContact?:Record<string,unknown>;signed?:{signerName:string;acceptedAt:string};receiptUrl?:string;notice?:string;error?:string;canRetryPayment?:boolean};
type Card={attach(target:string):Promise<void>;destroy():Promise<void>;tokenize(details:object):Promise<{status:string;token?:string}>};
const money=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const date=(value:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(new Date(value+'T12:00:00Z'));
function easternToday(now:number){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));return parts.find(part=>part.type==='year')!.value+'-'+parts.find(part=>part.type==='month')!.value+'-'+parts.find(part=>part.type==='day')!.value}

export default function EnrollmentClient({enrollmentId}:{enrollmentId:string}){
 const [enrollment,setEnrollment]=useState<Enrollment|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[signerName,setSignerName]=useState(''),[sdkReady,setSdkReady]=useState(false),[cardReady,setCardReady]=useState(false),[paymentAttempted,setPaymentAttempted]=useState(false);
 const [now,setNow]=useState(Date.now);
 const access=useRef(''),card=useRef<Card|null>(null),paymentLock=useRef(false);
 const reviewKey=enrollment?.plan.hash||'';
 const approvalExpired=!!enrollment&&['approved','signed'].includes(enrollment.status)&&enrollment.plan.nextBillingDate<=easternToday(now);
 const [electronicConsent,setElectronicConsent]=useCheckoutApproval(reviewKey),[automaticBillingConsent,setAutomaticBillingConsent]=useCheckoutApproval(reviewKey);
 const headers=useCallback(()=>({'Content-Type':'application/json','X-Samson-Enrollment-Access':access.current}),[]);
 const apply=useCallback((value:Enrollment)=>{setEnrollment(value);if(value.canRetryPayment===true)setPaymentAttempted(false)},[]);
 const load=useCallback(async()=>{
  if(!access.current)throw Error('Open the complete private link sent by Samson. If it has expired, ask Samson for a new link.');
  const response=await fetch('/api/checkout/enrollment?id='+encodeURIComponent(enrollmentId),{headers:headers(),cache:'no-store'});
  const value=await response.json();if(!response.ok||!value.id||!value.plan)throw Error(value.error||'Your approved plan could not be opened. Contact Samson for help.');apply(value);return value as Enrollment;
 },[enrollmentId,headers,apply]);
 useEffect(()=>{access.current=new URLSearchParams(window.location.hash.slice(1)).get('access')||'';void load().catch(failure=>setError(failure instanceof Error?failure.message:'Your private plan could not be opened.')).finally(()=>setLoading(false))},[load]);
 useEffect(()=>{setSignerName('')},[reviewKey]);
 useEffect(()=>{if(!enrollment||!['approved','signed'].includes(enrollment.status))return;const timer=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(timer)},[enrollment?.status]);
 useEffect(()=>{if(!enrollment||!['processing','setup_review'].includes(enrollment.status))return;const timer=setInterval(()=>void load().catch(()=>{}),15000);return()=>clearInterval(timer)},[enrollment?.status,load]);
 useEffect(()=>{
  if(!enrollment?.square||enrollment.status!=='signed'||!sdkReady||paymentAttempted||approvalExpired)return;
  let cancelled=false,instance:Card|undefined;setCardReady(false);
  void(async()=>{try{
   if(!window.Square)throw Error();
   instance=await window.Square.payments(enrollment.square!.applicationId,enrollment.square!.locationId).card({postalCode:String(enrollment.billingContact?.postalCode||'')});
   if(cancelled){await instance.destroy();return}await instance.attach('#approved-square-card');if(cancelled){await instance.destroy();return}card.current=instance;setCardReady(true);
  }catch{if(!cancelled)setError('Square’s secure card entry could not load. Please reload this page or contact Samson.')}})();
  return()=>{cancelled=true;card.current=null;if(instance)void instance.destroy()};
 },[enrollment?.square?.applicationId,enrollment?.square?.locationId,enrollment?.plan.hash,enrollment?.status,sdkReady,paymentAttempted,approvalExpired]);

 async function sign(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!enrollment||busy||approvalExpired||!electronicConsent||!automaticBillingConsent||!signerName.trim())return;
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/checkout/enrollment',{method:'POST',headers:headers(),body:JSON.stringify({id:enrollmentId,action:'sign',hash:enrollment.plan.hash,signerName:signerName.trim(),electronicConsent,automaticBillingConsent})});
   const value=await response.json();if(!response.ok)throw Error(value.error||'Your signature could not be confirmed. Review your approved plan and try again.');
   if(value.id&&value.plan)apply(value);else await load();
  }catch(failure){setError(failure instanceof Error?failure.message:'Your signature could not be confirmed.')}finally{setBusy(false)}
 }
 async function pay(){
  if(!enrollment||enrollment.status!=='signed'||approvalExpired||!card.current||!cardReady||busy||paymentAttempted||paymentLock.current)return;
  paymentLock.current=true;setBusy(true);setError('');let submitted=false;
  try{
   const token=await card.current.tokenize({amount:(enrollment.plan.initialTotalCents/100).toFixed(2),billingContact:enrollment.billingContact||{},currencyCode:'USD',intent:'CHARGE_AND_STORE',customerInitiated:true,sellerKeyedIn:false});
   if(token.status!=='OK'||!token.token)throw Error('Check the card details and complete any verification requested by Square.');
   submitted=true;setPaymentAttempted(true);
   const response=await fetch('/api/checkout/enrollment',{method:'POST',headers:headers(),body:JSON.stringify({id:enrollmentId,action:'pay',hash:enrollment.plan.hash,sourceId:token.token})});
   const value=await response.json();if(value.id&&value.plan)apply(value);if(!response.ok)throw Error(value.error||'Your payment result needs review. Use Check payment status before trying again.');
   await load();
  }catch(failure){
   if(submitted){await load().catch(()=>{});setError('We’re checking your payment and monthly billing setup. Use Check payment status or contact Samson before making another payment.')}
   else setError(failure instanceof Error?failure.message:'Your card could not be verified. Please check the details.');
  }finally{paymentLock.current=false;setBusy(false)}
 }
 async function refresh(){setBusy(true);setError('');try{await load()}catch(failure){setError(failure instanceof Error?failure.message:'Your current status could not be loaded.')}finally{setBusy(false)}}
 const plan=enrollment?.plan;
 const taxLabel=plan?.taxRateBasisPoints===725?'sales tax (7.25%)':'tax';
 const paymentReview=!!enrollment&&(['processing','setup_review'].includes(enrollment.status)||(paymentAttempted&&enrollment.status==='signed'));
 return <div className="sfEnroll">
  <header className="sfEnrollHeader"><a className="sfEnrollBrand" href="/">SAMSON WINDOW CLEANING</a><a href="mailto:zach@samsonwindowcleaning.com">Contact Samson</a></header>
  <main className="sfEnrollMain">
   <p className="sfEnrollKicker">Your approved storefront plan</p><h1>Review. Sign. Shine.</h1>
   {loading&&<p role="status">Opening your approved plan…</p>}
   {enrollment&&plan&&<>
    <p>{enrollment.customer.businessName} · {enrollment.customer.name}</p>
    {enrollment.notice&&!paymentReview&&<p role="status">{enrollment.notice}</p>}
    {approvalExpired&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>Your billing date needs an update</h2><p>The first monthly billing date in this agreement has arrived. Contact Samson for an updated agreement and billing date before signing or paying.</p></section>}
    <section className="sfEnrollPanel" aria-labelledby="approved-services"><h2 id="approved-services">{plan.planName}</h2><p className="sfEnrollScope">{plan.serviceSummary}</p>
     <div className="sfEnrollAmounts"><div className="sfEnrollAmount"><span>Initial payment</span><strong>{money(plan.initialTotalCents)}</strong><small>{money(plan.initialServiceCents)} service + {money(plan.initialTaxCents)} {taxLabel}</small><small>Due when you choose Pay below.</small></div><div className="sfEnrollAmount"><span>Automatic monthly payment</span><strong>{money(plan.monthlyTotalCents)}</strong><small>{money(plan.monthlyServiceCents)} service + {money(plan.monthlyTaxCents)} {taxLabel}</small><small>Starts {date(plan.nextBillingDate)}, then the first of each month.</small></div></div>
     <p className="sfEnrollFine">Samson will arrange your cleaning schedule directly with you. Your agreement covers the exact services and payment amounts shown here.</p>
    </section>
    <section className="sfEnrollPanel" aria-labelledby="approved-agreement"><h2 id="approved-agreement">Service and automatic payment agreement</h2><pre className="sfEnrollAgreement" tabIndex={0}>{plan.agreementText}</pre><button className="sfEnrollSecondary" type="button" onClick={()=>window.print()}>Print or save this agreement</button>
     {enrollment.signed&&<p className="sfEnrollFine">Electronically signed by {enrollment.signed.signerName} on {new Date(enrollment.signed.acceptedAt).toLocaleString('en-US',{timeZone:'America/New_York'})} Eastern.</p>}
     {enrollment.status==='approved'&&!approvalExpired&&<form className="sfEnrollForm" onSubmit={event=>void sign(event)}>
      <label htmlFor="approved-signer">Type your full name as your electronic signature<input id="approved-signer" type="text" autoComplete="name" required minLength={2} maxLength={160} value={signerName} disabled={busy} onChange={event=>setSignerName(event.target.value)}/></label>
      <label className="sfEnrollCheck"><input type="checkbox" checked={electronicConsent} disabled={busy} onChange={event=>setElectronicConsent(event.target.checked)}/><span>I have read this agreement, am authorized to act for this business, and intend my typed name to be my electronic signature. I agree to receive and retain this agreement electronically.</span></label>
      <label className="sfEnrollCheck"><input type="checkbox" checked={automaticBillingConsent} disabled={busy} onChange={event=>setAutomaticBillingConsent(event.target.checked)}/><span>I authorize the <strong>{money(plan.initialTotalCents)} initial payment</strong> and Square to securely store my card for <strong>{money(plan.monthlyTotalCents)} automatically on {date(plan.nextBillingDate)} and the first of each month thereafter</strong>, under the cancellation and withdrawal terms above.</span></label>
      <button className="sfEnrollPrimary" type="submit" disabled={busy||!electronicConsent||!automaticBillingConsent||signerName.trim().length<2}>{busy?'Saving your signed agreement…':'Sign agreement and continue to Square payment'}</button>
     </form>}
    </section>
    {enrollment.status==='signed'&&!paymentReview&&!approvalExpired&&<section className="sfEnrollPanel" aria-labelledby="approved-payment"><h2 id="approved-payment">Secure card payment</h2>
     {enrollment.square?<><Script src="https://web.squarecdn.com/v1/square.js" onReady={()=>setSdkReady(true)} onLoad={()=>setSdkReady(true)} onError={()=>setError('Square’s secure card form could not load. Please reload this page or contact Samson.')}/><p>Enter your card securely with Square. Your first payment is {money(plan.initialTotalCents)}. Automatic monthly billing of {money(plan.monthlyTotalCents)} starts {date(plan.nextBillingDate)}.</p><div className="sfEnrollCard" id="approved-square-card"/><button className="sfEnrollPrimary" type="button" disabled={busy||!cardReady} onClick={()=>void pay()}>{busy?'Confirming your payment…':'Pay '+money(plan.initialTotalCents)+' and set up monthly billing'}</button></>:<p>Samson is preparing your secure payment connection. Please contact us before submitting another request.</p>}
    </section>}
    {paymentReview&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>We’re confirming your payment and billing setup</h2><p>Keep this private link to check your result. Please contact Samson before making another payment.</p>{enrollment.notice&&<p>{enrollment.notice}</p>}<button className="sfEnrollSecondary" type="button" disabled={busy} onClick={()=>void refresh()}>Check payment status</button></section>}
    {enrollment.status==='active'&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>Thank you. Your payment and monthly billing are set up.</h2><p>Your initial payment of {money(plan.initialTotalCents)} is received. Your automatic monthly payment of {money(plan.monthlyTotalCents)} starts {date(plan.nextBillingDate)}.</p><p>Samson will contact you directly to arrange your cleaning.</p>{enrollment.receiptUrl&&<a href={enrollment.receiptUrl} target="_blank" rel="noreferrer">View your Square payment receipt</a>}</section>}
    {['cancelled','superseded'].includes(enrollment.status)&&<section className="sfEnrollPanel" role="status"><h2>This approval link is closed</h2><p>Contact Samson for the current approved plan and agreement before making a payment.</p></section>}
   </>}
   {error&&<p role="alert">{error}</p>}
   {!loading&&!enrollment&&<p><a href="mailto:zach@samsonwindowcleaning.com">Ask Samson for help with your approved plan</a>.</p>}
   <footer className="sfEnrollFooter">Questions or changes? Email <a href="mailto:zach@samsonwindowcleaning.com">zach@samsonwindowcleaning.com</a>. Keep this private link and a copy of your agreement. <a href="/privacy">Privacy</a></footer>
  </main>
 </div>;
}
