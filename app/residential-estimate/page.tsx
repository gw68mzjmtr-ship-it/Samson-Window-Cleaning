import type {Metadata} from 'next';
import Link from 'next/link';
import EstimateRequest from './EstimateRequest';
import NewYearOffer from '../NewYearOffer';
import {exteriorEstimateService} from '../estimate-services';
import '../pricing-overview.css';
import '../commercial-assessment/assessment.css';
import './estimate.css';

type PageProps={searchParams:Promise<{service?:string|string[]}>};
export async function generateMetadata({searchParams}:PageProps):Promise<Metadata>{
 const service=exteriorEstimateService((await searchParams).service);
 return {title:service?'Free Residential '+service.label+' Estimate | Samson':'Free Residential Window Cleaning Estimate | Samson',description:service?'Request a free '+service.label.toLowerCase()+' estimate for your home in Charlotte, Concord and Lake Norman. Share your property details and Samson will contact you.':'Request a free estimate for one-time residential window cleaning in Charlotte, Concord and Lake Norman. Share your property details and Samson will contact you.'};
}

export default async function ResidentialEstimatePage({searchParams}:PageProps){
 const service=exteriorEstimateService((await searchParams).service);
  return <>
    <header className="cpPageHeader"><Link href="/" aria-label="Samson home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/></Link><nav aria-label="Residential estimate navigation"><Link href="/">Back to Home</Link><Link href="/storefront-pricing">Storefront Subscriptions</Link></nav></header>
    {!service&&<NewYearOffer audience="residential"/>}
    <main className="assessmentPage">
      <div className="residentialEstimateHero">
        <div className="assessmentIntro"><p className="poEyebrow">ONE-TIME RESIDENTIAL {service?service.label.toUpperCase():'WINDOW CLEANING'}</p><h1>{service?<>{service.label}.<br/><span>For your home.</span></>:<>Your home.<br/><span>A clearer view.</span></>}</h1><p>{service?'Request a free '+service.label.toLowerCase()+' estimate for your home in Charlotte, Concord and Lake Norman. Share the areas you want cleaned, and Samson will confirm the scope and price with you.':'Professional window cleaning for your home in Charlotte, Concord and Lake Norman. Tell us what you need and request a free estimate for a one-time cleaning.'}</p><a href="#residential-estimate-request">Request my free estimate →</a></div>
        <img src="/Residential%20Homes.png" alt="Residential home with large windows" fetchPriority="high"/>
      </div>
      <div className="assessmentSteps"><div><b>01</b><h2>Tell us about your home</h2><p>Share your contact details, property address and the {service?'areas':'windows'} you’d like cleaned.</p></div><div><b>02</b><h2>Get your free estimate</h2><p>Samson will review your request and contact you to confirm the work and price.</p></div><div><b>03</b><h2>Arrange your cleaning</h2><p>Once you approve the estimate, we’ll agree on a service date directly with you.</p></div></div>
      <div className="assessmentContent" id="residential-estimate-request" tabIndex={-1}><aside><h2>One home.<br/>One-time service.</h2><p>{service?service.description:'Choose exterior window cleaning, or ask for an estimate for both interior and exterior windows.'}</p><p>We review your {service?'property':'windows'}, access and cleaning needs to prepare the right estimate for your home.</p><p className="assessmentNote">Your estimate request is free. You approve the scope and price before we book the cleaning.</p></aside><EstimateRequest key={service?.slug||'window-cleaning'} initialService={service?.slug}/></div>
    </main>
    <footer className="cpPageFooter"><Link href="/">Samson home</Link> · <Link href="/commercial-assessment">Commercial assessments</Link> · <Link href="/privacy">Privacy</Link></footer>
  </>;
}
