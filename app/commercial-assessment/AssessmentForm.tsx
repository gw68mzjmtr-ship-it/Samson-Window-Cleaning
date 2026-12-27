'use client';
import {useRef,useState,type FormEvent} from 'react';
import {commercialConsentForScope} from '../estimate-square-consent';
import {exteriorEstimateService,exteriorServiceForCommercialScope,type ExteriorEstimateServiceSlug} from '../estimate-services';
import {commercialAssessmentScopes} from './assessment-model';
import {intakePhone,reviewPhoneMessage} from '../intake-phone';
import './assessment-photos.css';

type AssessmentPhoto={name:string;mime:'image/jpeg';base64:string};
async function prepareAssessmentPhoto(file:File):Promise<AssessmentPhoto>{
 if(['image/heic','image/heif'].includes(file.type)||/\.(?:heic|heif)$/i.test(file.name))throw Error('HEIC photos are not supported yet. Upload a JPG, PNG or WebP version of your photo.');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('Choose a JPG, PNG or WebP photo smaller than 20 MB.');
 const bitmap=await createImageBitmap(file);
 try{
  if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>60000000)throw Error('This photo is too large. Choose a smaller image.');
  let scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');
  for(let pass=0;pass<4;pass++){
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const context=canvas.getContext('2d');if(!context)throw Error('Your browser could not prepare this photo. Try another image.');
   context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const quality of [.85,.7,.55,.4]){
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Your photo could not be prepared.')),'image/jpeg',quality));
    if(blob.size<=1024*1024){
     const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Your photo could not be read.'));reader.readAsDataURL(blob)});
     const name=file.name.replace(/\.[^.]+$/,'').replace(/[^A-Za-z0-9 _-]/g,'').trim().slice(0,80)||'Property';
     return {name:name+'.jpg',mime:'image/jpeg',base64:data.slice(data.indexOf(',')+1)};
    }
   }
   scale*=.65;
  }
  throw Error('This photo could not be made small enough. Choose another image.');
 }finally{bitmap.close()}
}
export default function AssessmentForm({initialService}:{initialService?:ExteriorEstimateServiceSlug}={}){
 const [scope,setScope]=useState<string>(exteriorEstimateService(initialService)?.label||'');
 const service=exteriorServiceForCommercialScope(scope),consent=commercialConsentForScope(scope);
 const [phoneReview,setPhoneReview]=useState(false);
 const [busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[error,setError]=useState(''),[contactConsent,setContactConsent]=useState(false),[website,setWebsite]=useState(''),[photos,setPhotos]=useState<AssessmentPhoto[]>([]),[preparingPhotos,setPreparingPhotos]=useState(false),[photoError,setPhotoError]=useState('');
 const attempt=useRef<{body:string;key:string}|null>(null),photoPreparation=useRef(false);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||saved||preparingPhotos||!contactConsent||!consent)return;
  const form=new FormData(event.currentTarget),fields=Object.fromEntries(['name','organization','email','phone','address','type','buildings','scope','frequency','timing','role','media','details'].map(key=>[key,String(form.get(key)||'')]));
  const phone=intakePhone(fields.phone);
  if(phone.error){setError(phone.error);return}
  const body=JSON.stringify({...fields,contactConsent,consentVersion:consent.version,website,photos});if(attempt.current?.body!==body)attempt.current={body,key:crypto.randomUUID()};
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/checkout/commercial-assessment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(body),requestKey:attempt.current.key})}),result=await response.json();
   if(!response.ok||!result.id)throw Error(result.error||'Your assessment request could not be confirmed. Please try again or contact Samson.');
   setSaved(true);
  }catch(failure){setError(failure instanceof Error?failure.message:'Your assessment request could not be confirmed. Please try again or contact Samson.')}finally{setBusy(false)}
 }
 async function choosePhotos(files:FileList|null){
  if(!files?.length||photoPreparation.current||busy||saved)return;const selected=Array.from(files);
  if(selected.length+photos.length>4){setPhotoError('You can send up to four photos. Remove a photo before adding another.');return}
  photoPreparation.current=true;setPreparingPhotos(true);setPhotoError('');
  try{const prepared:AssessmentPhoto[]=[];for(const file of selected)prepared.push(await prepareAssessmentPhoto(file));setPhotos(current=>[...current,...prepared]);setContactConsent(false)}catch(failure){setPhotoError(failure instanceof Error?failure.message:'Your photos could not be prepared. Please try another image.')}finally{photoPreparation.current=false;setPreparingPhotos(false)}
 }
 if(saved)return <section className="assessmentForm" role="status"><h2>Thank you for your assessment request!</h2><p>Your project details{photos.length?' and photos':''} have been received. Samson will be in touch within 24 hours to discuss your commercial or HOA project.</p><p>This is a free assessment request. We’ll confirm the scope, price and schedule directly with you.</p></section>;
 return <form className="assessmentForm commercialAssessmentForm" onSubmit={event=>void submit(event)}>
  <h2>Tell us about the project</h2><p>{service?service.label+' for a business or HOA. '+service.description:'Start with what you know. An exact window count isn’t needed for this first review.'}</p>
  <fieldset disabled={busy}><legend className="caSrOnly">Contact and project details</legend>
   <label aria-hidden="true" style={{position:'absolute',left:-10000}}>Leave blank<input tabIndex={-1} autoComplete="off" value={website} onChange={event=>setWebsite(event.target.value)}/></label>
   <div className="assessmentFields">
    <label>Your name<input name="name" autoComplete="name" required maxLength={100}/></label>
    <label>Business or HOA name<input name="organization" autoComplete="organization" required maxLength={160}/></label>
    <label>Email<input name="email" type="email" autoComplete="email" required maxLength={200}/></label>
    <label>Phone<input name="phone" type="tel" autoComplete="tel" required maxLength={50} onChange={event=>setPhoneReview(!!intakePhone(event.target.value).review)}/>{phoneReview&&<small role="status">{reviewPhoneMessage}</small>}</label>
    <label className="assessmentFull">Property address<input name="address" autoComplete="street-address" required maxLength={500}/></label>
    <label>Property type<select name="type" required defaultValue=""><option value="" disabled>Select a property type</option><option>Small commercial property</option><option>Larger single-story commercial building</option><option>HOA / community</option><option>Multiple commercial buildings</option><option>Other / unsure</option></select></label>
    <label>Buildings and stories<input name="buildings" placeholder="e.g. 2 buildings, 1 story each" maxLength={200}/></label>
    <label className="assessmentFull">Areas you want cleaned<select name="scope" required value={scope} onChange={event=>{setScope(event.target.value);setContactConsent(false)}}><option value="" disabled>Select the project scope</option>{commercialAssessmentScopes.map(option=><option key={option}>{option}</option>)}</select></label>
    <label>Service frequency<select name="frequency" defaultValue={initialService?'One-time':'Not sure yet'}><option>Not sure yet</option><option>One-time</option><option>Monthly</option><option>Twice monthly</option><option>Weekly</option><option>Quarterly / seasonal</option><option>Other recurring schedule</option></select></label>
    <label>Preferred timing<input name="timing" placeholder="e.g. next month; flexible" maxLength={200}/></label>
    <label className="assessmentFull">Your role / who approves the project<input name="role" placeholder="e.g. owner, property manager, HOA board" maxLength={200}/></label>
    <label className="assessmentFull">Photo or video links (optional)<textarea name="media" rows={2} placeholder="Paste shared photo, video or property-listing links" maxLength={1000}/><small>You can upload photos or take a photo below. Shared photo or video links are optional.</small></label>
    <label className="assessmentFull">Access and project details<textarea name="details" rows={4} placeholder={service?.placeholder||'Business hours, interior access, obstacles, special glass, approximate window quantity, or anything else we should know'} maxLength={2000}/></label>
   </div>
   <section className="caPhotos" aria-labelledby="ca-photo-title">
    <h3 id="ca-photo-title">Property photos <span>(optional, up to four)</span></h3>
    <p id="ca-photo-help">{service?service.photoHelp:'Show the glass, the sides or buildings you want cleaned, and the area we’ll work from.'} Clear photos help Samson review the project sooner. Avoid including people or sensitive information.</p>
    <div className="caPhotoChoices">
     <div><label htmlFor="commercial-assessment-upload">Upload photos</label><input id="commercial-assessment-upload" type="file" multiple accept="image/jpeg,image/png,image/webp" aria-describedby="ca-photo-help" disabled={busy||preparingPhotos||photos.length>=4} onChange={event=>{void choosePhotos(event.target.files);event.target.value=''}}/></div>
     <div><label htmlFor="commercial-assessment-camera">Take a photo</label><input id="commercial-assessment-camera" type="file" accept="image/*" capture="environment" aria-describedby="ca-camera-help" disabled={busy||preparingPhotos||photos.length>=4} onChange={event=>{void choosePhotos(event.target.files);event.target.value=''}}/></div>
    </div>
    <p id="ca-camera-help" className="caPhotoFine">On supported phones, Take a photo opens the rear camera. Photos are resized before upload and shared privately with Samson for your assessment. JPG, PNG or WebP.</p>
    {preparingPhotos&&<p role="status">Preparing your photos…</p>}{photoError&&<p role="alert">{photoError}</p>}
    {photos.length>0&&<ul className="caPhotoList">{photos.map((photo,index)=><li key={index}><img src={'data:'+photo.mime+';base64,'+photo.base64} alt={'Property photo '+(index+1)}/><span>{photo.name}</span><button type="button" disabled={busy||preparingPhotos} aria-label={'Remove property photo '+(index+1)} onClick={()=>{setPhotos(current=>current.filter((_,photoIndex)=>photoIndex!==index));setContactConsent(false)}}>Remove</button></li>)}</ul>}
   </section>
   <label className="caContact"><input type="checkbox" checked={contactConsent} disabled={!consent} onChange={event=>setContactConsent(event.target.checked)}/><span>{consent?.text||'Choose the project scope to review your contact permission.'}</span></label>
   <button type="submit" disabled={!contactConsent||!consent||busy||preparingPhotos}>{busy?'Sending your assessment request…':'Request my assessment'}</button>
  </fieldset>
  {error&&<p role="alert">{error}</p>}
  <small>Your assessment request is free. Samson will confirm scope, pricing and scheduling directly with you.</small>
 </form>;
}
