'use client';
import {useRef,useState,type FormEvent} from 'react';
import {calculateCommercialQuote,storefrontPlans,schedules} from './commercial-pricing';
import type {StorefrontSelection} from './storefront-model';
import {StorefrontSignupFlow,canonicalStorefrontSelection,type StorefrontSignupPhoto} from './storefront-signup-flow';
import {storefrontSignupContactText} from './storefront-signup-consent';
import {intakePhone,reviewPhoneMessage} from './intake-phone';
import type {StorefrontSignup as SavedStorefrontSignup} from './storefront-signup-model';
import './storefront/enroll/enrollment.css';

const money=(amount:number)=>amount.toLocaleString('en-US',{style:'currency',currency:'USD'});
type StorefrontPhoto=StorefrontSignupPhoto;

async function preparePhoto(file:File):Promise<StorefrontPhoto>{
  if(['image/heic','image/heif'].includes(file.type)||/\.(?:heic|heif)$/i.test(file.name))throw Error('HEIC photos are not supported yet. Upload a JPG, PNG or WebP version of your photo.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('Choose a JPG, PNG or WebP photo smaller than 20 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>60000000)throw Error('This photo is too large. Choose a smaller image.');
    let scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    for(let pass=0;pass<4;pass++){
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');if(!context)throw Error('Your browser could not prepare this photo. Try another image.');
      context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for(const quality of [.85,.7,.55,.4]){
        const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Your photo could not be prepared.')),'image/jpeg',quality));
        if(blob.size<=1024*1024){
          const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Your photo could not be read.'));reader.readAsDataURL(blob)});
          const name=file.name.replace(/\.[^.]+$/,'').replace(/[^A-Za-z0-9 _-]/g,'').trim().slice(0,80)||'Storefront';
          return {name:name+'.jpg',mime:'image/jpeg',base64:data.slice(data.indexOf(',')+1)};
        }
      }
      scale*=.65;
    }
    throw Error('This photo could not be made small enough. Choose another image.');
  }finally{bitmap.close()}
}

export default function StorefrontSignup({selection,onLockChange,onsite=false,onSaved}:{selection:StorefrontSelection;onLockChange:(locked:boolean)=>void;onsite?:boolean;onSaved?:(signup:SavedStorefrontSignup)=>void}){
  const [customer,setCustomer]=useState({businessName:'',name:'',email:'',phone:'',street:'',city:'',state:'North Carolina',zip:''});
  const [website,setWebsite]=useState('');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState('');
  const [photos,setPhotos]=useState<StorefrontPhoto[]>([]);
  const [preparingPhotos,setPreparingPhotos]=useState(false);
  const [photoError,setPhotoError]=useState('');
  const [unconfirmed,setUnconfirmed]=useState(false);
  const flow=useRef<StorefrontSignupFlow|null>(null);
  const savedNotice=useRef<HTMLDivElement|null>(null);
  if(!flow.current)flow.current=new StorefrontSignupFlow();
  const sending=useRef(false),photoPreparation=useRef(false),savedResult=useRef(false);
  const selectedServices=canonicalStorefrontSelection(selection);
  const quote=calculateCommercialQuote(selectedServices.planIndex,selectedServices.scheduleIndex,selectedServices.quantities,selectedServices.cadence,selectedServices.ladder);

  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(sending.current||savedResult.current||photoPreparation.current||!event.currentTarget.reportValidity())return;
    void finishSignup();
  }

  async function finishSignup(){
    if(sending.current||savedResult.current||photoPreparation.current)return;
    sending.current=true;
    setBusy(true);
    onLockChange(true);
    setError('');
    try{
      let onsiteSignup:SavedStorefrontSignup|undefined;
      await flow.current!.submitDraft({customer,selection:selectedServices,contactConsent:true,website,photos},async body=>{
        const response=await fetch(onsite?'/api/checkout/onsite':'/api/checkout/signup',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:onsite?JSON.stringify({...JSON.parse(body),action:'signup'}):body});
        const result=await response.json();
        if(!response.ok||!result.id)throw Error(result.error||'Your signup could not be confirmed. Please try again or contact Samson.');
        if(onsite){if(result.signup?.id!==result.id||!result.signup?.estimate)throw Error('The saved on-site request needs review.');onsiteSignup=result.signup}
        return result.id;
      });
      savedResult.current=true;setSaved(true);setUnconfirmed(false);
      if(onsiteSignup)onSaved?.(onsiteSignup);
      requestAnimationFrame(()=>savedNotice.current?.focus());
    }catch(failure){
      const uncertain=flow.current!.awaitingConfirmation;
      setUnconfirmed(uncertain);onLockChange(uncertain);
      setError(failure instanceof Error?failure.message:'Your signup could not be confirmed. Please try again or contact Samson.');
    }finally{
      sending.current=false;
      setBusy(false);
    }
  }

  async function choosePhotos(files:FileList|null){
    if(!files?.length||photoPreparation.current||sending.current||unconfirmed||savedResult.current)return;
    const selected=Array.from(files);
    if(selected.length+photos.length>3){setPhotoError('You can send up to three photos. Remove a photo before adding another.');return}
    photoPreparation.current=true;setPreparingPhotos(true);setPhotoError('');
    try{const prepared:StorefrontPhoto[]=[];for(const file of selected)prepared.push(await preparePhoto(file));setPhotos(current=>[...current,...prepared])}
    catch(failure){setPhotoError(failure instanceof Error?failure.message:'Your photos could not be prepared. Try again.')}
    finally{photoPreparation.current=false;setPreparingPhotos(false)}
  }

  return <section className="rhLiveCheckout sfSignup" id="storefront-signup" aria-labelledby="storefront-signup-title">
    <h2 id="storefront-signup-title">Sign up for your selected services</h2>
    <p>Send your contact details and storefront photos. Samson will review your selected plan and confirm your price before you sign the agreement and pay through Square.</p>
    {saved?<div className="sfBillingReview" role="status" tabIndex={-1} ref={savedNotice}><h3>Thank you. Your plan is awaiting review.</h3><p>Samson will be in touch within 24 hours to confirm your services and price. Once approved, you’ll receive your personalized agreement and secure Square payment link to set up automatic monthly billing.</p></div>:<form onSubmit={submit}>
      <fieldset className="sfPlanFields" disabled={busy||unconfirmed}>
        <legend className="cpSrOnly">Business and contact details</legend>
        <label aria-hidden="true" style={{position:'absolute',left:-10000}}>Leave blank<input tabIndex={-1} autoComplete="off" value={website} onChange={event=>setWebsite(event.target.value)}/></label>
        <div className="sfCustomerFields">{(Object.keys(customer) as (keyof typeof customer)[]).map(key=><label key={key}>
          {({businessName:'Business name',name:'Contact name',email:'Email',phone:'Phone',street:'Service address',city:'City',state:'State',zip:'ZIP code'})[key]}
          <input required maxLength={key==='businessName'?160:200} type={key==='email'?'email':key==='phone'?'tel':'text'} autoComplete={({businessName:'organization',name:'name',email:'email',phone:'tel',street:'street-address',city:'address-level2',state:'address-level1',zip:'postal-code'})[key]} value={customer[key]} onChange={event=>setCustomer({...customer,[key]:event.target.value})}/>
          {key==='phone'&&intakePhone(customer.phone).review&&<small role="status">{reviewPhoneMessage}</small>}
        </label>)}</div>
        <div className="sfPhotoUpload" role="group" aria-labelledby="storefront-photos-title">
          <p className="sfPhotoHeading" id="storefront-photos-title">Storefront photos <span>(optional, up to three)</span></p>
          <p id="storefront-photo-help">A clear photo of the whole storefront, plus any side windows, helps us confirm the right plan. Include the top of the glass and the area we’ll work from. Avoid showing people or sensitive information.</p>
          <div className="sfPhotoChoices">
            <div className="sfPhotoChoice"><label htmlFor="storefront-photos">Upload photos</label><input id="storefront-photos" type="file" multiple accept="image/jpeg,image/png,image/webp" aria-describedby="storefront-photo-help" disabled={busy||preparingPhotos||photos.length>=3} onChange={event=>{void choosePhotos(event.target.files);event.target.value=''}}/></div>
            <div className="sfPhotoChoice"><label htmlFor="storefront-camera">Take a photo</label><input id="storefront-camera" type="file" accept="image/*" capture="environment" aria-describedby="storefront-camera-help" disabled={busy||preparingPhotos||photos.length>=3} onChange={event=>{void choosePhotos(event.target.files);event.target.value=''}}/></div>
          </div>
          <p className="sfPhotoFine" id="storefront-camera-help">On supported phones, Take a photo opens the rear camera. You can also upload photos already on your device.</p>
          <p className="sfPhotoFine">JPG, PNG or WebP. Photos are resized before upload and shared privately with Samson for your service review.</p>
          {preparingPhotos&&<p role="status">Preparing your photos…</p>}
          {photoError&&<p role="alert">{photoError}</p>}
          {photos.length>0&&<ul className="sfPhotoList">{photos.map((photo,index)=><li key={index}><img src={'data:'+photo.mime+';base64,'+photo.base64} alt={'Storefront photo '+(index+1)}/><span>{photo.name}</span><button type="button" disabled={busy||preparingPhotos} onClick={()=>setPhotos(current=>current.filter((_,photoIndex)=>photoIndex!==index))} aria-label={'Remove storefront photo '+(index+1)}>Remove</button></li>)}</ul>}
        </div>
        <section className="sfBillingReview sfSignupSummary" aria-labelledby="sf-signup-plan-title">
          <div className="sfSignupSummaryHeader"><div><p className="cpEyebrow">YOUR SELECTED SERVICES</p><h3 id="sf-signup-plan-title">{storefrontPlans[selection.planIndex].name} exterior{quote.count>0?' + interiors':''}</h3><p>{storefrontPlans[selection.planIndex].panels} · {schedules[selection.scheduleIndex].label}</p></div><p className="sfSignupSummaryAmount"><strong>{money(quote.monthly)}</strong><span>/ month</span></p></div>
          <dl className="sfSignupBreakdown"><div><dt>Exterior cleaning</dt><dd>{money(quote.exteriorMonthly)} / month</dd></div>{quote.count>0&&<><div><dt>Interior cleaning · {quote.count} {quote.count===1?'pane':'panes'}</dt><dd>{money(quote.interiorPerVisit)} / cleaning</dd></div><div><dt>Step ladder</dt><dd>{quote.ladderPerVisit>0?money(quote.ladderPerVisit)+' / interior cleaning':selectedServices.ladderChoice==='no'?'Not needed':'Technician to confirm'}</dd></div><div><dt>Interior frequency</dt><dd>{selectedServices.cadence==='once'?'Just this once':'Every visit'}</dd></div>{quote.recurringInterior>0&&<div><dt>Recurring interior cleaning</dt><dd>{money(quote.recurringInterior)} / month</dd></div>}{quote.oneTime>0&&<><div><dt>One-time interior add-on</dt><dd>{money(quote.oneTime)}</dd></div><div><dt>First full-month estimate</dt><dd>{money(quote.firstBill)}</dd></div></>}</>}</dl>
          <p className="sfSignupSummaryFine">Estimated selected services before tax. Samson confirms your initial charge and monthly price before you sign the Subscription and pay.{selectedServices.cadence==='every'&&selection.scheduleIndex===2?' Weekly interior cleaning is averaged over 52 visits per year.':''}</p>
          <div className="sfSignupAction"><button className="bwPrimary" type="submit" aria-describedby="sf-signup-consent-caption" disabled={busy||preparingPhotos}>{busy?'Sending your request…':'Sign up for this plan'}</button></div>
          <p className="sfSignupConsentText" id="sf-signup-consent-caption">{storefrontSignupContactText}</p>
        </section>
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      {unconfirmed&&<div className="sfBillingReview"><p>Your details have been kept the same while we confirm your request. Retry to check its status, or contact Samson for help.</p><button className="bwPrimary" type="button" disabled={busy} onClick={()=>void finishSignup()}>{busy?'Checking your request…':'Retry the same request'}</button></div>}
      <p className="cpSummaryFine">Questions? <a href="mailto:zach@samsonwindowcleaning.com">Contact Samson</a>.</p>
    </form>}
  </section>;
}
