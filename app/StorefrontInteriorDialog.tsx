'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Check,Minus,Plus,ShieldCheck,X} from 'lucide-react';
import {calculateCommercialQuote,interiorPanes,schedules,storefrontPlans,storefrontLadderFee,type InteriorCadence} from './commercial-pricing';
import type {StorefrontSelection} from './storefront-model';
import {useCheckoutApproval} from './checkout/useCheckoutApproval';
import './storefront-interior-dialog.css';

type Props={open:boolean;selection:StorefrontSelection;busy:boolean;error:string;onClose:()=>void;onSubmit:(selection:StorefrontSelection)=>void|Promise<void>};
const money=(amount:number)=>amount.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2});
const copySelection=(selection:StorefrontSelection):StorefrontSelection=>({...selection,quantities:[...selection.quantities],subscriptionConsent:false});

export default function StorefrontInteriorDialog({open,selection,busy,error,onClose,onSubmit}:Props){
 const dialog=useRef<HTMLDialogElement>(null),previousFocus=useRef<HTMLElement|null>(null),detailsTitle=useRef<HTMLHeadingElement>(null),offerButton=useRef<HTMLButtonElement>(null),errorBox=useRef<HTMLDivElement>(null),submission=useRef<StorefrontSelection|null>(null),submitLock=useRef(false);
 const actions=useRef({onClose,onSubmit});
 const [base,setBase]=useState(()=>copySelection(selection)),[view,setView]=useState<'offer'|'details'>('offer'),[quantities,setQuantities]=useState(()=>[...selection.quantities]),[cadence,setCadence]=useState<InteriorCadence>(selection.cadence),[ladder,setLadder]=useState(selection.ladder),[sending,setSending]=useState(false),[attempted,setAttempted]=useState(false),[localError,setLocalError]=useState('');
 const waiting=busy||sending;
 const quote=calculateCommercialQuote(base.planIndex,base.scheduleIndex,quantities,cadence,ladder),exterior=calculateCommercialQuote(base.planIndex,base.scheduleIndex,[0,0,0,0,0],'once',false);
 const reviewKey=JSON.stringify([base.planIndex,base.scheduleIndex,quantities,cadence,ladder,quote.monthly,quote.oneTime]);
 const [approved,setApproved]=useCheckoutApproval(reviewKey);
 useEffect(()=>{actions.current={onClose,onSubmit}},[onClose,onSubmit]);
 useEffect(()=>{
  const element=dialog.current;if(!element)return;
  if(!open){if(element.open)element.close();return}
  previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const priorOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  setBase(copySelection(selection));setView(selection.quantities.some(count=>count>0)?'details':'offer');setQuantities([...selection.quantities]);setCadence(selection.cadence);setLadder(selection.ladder);setApproved(false);setAttempted(false);setSending(false);setLocalError('');submission.current=null;submitLock.current=false;
  if(!element.open)element.showModal();
  const frame=requestAnimationFrame(()=>{if(element.open)offerButton.current?.focus()});
  return()=>{cancelAnimationFrame(frame);if(element.open)element.close();document.body.style.overflow=priorOverflow;if(previousFocus.current?.isConnected)previousFocus.current.focus()};
  // The parent freezes the selected exterior plan and customer details while this dialog is open.
  // Reopening uses any choice restored by the parent; request errors do not reset it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[open]);
 useEffect(()=>{if(open){if(view==='details')detailsTitle.current?.focus();else offerButton.current?.focus()}},[open,view]);
 useEffect(()=>{if(open&&(error||localError))errorBox.current?.focus()},[open,error,localError]);

 function close(){if(!waiting)actions.current.onClose()}
 function quantity(index:number,value:number){if(waiting||attempted)return;setQuantities(current=>current.map((count,position)=>position===index?Math.max(0,Math.min(100,Math.floor(Number.isFinite(value)?value:0))):count))}
 async function submit(next:StorefrontSelection){
  if(waiting||submitLock.current)return;
  const frozen=submission.current||copySelection(next);submission.current=frozen;setAttempted(true);setLocalError('');submitLock.current=true;setSending(true);
  try{await actions.current.onSubmit(copySelection(frozen))}catch{setLocalError('Your request could not be confirmed. Try sending this request again, or close this window to review your details.')}
  finally{submitLock.current=false;setSending(false)}
 }
 function skip(){setQuantities([0,0,0,0,0]);setCadence('once');setLadder(false);setApproved(false);setView('offer');void submit({...base,quantities:[0,0,0,0,0],cadence:'once',ladder:false,subscriptionConsent:false})}
 function add(){if((!approved||!quote.count)&&!attempted)return;void submit({...base,quantities:[...quantities],cadence,ladder,subscriptionConsent:false})}

 return <dialog className="sidDialog" ref={dialog} aria-labelledby="storefront-interior-title" aria-describedby="storefront-interior-intro" onCancel={event=>{event.preventDefault();close()}}>
  <header className="sidHeader"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning" width={200} height={74}/><button className="sidClose" type="button" aria-label="Close optional interior cleaning" disabled={waiting} onClick={close}><X size={22}/></button></header>
  <div className="sidScroll">
   <p className="sidEyebrow">OPTIONAL INTERIOR CLEANING</p>
   <h2 id="storefront-interior-title">{view==='offer'?<>Would you like to add<br/><span>interior windows?</span></>:<>Make the inside<br/><span>shine too.</span></>}</h2>
   <p className="sidIntro" id="storefront-interior-intro">Your plan covers exterior storefront glass. Interior cleaning is optional. Choose what works for your business.</p>
   <div className="sidExterior"><div><span className="sidExteriorIcon"><ShieldCheck size={22}/></span><p><strong>{storefrontPlans[base.planIndex].name} exterior</strong><span>{storefrontPlans[base.planIndex].panels} · {schedules[base.scheduleIndex].label} cleaning</span></p></div><p className="sidExteriorPrice">{money(exterior.monthly)}<span>/ month before tax</span></p></div>
   {view==='offer'?<div className="sidOffer">
    <div className="sidOptionalNote"><Check size={20}/><p>Exterior-only service is ready for Samson’s review. You can finish your signup with your current plan.</p></div>
    <button className="sidPrimary" type="button" ref={offerButton} disabled={waiting} onClick={skip}>{waiting?'Sending your request…':attempted?'Try sending your exterior-only request again':'No thanks — keep exterior only'}</button>
    <button className="sidSecondary" type="button" disabled={waiting||attempted} onClick={()=>setView('details')}>Yes, add interior cleaning</button>
    <p className="sidFine">Interior cleaning requires access arranged through you or your staff. If availability varies, keep your plan exterior-only and request interiors when needed. Samson confirms your services, access and final price before you sign an agreement and pay.</p>
   </div>:<>
    <button className="sidBack" type="button" disabled={waiting||attempted} onClick={()=>setView('offer')}><ArrowLeft size={16}/>Back to exterior-only choice</button>
    <section className="sidPaneSection" aria-labelledby="sid-pane-title"><h3 id="sid-pane-title" tabIndex={-1} ref={detailsTitle}>Choose your interior panes</h3><p className="sidHelp">Prices are per pane, per interior cleaning. Count each separately framed piece of glass once.</p>
     <div className="sidPaneGrid">{interiorPanes.map((pane,index)=><article className="sidPane" key={pane.name}>
      <div className="sidPaneVisual" aria-hidden="true"><span style={{width:pane.width,height:pane.height}}><i/></span></div><h4>{pane.name}</h4><p className="sidPanePrice">{money(pane.price)} <span>each</span></p><p className="sidPaneArea">{pane.area}</p><p className="sidPaneExample">{pane.example}</p>
      <div className="sidQuantity"><button type="button" disabled={waiting||attempted||quantities[index]===0} aria-label={'Remove one '+pane.name.toLowerCase()+' interior pane'} onClick={()=>quantity(index,quantities[index]-1)}><Minus size={17}/></button><input aria-label={pane.name+' interior pane quantity'} type="number" inputMode="numeric" min={0} max={100} step={1} value={quantities[index]} disabled={waiting||attempted} onChange={event=>quantity(index,Number(event.target.value))}/><button type="button" disabled={waiting||attempted||quantities[index]===100} aria-label={'Add one '+pane.name.toLowerCase()+' interior pane'} onClick={()=>quantity(index,quantities[index]+1)}><Plus size={17}/></button></div>
     </article>)}</div>
    </section>
    <fieldset className="sidCadence" disabled={waiting||attempted}><legend>How often would you like the inside cleaned?</legend><label className={cadence==='once'?'sidSelected':''}><input type="radio" name="sid-interior-frequency" checked={cadence==='once'} onChange={()=>setCadence('once')}/><span><strong>Just this once</strong>One interior cleaning added to your first service. We’ll confirm access with you.</span></label><label className={cadence==='every'?'sidSelected':''}><input type="radio" name="sid-interior-frequency" checked={cadence==='every'} onChange={()=>setCadence('every')}/><span><strong>Every visit</strong>Interior cleaning follows your exterior schedule. Choose this when access can be arranged for every visit.</span></label></fieldset>
    <div className="sidLadder"><label><input type="checkbox" checked={ladder} disabled={waiting||attempted||quote.count===0} onChange={event=>setLadder(event.target.checked)}/><span><strong>Add ladder setup · {money(storefrontLadderFee)} per interior cleaning</strong>One flat fee covers all selected interior panes and ladder setups during that cleaning.</span></label></div>
    <section className="sidReview" aria-labelledby="sid-review-title"><h3 id="sid-review-title">Your updated estimate</h3><dl><div><dt>Exterior service</dt><dd>{money(exterior.monthly)}/mo</dd></div>{quote.count>0&&<><div><dt>Interior glass · {quote.count} {quote.count===1?'pane':'panes'}</dt><dd>{money(quote.interiorPerVisit)}/visit</dd></div>{quote.ladderPerVisit>0&&<div><dt>Ladder setup · all selected windows</dt><dd>{money(quote.ladderPerVisit)}/visit</dd></div>}<div><dt>Interior schedule</dt><dd>{cadence==='once'?'Just this once':'Every visit'}</dd></div>{cadence==='every'&&<div><dt>Interior monthly amount</dt><dd>{money(quote.recurringInterior)}/mo</dd></div>}</>}</dl>
     <div className="sidTotal"><span>Estimated monthly service</span><strong>{money(quote.monthly)}<small>/ month</small></strong></div>{quote.oneTime>0&&<div className="sidOneTime"><span>One-time interior work</span><strong>{money(quote.oneTime)}</strong></div>}{quote.oneTime>0&&<div className="sidFirst"><span>First full-month estimate</span><strong>{money(quote.firstBill)}</strong></div>}<p className="sidFine">Prices before tax. Samson confirms the final scope, initial payment and monthly bill before you sign and pay.{cadence==='every'&&base.scheduleIndex===2?' Weekly interior service is averaged over 52 visits per year.':''}</p>
    </section>
    <label className="sidApproval"><input type="checkbox" checked={approved} disabled={waiting||attempted||quote.count===0} onChange={event=>setApproved(event.target.checked)}/><span>I approve these optional interior selections and the updated estimate for Samson’s review.</span></label>
    <div className="sidFinish"><button className="sidPrimary" type="button" disabled={waiting||(!attempted&&(!approved||quote.count===0))} onClick={add}>{waiting?'Sending your request…':attempted?'Try sending this request again':'Add interiors and finish signup'}</button><button className="sidTextButton" type="button" disabled={waiting||attempted} onClick={skip}>Skip interiors and finish signup</button></div>
   </>}
   {(error||localError)&&<div className="sidError" role="alert" tabIndex={-1} ref={errorBox}><p>{error||localError}</p>{attempted&&<p>This attempt keeps the same details to protect against duplicate requests. Close this window if you need to edit them.</p>}</div>}
   <p className="sidClosing"><ShieldCheck size={15}/>Samson reviews your request. You approve the final price before payment.</p>
  </div>
 </dialog>;
}
