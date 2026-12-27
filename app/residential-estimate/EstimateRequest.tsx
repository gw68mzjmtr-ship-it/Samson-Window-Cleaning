'use client';
import {useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {residentialConsentForScope} from '../estimate-square-consent';
import {exteriorEstimateService,residentialEstimateScopeLabels,type ExteriorEstimateServiceSlug} from '../estimate-services';
import {intakePhone,reviewPhoneMessage} from '../intake-phone';
import './residential-photos.css';

type HomePhoto={name:string;mime:'image/jpeg';base64:string};

async function prepareHomePhoto(file:File):Promise<HomePhoto>{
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
          const name=file.name.replace(/\.[^.]+$/,'').replace(/[^A-Za-z0-9 _-]/g,'').trim().slice(0,80)||'Home';
          return {name:name+'.jpg',mime:'image/jpeg',base64:data.slice(data.indexOf(',')+1)};
        }
      }
      scale*=.65;
    }
    throw Error('This photo could not be made small enough. Choose another image.');
  }finally{bitmap.close()}
}

export default function EstimateRequest({initialService}:{initialService?:ExteriorEstimateServiceSlug}={}){
  const router=useRouter();
  const [customer,setCustomer]=useState({name:'',email:'',phone:'',street:'',city:'',state:'North Carolina',zip:''});
  const [scope,setScope]=useState<string>(exteriorEstimateService(initialService)?.slug||'exterior');
  const service=exteriorEstimateService(scope),consent=residentialConsentForScope(scope)!;
  const [details,setDetails]=useState('');
  const [contactConsent,setContactConsent]=useState(false);
  const [website,setWebsite]=useState('');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState('');
  const [photos,setPhotos]=useState<HomePhoto[]>([]);
  const [preparingPhotos,setPreparingPhotos]=useState(false);
  const [photoError,setPhotoError]=useState('');
  const photoPreparation=useRef(false);
  const attempt=useRef<{body:string;key:string}|null>(null);

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||saved||preparingPhotos||!contactConsent)return;
    const phone=intakePhone(customer.phone);
    if(phone.error){setError(phone.error);return}
    const body=JSON.stringify({customer,scope,details,contactConsent,consentVersion:consent.version,website,photos});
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

  async function choosePhotos(files:FileList|null){
    if(!files?.length||photoPreparation.current||busy||saved)return;
    const selected=Array.from(files);
    if(selected.length+photos.length>4){setPhotoError('You can send up to four photos. Remove a photo before adding another.');return}
    photoPreparation.current=true;setPreparingPhotos(true);setPhotoError('');
    try{const prepared:HomePhoto[]=[];for(const file of selected)prepared.push(await prepareHomePhoto(file));setPhotos(current=>[...current,...prepared]);setContactConsent(false)}
    catch(failure){setPhotoError(failure instanceof Error?failure.message:'Your photos could not be prepared. Please try another image.')}
    finally{photoPreparation.current=false;setPreparingPhotos(false)}
  }

  if(saved)return <section className="assessmentForm" role="status"><h2>Thank you for your request!</h2><p>Your free-estimate request has been received. Samson will be in touch within 24 hours.</p></section>;

  return <form className="assessmentForm residentialEstimateForm" onSubmit={submit}>
    <h2>Request your free estimate</h2>
    <p>{service?service.label+' for your home. '+service.description:'Share your contact information and tell us about your home.'}</p>
    <fieldset disabled={busy}>
      <legend className="estimateSrOnly">Contact and property details</legend>
      <label aria-hidden="true" style={{position:'absolute',left:-10000}}>Leave blank<input tabIndex={-1} autoComplete="off" value={website} onChange={event=>setWebsite(event.target.value)}/></label>
      <div className="assessmentFields">{(Object.keys(customer) as (keyof typeof customer)[]).map(key=><label key={key} className={key==='street'?'assessmentFull':undefined}>
        {({name:'Your name',email:'Email',phone:'Phone',street:'Property address',city:'City',state:'State',zip:'ZIP code'})[key]}
        <input required maxLength={200} type={key==='email'?'email':key==='phone'?'tel':'text'} autoComplete={({name:'name',email:'email',phone:'tel',street:'street-address',city:'address-level2',state:'address-level1',zip:'postal-code'})[key]} value={customer[key]} onChange={event=>setCustomer({...customer,[key]:event.target.value})}/>
        {key==='phone'&&intakePhone(customer.phone).review&&<small role="status">{reviewPhoneMessage}</small>}
      </label>)}
        <label className="assessmentFull">What would you like cleaned?<select value={scope} onChange={event=>{setScope(event.target.value);setContactConsent(false)}}>{Object.entries(residentialEstimateScopeLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label className="assessmentFull">Tell us about your home (optional)<textarea rows={4} maxLength={2000} value={details} onChange={event=>setDetails(event.target.value)} placeholder={service?.placeholder||'Approximate home size, window count, number of stories, access details, or links to photos of the windows'}/></label>
      </div>
      <section className="resEstimatePhotos" aria-labelledby="res-estimate-photo-title">
        <h3 id="res-estimate-photo-title">Photos of your home <span>(optional, up to four)</span></h3>
        <p id="res-estimate-photo-help">To help us prepare your free estimate faster, please upload or take clear photos of the areas you want cleaned. {service?service.photoHelp:'Show each applicable side of your house: front, back, left and right, including the windows and access around each side.'} Avoid including people or sensitive information.</p>
        <div className="resEstimatePhotoChoices">
          <div><label htmlFor="res-estimate-upload">Upload photos</label><input id="res-estimate-upload" type="file" multiple accept="image/jpeg,image/png,image/webp" aria-describedby="res-estimate-photo-help" disabled={busy||preparingPhotos||photos.length>=4} onChange={event=>{void choosePhotos(event.target.files);event.target.value=''}}/></div>
          <div><label htmlFor="res-estimate-camera">Take a photo</label><input id="res-estimate-camera" type="file" accept="image/*" capture="environment" aria-describedby="res-estimate-camera-help" disabled={busy||preparingPhotos||photos.length>=4} onChange={event=>{void choosePhotos(event.target.files);event.target.value=''}}/></div>
        </div>
        <p className="resEstimatePhotoFine" id="res-estimate-camera-help">On supported phones, Take a photo opens the rear camera. Photos are resized before upload and shared privately with Samson for your estimate. JPG, PNG or WebP.</p>
        {preparingPhotos&&<p role="status">Preparing your photos…</p>}
        {photoError&&<p role="alert">{photoError}</p>}
        {photos.length>0&&<ul className="resEstimatePhotoList">{photos.map((photo,index)=><li key={index}><img src={'data:'+photo.mime+';base64,'+photo.base64} alt={'Home photo '+(index+1)}/><span>{photo.name}</span><button type="button" disabled={busy||preparingPhotos} aria-label={'Remove home photo '+(index+1)} onClick={()=>{setPhotos(current=>current.filter((_,photoIndex)=>photoIndex!==index));setContactConsent(false)}}>Remove</button></li>)}</ul>}
      </section>
      <label className="estimateContact"><input type="checkbox" checked={contactConsent} onChange={event=>setContactConsent(event.target.checked)}/><span>{consent.text}</span></label>
      <button type="submit" disabled={!contactConsent||busy||preparingPhotos}>{busy?'Sending your request…':'Request my free estimate'}</button>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    <small>Your request is for a one-time residential cleaning estimate. Samson will confirm scope, price and scheduling with you.</small>
  </form>;
}
