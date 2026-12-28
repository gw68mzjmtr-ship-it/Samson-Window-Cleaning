'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { Phone } from 'lucide-react';
import { callbackConsentText, callbackConsentVersion, maxCallbackJsonBytes, prepareCallbackRequest } from './checkout/callback-model';
import TextContact from './TextContact';
import './quick-contact.css';

type Draft={name:string;email:string;phone:string;message:string};
type Phase='idle'|'sending'|'uncertain'|'received';
const emptyDraft:Draft={name:'',email:'',phone:'',message:''};
const phoneHref='tel:+19802497738';
const retryMessage='We couldn’t confirm receipt. Retry the same request, or call us at 980-249-7738.';

export default function QuickContact({blocked=false}:{blocked?:boolean}){
  const [draft,setDraft]=useState<Draft>(emptyDraft);
  const [website,setWebsite]=useState('');
  const [phase,setPhase]=useState<Phase>('idle');
  const [error,setError]=useState('');
  const [availability,setAvailability]=useState<'checking'|'available'|'unavailable'>('checking');
  const [availabilityCheck,setAvailabilityCheck]=useState(0);
  const attempt=useRef<{key:string;body:string}|null>(null);
  const sending=useRef(false);
  const received=useRef(false);
  const footerSuccess=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    const timeout=window.setTimeout(()=>controller.abort(),10000);
    setAvailability('checking');
    void (async()=>{
      try{
        const response=await fetch('/api/checkout/callback',{cache:'no-store',credentials:'same-origin',signal:controller.signal});
        const result:unknown=await response.json();
        if(!active)return;
        if(!response.ok||!result||typeof result!=='object'||!('available' in result)||result.available!==true){
          setAvailability('unavailable');
          return;
        }
        setAvailability('available');
      }catch{
        if(active)setAvailability('unavailable');
      }finally{window.clearTimeout(timeout);}
    })();
    return()=>{active=false;controller.abort();window.clearTimeout(timeout);};
  },[availabilityCheck]);

  useEffect(()=>{
    if(phase==='received')footerSuccess.current?.focus({preventScroll:true});
  },[phase]);

  function edit(key:keyof Draft,value:string){
    if(sending.current||attempt.current||received.current)return;
    setDraft(current=>({...current,[key]:value}));
    setError('');
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(sending.current||received.current||availability!=='available')return;
    const form=event.currentTarget;
    if(!attempt.current){
      if(!form.reportValidity())return;
      let key:string;
      try{key=crypto.randomUUID();}
      catch{setError('Your browser couldn’t prepare the request. Please call 980-249-7738.');return;}
      try{
        const payload={requestKey:key,name:draft.name.trim(),email:draft.email.trim(),phone:draft.phone.trim(),message:draft.message.trim(),source:'footer',website,consentVersion:callbackConsentVersion};
        prepareCallbackRequest(payload);
        const body=JSON.stringify(payload);
        if(new TextEncoder().encode(body).byteLength>maxCallbackJsonBytes){setError('Please shorten your message so we can send the request.');return;}
        attempt.current={key,body};
      }catch(cause){setError(cause instanceof Error?cause.message:'Check your callback details.');return;}
    }
    sending.current=true;
    setPhase('sending');
    setError('');
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),20000);
    try{
      const response=await fetch('/api/checkout/callback',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:attempt.current.body,signal:controller.signal});
      const result:unknown=await response.json();
      if(!response.ok||!result||typeof result!=='object'||!('received' in result)||result.received!==true||!('requestId' in result)||typeof result.requestId!=='string'||!/^[a-f0-9]{48}$/.test(result.requestId)){
        if(response.status===503)setAvailability('unavailable');
        throw Error('Receipt not confirmed');
      }
      received.current=true;
      setPhase('received');
    }catch{setPhase('uncertain');setError(retryMessage);}
    finally{window.clearTimeout(timeout);sending.current=false;}
  }

  function contactForm(){
    const prefix='qc-footer';
    if(phase==='received')return <div className="qcSuccess" role="status" aria-live="polite" tabIndex={-1} ref={footerSuccess}><strong>Thank you. We received your request.</strong><p>Samson will contact you within 24 hours to talk about your cleaning request.</p></div>;
    if(availability!=='available')return <div className="qcFallback" role="status"><p>{error|| (availability==='checking'?'Checking the callback form…':'The callback form is temporarily unavailable. You can reach Samson directly by phone.')}</p><a className="qcButton" href={phoneHref}><Phone size={18} aria-hidden="true"/>Call 980-249-7738</a>{availability==='unavailable'&&<button type="button" className="qcTextButton" onClick={()=>setAvailabilityCheck(value=>value+1)}>Try the callback form again</button>}</div>;
    const locked=phase==='sending'||phase==='uncertain';
    return <form className="qcForm" onSubmit={event=>void submit(event)}>
      <fieldset disabled={locked}>
        <legend className="qcSrOnly">Your callback details</legend>
        <div className="qcFields">
          <label htmlFor={prefix+'-name'}>Name<input id={prefix+'-name'} name="name" autoComplete="name" required maxLength={100} value={draft.name} onChange={event=>edit('name',event.target.value)}/></label>
          <label htmlFor={prefix+'-email'}>Email<input id={prefix+'-email'} name="email" type="email" autoComplete="email" required maxLength={200} value={draft.email} onChange={event=>edit('email',event.target.value)}/></label>
          <label htmlFor={prefix+'-phone'}>Phone<input id={prefix+'-phone'} name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={50} value={draft.phone} onChange={event=>edit('phone',event.target.value)}/></label>
          <label htmlFor={prefix+'-message'} className="qcMessage">Message <span>(optional)</span><textarea id={prefix+'-message'} name="message" rows={3} maxLength={2000} value={draft.message} onChange={event=>edit('message',event.target.value)}/></label>
        </div>
        <label className="qcHoney" aria-hidden="true">Leave this blank<input name="website" tabIndex={-1} autoComplete="off" maxLength={200} value={website} onChange={event=>setWebsite(event.target.value)}/></label>
      </fieldset>
      <p id={prefix+'-permission'} className="qcPermission">{callbackConsentText} <a href="/privacy">Privacy</a></p>
      {error&&<p className="qcError" role="alert">{error}</p>}
      {phase==='uncertain'&&<p className="qcRetryNote">Your details are kept unchanged. Retry uses the same request reference.</p>}
      <button className="qcButton" type="submit" disabled={phase==='sending'} aria-describedby={prefix+'-permission'}>{phase==='sending'?'Sending your request…':phase==='uncertain'?'Retry same request':'Call me'}<Phone size={18} aria-hidden="true"/></button>
    </form>;
  }

  return <>
    <section className="qcSection" id="quick-contact" aria-labelledby="qc-section-heading">
      <div className="qcIntro"><p className="qcEyebrow">WORK DIRECTLY WITH THE OWNER.</p><h2 id="qc-section-heading" tabIndex={-1}>Let’s talk<br/><span>cleaner spaces.</span></h2><p>I’m Zach “Samson” Hulce. Have a question or need help choosing a service? Leave your details and I’ll be in touch within 24 hours.</p><a className="qcPhoneLink" href={phoneHref}><Phone size={18} aria-hidden="true"/>980-249-7738</a></div>
      <div className="qcCard"><h3>Request a call</h3><p className="qcCardIntro">Leave your number for a call from me.</p>{contactForm()}</div>
    </section>
    <TextContact blocked={blocked}/>
  </>;
}
