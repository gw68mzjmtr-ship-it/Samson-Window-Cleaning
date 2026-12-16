'use client';

import {useId,useState} from 'react';
import {useRouter} from 'next/navigation';

const destinations={residential:'/residential-estimate',storefront:'/storefront-pricing',commercial:'/commercial-assessment'} as const;
type Service=keyof typeof destinations;
const services:readonly {id:Service;name:string;image:string;tag:string;description:string}[]=[
 {id:'residential',name:'Residential Home',image:'/Residential%20Homes.png',tag:'FREE ESTIMATE',description:'One-time window cleaning for your home. Share your property details for a free estimate.'},
 {id:'storefront',name:'Storefront',image:'/Storefront%20for%20exterior%20window%20cleanng%20section.png',tag:'RECURRING CLEANING PLANS',description:'Regular exterior window cleaning for shops, restaurants and small businesses. Choose the plan that fits.'},
 {id:'commercial',name:'Large Commercial / HOA',image:'/Commercial%20Properties.png',tag:'PROJECT ASSESSMENT',description:'Larger properties, shared facilities and HOA common areas. Request an assessment for a proposal.'},
];

export default function ServiceChoice(){
 const router=useRouter(),groupId=useId();
 const [selected,setSelected]=useState<Service|null>(null);
 function next(){if(selected)router.push(destinations[selected])}
 return <section className="gsChoice" aria-label="Choose your window cleaning service">
  <fieldset className="gsFieldset" aria-describedby={groupId+'-hint'}>
   <legend className="gsSrOnly">Select your property type</legend>
   <div className="gsGrid">
    {services.map(service=>{
     const inputId=groupId+'-'+service.id;
     return <div className="gsOption" key={service.id}>
      <input className="gsRadio" id={inputId} name={groupId} type="radio" value={service.id} checked={selected===service.id} onChange={()=>setSelected(service.id)} aria-labelledby={inputId+'-title'} aria-describedby={inputId+'-description'}/>
      <label className="gsCard" htmlFor={inputId} data-selected={selected===service.id}>
       <span className="gsImage"><img src={service.image} alt="" loading="lazy"/></span>
       <span className="gsCardBody"><span className="gsCardTag">{service.tag}</span><span className="gsCardTitle" id={inputId+'-title'}>{service.name}</span><span className="gsCardDescription" id={inputId+'-description'}>{service.description}</span></span>
      </label>
     </div>;
    })}
   </div>
  </fieldset>
  <div className="gsContinue">
   <p id={groupId+'-hint'}>Select one option, then continue.</p>
   <button className="gsNext" type="button" disabled={!selected} onClick={next}>Next <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none"><path d="M4 12h15m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
  </div>
 </section>;
}
