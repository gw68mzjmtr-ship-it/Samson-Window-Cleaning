'use client';
import {useRef,useState,type FormEvent} from 'react';
import {calculateCommercialQuote} from './commercial-pricing';
import type {StorefrontSelection} from './storefront-model';
import {useCheckoutApproval} from './checkout/useCheckoutApproval';

const money=(amount:number)=>amount.toLocaleString('en-US',{style:'currency',currency:'USD'});

export default function StorefrontSignup({selection,onLockChange}:{selection:StorefrontSelection;onLockChange:(locked:boolean)=>void}){
  const [customer,setCustomer]=useState({businessName:'',name:'',email:'',phone:'',street:'',city:'',state:'North Carolina',zip:''});
  const [website,setWebsite]=useState('');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState('');
  const attempt=useRef<{body:string;key:string}|null>(null);
  const quote=calculateCommercialQuote(selection.planIndex,selection.scheduleIndex,selection.quantities,selection.cadence,selection.ladder);
  const [contactConsent,setContactConsent]=useCheckoutApproval(JSON.stringify(selection));

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||saved||!contactConsent)return;
    const body=JSON.stringify({customer,selection,contactConsent,website});
    if(attempt.current?.body!==body)attempt.current={body,key:crypto.randomUUID()};
    setBusy(true);
    onLockChange(true);
    setError('');
    try{
      const response=await fetch('/api/checkout/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(body),requestKey:attempt.current.key})});
      const result=await response.json();
      if(!response.ok||!result.id)throw Error(result.error||'Your signup could not be confirmed. Please try again or contact Samson.');
      setSaved(true);

    }catch(failure){
      onLockChange(false);
      setError(failure instanceof Error?failure.message:'Your signup could not be confirmed. Please try again or contact Samson.');
    }finally{
      setBusy(false);
    }
  }

  return <section className="rhLiveCheckout sfSignup" id="storefront-signup" aria-labelledby="storefront-signup-title">
    <h2 id="storefront-signup-title">Sign up for your selected services</h2>
    <p>Enter your business and contact details. Samson will contact you to confirm your services, final price, start date and cleaning schedule.</p>
    {saved?<div className="sfBillingReview" role="status"><h3>You’re signed up.</h3><p>We’ve received your selected services and contact details. Samson will reach out to arrange your cleaning.</p></div>:<form onSubmit={submit}>
      <fieldset className="sfPlanFields" disabled={busy}>
        <legend className="cpSrOnly">Business and contact details</legend>
        <label aria-hidden="true" style={{position:'absolute',left:-10000}}>Leave blank<input tabIndex={-1} autoComplete="off" value={website} onChange={event=>setWebsite(event.target.value)}/></label>
        <div className="sfCustomerFields">{(Object.keys(customer) as (keyof typeof customer)[]).map(key=><label key={key}>
          {({businessName:'Business name',name:'Contact name',email:'Email',phone:'Phone',street:'Service address',city:'City',state:'State',zip:'ZIP code'})[key]}
          <input required maxLength={key==='businessName'?160:200} type={key==='email'?'email':key==='phone'?'tel':'text'} autoComplete={({businessName:'organization',name:'name',email:'email',phone:'tel',street:'street-address',city:'address-level2',state:'address-level1',zip:'postal-code'})[key]} value={customer[key]} onChange={event=>setCustomer({...customer,[key]:event.target.value})}/>
        </label>)}</div>
        <div className="sfBillingReview"><h3>Your selected plan</h3><p>Estimated monthly service <strong>{money(quote.monthly)}</strong></p>{quote.oneTime>0&&<p>Selected one-time work <strong>{money(quote.oneTime)}</strong></p>}<p>We’ll confirm the first bill and billing schedule with you before service begins.</p></div>
        <label className="sfConsent"><input type="checkbox" checked={contactConsent} onChange={event=>setContactConsent(event.target.checked)}/><span>Samson may contact me to confirm the selected services, pricing and scheduling.</span></label>
        <button className="bwPrimary" type="submit" disabled={!contactConsent||busy}>{busy?'Submitting your signup…':'Sign up'}</button>
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      <p className="cpSummaryFine">Questions? <a href="mailto:zach@samsonwindowcleaning.com">Contact Samson</a>.</p>
    </form>}
  </section>;
}
