'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import CommercialPlans from '../../CommercialPlans';
import OwnerPlanReview from '../../checkout/OwnerPlanReview';
import ConnectionStatus from './ConnectionStatus';
import type {StorefrontSignup as SavedStorefrontSignup} from '../../storefront-signup-model';

import StorefrontSignup from '../../StorefrontSignup';
import {storefrontPlans,interiorPanes} from '../../commercial-pricing';

function SalesDesk({onSaved}:{onSaved:(value:SavedStorefrontSignup)=>void}){
 const [count,setCount]=useState(0),[special,setSpecial]=useState(false),[locked,setLocked]=useState(false);
 const [mode,change]=useState<'quote'|'details'|'custom'>('quote');
 const panel=useRef<HTMLDivElement>(null);
 const i=storefrontPlans.findIndex(p=>{const [lo,hi]=p.panels.split(' ')[0].split('–').map(Number);return count>=lo&&count<=hi});
 const plan=(!special&&i>=0)?storefrontPlans[i]:undefined;
 function show(next:typeof mode){
   if(locked)return;
   change(next);
   requestAnimationFrame(()=>panel.current?.scrollIntoView({block:'start'}));
 }
 return <div ref={panel} className="sdDesk">
 <style>{`
 .sdDesk{scroll-margin:16px}.sdDesk .sdGrid{display:grid;grid-template-columns:1.35fr 1fr;gap:18px}
 .sdDesk .sdBox{padding:clamp(16px,3vw,32px);background:#121921;border:1px solid #36414d;border-radius:18px;min-width:0}
 .sdDesk .sdBox h2{color:white;font:700 24px/1.2 Arial;margin:0 0 12px}
 .sdDesk .sdBox p,.sdDesk .sdBox label{font:16px/1.45 Arial;color:#becad5;margin:8px 0 16px}
 .sdDesk .sdBox button{min-height:48px;border-radius:10px;border:1px solid #45525f;background:#1e2935;color:#fff;font:700 18px Arial;cursor:pointer;padding:10px}
 .sdDesk .sdKeys{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin:18px 0}
 .sdDesk button[aria-pressed=true],.sdDesk button.sdNext{background:#cf182a;border-color:#f24251}
 .sdDesk .sdBox button:disabled{opacity:.5;cursor:default}
 .sdDesk .sdBox .sdNext,.sdDesk .sdMore{width:100%;margin-top:12px}
 .sdDesk .sdBox label{display:flex;align-items:center;gap:12px;min-height:48px;cursor:pointer}
 .sdDesk .sdBox input{width:24px;height:24px;accent-color:#df2334;flex-shrink:0}
 .sdDesk .sdPrice{font:bold clamp(44px,6vw,74px)/1.15 Arial;color:white;letter-spacing:-2px}
 .sdDesk .sdPrice small{font:18px Arial;letter-spacing:0;color:#c6d1de}
 .sdDesk .sdSummary{display:flex;flex-wrap:wrap;align-items:center;gap:14px;justify-content:space-between}
 .sdDesk .sdBox .sdKicker{font:bold 12px Arial;letter-spacing:1.6px;color:#f3c973}
 @media(max-width:720px){.sdDesk .sdGrid{grid-template-columns:1fr}.sdDesk .sdKeys{gap:5px}.sdDesk .sdKeys button{padding:4px;min-width:0}}
 `}</style>
 {mode==='quote'?<div className="sdGrid">
  <section className="sdBox"><h2>Count the exterior panes</h2><p>Include each framed piece of glass, including the door. Tap the total.</p>
  <div className="sdKeys">{Array.from({length:24},(_,k)=><button type="button" key={k} aria-pressed={count===k+1} onClick={()=>setCount(k+1)}>{k+1}</button>)}</div>
  <button type="button" className="sdMore" aria-pressed={count===25} onClick={()=>setCount(25)}>More than 24 panes</button>
  <label><input type="checkbox" checked={special} onChange={e=>setSpecial(e.target.checked)}/>Oversized glass, heavy buildup or special access</label></section>
  <section className="sdBox"><p className="sdKicker">MONTHLY EXTERIOR SERVICE</p>
  <div aria-live="polite">{plan?<><h2>{plan.name} · {count} {count===1?'pane':'panes'}</h2><div className="sdPrice">${plan.prices[0]}<small> / month</small></div><p>Before tax · One visit each month</p></>:count||special?<><h2>Custom review needed</h2><p>Confirm access and pricing before taking payment.</p><a href="/commercial-assessment">Open commercial assessment →</a></>:<><h2>Choose a pane count</h2><p>Show the customer one monthly price for standard, accessible ground-floor glass up to approximately 3 × 7 ft per pane.</p></>}</div>
  <button type="button" disabled={!plan} className="sdNext" onClick={()=>show('details')}>Enter customer details →</button>
  {!special&&count!==25&&<button type="button" className="sdMore" onClick={()=>show('custom')}>All plans &amp; interior add-ons</button>}
  <p>Confirm the first charge and renewal date before signing. Only the customer enters card details on Square’s secure form.</p></section></div>:
  <><div className="sdBox sdSummary"><strong>{mode==='custom'?'Full pricing menu · Select services':plan?.name+' · '+count+' exterior panes · $'+plan?.prices[0]+'/month before tax'}</strong>
  {mode==='details'&&<button type="button" disabled={locked} onClick={()=>{if(window.confirm('Clear the details entered here and return to pricing?'))show('quote')}}>Change quote</button>}</div>
  {mode==='custom'?<CommercialPlans onsite onSignupSaved={onSaved}/>:plan&&<section className="commercialPlans"><StorefrontSignup selection={{kind:'storefront',planIndex:i,scheduleIndex:0,quantities:interiorPanes.map(()=>0),cadence:'once',ladder:false,ladderChoice:'',billingMode:'storefront-monthly',subscriptionConsent:false}} onLockChange={setLocked} onsite onSaved={onSaved}/></section>}</>}
 </div>
}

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
