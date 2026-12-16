'use client';
import {useEffect,useState} from 'react';
import OwnerPlanReview,{agreementEmailStatusText,type AgreementEmailStatus} from '../../checkout/OwnerPlanReview';
import type {StorefrontSignup} from '../../storefront-signup-model';
type SquareCustomerSync={status:'none'|'queued'|'syncing'|'synced'|'review_required';customerId?:string;notice?:string;syncedAt?:string};
const planMessages={
 queued:'The latest plan details are waiting for Square.',
 paused:'Plan updates are paused. Check the Square connection settings.',
 unavailable:'The plan sync status is unavailable. Refresh to check again.',
 synced:'Square has the latest approved plan and enrollment status.',
 review_required:'The Square plan note needs review. Compare the customer details and notes before editing.'
};
type Review={squarePlan?:keyof typeof planMessages;signup:StorefrontSignup;photos:{id:string;mime:string}[];squareCustomer?:SquareCustomerSync;enrollment?:{status:string;link:string;notice?:string;subscriptionId?:string;paymentId?:string;emailStatus?:string;emailSentAt?:string}};
const squareCustomerStatusText={none:'Customer contact sync has not started.',queued:'Customer contact details are queued for Square sync.',syncing:'Syncing customer contact details to Square…',synced:'Customer contact details are synced to Square.',review_required:'Square customer sync needs owner review.'};
export default function ReviewClient(){
 const [data,setData]=useState<Review|null>(null),[access,setAccess]=useState(''),[error,setError]=useState(''),[photos,setPhotos]=useState<string[]>([]),[squareReady,setSquareReady]=useState(''),[copied,setCopied]=useState(false);
 async function approved(value:{link:string;emailStatus?:AgreementEmailStatus}){
  setCopied(false);setError('');
  setData(current=>current?{...current,enrollment:{status:'approved',link:value.link,emailStatus:value.emailStatus}}:current);
  try{const id=new URLSearchParams(location.hash.slice(1)).get('id')||'',response=await fetch('/api/checkout/review?id='+encodeURIComponent(id),{headers:{'X-Samson-Review-Access':access},cache:'no-store'}),current=await response.json();if(!response.ok)throw Error();setData(current)}catch{setError('Your approval was saved. The current agreement status could not be refreshed; keep the customer link shown below.')}
 }
 async function copyCurrentLink(){if(!data?.enrollment?.link)return;try{await navigator.clipboard.writeText(data.enrollment.link);setCopied(true)}catch{setError('Select and copy the private customer link shown below.')}}
 async function checkSquare(){setSquareReady('Checking Square…');try{const id=new URLSearchParams(location.hash.slice(1)).get('id')||'',response=await fetch('/api/checkout/review?id='+encodeURIComponent(id)+'&check=square',{headers:{'X-Samson-Review-Access':access},cache:'no-store'}),value=await response.json();setSquareReady(value.ready?'Square is ready for card payments and automatic monthly billing.':value.error||'Square needs review.')}catch{setSquareReady('The Square connection could not be checked.')}}
 useEffect(()=>{let canceled=false;const urls:string[]=[];const params=new URLSearchParams(location.hash.slice(1)),id=params.get('id')||'',token=params.get('access')||'';setAccess(token);
 void(async()=>{try{const response=await fetch('/api/checkout/review?id='+encodeURIComponent(id),{headers:{'X-Samson-Review-Access':token},cache:'no-store'}),value=await response.json();if(!response.ok)throw Error(value.error);if(canceled)return;setData(value);for(const photo of value.photos){const image=await fetch('/api/checkout/review?id='+encodeURIComponent(id)+'&photo='+encodeURIComponent(photo.id),{headers:{'X-Samson-Review-Access':token},cache:'no-store'});if(!image.ok)throw Error('A photo could not be loaded');const url=URL.createObjectURL(await image.blob());urls.push(url);if(!canceled)setPhotos([...urls])}}catch(e){if(!canceled)setError(e instanceof Error?e.message:'The signup could not be loaded')}})();return()=>{canceled=true;for(const url of urls)URL.revokeObjectURL(url)};
 },[]);
 useEffect(()=>{
  const emailPending=['queued','sending'].includes(data?.enrollment?.emailStatus||''),customerPending=['queued','syncing'].includes(data?.squareCustomer?.status||'');
  if(!access||(!emailPending&&!customerPending&&!(data?.squarePlan==='queued'&&data?.squareCustomer?.status==='synced')))return;
  let canceled=false;const id=new URLSearchParams(location.hash.slice(1)).get('id')||'';
  const timer=setInterval(()=>{void(async()=>{try{const response=await fetch('/api/checkout/review?id='+encodeURIComponent(id),{headers:{'X-Samson-Review-Access':access},cache:'no-store'}),current=await response.json();if(response.ok&&!canceled)setData(current)}catch{}})()},15000);
  return()=>{canceled=true;clearInterval(timer)};
 },[access,data?.enrollment?.emailStatus,data?.squareCustomer?.status,data?.squarePlan]);
 return <main className="sfEnrollment">
  <a href="/">Samson Window Cleaning</a><p>PRIVATE OWNER REVIEW</p><h1>Confirm the storefront plan</h1>
  {error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Opening your private review…</p>}
  {data&&<>
   <section><h2>{data.signup.customer.businessName}</h2>
    <p>{data.signup.customer.name} · <a href={'mailto:'+data.signup.customer.email}>{data.signup.customer.email}</a> · <a href={'tel:'+data.signup.customer.phone}>{data.signup.customer.phone}</a></p>
    <p>{[data.signup.customer.street,data.signup.customer.city,data.signup.customer.state,data.signup.customer.zip].join(', ')}</p>
    <ul>{data.signup.estimate.services.map((item,i)=><li key={i}>{item}</li>)}</ul>
    <div className="sfReviewPhotos">{photos.map((url,i)=><a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={'Storefront photo '+(i+1)}/></a>)}</div>
    {data.photos.length===0&&<p>No storefront photos were uploaded.</p>}
   </section>
   <section><h2>Square customer</h2><p role="status">{squareCustomerStatusText[data.squareCustomer?.status||'none']}</p>{data.squareCustomer?.customerId&&<p>Square customer ID · <code>{data.squareCustomer.customerId}</code></p>}{data.squareCustomer?.status==='synced'&&data.squareCustomer.syncedAt&&Number.isFinite(Date.parse(data.squareCustomer.syncedAt))&&<p>Synced {new Date(data.squareCustomer.syncedAt).toLocaleString('en-US',{timeZone:'America/New_York'})} Eastern.</p>}{data.squareCustomer?.notice&&<p>{data.squareCustomer.notice}</p>}{data.squarePlan&&data.squareCustomer?.status==='synced'&&<p role="status">{planMessages[data.squarePlan]}</p>}<p>A contact signup does not authorize billing. Billing requires your plan approval, the customer’s signed Subscription and payment authorization, and their actual payment.</p></section>
   <section><button className="sfEnrollSecondary" type="button" onClick={()=>void checkSquare()}>Check Square payment connection</button>{squareReady&&<p role="status">{squareReady}</p>}</section>
   {data.enrollment&&<section><h2>Current agreement</h2><p>Status · {data.enrollment.status}</p><p role="status">{agreementEmailStatusText(data.enrollment.emailStatus)}{data.enrollment.emailStatus==='sent'&&data.enrollment.emailSentAt?' '+new Date(data.enrollment.emailSentAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' Eastern.':''}</p>{data.enrollment.notice&&<p>{data.enrollment.notice}</p>}<p><a href={data.enrollment.link} target="_blank" rel="noreferrer">Open the customer’s agreement</a></p><label style={{display:'grid',gap:8}}>Private customer link<input aria-label="Private customer agreement link" type="text" readOnly value={data.enrollment.link} onFocus={event=>event.target.select()} style={{width:'100%',minWidth:0,padding:12,border:'1px solid #94a3b8',borderRadius:8,background:'#0a111c',color:'#fff',fontSize:16}}/></label><button className="sfEnrollSecondary" type="button" onClick={()=>void copyCurrentLink()}>{copied?'Customer link copied':'Copy private customer link'}</button><p>Keep this link for customer follow-up. Keep your owner review link private.</p>{data.enrollment.paymentId&&<p>Initial Square payment · {data.enrollment.paymentId}</p>}{data.enrollment.subscriptionId&&<p>Square subscription · {data.enrollment.subscriptionId}</p>}</section>}
   {(!data.enrollment||['approved','signed'].includes(data.enrollment.status))&&<OwnerPlanReview signup={data.signup} access={access} onApproved={value=>void approved(value)}/>}
  </>}
 </main>
}
