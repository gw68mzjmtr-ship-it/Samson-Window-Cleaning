'use client';
import {useEffect,useState} from 'react';
import type {ResidentialEstimate} from '../estimate-model';
type SquareCustomerSync={status:'none'|'queued'|'syncing'|'synced'|'review_required';customerId?:string;notice?:string;syncedAt?:string};
type Review={estimate:ResidentialEstimate;photos:{id:string;mime:string}[];notificationStatus:string;squareCustomer?:SquareCustomerSync};
const squareCustomerStatusText={none:'Customer sync is not queued for this request.',queued:'Contact and estimate details are queued for Square sync.',syncing:'Syncing contact and estimate details to Square…',synced:'Contact and estimate details are synced to Square.',review_required:'Square customer sync needs owner review.'};
export default function ResidentialReviewClient(){
 const [data,setData]=useState<Review|null>(null),[error,setError]=useState(''),[photos,setPhotos]=useState<string[]>([]);
 useEffect(()=>{let stopped=false;const urls:string[]=[];const params=new URLSearchParams(location.hash.slice(1)),id=params.get('id')||'',token=params.get('access')||'';
  void(async()=>{try{
   const headers={'X-Samson-Residential-Review-Access':token},response=await fetch('/api/checkout/residential-review?id='+encodeURIComponent(id),{headers,cache:'no-store'}),value=await response.json();if(!response.ok)throw Error(value.error);if(stopped)return;setData(value);
   for(const photo of value.photos){const image=await fetch('/api/checkout/residential-review?id='+encodeURIComponent(id)+'&photo='+encodeURIComponent(photo.id),{headers,cache:'no-store'});if(!image.ok)throw Error('A house photo could not be opened.');const url=URL.createObjectURL(await image.blob());urls.push(url);if(stopped)URL.revokeObjectURL(url);else setPhotos([...urls])}
  }catch(failure){if(!stopped)setError(failure instanceof Error?failure.message:'The estimate could not be opened.')}})();
  return()=>{stopped=true;for(const url of urls)URL.revokeObjectURL(url)};
 },[]);
 useEffect(()=>{
  if(!['queued','syncing'].includes(data?.squareCustomer?.status||''))return;
  const params=new URLSearchParams(location.hash.slice(1)),id=params.get('id')||'',token=params.get('access')||'';if(!id||!token)return;
  let stopped=false;const timer=setInterval(()=>{void(async()=>{try{const response=await fetch('/api/checkout/residential-review?id='+encodeURIComponent(id),{headers:{'X-Samson-Residential-Review-Access':token},cache:'no-store'}),value=await response.json();if(response.ok&&!stopped)setData(value)}catch{}})()},15000);
  return()=>{stopped=true;clearInterval(timer)};
 },[data?.squareCustomer?.status]);
 return <main className="sfEnrollment"><a href="/">Samson Window Cleaning</a><p>PRIVATE OWNER REVIEW</p><h1>Residential free-estimate request</h1>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Opening the customer’s request…</p>}{data&&<>
  <section><h2>{data.estimate.customer.name}</h2><p><a href={'mailto:'+data.estimate.customer.email}>{data.estimate.customer.email}</a> · <a href={'tel:'+data.estimate.customer.phone}>{data.estimate.customer.phone}</a></p><p>{[data.estimate.customer.street,data.estimate.customer.city,data.estimate.customer.state,data.estimate.customer.zip].join(', ')}</p><p>Requested service · {({'exterior':'Exterior windows','inside-and-out':'Interior and exterior windows','unsure':'Help choosing services'})[data.estimate.scope]}</p><p style={{whiteSpace:'pre-wrap'}}>{data.estimate.details||'No additional property notes were provided.'}</p></section>
  <section><h2>House photos</h2>{data.photos.length===0?<p>No photos were uploaded. Contact the customer to review their windows and access.</p>:<><p>{data.photos.length} optional {data.photos.length===1?'photo':'photos'} uploaded. Open a photo to see it in full.</p><div className="sfReviewPhotos">{photos.map((url,index)=><a href={url} key={url} target="_blank" rel="noreferrer"><img src={url} alt={'House photo '+(index+1)}/></a>)}</div></>}</section>
  <section><h2>Square customer</h2><p role="status">{squareCustomerStatusText[data.squareCustomer?.status||'none']}</p>{data.squareCustomer?.customerId&&<p>Square customer ID · <code>{data.squareCustomer.customerId}</code></p>}{data.squareCustomer?.status==='synced'&&data.squareCustomer.syncedAt&&Number.isFinite(Date.parse(data.squareCustomer.syncedAt))&&<p>Synced {new Date(data.squareCustomer.syncedAt).toLocaleString('en-US',{timeZone:'America/New_York'})} Eastern.</p>}{data.squareCustomer?.notice&&<p>{data.squareCustomer.notice}</p>}<p>This is an estimate lead. Saving contact and estimate details in Square does not approve a price, take payment or book a cleaning. Confirm the one-time estimate and schedule directly with the customer.</p></section>
  <section><h2>Follow up with the customer</h2><p>Confirm the scope, prepare the one-time estimate and arrange the cleaning directly. The customer was thanked and told Samson will be in touch within 24 hours.</p><p><a href={'mailto:'+data.estimate.customer.email}>Email the customer</a> · <a href={'tel:'+data.estimate.customer.phone}>Call the customer</a></p></section>
 </>}</main>
}
