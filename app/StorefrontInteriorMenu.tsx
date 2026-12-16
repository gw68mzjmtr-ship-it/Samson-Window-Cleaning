'use client';
import {ChevronDown,Minus,Plus} from 'lucide-react';
import {interiorPanes,storefrontLadderFee,type InteriorCadence} from './commercial-pricing';
import './storefront-interior-menu.css';

export type StorefrontInteriorChoice={quantities:number[];cadence:InteriorCadence;ladder:boolean};
type Props=StorefrontInteriorChoice&{disabled?:boolean;onChange:(choice:StorefrontInteriorChoice)=>void};
const money=(value:number)=>value.toLocaleString('en-US',{style:'currency',currency:'USD'});

export default function StorefrontInteriorMenu({quantities,cadence,ladder,disabled=false,onChange}:Props){
 const count=quantities.reduce((sum,quantity)=>sum+quantity,0),paneTotal=quantities.reduce((sum,quantity,index)=>sum+quantity*interiorPanes[index].price,0),ladderTotal=count>0&&ladder?storefrontLadderFee:0,total=paneTotal+ladderTotal;
 function change(choice:StorefrontInteriorChoice){if(disabled)return;const hasPanes=choice.quantities.some(quantity=>quantity>0);onChange({quantities:[...choice.quantities],cadence:hasPanes?choice.cadence:'once',ladder:hasPanes&&choice.ladder})}
 function quantity(index:number,value:number){const next=Math.max(0,Math.min(100,Math.floor(Number.isFinite(value)?value:0)));change({quantities:quantities.map((current,position)=>position===index?next:current),cadence,ladder})}
 return <details className="sfInteriorMenu">
  <summary><span>Optional interior panes — sizes and prices</span><span className="sfInteriorMenuSummaryEnd">{count>0&&<small>{count} {count===1?'pane':'panes'} selected</small>}<ChevronDown size={18} aria-hidden="true"/></span></summary>
  <div className="sfInteriorMenuContent">
   <p className="sfInteriorMenuEyebrow">OPTIONAL INTERIOR CLEANING</p><h3>Choose the inside glass you’d like cleaned.</h3><p className="sfInteriorMenuIntro">Select pane sizes and quantities below. Prices are per pane, per interior cleaning, before tax. Leave quantities at zero for exterior-only service.</p>
   <div className="sfInteriorMenuGrid" role="group" aria-label="Optional interior pane sizes and quantities">{interiorPanes.map((pane,index)=><article className={'sfInteriorMenuPane'+(quantities[index]>0?' sfInteriorMenuPaneSelected':'')} key={pane.name}>
    <div className="cpPaneVisual sfInteriorMenuVisual" aria-hidden="true"><span style={{width:pane.width,height:pane.height}}><i/></span></div>
    <div className="sfInteriorMenuPaneBody"><h4>{pane.name}</h4><p className="sfInteriorMenuPrice"><strong>{money(pane.price)}</strong><span>per pane</span></p><p className="sfInteriorMenuArea">{pane.area}</p><p className="sfInteriorMenuExample">{pane.example}</p>
     <div className="sfInteriorMenuQuantity"><button type="button" aria-label={'Remove one '+pane.name.toLowerCase()+' interior pane'} disabled={disabled||quantities[index]===0} onClick={()=>quantity(index,quantities[index]-1)}><Minus size={17}/></button><input aria-label={pane.name+' interior pane quantity'} type="number" inputMode="numeric" min={0} max={100} step={1} value={quantities[index]} disabled={disabled} onChange={event=>quantity(index,Number(event.target.value))}/><button type="button" aria-label={'Add one '+pane.name.toLowerCase()+' interior pane'} disabled={disabled||quantities[index]===100} onClick={()=>quantity(index,quantities[index]+1)}><Plus size={17}/></button></div>
    </div>
   </article>)}</div>
   <div className="sfInteriorMenuOptions">
    <fieldset className="sfInteriorMenuCadence" disabled={disabled||count===0}><legend>How often?</legend><label className={cadence==='once'?'sfInteriorMenuChosen':''}><input type="radio" name="sf-inline-interior-cadence" checked={cadence==='once'} onChange={()=>change({quantities,cadence:'once',ladder})}/><span><strong>Just this once</strong>Request one interior cleaning. Samson will confirm the visit.</span></label><label className={cadence==='every'?'sfInteriorMenuChosen':''}><input type="radio" name="sf-inline-interior-cadence" checked={cadence==='every'} onChange={()=>change({quantities,cadence:'every',ladder})}/><span><strong>Every visit</strong>Interior cleaning follows your exterior schedule.</span></label></fieldset>
    <div className="sfInteriorMenuLadder"><h4>One ladder fee. All your windows.</h4><label><input type="checkbox" checked={ladder&&count>0} disabled={disabled||count===0} onChange={event=>change({quantities,cadence,ladder:event.target.checked})}/><span><strong>Add ladder setup · {money(storefrontLadderFee)} per interior cleaning</strong>One flat fee covers all selected interior panes and ladder setups during that visit.</span></label></div>
   </div>
   <div className="sfInteriorMenuEstimate" aria-live="polite" aria-atomic="true"><div><span>Selected interior estimate</span><strong>{money(total)}<small>per interior cleaning</small></strong></div><p>{count===0?'No interior panes selected. Your plan remains exterior-only.':count+' '+(count===1?'pane':'panes')+' · '+money(paneTotal)+' glass'+(ladderTotal?' + '+money(ladderTotal)+' ladder setup':'')+' · '+(cadence==='once'?'Just this once':'Every visit')+'.'} Prices before tax.</p></div>
   <div className="sfInteriorMenuAccess"><h4>Interior access varies?</h4><p>Keep your plan exterior-only and request interiors when you need them. Samson will confirm the visit, price and who will provide access—an owner or staff member. Choose <strong>Every visit</strong> when reliable interior access can be arranged for each cleaning.</p></div>
   <p className="sfInteriorMenuFine">Count each separately framed glass piece once for the side being cleaned. Glass over 50 sq ft and specialty access need a custom review. Illustrations show approximate pane sizes.</p>
  </div>
 </details>;
}
