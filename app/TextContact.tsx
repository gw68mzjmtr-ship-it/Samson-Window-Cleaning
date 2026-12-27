'use client';

import {useEffect,useRef,useState} from 'react';
import {MessageCircle,ArrowUpRight,Copy,Phone,X} from 'lucide-react';
import {maxTextMessageLength,samsonDisplayNumber,samsonTextNumber,textMessageLink} from './text-message';
import './text-contact.css';

const promptKey='samson-text-prompt-2026-12-24-v1';

export default function TextContact({topic,blocked=false}:{topic?:string;blocked?:boolean}){
 const [open,setOpen]=useState(false);
 const [message,setMessage]=useState(topic?'Hi Samson, I’d like to ask about '+topic.toLowerCase()+'.':'');
 const [notice,setNotice]=useState('');
 const launcher=useRef<HTMLButtonElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const autoAllowed=useRef(true);
 const live=useRef({blocked,open});live.current={blocked,open};

 function remember(){autoAllowed.current=false;try{sessionStorage.setItem(promptKey,'1');}catch{/* Manual texting remains available. */}}
 function close(){remember();setOpen(false);requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));}
 function toggle(){remember();if(open){close();return}setOpen(true);requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));}

 useEffect(()=>{
  try{if(sessionStorage.getItem(promptKey)){autoAllowed.current=false;return}}
  catch{autoAllowed.current=false;return}
  let visibleMs=0,last=performance.now();
  const clock=()=>{last=performance.now()};
  const engaged=(event:FocusEvent)=>{if(event.target instanceof Element&&event.target.closest('form'))remember()};
  document.addEventListener('visibilitychange',clock);
  document.addEventListener('focusin',engaged);
  const timer=window.setInterval(()=>{
   const now=performance.now(),elapsed=Math.min(Math.max(now-last,0),1500);last=now;
   if(document.visibilityState!=='visible'||!autoAllowed.current||live.current.blocked)return;
   visibleMs+=elapsed;
   if(visibleMs<30000||live.current.blocked||live.current.open)return;
   const active=document.activeElement;
   if(active instanceof HTMLElement&&(active.closest('form')||active.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"])')))return;
   if(document.querySelector('dialog[open],[role="dialog"][aria-modal="true"],.mockNav.open,details[open]'))return;
   const contact=document.querySelector('#quick-contact')?.getBoundingClientRect();
   if(contact&&contact.top<innerHeight&&contact.bottom>0){remember();return}
   try{sessionStorage.setItem(promptKey,'1');if(sessionStorage.getItem(promptKey)!=='1')throw Error()}
   catch{autoAllowed.current=false;return}
   autoAllowed.current=false;
   // Opening this small region never takes focus or blocks the rest of the page.
   setOpen(true);
  },500);
  return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',clock);document.removeEventListener('focusin',engaged)};
 },[]);

 useEffect(()=>{
  if(!open||blocked)return;
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();close()}};
  document.addEventListener('keydown',escape);
  return()=>document.removeEventListener('keydown',escape);
 },[open,blocked]);

 async function copy(){
  remember();
  if(!message.trim()){setNotice('Type a message first, then copy it.');return}
  try{await navigator.clipboard.writeText(message.trim());setNotice('Message copied. You can paste it into a text to '+samsonDisplayNumber+'.')}
  catch{setNotice('Select and copy your message, then paste it into a text to '+samsonDisplayNumber+'.')}
 }

 return <div className="tcWidget" hidden={blocked}>
  {open&&<aside id="samson-text-panel" className="tcPanel" aria-labelledby="samson-text-heading">
   <header><img className="tcBrandLogo" src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/><div><strong>SAMSON</strong><span>Let’s talk about your property.</span></div><button type="button" className="tcClose" aria-label="Close text box" onClick={close}><X size={19}/></button></header>
   <div className="tcBody"><p className="tcGreeting">Hi there. How can we help?</p><h2 id="samson-text-heading" ref={heading} tabIndex={-1}>Text Samson directly.</h2><p className="tcExplain">On supported devices, your message opens in your texting app. Review it and tap Send there.</p>
    <label htmlFor="samson-text-message">Your message<textarea id="samson-text-message" rows={3} maxLength={maxTextMessageLength} value={message} onChange={event=>{remember();setMessage(event.target.value);setNotice('')}} placeholder="What would you like cleaned?"/></label>
    <a className="tcSend" href={textMessageLink(message)} onClick={()=>{remember();setNotice('Your texting app should open. Review the message and tap Send there. If the message is missing, use Copy message below.')}}>Open text app <ArrowUpRight size={17}/></a>
    <div className="tcAlternatives"><button type="button" onClick={()=>void copy()}><Copy size={14}/>Copy message</button><a href={'tel:'+samsonTextNumber}><Phone size={14}/>{samsonDisplayNumber}</a></div>
    <p className="tcNotice" role="status" aria-live="polite">{notice}</p>
    <a className="tcCallback" href="/#quick-contact" onClick={()=>{remember();setOpen(false)}}>Prefer a call? Request a callback</a>
    <p className="tcPrivacy">Your draft stays on this page until you open your texting app or copy it. <a href="/privacy">Privacy</a></p>
   </div>
  </aside>}
  <button className="tcLauncher" ref={launcher} type="button" onClick={toggle} aria-controls="samson-text-panel" aria-expanded={open} aria-label={open?'Close text box':'Text Samson'}><MessageCircle size={21}/><span>Text Samson</span>{open?<X size={15}/>:null}</button>
 </div>;
}
