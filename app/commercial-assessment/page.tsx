import type {Metadata} from 'next';
import Link from 'next/link';
import AssessmentForm from './AssessmentForm';
import {exteriorEstimateService} from '../estimate-services';
import '../pricing-overview.css';
import './assessment.css';
type PageProps={searchParams:Promise<{service?:string|string[]}>};
export async function generateMetadata({searchParams}:PageProps):Promise<Metadata>{
 const service=exteriorEstimateService((await searchParams).service);
 return {title:service?'Commercial & HOA '+service.label+' Estimate | Samson':'Commercial & HOA Assessment | Samson',description:service?'Request a free '+service.label.toLowerCase()+' estimate for your commercial or HOA property. Share your property details and photos for review.':'Request an assessment for accessible commercial properties, larger single-story facilities and HOA common areas. Start with a remote review of your project.'};
}
export default async function AssessmentPage({searchParams}:PageProps){
 const service=exteriorEstimateService((await searchParams).service);
 return <>
  <header className="cpPageHeader"><Link href="/" aria-label="Samson home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/></Link><nav aria-label="Assessment navigation"><Link href="/">Back to Home</Link><Link href="/storefront-pricing">Storefront Plans</Link></nav></header>
  <main className="assessmentPage">
   <div className="assessmentIntro"><p className="poEyebrow">COMMERCIAL &amp; HOA ASSESSMENTS</p><h1>{service?<>{service.label}.<br/><span>For your property.</span></>:<>A bigger property.<br/><span>A plan that fits.</span></>}</h1><p>{service?'Request a free '+service.label.toLowerCase()+' estimate for your business or HOA. Share the property, surfaces and access details first—we’ll determine whether a remote estimate or an on-site walkthrough is the right next step.':'From small commercial properties to larger single-story facilities, we review each project’s glass, access and service needs. Share the details first—we’ll determine whether a remote estimate or an on-site walkthrough is the right next step.'}</p><Link href="/storefront-pricing">Have a routine storefront? Explore our window cleaning subscription plans →</Link></div>
   <div className="assessmentSteps"><div><b>01</b><h2>Share your property</h2><p>Send the address, photos or video links, and the areas you want cleaned.</p></div><div><b>02</b><h2>We review the fit</h2><p>We assess access and workload, then discuss your scope and timing.</p></div><div><b>03</b><h2>Get the right proposal</h2><p>Straightforward projects may be estimated remotely. Complex projects need a walkthrough and meeting before a firm proposal.</p></div></div>
   <div className="assessmentContent"><aside><h2>{service?<>Your property.<br/>Your cleaning needs.</>:<>Accessible properties.<br/>Consistent care.</>}</h2><p>{service?service.description:'Our focus is routine window cleaning for small commercial properties and accessible glass. Larger single-story buildings can be a good fit, too.'}</p><p>{service?'Tell us which areas need cleaning, the surface materials and any access restrictions. Multiple buildings and larger projects are reviewed individually.':'For HOAs, tell us which clubhouse, shared-facility, or common-area windows need cleaning. Multiple buildings, access restrictions and substantial interior work are reviewed individually.'}</p><p className="assessmentNote">This is an assessment request. It does not take payment or reserve a cleaning date. Scope, pricing and scheduling are agreed in your proposal.</p></aside><AssessmentForm key={service?.slug||'window-cleaning'} initialService={service?.slug}/></div>
  </main><footer className="cpPageFooter"><Link href="/">Samson Professional Window Cleaning</Link> · Where strength meets shine.</footer>
 </>;
}
