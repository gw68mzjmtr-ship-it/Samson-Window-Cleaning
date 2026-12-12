'use client';
import {useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';

export default function EstimateRequest(){
  const router=useRouter();
  const [customer,setCustomer]=useState({name:'',email:'',phone:'',street:'',city:'',state:'North Carolina',zip:''});
  const [scope,setScope]=useState('exterior');
  const [details,setDetails]=useState('');
  const [contactConsent,setContactConsent]=useState(false);
  const [website,setWebsite]=useState('');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState('');
  const attempt=useRef<{body:string;key:string}|null>(null);

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||saved||!contactConsent)return;
    const body=JSON.stringify({customer,scope,details,contactConsent,website});
    if(attempt.current?.body!==body)attempt.current={body,key:crypto.randomUUID()};
    setBusy(true);
    setError('');
    try{
      const response=await fetch('/api/checkout/residential-estimate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(body),requestKey:attempt.current.key})});
      const result=await response.json();
      if(!response.ok||!result.id)throw Error(result.error||'Your request could not be confirmed. Please try again or contact Samson.');
      setSaved(true);
      router.push('/residential-estimate/thank-you');
    }catch(failure){
      setError(failure instanceof Error?failure.message:'Your request could not be confirmed. Please try again or contact Samson.');
    }finally{
      setBusy(false);
    }
  }

  if(saved)return <section className="assessmentForm" role="status"><h2>Thank you for your request!</h2><p>Your free-estimate request has been received. Samson will be in touch within 24 hours.</p></section>;

  return <form className="assessmentForm residentialEstimateForm" onSubmit={submit}>
    <h2>Request your free estimate</h2>
    <p>Share your contact information and tell us about your home.</p>
    <fieldset disabled={busy}>
      <legend className="estimateSrOnly">Contact and property details</legend>
      <label aria-hidden="true" style={{position:'absolute',left:-10000}}>Leave blank<input tabIndex={-1} autoComplete="off" value={website} onChange={event=>setWebsite(event.target.value)}/></label>
      <div className="assessmentFields">{(Object.keys(customer) as (keyof typeof customer)[]).map(key=><label key={key} className={key==='street'?'assessmentFull':undefined}>
        {({name:'Your name',email:'Email',phone:'Phone',street:'Property address',city:'City',state:'State',zip:'ZIP code'})[key]}
        <input required maxLength={200} type={key==='email'?'email':key==='phone'?'tel':'text'} autoComplete={({name:'name',email:'email',phone:'tel',street:'street-address',city:'address-level2',state:'address-level1',zip:'postal-code'})[key]} value={customer[key]} onChange={event=>setCustomer({...customer,[key]:event.target.value})}/>
      </label>)}
        <label className="assessmentFull">What would you like cleaned?<select value={scope} onChange={event=>setScope(event.target.value)}><option value="exterior">Exterior windows</option><option value="inside-and-out">Interior and exterior windows</option><option value="unsure">Help me decide</option></select></label>
        <label className="assessmentFull">Tell us about your home (optional)<textarea rows={4} maxLength={2000} value={details} onChange={event=>setDetails(event.target.value)} placeholder="Approximate home size, window count, number of stories, access details, or links to photos of the windows"/></label>
      </div>
      <label className="estimateContact"><input type="checkbox" checked={contactConsent} onChange={event=>setContactConsent(event.target.checked)}/><span>Samson may contact me about my free window cleaning estimate.</span></label>
      <button type="submit" disabled={!contactConsent||busy}>{busy?'Sending your request…':'Request my free estimate'}</button>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    <small>Your request is for a one-time residential cleaning estimate. Samson will confirm scope, price and scheduling with you.</small>
  </form>;
}
