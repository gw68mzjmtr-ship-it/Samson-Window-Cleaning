'use client';
import {useEffect,useState} from 'react';
import type {CommercialAssessment} from '../assessment-model';
type Review={assessment:CommercialAssessment;photos:{id:string;mime:string}[];notificationStatus:string};
export default function CommercialReviewClient(){
 const [data,setData]=useState<Review|null>(null),[error,setError]=useState(''),[photos,setPhotos]=useState<string[]>([]);
 useEffect(()=>{let stopped=false;const urls:string[]=[];const params=new URLSearchParams(location.hash.slice(1)),id=params.get('id')||'',token=params.get('access')||'';
  void(async()=>{try{
   const headers={'X-Samson-Commercial-Review-Access':token},response=await fetch('/api/checkout/commercial-review?id='+encodeURIComponent(id),{headers,cache:'no-store'}),value=await response.json();if(!response.ok)throw Error(value.error);if(stopped)return;setData(value);
   for(const photo of value.photos){if(stopped)return;const image=await fetch('/api/checkout/commercial-review?id='+encodeURIComponent(id)+'&photo='+encodeURIComponent(photo.id),{headers,cache:'no-store'});if(!image.ok)throw Error('A property photo could not be opened.');const url=URL.createObjectURL(await image.blob());urls.push(url);if(stopped)URL.revokeObjectURL(url);else setPhotos([...urls])}
  }catch(failure){if(!stopped)setError(failure instanceof Error?failure.message:'The assessment could not be opened.')}})();
  return()=>{stopped=true;for(const url of urls)URL.revokeObjectURL(url)};
 },[]);
 return <main className="sfEnrollment"><a href="/">Samson Window Cleaning</a><p>PRIVATE OWNER REVIEW</p><h1>Commercial / HOA assessment</h1>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Opening the customer’s request…</p>}{data&&<>
  <section><h2>{data.assessment.organization}</h2><p>{data.assessment.name}</p><p><a href={'mailto:'+data.assessment.email}>{data.assessment.email}</a> · <a href={'tel:'+data.assessment.phone}>{data.assessment.phone}</a></p><p>{data.assessment.address}</p></section>
  <section><h2>Property and requested work</h2>{([['Property type','type'],['Buildings and stories','buildings'],['Areas to clean','scope'],['Requested frequency','frequency'],['Preferred timing','timing'],['Role / project approval contact','role'],['Shared photo or video links','media'],['Access and project details','details']] as const).map(([label,key])=><div key={key}><h3>{label}</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{data.assessment[key]||'Not provided'}</p></div>)}</section>
  <section><h2>Property photos</h2>{data.photos.length===0?<p>No photos were uploaded. Contact the customer to review their glass and access.</p>:<><p>{data.photos.length} optional {data.photos.length===1?'photo':'photos'} uploaded. Open a photo to see it in full.</p><div className="sfReviewPhotos">{photos.map((url,index)=><a href={url} key={url} target="_blank" rel="noreferrer"><img src={url} alt={'Property photo '+(index+1)}/></a>)}</div></>}</section>
  <section><h2>Follow up with the customer</h2><p>Review the glass, access, scope and service frequency, then prepare a proposal and arrange scheduling directly. The customer was told Samson will be in touch within 24 hours.</p><p><a href={'mailto:'+data.assessment.email}>Email the customer</a> · <a href={'tel:'+data.assessment.phone}>Call the customer</a></p></section>
 </>}</main>;
}
