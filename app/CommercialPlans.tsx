'use client';
import {useState} from 'react';
import {ArrowRight,Check,CalendarDays,ShieldCheck,Sparkles} from 'lucide-react';
import {schedules,storefrontPlans,interiorPanes,type InteriorCadence} from './commercial-pricing';
import './commercial-plans.css';
import './storefront-checkout.css';
import './residential/residential.css';
import './booking/walkthrough/walkthrough.css';
import './storefront-flow.css';
import StorefrontSignup from './StorefrontSignup';
import StorefrontInteriorMenu from './StorefrontInteriorMenu';
import type {StorefrontSignup as SavedStorefrontSignup} from './storefront-signup-model';
const money=(value:number)=>value.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:Number.isInteger(value)?0:2});

export default function CommercialPlans({onsite=false,onSignupSaved}:{onsite?:boolean;onSignupSaved?:(signup:SavedStorefrontSignup)=>void}={}){
 const [locked,setLocked]=useState(false);
 const [plan,setPlan]=useState(0),[schedule,setSchedule]=useState(0);
 const [quantities,setQuantities]=useState(interiorPanes.map(()=>0)),[cadence,setCadence]=useState<InteriorCadence>('once'),[ladder,setLadder]=useState(false),[ladderChoice,setLadderChoice]=useState<'yes'|'no'|''>('');
 return <section id="pricing" className="commercialPlans" aria-labelledby="commercial-plans-title">
  <fieldset className="sfPlanFields" disabled={locked}>
   <legend className="cpSrOnly">Choose your storefront plan and optional interiors</legend>
   <div className="cpIntro"><div><p className="cpEyebrow">STOREFRONT CLEANING SUBSCRIPTIONS</p><h2 id="commercial-plans-title">Clean glass.<br/><span>Good for business.</span></h2><p>Exterior window cleaning on a schedule that fits.<br/>Choose your plan. We’ll take care of the view.</p></div><div className="cpBenefits">
    <span><CalendarDays/><strong>On your schedule</strong>Monthly, twice monthly or weekly</span><span><Sparkles/><strong>A sharper appearance</strong>A welcoming first impression</span><span><ShieldCheck/><strong>Professional &amp; insured</strong>Consistent, dependable service</span>
   </div></div>
   <section className="rhBookingGuide" aria-labelledby="sf-booking-guide-title">
    <h2 id="sf-booking-guide-title">Get started in three simple steps</h2>
    <ol>
     <li><strong>Choose your plan</strong><span>Select your cleaning frequency, business size and any optional interior panes.</span></li>
     <li><strong>Add your details</strong><span>Enter your business information and optional storefront photos.</span></li>
     <li><strong>Review and sign up</strong><span>Check your selected services and estimate, then sign up for Samson’s review.</span></li>
    </ol>
   </section>
   <div className="cpSelectionBar"><div><span className="cpStep">01</span><h3>Choose your cleaning frequency</h3></div><fieldset className="cpFrequency"><legend className="cpSrOnly">Exterior cleaning frequency</legend>{schedules.map((s,i)=><label key={s.id} className={schedule===i?'active':''}><input type="radio" name="exterior-frequency" checked={schedule===i} onChange={()=>setSchedule(i)}/>{s.label}</label>)}</fieldset></div>
   <div className="cpSizeHeading"><span className="cpStep">02</span><h3>Choose your business size</h3></div>
   <p className="cpHint">All prices below are monthly bills for exterior glass. Entry-door glass counts toward your panel total.</p>
   <div className="cpPlanGrid" role="group" aria-label="Storefront size plans">{storefrontPlans.map((p,i)=><article key={p.name} className={'cpPlan '+(plan===i?'selected':'')}>
    <div className="cpStorePhoto" data-plan={p.name.toLowerCase()} style={{backgroundPosition:p.photo+'% 19.2%'}} role="img" aria-label={p.description+' illustration'}/>
    {p.name==='XL'&&<div className="cpXlMobilePhoto"><img src="/storefront-xl-hd.webp" width={1515} height={1038} alt={p.description+' illustration'} loading="lazy" decoding="async"/><span aria-hidden="true">{money(p.prices[schedule])} / month</span></div>}
    <div className="cpPlanBody"><div className="cpPlanTitle"><h3>{p.name}</h3>{plan===i&&<span><Check size={13}/> Selected</span>}</div><p>{p.description}</p><strong className="cpPanelCount">{p.panels}</strong><p className="cpPrice"><b>{money(p.prices[schedule])}</b><span>/ month</span></p><p className="cpVisitCount">{schedule===2?'Weekly cleaning · 4–5 visits per service month':schedules[schedule].detail+' · '+schedules[schedule].visits+' visits/year'}</p>
     <ul><li><Check/>Exterior storefront glass</li><li><Check/>Normal maintenance cleaning</li><li><Check/>On eligible service routes</li></ul><button type="button" aria-pressed={plan===i} onClick={()=>setPlan(i)}>{plan===i?p.name+' selected':'Select '+p.name}<ArrowRight size={16}/></button>
    </div>
   </article>)}</div>
   <p className="cpScopeNote">Starting prices before tax for accessible, ground-floor glass in maintenance condition. A standard panel is one separately framed piece up to approximately 3 × 7 ft. Oversize glass, heavy buildup, specialty access or more than 24 panels? <a href="/commercial-assessment">Request a custom quote <ArrowRight size={13}/></a></p>
   <StorefrontInteriorMenu quantities={quantities} cadence={cadence} ladder={ladder} ladderChoice={ladderChoice} disabled={locked} onChange={choice=>{setQuantities(choice.quantities);setCadence(choice.cadence);setLadder(choice.ladder);setLadderChoice(choice.ladderChoice??(choice.ladder?'yes':''))}}/>
  </fieldset>
  <StorefrontSignup selection={{kind:'storefront',planIndex:plan,scheduleIndex:schedule,quantities,cadence,ladder,ladderChoice,billingMode:'storefront-monthly',subscriptionConsent:false}} onLockChange={setLocked} onsite={onsite} onSaved={onSignupSaved}/>
  <div className="cpBottomLine"><ShieldCheck size={19}/><p>A clean first impression, on repeat.<span>Samson confirms your scope and price before you sign an agreement and pay. We arrange your cleaning directly with you.</span></p></div>
 </section>;
}
