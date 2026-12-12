'use client';
import {useState} from 'react';
import {ArrowRight, Check, CalendarDays, ShieldCheck, Sparkles, Building2, Minus, Plus, ChevronDown} from 'lucide-react';
import {calculateCommercialQuote, interiorPanes, schedules, storefrontPlans, type InteriorCadence} from './commercial-pricing';
import './commercial-plans.css';
import './storefront-checkout.css';
import './residential/residential.css';
import './booking/walkthrough/walkthrough.css';
import StorefrontSignup from './StorefrontSignup';
const money=(value:number)=>value.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:Number.isInteger(value)?0:2});
export default function CommercialPlans(){
 const [locked,setLocked]=useState(false);
  const [plan,setPlan]=useState(0), [schedule,setSchedule]=useState(0);
  const [quantities,setQuantities]=useState([0,0,0,0,0]);
  const [cadence,setCadence]=useState<InteriorCadence>('once'), [ladder,setLadder]=useState(false);
  const [interiorOpen,setInteriorOpen]=useState(false);
  function toggleInterior(enabled:boolean){
    setInteriorOpen(enabled);
    if(!enabled){setQuantities([0,0,0,0,0]);setCadence('once');setLadder(false);}
  }
  const quote=calculateCommercialQuote(plan,schedule,quantities,cadence,ladder);
  const changeQuantity=(index:number,amount:number)=>{setQuantities(previous=>previous.map((q,i)=>i===index?Math.max(0,Math.min(100,amount)):q))};
  const selectPlan=(index:number)=>{setPlan(index)};
  return <section id="pricing" className="commercialPlans" aria-labelledby="commercial-plans-title"><fieldset className="sfPlanFields" disabled={locked}><legend className="cpSrOnly">Build your storefront subscription</legend>
    <div className="cpIntro"><div><p className="cpEyebrow">STOREFRONT CLEANING SUBSCRIPTIONS</p><h2 id="commercial-plans-title">Clean glass.<br/><span>Good for business.</span></h2><p>Choose your storefront subscription. Sign up in minutes.<br/>We’ll take care of the view.</p></div><div className="cpBenefits">
      <span><CalendarDays/><strong>On your schedule</strong>Monthly, twice monthly or weekly</span><span><Sparkles/><strong>A sharper appearance</strong>A welcoming first impression</span><span><ShieldCheck/><strong>Professional &amp; insured</strong>Consistent, dependable service</span></div></div>
    <section className="rhBookingGuide" aria-labelledby="sf-booking-guide-title">
      <h2 id="sf-booking-guide-title">Get started in three simple steps</h2>
      <ol>
        <li><strong>Choose your cleaning</strong><span>Select your storefront size and cleaning frequency.</span></li>
        <li><strong>Send your details</strong><span>Enter your business and contact information. Add storefront photos if you have them.</span></li><li><strong>Confirm, sign and pay</strong><span>Samson confirms your plan and price. Sign your agreement, pay through Square and set up automatic monthly billing. We arrange your cleaning directly with you.</span></li>
      </ol>
    </section>
    <div className="cpSelectionBar"><div><span className="cpStep">01</span><h3>Choose your exterior subscription</h3></div><fieldset className="cpFrequency"><legend className="cpSrOnly">Exterior cleaning frequency</legend>{schedules.map((s,i)=><label key={s.id} className={schedule===i?'active':''}><input type="radio" name="exterior-frequency" checked={schedule===i} onChange={()=>{setSchedule(i)}}/>{s.label}</label>)}</fieldset></div>
    <p className="cpHint">All prices below are monthly bills. Exterior glass only. Entry-door glass counts toward your panel total.</p>
    <div className="cpPlanGrid" role="group" aria-label="Storefront size plans">{storefrontPlans.map((p,i)=><article key={p.name} className={`cpPlan ${plan===i?'selected':''}`}>
      <div className="cpStorePhoto" data-plan={p.name.toLowerCase()} style={{backgroundPosition:`${p.photo}% 19.2%`}} role="img" aria-label={`${p.description} illustration`}/>
      {p.name === 'XL' && <div className="cpXlMobilePhoto">
        <img src="/storefront-xl-hd.webp" width={1515} height={1038} alt={`${p.description} illustration`} loading="lazy" decoding="async"/>
        <span aria-hidden="true">{money(p.prices[schedule])} / month</span>
      </div>}
      <div className="cpPlanBody"><div className="cpPlanTitle"><h3>{p.name}</h3>{plan===i&&<span><Check size={13}/> Selected</span>}</div><p>{p.description}</p><strong className="cpPanelCount">{p.panels}</strong><p className="cpPrice"><b>{money(p.prices[schedule])}</b><span>/ month</span></p><p className="cpVisitCount">{schedule===2?'Weekly cleaning · 4–5 visits per service month':schedules[schedule].detail+' · '+schedules[schedule].visits+' visits/year'}</p>
      <ul><li><Check/>Exterior storefront glass</li><li><Check/>Normal maintenance cleaning</li><li><Check/>On eligible service routes</li></ul><button type="button" aria-pressed={plan===i} onClick={()=>selectPlan(i)}>{plan===i?`${p.name} selected`:`Select ${p.name}`}<ArrowRight size={16}/></button></div></article>)}</div>
    <p className="cpScopeNote">Starting rates for accessible, ground-floor glass in maintenance condition. Standard panel: one separately framed piece up to approximately 3 × 7 ft. Oversize glass, heavy buildup, specialty access or more than 24 panels? <a href="/#contact">Request a custom quote <ArrowRight size={13}/></a></p>
    <div className="cpBuilder"><div className="cpAddons"><h3>Optional services</h3><label className="rhFeeOption"><input type="checkbox" checked={interiorOpen} onChange={e=>toggleInterior(e.target.checked)}/><span><strong>Add interior window cleaning (optional)</strong>Leave this unchecked for exterior-only cleaning.</span></label>{interiorOpen&&<><p className="cpHint">Pick your interior pane sizes and quantities. Prices are per pane, per interior cleaning.</p>
      <div className="cpPaneGrid">{interiorPanes.map((pane,i)=><div className="cpPane" key={pane.name}><div className="cpPaneVisual"><span style={{width:pane.width,height:pane.height}}><i/></span></div><h4>{pane.name}</h4><p><b>{money(pane.price)}</b> each</p><small>{pane.example}</small><span className="cpPaneArea">{pane.area}</span><div className="cpQuantity"><button type="button" aria-label={`Remove one ${pane.name.toLowerCase()} interior pane`} disabled={quantities[i]===0} onClick={()=>changeQuantity(i,quantities[i]-1)}><Minus size={14}/></button><input aria-label={`${pane.name} interior pane quantity`} inputMode="numeric" type="number" min="0" max="100" step="1" value={quantities[i]} onChange={e=>changeQuantity(i,Math.floor(Number(e.target.value)||0))}/><button type="button" aria-label={`Add one ${pane.name.toLowerCase()} interior pane`} disabled={quantities[i]===100} onClick={()=>changeQuantity(i,quantities[i]+1)}><Plus size={14}/></button></div></div>)}</div>
      <div className="cpInteriorOptions"><fieldset><legend>How often?</legend><label className={cadence==='once'?'active':''}><input type="radio" name="interior-frequency" checked={cadence==='once'} onChange={()=>setCadence('once')}/><CalendarDays/><span><strong>Just this once</strong>One interior cleaning, billed separately.</span></label><label className={cadence==='every'?'active':''}><input type="radio" name="interior-frequency" checked={cadence==='every'} onChange={()=>setCadence('every')}/><Sparkles/><span><strong>Every visit</strong>Interior cleaning follows your exterior schedule.</span></label></fieldset>
      <div className="cpLadder"><strong>One ladder fee. All your windows.</strong><p><b>+ $20 total</b> for the entire interior visit</p><label><input type="checkbox" checked={ladder} disabled={quote.count===0} onChange={e=>setLadder(e.target.checked)}/>Add one ladder setup fee for all selected interior windows</label><small>One flat fee covers every selected interior window and all ladder setups during that cleaning visit. Adding windows does not add another ladder fee.</small></div></div>
      <details className="cpCounting"><summary>How to count and size your panes <ChevronDown size={16}/></summary><p>Count each separately framed glass piece once for the side being cleaned. A door and its separate transom count as two pieces. Double glazing does not double the count. For interiors, measure glass width × height in feet, excluding the frame; choose the area band shown above. Glass over 50 sq ft and difficult access need a custom quote. Illustrations show approximate sizes and are not photographs of customer jobs.</p></details></>}
    </div><aside className="cpSummary" aria-labelledby="plan-summary-title"><p className="cpEyebrow">YOUR STOREFRONT SUBSCRIPTION.</p><h3 id="plan-summary-title">Your plan</h3><div className="cpSelectedPlan"><Building2/><span><strong>{storefrontPlans[plan].name} exterior</strong>{storefrontPlans[plan].panels} · {schedules[schedule].label}</span></div><div aria-live="polite" aria-atomic="true"><dl><div><dt>Exterior plan</dt><dd>{money(quote.exteriorMonthly)}/mo</dd></div>{quote.count>0&&<><div><dt>Interior glass · {quote.count} {quote.count===1?'pane':'panes'}</dt><dd>{money(quote.interiorPerVisit)}/visit</dd></div>{quote.ladderPerVisit>0&&<div><dt>Ladder setup · all windows</dt><dd>{money(quote.ladderPerVisit)}/visit</dd></div>}<div><dt>Interior schedule</dt><dd>{cadence==='once'?'Just once':'Every visit'}</dd></div>{cadence==='every'&&<div><dt>Interior monthly amount</dt><dd>{money(quote.recurringInterior)}/mo</dd></div>}</>}</dl><div className="cpTotal"><span>Estimated monthly bill</span><p><strong>{money(quote.monthly)}</strong><span>/ month</span></p></div>{quote.oneTime>0&&<div className="cpOneTime"><span>One-time interior work</span><strong>{money(quote.oneTime)}</strong></div>}{quote.oneTime>0&&<div className="cpFirstBill"><span>Full-month estimate with one-time work</span><strong>{money(quote.firstBill)}</strong><small>{money(quote.monthly)} monthly service + {money(quote.oneTime)} one-time work.<br/>First bill and billing schedule confirmed with you. Before tax.</small></div>}<p className="cpSummaryFine">{schedule===2?'Weekly exterior service with a level monthly bill.':quote.visits+' scheduled exterior visits/year.'}{quote.count>0&&cadence==='every'?` Interior glass${quote.ladderPerVisit>0?" and ladder access":""} included on every cleaning.`:' Interiors are not included in exterior service.'} Prices before tax.</p></div>
      <a className="sfCheckoutJump" href="#storefront-signup">Sign up for this plan →</a><p className="cpSummaryFine">We confirm your route, glass count, access, price and service schedule directly with you.</p></aside></div>
    <div className="cpBottomLine"><ShieldCheck size={19}/><p>A clean first impression, on repeat.<span>Final scope, initial cleanup, service dates and billing terms confirmed in your proposal.</span></p></div>
  </fieldset><StorefrontSignup selection={{kind:'storefront',planIndex:plan,scheduleIndex:schedule,quantities,cadence,ladder,billingMode:'storefront-monthly',subscriptionConsent:false}} onLockChange={setLocked}/>
  </section>;
}
