'use client';

import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import {ArrowRight,X} from 'lucide-react';
import './new-year-offer.css';

const sessionKey='samson-new-year-commercial-offer-2026-12-v1';

export default function NewYearOffer({blocked=false,onOpenChange}:{blocked?:boolean;onOpenChange:(open:boolean)=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const previousFocus=useRef<HTMLElement|null>(null);
 const attempted=useRef(false);
 const [ready,setReady]=useState(false);
 const [open,setOpen]=useState(false);

 function show(){
  if(!dialog.current||dialog.current.open||blocked)return;
  previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dialog.current.showModal();
  setOpen(true);
  attempted.current=true;
  try{sessionStorage.setItem(sessionKey,'1')}catch{/* Manual viewing stays available. */}
 }

 useEffect(()=>{
  if(!ready||blocked||attempted.current)return;
  attempted.current=true;
  try{
   if(sessionStorage.getItem(sessionKey))return;
   sessionStorage.setItem(sessionKey,'1');
   if(sessionStorage.getItem(sessionKey)!=='1')return;
  }catch{return}
  const active=document.activeElement;
  if((location.hash&&location.hash!=='#home')||document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]')||(active instanceof Element&&active.closest('form,input,textarea,select,[contenteditable="true"]')))return;
  previousFocus.current=active instanceof HTMLElement?active:null;
  dialog.current?.showModal();
  setOpen(true);
 },[ready,blocked]);

 useEffect(()=>{
  if(!open)return;
  const previousOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  onOpenChange(true);
  return()=>{
   document.body.style.overflow=previousOverflow;
   onOpenChange(false);
   const target=previousFocus.current;
   if(target&&target!==document.body&&target.isConnected)target.focus({preventScroll:true});
   else trigger.current?.focus({preventScroll:true});
  };
 },[open,onOpenChange]);

 return <>
  <button className="nyOfferTrigger" type="button" ref={trigger} onClick={show} aria-haspopup="dialog" aria-controls="samson-new-year-offer"><span>NEW YEAR SPECIAL</span><strong>10% off commercial window cleaning</strong><span className="nyOfferView">View offer <ArrowRight size={15} aria-hidden="true"/></span></button>
  <dialog id="samson-new-year-offer" className="nyOfferDialog" ref={dialog} aria-labelledby="ny-offer-heading" aria-describedby="ny-offer-description" onClose={()=>setOpen(false)} onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close()}} onKeyDown={event=>{
   if(event.key!=='Tab')return;
   const controls=event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]');
   const first=controls[0],last=controls[controls.length-1];
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
  }}>
   <article className="nyOfferCard">
    <header><div><p>NEW YEAR SPECIAL</p><h2 id="ny-offer-heading">Commercial window cleaning</h2></div><button type="button" onClick={()=>dialog.current?.close()} aria-label="Close New Year offer" autoFocus><X size={23} aria-hidden="true"/></button></header>
    <Image src="/samson-new-year-commercial-coupon.png" alt="Samson New Year special: 10% off commercial window cleaning. A Samson technician in a black polo and khaki pants uses a water-fed pole." width={1672} height={941} unoptimized loading="eager" onLoad={()=>setReady(true)}/>
    <div className="nyOfferDetails"><p id="ny-offer-description">Mention this offer when you sign up or request an estimate. Samson will confirm your price before payment.</p><div className="nyOfferActions"><a href="/storefront-pricing">Storefront subscriptions <ArrowRight size={18} aria-hidden="true"/></a><a href="/commercial-assessment">Commercial &amp; HOA estimate <ArrowRight size={18} aria-hidden="true"/></a></div><button className="nyOfferContinue" type="button" onClick={()=>dialog.current?.close()}>Continue browsing</button></div>
   </article>
  </dialog>
 </>;
}
