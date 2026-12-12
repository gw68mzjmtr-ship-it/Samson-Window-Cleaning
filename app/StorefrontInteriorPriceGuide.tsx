import {ChevronDown} from 'lucide-react';
import {interiorPanes,storefrontLadderFee} from './commercial-pricing';
import './storefront-interior-price-guide.css';

const money=(amount:number)=>amount.toLocaleString('en-US',{style:'currency',currency:'USD'});

export default function StorefrontInteriorPriceGuide(){
 return <details className="sfInteriorPriceGuide">
  <summary><span>View optional interior cleaning prices</span><ChevronDown size={16} aria-hidden="true"/></summary>
  <div className="sfInteriorPriceContent">
   <p className="sfInteriorPriceEyebrow">OPTIONAL INTERIOR CLEANING</p>
   <h3>Inside glass, when you need it.</h3>
   <p className="sfInteriorPriceIntro">Prices are per pane, per interior cleaning, before tax.</p>
   <table>
    <caption>Interior window cleaning price guide</caption>
    <thead><tr><th scope="col">Pane size</th><th scope="col">Glass area</th><th scope="col">Price per pane</th></tr></thead>
    <tbody>{interiorPanes.map(pane=><tr key={pane.name}><th scope="row">{pane.name}</th><td>{pane.area}</td><td>{money(pane.price)}</td></tr>)}</tbody>
   </table>
   <p className="sfInteriorLadderNote"><strong>Ladder setup, when needed: +{money(storefrontLadderFee)} per interior cleaning.</strong> One flat fee covers all selected interior panes and ladder setups during that visit.</p>
   <div className="sfInteriorAccessNote">
    <h4>Access changes from visit to visit?</h4>
    <p>Keep your plan exterior-only and request interior cleaning when you need it. Samson will confirm the visit, price and who will provide access—an owner or a staff member.</p>
    <p>Choose <strong>Every visit</strong> only when reliable interior access can be arranged for each cleaning.</p>
   </div>
   <p className="sfInteriorPriceFine">Glass over 50 sq ft or specialty access is reviewed individually.</p>
  </div>
 </details>;
}
