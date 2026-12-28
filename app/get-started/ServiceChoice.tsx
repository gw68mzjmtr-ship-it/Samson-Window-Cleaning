import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {exteriorEstimateService,type ExteriorEstimateServiceSlug} from '../estimate-services';

export default function ServiceChoice({initialService}:{initialService?:ExteriorEstimateServiceSlug}){
 const service=exteriorEstimateService(initialService);
 const query=service?'?service='+service.slug:'';
 return <section className="gsChoice" aria-label="Choose your free estimate">
  <div className="gsGrid">
   <Link className="gsCard" href={'/residential-estimate'+query}><span className="gsImage"><img src="/Residential%20Homes.png" alt="" loading="lazy"/></span><span className="gsCardBody"><span className="gsCardTag">FOR YOUR HOME</span><span className="gsCardTitle">Residential estimate</span><span className="gsCardDescription">{service?service.label+' for your home.':'Window cleaning, gutter cleaning, pressure washing and soft washing for your home.'} Tell Samson what you need. He’ll follow up within 24 hours.</span><span className="gsCardAction">Get my free estimate <ArrowRight size={18} aria-hidden="true"/></span></span></Link>
   <Link className="gsCard" href={'/commercial-assessment'+query}><span className="gsImage"><img src="/Commercial%20Properties.png" alt="" loading="lazy"/></span><span className="gsCardBody"><span className="gsCardTag">FOR BUSINESSES &amp; HOA PROPERTIES</span><span className="gsCardTitle">Commercial estimate</span><span className="gsCardDescription">{service?service.label+' for your property.':'Window cleaning, gutter cleaning, pressure washing and soft washing for your business or HOA.'} Share your property details for a free review with Samson.</span><span className="gsCardAction">Get my free estimate <ArrowRight size={18} aria-hidden="true"/></span></span></Link>
  </div>
  <p className="gsStorefrontNote">Looking for regular storefront window cleaning? <Link href="/storefront-pricing">Explore storefront subscriptions.</Link></p>
 </section>;
}
