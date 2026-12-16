'use client';
import Script from 'next/script';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {useCheckoutApproval} from '../../checkout/useCheckoutApproval';
import {recurringCardConsentText,recurringCardConsentVersion} from '../../checkout/enrollment-consent';
import './enrollment.css';

type EnrollmentPlan={planName:string;serviceSummary:string;initialServiceCents:number;initialTaxCents:number;monthlyServiceCents:number;monthlyTaxCents:number;initialTotalCents:number;monthlyTotalCents:number;taxRateBasisPoints?:number;nextBillingDate:string;agreementText:string;hash:string};
type Enrollment={id:string;customer:{name:string;businessName:string};plan:EnrollmentPlan;status:'approved'|'signed'|'processing'|'active'|'setup_review'|'cancelled'|'superseded';square?:{applicationId:string;locationId:string};billingContact?:Record<string,unknown>;signed?:{signerName:string;acceptedAt:string};receiptUrl?:string;notice?:string;error?:string;canRetryPayment?:boolean;initialRoute?:'online-card'|'pos'|'apple-pay';delivery?:'email'|'onsite';cardStored?:boolean;cardSaveReview?:boolean;needsFutureCard?:boolean;posAttempted?:boolean;paymentOptions?:{pos:boolean;applePay:boolean}};
type Card={attach(target:string):Promise<void>;destroy():Promise<void>;tokenize(details:object):Promise<{status:string;token?:string}>};
type ApplePay={tokenize():Promise<{status:string;token?:string}>;destroy?():Promise<void>};
type WalletPayments={paymentRequest(details:object):unknown;applePay(request:unknown):Promise<ApplePay>;verifyBuyer(sourceId:string,details:object):Promise<{token?:string}|null>};
const money=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const date=(value:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(new Date(value+'T12:00:00Z'));
function easternToday(now:number){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));return parts.find(part=>part.type==='year')!.value+'-'+parts.find(part=>part.type==='month')!.value+'-'+parts.find(part=>part.type==='day')!.value}

export default function EnrollmentClient({enrollmentId}:{enrollmentId:string}){
 const [copyNotice,setCopyNotice]=useState('');
 const [enrollment,setEnrollment]=useState<Enrollment|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[signerName,setSignerName]=useState(''),[sdkReady,setSdkReady]=useState(false),[cardReady,setCardReady]=useState(false),[paymentAttempted,setPaymentAttempted]=useState(false),[cardSaveAttempted,setCardSaveAttempted]=useState(false),[posLaunchAttempted,setPosLaunchAttempted]=useState(false),[iosDevice,setIosDevice]=useState(false),[applePayReady,setApplePayReady]=useState(false),[applePayUnavailable,setApplePayUnavailable]=useState(false),[routeChoiceAttempted,setRouteChoiceAttempted]=useState(false),[walletAttempted,setWalletAttempted]=useState(false);
 const [now,setNow]=useState(Date.now);
 const access=useRef(''),card=useRef<Card|null>(null),paymentLock=useRef(false),cardSaveLock=useRef(false),posLaunchLock=useRef(false),routeChoiceLock=useRef(false),walletLock=useRef(false),applePay=useRef<ApplePay|null>(null),walletPayments=useRef<WalletPayments|null>(null);
 const reviewKey=enrollment?.plan.hash||'';
 const approvalExpired=!!enrollment&&['approved','signed'].includes(enrollment.status)&&enrollment.plan.nextBillingDate<=easternToday(now);
 const [electronicConsent,setElectronicConsent]=useCheckoutApproval(reviewKey),[automaticBillingConsent,setAutomaticBillingConsent]=useCheckoutApproval(reviewKey);
 const route=enrollment?.initialRoute||'online-card';
 const posEnabled=route==='pos'&&enrollment?.delivery==='onsite'&&enrollment.paymentOptions?.pos===true;
 const applePayEligible=enrollment?.delivery!=='onsite'&&enrollment?.paymentOptions?.applePay===true&&(route==='online-card'||route==='apple-pay');
 const applePayEnabled=route==='apple-pay'&&applePayEligible;
 const [regularCardConsent,setRegularCardConsent]=useCheckoutApproval(reviewKey+'|'+route+'|'+recurringCardConsentVersion);
 const paymentReview=!!enrollment&&(['processing','setup_review'].includes(enrollment.status)||(enrollment.status==='signed'&&(paymentAttempted||enrollment.posAttempted===true||posLaunchAttempted||walletAttempted)));
 const routeReview=!!enrollment&&enrollment.status==='signed'&&routeChoiceAttempted&&route!=='apple-pay';
 const cardSaveReview=!!enrollment&&enrollment.status==='signed'&&!paymentReview&&(enrollment.cardSaveReview===true||(cardSaveAttempted&&!enrollment.cardStored));
 const needsFutureCard=(posEnabled||applePayEnabled)&&(enrollment?.needsFutureCard===true||enrollment?.cardStored!==true);
 const showCardForm=!!enrollment&&enrollment.status==='signed'&&!paymentReview&&!cardSaveReview&&!routeReview&&!approvalExpired&&(route==='online-card'||(needsFutureCard&&(posEnabled||applePayReady)));
 const headers=useCallback(()=>({'Content-Type':'application/json','X-Samson-Enrollment-Access':access.current}),[]);
 const apply=useCallback((value:Enrollment)=>{setEnrollment(value);if(value.canRetryPayment===true)setPaymentAttempted(false)},[]);
 const load=useCallback(async()=>{
  if(!access.current)throw Error('Open the complete private link sent by Samson. If it has expired, ask Samson for a new link.');
  const response=await fetch('/api/checkout/enrollment?id='+encodeURIComponent(enrollmentId),{headers:headers(),cache:'no-store'});
  const value=await response.json();if(!response.ok||!value.id||!value.plan)throw Error(value.error||'Your approved plan could not be opened. Contact Samson for help.');apply(value);return value as Enrollment;
 },[enrollmentId,headers,apply]);
 useEffect(()=>{access.current=new URLSearchParams(window.location.hash.slice(1)).get('access')||'';setIosDevice(/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));void load().catch(failure=>setError(failure instanceof Error?failure.message:'Your private plan could not be opened.')).finally(()=>setLoading(false))},[load]);
 useEffect(()=>{setSignerName('')},[reviewKey]);
 useEffect(()=>{if(!enrollment||!['approved','signed'].includes(enrollment.status))return;const timer=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(timer)},[enrollment?.status]);
 useEffect(()=>{if(!paymentReview&&!cardSaveReview&&!routeReview)return;const timer=setInterval(()=>void load().catch(()=>{}),15000);return()=>clearInterval(timer)},[paymentReview,cardSaveReview,routeReview,load]);
 useEffect(()=>{
  if(!enrollment?.square||enrollment.status!=='signed'||!applePayEligible||!sdkReady||paymentReview||approvalExpired)return;
  let cancelled=false,instance:ApplePay|undefined;setApplePayReady(false);setApplePayUnavailable(false);
  void(async()=>{try{
   if(!window.Square)throw Error();
   const payments=window.Square.payments(enrollment.square!.applicationId,enrollment.square!.locationId) as unknown as WalletPayments;
   const request=payments.paymentRequest({countryCode:'US',currencyCode:'USD',total:{amount:(enrollment.plan.initialTotalCents/100).toFixed(2),label:'Samson initial payment'}});
   instance=await payments.applePay(request);if(cancelled){await instance.destroy?.();return}applePay.current=instance;walletPayments.current=payments;setApplePayReady(true);
  }catch{if(!cancelled)setApplePayUnavailable(true)}})();
  return()=>{cancelled=true;applePay.current=null;walletPayments.current=null;if(instance)void instance.destroy?.()};
 },[enrollment?.square?.applicationId,enrollment?.square?.locationId,enrollment?.plan.hash,enrollment?.status,applePayEligible,sdkReady,paymentReview,approvalExpired]);
 useEffect(()=>{
  if(!enrollment?.square||!showCardForm||!sdkReady)return;
  let cancelled=false,instance:Card|undefined;setCardReady(false);
  void(async()=>{try{
   if(!window.Square)throw Error();
   instance=await window.Square.payments(enrollment.square!.applicationId,enrollment.square!.locationId).card({postalCode:String(enrollment.billingContact?.postalCode||'')});
   if(cancelled){await instance.destroy();return}await instance.attach('#approved-square-card');if(cancelled){await instance.destroy();return}card.current=instance;setCardReady(true);
  }catch{if(!cancelled)setError('Square’s secure card entry could not load. Please reload this page or contact Samson.')}})();
  return()=>{cancelled=true;card.current=null;if(instance)void instance.destroy()};
 },[enrollment?.square?.applicationId,enrollment?.square?.locationId,enrollment?.plan.hash,showCardForm,sdkReady]);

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
  if(!enrollment||route!=='online-card'||routeReview||routeChoiceLock.current||enrollment.status!=='signed'||approvalExpired||!card.current||!cardReady||busy||paymentAttempted||paymentLock.current)return;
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
 async function chooseApplePay(){
  if(!enrollment||enrollment.status!=='signed'||route!=='online-card'||!applePayEligible||!applePayReady||approvalExpired||busy||paymentReview||cardSaveReview||paymentLock.current||routeChoiceLock.current)return;
  routeChoiceLock.current=true;setRouteChoiceAttempted(true);setBusy(true);setError('');
  try{
   const response=await fetch('/api/checkout/enrollment',{method:'POST',headers:headers(),body:JSON.stringify({id:enrollmentId,action:'choose-route',hash:enrollment.plan.hash,route:'apple-pay'})});
   const value=await response.json();if(value.id&&value.plan)apply(value);if(!response.ok)throw Error();
   if(!value.id||!value.plan)await load();
  }catch{
   const current=await load().catch(()=>null);if(current?.initialRoute!=='apple-pay')setError('We’re confirming your payment method. Check your Subscription status before saving a card or making a payment.');
  }finally{setBusy(false)}
 }
 async function saveRegularCard(){
  if(!enrollment||(!posEnabled&&!(applePayEnabled&&applePayReady))||enrollment.status!=='signed'||approvalExpired||!needsFutureCard||!regularCardConsent||!card.current||!cardReady||busy||cardSaveReview||cardSaveLock.current||paymentReview||routeReview)return;
  cardSaveLock.current=true;setBusy(true);setError('');let submitted=false;
  try{
   const token=await card.current.tokenize({billingContact:enrollment.billingContact||{},intent:'STORE',customerInitiated:true,sellerKeyedIn:false});
   if(token.status!=='OK'||!token.token)throw Error('Check the card details and complete any verification requested by Square.');
   submitted=true;setCardSaveAttempted(true);
   const response=await fetch('/api/checkout/enrollment',{method:'POST',headers:headers(),body:JSON.stringify({id:enrollmentId,action:'save-card',hash:enrollment.plan.hash,sourceId:token.token,regularCardConsent:true,consentVersion:recurringCardConsentVersion})});
   const value=await response.json();if(value.id&&value.plan)apply(value);if(!response.ok)throw Error(value.error||'Your saved card needs review. Check your status before entering another card.');
   if(!value.id||!value.plan)await load();
  }catch(failure){
   if(submitted){const current=await load().catch(()=>null);if(!current?.cardStored||current.cardSaveReview)setError('We’re checking whether Square saved your card. Use Check card status or contact Samson before entering another card. No initial payment is taken in this step.')}
   else setError(failure instanceof Error?failure.message:'Your regular payment card could not be verified. Please check the details.');
  }finally{if(!submitted)cardSaveLock.current=false;setBusy(false)}
 }
 async function payWallet(){
  if(!enrollment||!applePayEnabled||!applePayReady||enrollment.status!=='signed'||approvalExpired||enrollment.cardStored!==true||enrollment.cardSaveReview||needsFutureCard||!applePay.current||!walletPayments.current||busy||paymentReview||walletLock.current)return;
  walletLock.current=true;setBusy(true);setError('');let submitted=false;
  try{
   const tokenization=applePay.current.tokenize();
   const token=await tokenization;if(token.status!=='OK'||!token.token)throw Error('Complete Apple Pay’s confirmation to continue.');
   const verification=await walletPayments.current.verifyBuyer(token.token,{amount:(enrollment.plan.initialTotalCents/100).toFixed(2),currencyCode:'USD',intent:'CHARGE',billingContact:enrollment.billingContact||{}});
   if(verification!==null&&(!verification||typeof verification.token!=='string'||!verification.token.trim()))throw Error('Square could not verify this Apple Pay payment. No payment has been submitted.');
   submitted=true;setWalletAttempted(true);
   const response=await fetch('/api/checkout/enrollment',{method:'POST',headers:headers(),body:JSON.stringify({id:enrollmentId,action:'pay-wallet',hash:enrollment.plan.hash,sourceId:token.token,...(verification===null?{}:{verificationToken:verification.token})})});
   const value=await response.json();if(value.id&&value.plan)apply(value);if(!response.ok)throw Error();
   if(!value.id||!value.plan)await load();
  }catch(failure){
   if(submitted){const current=await load().catch(()=>null);if(current?.status!=='active')setError('We’re checking your Apple Pay payment and monthly billing setup. Use Check payment status or contact Samson before making another payment.')}
   else setError(failure instanceof Error?failure.message:'Apple Pay could not be verified. Please review its confirmation and try again.');
  }finally{if(!submitted)walletLock.current=false;setBusy(false)}
 }
 async function launchPos(){
  if(!enrollment||!posEnabled||!iosDevice||enrollment.status!=='signed'||approvalExpired||enrollment.cardStored!==true||enrollment.cardSaveReview||needsFutureCard||busy||paymentReview||posLaunchLock.current)return;
  posLaunchLock.current=true;setPosLaunchAttempted(true);setBusy(true);setError('');
  try{
   const response=await fetch('/api/checkout/onsite',{method:'POST',credentials:'same-origin',headers:headers(),body:JSON.stringify({id:enrollmentId,action:'launch',hash:enrollment.plan.hash})});
   const value=await response.json();if(!response.ok||typeof value.launchUrl!=='string')throw Error();
   const target=new URL(value.launchUrl);if(target.protocol!=='square-commerce-v1:'||target.hostname!=='payment'||target.pathname!=='/create'||target.username||target.password||target.port||target.hash||!target.searchParams.get('data')||target.searchParams.getAll('data').length!==1||Array.from(target.searchParams.keys()).some(key=>key!=='data'))throw Error();
   window.location.assign(target.href);
  }catch{
   const current=await load().catch(()=>null);if(current?.status!=='active')setError('Square’s in-person payment handoff needs confirmation. Use Check payment status or ask Samson to review this attempt before taking another payment.');
  }finally{setBusy(false)}
 }
 async function shareCustomerCopy(){
  if(enrollment?.status!=='active'||enrollment.delivery!=='onsite')return;
  try{
   if(navigator.share){await navigator.share({title:'Your Samson Subscription and receipt',url:window.location.href});setCopyNotice('Use the customer’s device to open the private link and print or save a lasting copy.');}
   else{await navigator.clipboard.writeText(window.location.href);setCopyNotice('Private link copied. Share it only with this customer so they can print or save their copy.');}
  }catch{setCopyNotice('Sharing was not completed. You can print or save this Subscription, or copy this private page link for the customer.');}
 }
 async function refresh(){setBusy(true);setError('');try{
  if(cardSaveReview&&enrollment){
   const response=await fetch('/api/checkout/enrollment',{method:'POST',headers:headers(),body:JSON.stringify({id:enrollmentId,action:'recover-card',hash:enrollment.plan.hash})}),value=await response.json();
   if(!response.ok)throw Error(value.error||'The saved card still needs Samson review.');
   if(value.id&&value.plan)apply(value);
  }
  await load();
 }catch(failure){setError(failure instanceof Error?failure.message:'Your current status could not be loaded.')}finally{setBusy(false)}}
 const plan=enrollment?.plan;
 const taxLabel=plan?.taxRateBasisPoints===725?'sales tax (7.25%)':'tax';
 return <div className="sfEnroll">
  <header className="sfEnrollHeader"><a className="sfEnrollBrand" href="/">SAMSON WINDOW CLEANING</a><a href="mailto:zach@samsonwindowcleaning.com">Contact Samson</a></header>
  <main className="sfEnrollMain">
   <p className="sfEnrollKicker">Your approved storefront plan</p><h1>Review. Sign. Shine.</h1>
   {loading&&<p role="status">Opening your approved plan…</p>}
   {enrollment&&plan&&<>
    <p>{enrollment.customer.businessName} · {enrollment.customer.name}</p>
    {enrollment.notice&&!paymentReview&&!cardSaveReview&&<p role="status">{enrollment.notice}</p>}
    {approvalExpired&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>Your billing date needs an update</h2><p>The first monthly billing date in this Subscription has arrived. Contact Samson for an updated Subscription and billing date before signing, saving a card or paying.</p></section>}
    <section className="sfEnrollPanel" aria-labelledby="approved-services"><h2 id="approved-services">{plan.planName}</h2><p className="sfEnrollScope">{plan.serviceSummary}</p>
     <div className="sfEnrollAmounts"><div className="sfEnrollAmount"><span>Initial payment</span><strong>{money(plan.initialTotalCents)}</strong><small>{money(plan.initialServiceCents)} service + {money(plan.initialTaxCents)} {taxLabel}</small><small>{enrollment.status==='active'?'Initial payment received.':route==='pos'?'Collected separately through Samson’s Square Reader.':'Due when you choose Pay below.'}</small></div><div className="sfEnrollAmount"><span>Automatic monthly payment</span><strong>{money(plan.monthlyTotalCents)}</strong><small>{money(plan.monthlyServiceCents)} service + {money(plan.monthlyTaxCents)} {taxLabel}</small><small>Starts {date(plan.nextBillingDate)}, then the first of each month.</small></div></div>
     <p className="sfEnrollFine">Samson will arrange your cleaning schedule directly with you. Your Subscription covers the exact services and payment amounts shown here.</p>
    </section>
    <section className="sfEnrollPanel" aria-labelledby="approved-agreement"><h2 id="approved-agreement">Subscription and automatic payment authorization</h2><pre className="sfEnrollAgreement" tabIndex={0}>{plan.agreementText}</pre><button className="sfEnrollSecondary" type="button" onClick={()=>window.print()}>Print or save this Subscription</button>
     {enrollment.signed&&<p className="sfEnrollFine">Electronically signed by {enrollment.signed.signerName} on {new Date(enrollment.signed.acceptedAt).toLocaleString('en-US',{timeZone:'America/New_York'})} Eastern.</p>}
     {enrollment.status==='approved'&&!approvalExpired&&<form className="sfEnrollForm" onSubmit={event=>void sign(event)}>
      <label htmlFor="approved-signer">Type your full name as your electronic signature<input id="approved-signer" type="text" autoComplete="name" required minLength={2} maxLength={160} value={signerName} disabled={busy} onChange={event=>setSignerName(event.target.value)}/></label>
      <label className="sfEnrollCheck"><input type="checkbox" checked={electronicConsent} disabled={busy} onChange={event=>setElectronicConsent(event.target.checked)}/><span>I have read this Subscription, am authorized to act for this business, and intend my typed name to be my electronic signature. I agree to receive and retain this Subscription electronically.</span></label>
      <label className="sfEnrollCheck"><input type="checkbox" checked={automaticBillingConsent} disabled={busy} onChange={event=>setAutomaticBillingConsent(event.target.checked)}/><span>I authorize the <strong>{money(plan.initialTotalCents)} initial payment</strong> and Square to securely store my card for <strong>{money(plan.monthlyTotalCents)} automatically on {date(plan.nextBillingDate)} and the first of each month thereafter</strong>, under the cancellation and withdrawal terms above.</span></label>
      <button className="sfEnrollPrimary" type="submit" disabled={busy||!electronicConsent||!automaticBillingConsent||signerName.trim().length<2}>{busy?'Saving your signed Subscription…':route==='pos'?'Sign Subscription and continue to card setup':'Sign Subscription and continue to Square payment'}</button>
     </form>}
    </section>
    {enrollment.status==='signed'&&enrollment.square&&!paymentReview&&!approvalExpired&&(route==='online-card'||posEnabled||applePayEligible)&&<Script src="https://web.squarecdn.com/v1/square.js" onReady={()=>setSdkReady(true)} onLoad={()=>setSdkReady(true)} onError={()=>setError('Square’s secure payment form could not load. Please reload this page or contact Samson.')}/>}
    {enrollment.status==='signed'&&route==='online-card'&&!paymentReview&&!cardSaveReview&&!routeReview&&!approvalExpired&&<section className="sfEnrollPanel" aria-labelledby="approved-payment"><h2 id="approved-payment">Secure card payment</h2>
     {enrollment.square?<><p>Enter your card securely with Square. Your first payment is {money(plan.initialTotalCents)}. Automatic monthly billing of {money(plan.monthlyTotalCents)} starts {date(plan.nextBillingDate)}.</p><div className="sfEnrollCard" id="approved-square-card"/><button className="sfEnrollPrimary" type="button" disabled={busy||!cardReady} onClick={()=>void pay()}>{busy?'Confirming your payment…':'Pay '+money(plan.initialTotalCents)+' and set up monthly billing'}</button>{applePayEligible&&applePayReady&&<div className="sfEnrollWalletChoice"><h3>Use Apple Pay for the initial payment?</h3><p>You’ll first save a regular card for {money(plan.monthlyTotalCents)} automatic monthly billing, then pay the separate {money(plan.initialTotalCents)} initial payment with Apple Pay.</p><button className="sfEnrollSecondary" type="button" disabled={busy} onClick={()=>void chooseApplePay()}>Choose Apple Pay for the initial payment</button></div>}</>:<p>Samson is preparing your secure payment connection. Please contact us before submitting another request.</p>}
    </section>}
    {enrollment.status==='signed'&&(route==='pos'||route==='apple-pay')&&!paymentReview&&!cardSaveReview&&!routeReview&&!approvalExpired&&<section className="sfEnrollPanel" aria-labelledby="approved-separate-payment">
     <h2 id="approved-separate-payment">{needsFutureCard||!enrollment.cardStored?'Regular card for automatic monthly billing':route==='pos'?'First payment with Square Reader':'First payment with Apple Pay'}</h2>
     {route==='pos'&&!posEnabled?<p>Samson needs to confirm this Subscription’s secure in-person payment connection before continuing. Please contact Samson to check its status.</p>:route==='apple-pay'&&!applePayEnabled?<p>Please contact Samson to confirm this Subscription’s approved payment method before continuing.</p>:route==='apple-pay'&&!enrollment.square?<p>Samson is preparing this Subscription’s secure payment connection. Please contact Samson before making a payment.</p>:route==='apple-pay'&&!applePayReady?<><p role="status">{applePayUnavailable?'Apple Pay is not available on this device or browser. Open this private Subscription link on an Apple Pay compatible device or contact Samson before making a payment.':'Checking Apple Pay availability…'}</p><button className="sfEnrollSecondary" type="button" disabled={busy} onClick={()=>void refresh()}>Check Subscription status</button></>:needsFutureCard?<>
      {enrollment.square?<><p>Enter a regular payment card securely with Square for your <strong>{money(plan.monthlyTotalCents)} automatic monthly payment</strong>, starting <strong>{date(plan.nextBillingDate)}</strong> and continuing on the first of each month.</p><p>Saving this card does not take your initial payment. {route==='pos'?'Samson will collect':'You will pay'} the separate {money(plan.initialTotalCents)} first payment {route==='pos'?'through Square Reader':'with Apple Pay'} after your card is saved.</p><div className="sfEnrollCard" id="approved-square-card"/><label className="sfEnrollCheck"><input type="checkbox" checked={regularCardConsent} disabled={busy} onChange={event=>setRegularCardConsent(event.target.checked)}/><span>{recurringCardConsentText(plan)}</span></label><button className="sfEnrollPrimary" type="button" disabled={busy||!cardReady||!regularCardConsent} onClick={()=>void saveRegularCard()}>{busy?'Confirming your saved card…':'Save card for '+money(plan.monthlyTotalCents)+' monthly billing'}</button></>:<p>Samson is preparing your secure card-storage connection. Please contact us before entering another card.</p>}
     </>:enrollment.cardStored?<>
      <div className="sfEnrollCardStored" role="status"><strong>Your regular card is saved for monthly billing.</strong><p>Monthly billing of {money(plan.monthlyTotalCents)} begins {date(plan.nextBillingDate)} after your initial payment is confirmed. No initial payment was taken while saving your card.</p></div>
      {route==='pos'?<><p>The separate initial payment is <strong>{money(plan.initialTotalCents)}</strong>. Samson can now open Square Point of Sale on its iPhone or iPad and collect this payment using Square Reader. Square opens briefly, then returns here so the payment and monthly billing setup can be checked.</p>{!iosDevice&&<p className="sfEnrollFine">Continue on Samson’s iPhone or iPad with the Square Point of Sale app installed to collect this payment.</p>}<button className="sfEnrollPrimary" type="button" disabled={busy||!iosDevice} onClick={()=>void launchPos()}>{busy?'Opening Square…':'Open Square to collect '+money(plan.initialTotalCents)}</button><p className="sfEnrollFine">Open Square once. If the result is uncertain, check this page’s status and ask Samson to review the attempt before taking another payment.</p></>:<><p>Pay the separate <strong>{money(plan.initialTotalCents)} initial payment</strong> with Apple Pay. Your saved regular card will be used for the authorized monthly Subscription payments.</p><button className="sfEnrollApplePay" type="button" disabled={busy||!applePayReady} onClick={()=>void payWallet()} aria-label={'Pay '+money(plan.initialTotalCents)+' with Apple Pay'}>{busy?'Confirming your Apple Pay payment…':'Pay '+money(plan.initialTotalCents)+' with Apple Pay'}</button></>}
     </>:<p>Your card-storage status needs review. Please contact Samson before making a payment.</p>}
    </section>}
    {routeReview&&!paymentReview&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>We’re confirming your payment method</h2><p>Check your Subscription status before saving a card or making a payment. Contact Samson if the method still needs review.</p><button className="sfEnrollSecondary" type="button" disabled={busy} onClick={()=>void refresh()}>Check Subscription status</button></section>}
    {cardSaveReview&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>We’re confirming your saved card</h2><p>No initial payment is taken while saving your regular card. Check whether Square has saved it before entering another card or continuing to the first payment.</p>{enrollment.notice&&<p>{enrollment.notice}</p>}<button className="sfEnrollSecondary" type="button" disabled={busy} onClick={()=>void refresh()}>Check card status</button></section>}
    {paymentReview&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>We’re confirming your payment and billing setup</h2>{route==='pos'?<p>Return here after Square finishes. Your payment is confirmed when the completed Square result has been verified. Please ask Samson to review this attempt before taking another payment.</p>:<p>Keep this private link to check your result. Please contact Samson before making another payment.</p>}{enrollment.notice&&<p>{enrollment.notice}</p>}<button className="sfEnrollSecondary" type="button" disabled={busy} onClick={()=>void refresh()}>Check payment status</button></section>}
    {enrollment.status==='active'&&<section className="sfEnrollPanel sfEnrollStatus" role="status"><h2>Thank you. Your payment and monthly billing are set up.</h2><p>Your initial payment of {money(plan.initialTotalCents)} is received. Your automatic monthly payment of {money(plan.monthlyTotalCents)} starts {date(plan.nextBillingDate)}.</p><p>Samson will contact you directly to arrange your cleaning.</p>{enrollment.receiptUrl&&<a href={enrollment.receiptUrl} target="_blank" rel="noreferrer">View your Square payment receipt</a>}</section>}
    {enrollment.status==='active'&&enrollment.delivery==='onsite'&&<section className="sfEnrollPanel"><h2>Give the customer their copy</h2><p>Before finishing, share this private page with the customer so they can save their signed Subscription{enrollment.receiptUrl?' and open the Square receipt':''}. Private links expire; print or save a copy for lasting access.</p><button className="sfEnrollSecondary" type="button" onClick={()=>void shareCustomerCopy()}>Share customer copy</button>{copyNotice&&<p role="status">{copyNotice}</p>}</section>}
    {['cancelled','superseded'].includes(enrollment.status)&&<section className="sfEnrollPanel" role="status"><h2>This approval link is closed</h2><p>Contact Samson for the current approved plan and Subscription before making a payment.</p></section>}
   </>}
   {error&&<p role="alert">{error}</p>}
   {!loading&&!enrollment&&<p><a href="mailto:zach@samsonwindowcleaning.com">Ask Samson for help with your approved plan</a>.</p>}
   <footer className="sfEnrollFooter">Questions or changes? Email <a href="mailto:zach@samsonwindowcleaning.com">zach@samsonwindowcleaning.com</a>. Keep this private link and a copy of your Subscription. <a href="/privacy">Privacy</a></footer>
  </main>
 </div>;
}
