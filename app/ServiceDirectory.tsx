import Link from 'next/link';
import {ArrowRight,Building2,House,Phone} from 'lucide-react';
import NewYearOffer from './NewYearOffer';
import {coreServices,serviceAudienceDetails,serviceAudiences,servicePageHref,type CoreServiceSlug,type ServiceAudience} from './service-directory';
import './service-directory.css';

function ServiceIcon({slug}:{slug:CoreServiceSlug}){
 return <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
  {slug==='window-cleaning'?<><rect x="12" y="8" width="40" height="48" rx="3"/><path d="M32 9V55M13 32H51"/><path className="sdIconAccent" d="M22 18L17 24M46 39L40 46"/></>:slug==='gutter-cleaning'?<><path d="M6 21H50V29H6ZM49 28V40L56 46V57"/><path d="M9 13L29 5L50 13"/><path className="sdIconAccent" d="M24 41C18 40 14 43 14 49C20 50 25 47 24 41ZM17 49L24 42"/></>:slug==='pressure-washing'?<><path d="M7 34L18 23H47L58 34V55H7ZM7 43H57M22 34V55M42 34V55"/><path className="sdIconAccent" d="M34 5C28 13 25 17 25 21A9 9 0 0 0 43 21C43 17 40 13 34 5Z"/></>:<><path d="M7 29L32 9L57 29M13 26V55H51V26M26 55V38H38V55"/><path className="sdIconAccent" d="M48 3V15M42 9H54M10 4V12M6 8H14"/></>}
 </svg>;
}

export function CoreServicesOverview({audience,showPhotos=false}:{audience?:ServiceAudience;showPhotos?:boolean}={}){
 const focused=audience?serviceAudienceDetails[audience]:undefined;
 return <section className="sdCore sdSection" id="services" aria-labelledby="sd-services-heading">
  <span id="exterior-services" className="sdAnchor" aria-hidden="true"/>
  <div className="sdContainer">
   <div className="sdSectionTop"><div><p className="sdEyebrow">{focused?'SERVICES '+focused.label.toUpperCase():'FOUR SERVICES. ONE SAMSON.'}</p><h2 id="sd-services-heading">{focused?<>Choose your<br/><span>cleaning service.</span></>:<>Clean windows.<br/><span>Fresh exteriors.</span></>}</h2></div><p>{focused?'Explore the service you need. Zach will confirm the scope, price and scheduling with you.':'Window cleaning, gutter cleaning, pressure washing and soft washing for homes and businesses. Explore a service to find the right next step.'}</p></div>
   <div className="sdCoreGrid">{coreServices.map((service,index)=><article className={'sdCoreCard'+(showPhotos?' sdCoreCardWithPhoto':'')} key={service.slug}>
    {showPhotos&&<Link className="sdCorePhoto" href={servicePageHref(service.slug,audience)} aria-label={'Explore '+service.title.toLowerCase()}><img src={service.photo.src} alt={service.photo.alt} width={service.photo.width} height={service.photo.height} loading="lazy" decoding="async" style={{objectPosition:service.photo.position}}/></Link>}
    <div className="sdCoreCardBody">
     {!showPhotos&&<div className="sdCoreCardTop"><span className="sdServiceIcon"><ServiceIcon slug={service.slug}/></span><span className="sdCardNumber">0{index+1}</span></div>}
     <h3><Link href={servicePageHref(service.slug,audience)}>{service.title}</Link></h3><p>{audience?service.audienceSummaries[audience]:service.summary}</p><Link className="sdServiceLink" href={servicePageHref(service.slug,audience)}>Explore {service.title.toLowerCase()}<ArrowRight size={17} aria-hidden="true"/></Link>
    </div>
   </article>)}</div>
  </div>
 </section>;
}

export function AudienceServicesOverview(){
 return <section className="sdAudienceOverview sdSection" id="property-types" aria-labelledby="sd-audiences-heading"><div className="sdContainer">
  <div className="sdSectionTop"><div><p className="sdEyebrow">THE RIGHT CARE FOR YOUR PROPERTY</p><h2 id="sd-audiences-heading">At home.<br/><span>At your business.</span></h2></div><p>Explore the full range of Samson services for your property. Start with your home or commercial space.</p></div>
  <div className="sdAudienceGrid">{serviceAudiences.map(audience=>{const details=serviceAudienceDetails[audience];return <article className="sdAudienceCard" key={audience}><Link className="sdAudienceImage" href={details.hubHref} aria-label={'Explore '+details.title.toLowerCase()+' services'}><img src={details.image} alt={details.imageAlt} loading="lazy"/></Link><div className="sdAudienceCardBody"><p className="sdEyebrow">{details.label.toUpperCase()}</p><h3><Link href={details.hubHref}>{details.title} Cleaning</Link></h3><p>{audience==='residential'?'From one-time window cleaning to care for your gutters and exterior surfaces.':'Care for your storefront, commercial building or HOA property, with scope confirmed for your project.'}</p><ul className="sdAudienceServiceList">{coreServices.map(service=><li key={service.slug}><Link href={servicePageHref(service.slug,audience)}>{service.title}<ArrowRight size={16} aria-hidden="true"/></Link></li>)}</ul><Link className="sdButton" href={details.hubHref}>Explore {details.title.toLowerCase()} services<ArrowRight size={18} aria-hidden="true"/></Link></div></article>;})}</div>
 </div></section>;
}

export function AudienceServicePage({audience}:{audience:ServiceAudience}){
 const details=serviceAudienceDetails[audience];
 const residential=audience==='residential';
 return <div className="sdHubPage">
  <header className="sdHubHeader"><div className="sdContainer sdHubHeaderInner"><Link className="sdHubBrand" href="/" aria-label="Samson Professional Window Cleaning home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning" width={1280} height={1280}/></Link><nav aria-label="Property navigation"><Link href="/">Home</Link>{serviceAudiences.map(item=><Link href={serviceAudienceDetails[item].hubHref} key={item} aria-current={item===audience?'page':undefined}>{serviceAudienceDetails[item].title}</Link>)}</nav><div className="sdHubHeaderActions"><a className="sdCall" href="tel:+19802497738"><Phone size={17} aria-hidden="true"/>980-249-7738</a><Link className="sdButton" href={details.estimateHref}>Free estimate<ArrowRight size={16} aria-hidden="true"/></Link></div></div></header>
  {residential?<NewYearOffer audience="residential" residentialEstimateHref="/residential-estimate"/>:<NewYearOffer audience="commercial"/>}
  <main>
   <section className="sdHubHero sdContainer" aria-labelledby="sd-hub-title"><div className="sdHubHeroCopy"><p className="sdEyebrow">{residential?'RESIDENTIAL EXTERIOR CLEANING':'COMMERCIAL & HOA EXTERIOR CLEANING'}</p><h1 id="sd-hub-title">{details.headline[0]}<span>{details.headline[1]}</span></h1><p className="sdHubLead">{details.intro}</p><p className="sdServiceArea">Serving Charlotte, Concord and Lake Norman.</p><div className="sdHubHeroActions"><Link className="sdButton" href={details.estimateHref}>{residential?<House size={18} aria-hidden="true"/>:<Building2 size={18} aria-hidden="true"/>}Get my free estimate<ArrowRight size={18} aria-hidden="true"/></Link><a className="sdButton sdButtonOutline" href="#services">Explore all four services</a></div><a className="sdHeroPhone" href="tel:+19802497738"><Phone size={17} aria-hidden="true"/>Questions? Call 980-249-7738</a></div><div className="sdHubHeroImage"><img src={details.image} alt={details.imageAlt} fetchPriority="high"/><span>{residential?'For the place you call home.':'For the property you take pride in.'}</span></div></section>
   <CoreServicesOverview audience={audience}/>
   {!residential&&<section className="sdCommercialOptions sdContainer" aria-labelledby="sd-commercial-options-heading"><div className="sdSectionTop"><div><p className="sdEyebrow">A PLAN THAT FITS YOUR PROPERTY</p><h2 id="sd-commercial-options-heading">From storefronts<br/><span>to larger projects.</span></h2></div><p>Choose a regular storefront window cleaning plan or tell us about a larger commercial or HOA property.</p></div><div className="sdCommercialOptionsGrid"><article><span className="sdOptionIcon"><Building2 size={27} aria-hidden="true"/></span><h3>Storefront window subscriptions</h3><p>Explore regular window cleaning for your storefront. Select services and send your plan for Zach’s review.</p><Link className="sdServiceLink" href="/storefront-pricing">Explore storefront plans<ArrowRight size={17} aria-hidden="true"/></Link></article><article><span className="sdOptionIcon"><House size={27} aria-hidden="true"/></span><h3>Commercial &amp; HOA assessments</h3><p>Share your property, the services you need and access details. Larger projects are reviewed individually.</p><Link className="sdServiceLink" href="/commercial-assessment">Request a property assessment<ArrowRight size={17} aria-hidden="true"/></Link></article></div></section>}
   <section className="sdHubNext" aria-labelledby="sd-next-heading"><div className="sdContainer sdHubNextInner"><div><p className="sdEyebrow">LET’S GET STARTED</p><h2 id="sd-next-heading">Your property.<br/><span>Your next step.</span></h2><p>Request your free estimate. Work directly with Zach to confirm the work, price and scheduling.</p></div><div><Link className="sdButton" href={details.estimateHref}>Request my free estimate<ArrowRight size={18} aria-hidden="true"/></Link><a className="sdCall" href="tel:+19802497738"><Phone size={17} aria-hidden="true"/>Call 980-249-7738</a></div></div></section>
  </main>
  <footer className="sdHubFooter"><Link className="sdFooterName" href="/">Samson Professional Window Cleaning</Link><p>Where strength meets shine.</p><nav aria-label="Footer navigation"><Link href="/">Home</Link><Link href="/residential">Residential</Link><Link href="/commercial">Commercial</Link><Link href="/privacy">Privacy</Link><a href="tel:+19802497738">980-249-7738</a></nav></footer>
 </div>;
}

export default AudienceServicePage;
