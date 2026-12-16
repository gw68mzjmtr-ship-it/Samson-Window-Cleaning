'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import CommercialPlans from '../../CommercialPlans';
import OwnerPlanReview from '../../checkout/OwnerPlanReview';
import ConnectionStatus from './ConnectionStatus';
import type {StorefrontSignup as SavedStorefrontSignup} from '../../storefront-signup-model';

export default function OnsiteCheckout({enabled,posReady}:{enabled:boolean;posReady:boolean}){
 const [signup,setSignup]=useState<SavedStorefrontSignup|null>(null),[route,setRoute]=useState<'online-card'|'pos'>('online-card'),[formKey,setFormKey]=useState(0),[approvedLink,setApprovedLink]=useState(''),[approved,setApproved]=useState(false),[reviewSubmitted,setReviewSubmitted]=useState(false),[error,setError]=useState('');
 const currentSignup=useRef<string|null>(null),approvalLock=useRef(false),reviewStarted=useRef(false);
 const reviewTitle=useRef<HTMLHeadingElement|null>(null);
 useEffect(()=>{if(signup){reviewTitle.current?.focus({preventScroll:true});reviewTitle.current?.scrollIntoView({block:'start'})}},[signup?.id]);
 function saved(value:SavedStorefrontSignup){currentSignup.current=value.id;setSignup(value);setError('')}
 function startNew(){if(approvalLock.current||reviewStarted.current)return;currentSignup.current=null;setSignup(null);setRoute('online-card');setError('');setFormKey(value=>value+1)}
 function continueApproved(signupId:string,link:string){
  if(approvalLock.current||currentSignup.current!==signupId)return;approvalLock.current=true;setApproved(true);
  try{
   const target=new URL(link,window.location.origin);
   if(target.origin!==window.location.origin||target.pathname!=='/storefront/enroll'||!target.searchParams.get('id')||!new URLSearchParams(target.hash.slice(1)).get('access'))throw Error();
   setApprovedLink(target.href);window.location.assign(target.href);
  }catch{setError('The approved Subscription was saved, but its private continuation needs review. Contact Samson before creating another approval.')}
 }
 return <div className="soPage">
  <header className="soHeader"><Link className="soBrand" href="/" aria-label="Samson home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning" width={1280} height={1280}/></Link><nav aria-label="Private on-site navigation"><Link href="/">Back to website</Link><Link href="/storefront/onsite/preview">View simulation</Link></nav></header>
  <main className="soWorkspace">
   <div className="soIntro"><p className="soPill">PRIVATE OWNER MODE · ON-SITE</p><h1>One customer.<br/><span>One clear Subscription.</span></h1><p>Work through the selected services together. Review the exact first payment, monthly amount and billing date, then hand the device to the customer to sign and authorize payment.</p></div>
   {!enabled?<section className="soPanel soPreparation" role="status"><p className="soEyebrow">PREPARING THE PAYMENT CONNECTION</p><h2>Review the on-site experience now.</h2><p>On-site checkout is being prepared. The private simulation lets you try the plan choices, Subscription review and payment-return sequence using a fictional customer.</p><Link className="soPrimary" href="/storefront/onsite/preview">Open the on-site simulation</Link><p className="soFine">The simulation creates no customer request, signature, stored card, payment or monthly billing.</p></section>:<>
    <ol className="soSteps" aria-label="On-site checkout progress"><li aria-current={!signup?'step':undefined}><b>1</b><span>Services &amp; customer</span></li><li aria-current={signup&&!approved?'step':undefined}><b>2</b><span>Owner confirms Subscription</span></li><li aria-current={approved?'step':undefined}><b>3</b><span>Customer signs &amp; pays</span></li></ol>
    {!signup?<CommercialPlans key={formKey} onsite onSignupSaved={saved}/>:approved?<section className="soPanel" role="status"><h2>{approvedLink?'Opening the customer’s Subscription':'The Subscription is approved'}</h2><p>The approved services and payment amounts are saved. {approvedLink?'Continue on this device for the customer’s signature and secure Square payment.':'Its private continuation needs review before proceeding.'}</p>{approvedLink&&<a className="soPrimary" href={approvedLink}>Continue to the customer’s Subscription</a>}</section>:<section className="soPanel" onSubmitCapture={()=>{reviewStarted.current=true;setReviewSubmitted(true)}}>
     <div className="soSectionHeading"><div><p className="soEyebrow">OWNER REVIEW</p><h2 ref={reviewTitle} tabIndex={-1}>{signup.customer.businessName}</h2><p>{signup.customer.name} · {signup.customer.email}</p></div><button className="soSecondary" type="button" onClick={startNew} disabled={reviewSubmitted}>Start a new customer request</button></div>
     <fieldset className="soRoute" disabled={reviewSubmitted}><legend>First payment method</legend><label className={route==='online-card'?'soRouteSelected':''}><input type="radio" name="onsite-payment-route" checked={route==='online-card'} onChange={()=>setRoute('online-card')}/><span><strong>Secure card payment on this device</strong>Customer signs, then pays through Square’s secure card screen.</span></label><label className={route==='pos'?'soRouteSelected':''}><input type="radio" name="onsite-payment-route" checked={route==='pos'} disabled={!posReady} onChange={()=>setRoute('pos')}/><span><strong>Square Reader on Samson’s iPhone or iPad</strong>Customer signs and separately saves a regular card for monthly billing before the first payment in Square Point of Sale.</span></label></fieldset>
     {!posReady&&<p className="soFine">Square Reader checkout is still being prepared. You can review its sequence in the <Link href="/storefront/onsite/preview">simulation</Link>.</p>}
     <OwnerPlanReview key={signup.id} signup={signup} mode="onsite" onsiteRoute={route} onApproved={value=>continueApproved(signup.id,value.link)}/>
    </section>}
   </>}
   {error&&<p className="soError" role="alert">{error}</p>}
   <ConnectionStatus/>
   <footer className="soFooter">Samson arranges the cleaning schedule directly with the customer. Keep this owner screen and customer Subscription links private.</footer>
  </main>
 </div>;
}
