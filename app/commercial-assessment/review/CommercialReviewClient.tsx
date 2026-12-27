'use client';
import {useEffect,useState} from 'react';
import type {CommercialAssessment} from '../assessment-model';
type SquareCustomerSync={status:'none'|'queued'|'syncing'|'synced'|'review_required';customerId?:string;notice?:string;syncedAt?:string};
type Review={assessment:CommercialAssessment;photos:{id:string;mime:string}[];notificationStatus:string;squareCustomer?:SquareCustomerSync};
const squareCustomerStatusText={none:'Customer sync is not queued for this request.',queued:'Contact and property details are queued for Square sync.',syncing:'Syncing contact and property details to Square…',synced:'Contact and property details are synced to Square.',review_required:'Square customer sync needs owner review.'};
export default function CommercialReviewClient(){
 const [data,setData]=useState<Review|null>(null),[error,setError]=useState(''),[photos,setPhotos]=useState<string[]>([]);
 useEffect(()=>{let stopped=false;const urls:string[]=[];const params=new URLSearchParams(location.hash.slice(1)),id=params.get('id')||'',token=params.get('access')||'';
  void(async()=>{try{
   const headers={'X-Samson-Commercial-Review-Access':token},response=await fetch('/api/checkout/commercial-review?id='+encodeURIComponent(id),{headers,cache:'no-store'}),value=await response.json();if(!response.ok)throw Error(value.error);if(stopped)return;setData(value);
   for(const photo of value.photos){if(stopped)return;const image=await fetch('/api/checkout/commercial-review?id='+encodeURIComponent(id)+'&photo='+encodeURIComponent(photo.id),{headers,cache:'no-store'});if(!image.ok)throw Error('A property photo could not be opened.');const url=URL.createObjectURL(await image.blob());urls.push(url);if(stopped)URL.revokeObjectURL(url);else setPhotos([...urls])}
  }catch(failure){if(!stopped)setError(failure instanceof Error?failure.message:'The assessment could not be opened.')}})();
  return()=>{stopped=true;for(const url of urls)URL.revokeObjectURL(url)};
 },[]);
 useEffect(()=>{
  if(!['queued','syncing'].includes(data?.squareCustomer?.status||''))return;
  const params=new URLSearchParams(location.hash.slice(1)),id=params.get('id')||'',token=params.get('access')||'';if(!id||!token)return;
  let stopped=false;const timer=setInterval(()=>{void(async()=>{try{const response=await fetch('/api/checkout/commercial-review?id='+encodeURIComponent(id),{headers:{'X-Samson-Commercial-Review-Access':token},cache:'no-store'}),value=await response.json();if(response.ok&&!stopped)setData(value)}catch{}})()},15000);
  return()=>{stopped=true;clearInterval(timer)};
 },[data?.squareCustomer?.status]);
 return <main className="sfEnrollment"><a href="/">Samson Window Cleaning</a><p>PRIVATE OWNER REVIEW</p><h1>Commercial / HOA assessment</h1>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Opening the customer’s request…</p>}{data&&<>
  <section><h2>{data.assessment.organization}</h2><p>{data.assessment.name}</p><p><a href={'mailto:'+data.assessment.email}>{data.assessment.email}</a> · <a href={'tel:'+data.assessment.phone}>{data.assessment.phone}</a></p><p>{data.assessment.address}</p></section>
  <section><h2>Property and requested work</h2>{([['Property type','type'],['Buildings and stories','buildings'],['Areas to clean','scope'],['Requested frequency','frequency'],['Preferred timing','timing'],['Role / project approval contact','role'],['Shared photo or video links','media'],['Access and project details','details']] as const).map(([label,key])=><div key={key}><h3>{label}</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{data.assessment[key]||'Not provided'}</p></div>)}</section>
  <section><h2>Property photos</h2>{data.photos.length===0?<p>No photos were uploaded. Contact the customer to review the cleaning areas and access.</p>:<><p>{data.photos.length} optional {data.photos.length===1?'photo':'photos'} uploaded. Open a photo to see it in full.</p><div className="sfReviewPhotos">{photos.map((url,index)=><a href={url} key={url} target="_blank" rel="noreferrer"><img src={url} alt={'Property photo '+(index+1)}/></a>)}</div></>}</section>
  <section><h2>Square customer</h2><p role="status">{squareCustomerStatusText[data.squareCustomer?.status||'none']}</p>{data.squareCustomer?.customerId&&<p>Square customer ID · <code>{data.squareCustomer.customerId}</code></p>}{data.squareCustomer?.status==='synced'&&data.squareCustomer.syncedAt&&Number.isFinite(Date.parse(data.squareCustomer.syncedAt))&&<p>Synced {new Date(data.squareCustomer.syncedAt).toLocaleString('en-US',{timeZone:'America/New_York'})} Eastern.</p>}{data.squareCustomer?.notice&&<p>{data.squareCustomer.notice}</p>}<p>This is an assessment lead. Saving contact and property details in Square does not confirm a price, take payment or start automatic billing. Review the scope and prepare the proposal directly with the customer.</p></section>
  <section><h2>Follow up with the customer</h2><p>Review the cleaning areas, access, scope and service frequency, then prepare a proposal and arrange scheduling directly. The customer was told Samson will be in touch within 24 hours.</p><p><a href={'mailto:'+data.assessment.email}>Email the customer</a> · <a href={'tel:'+data.assessment.phone}>Call the customer</a></p></section>
 </>}</main>;
}
