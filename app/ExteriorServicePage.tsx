import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Building2, House, Phone } from 'lucide-react';
import TextContact from './TextContact';
import ServicePageHeader from './ServicePageHeader';
import {coreServices,servicePageHref,type ServiceAudience} from './service-directory';
import { exteriorEstimateHref, exteriorServices, exteriorServiceSlugs, type ExteriorServiceSlug } from './exterior-services';
import './exterior-services.css';

function ServiceIllustration({slug}:{slug:ExteriorServiceSlug}){
 const title=slug==='gutter-cleaning'?'Illustration of gutters along a house roofline':slug==='pressure-washing'?'Illustration of outdoor paving and a walkway':'Illustration of a home exterior and siding';
 return <svg className="esArtwork" viewBox="0 0 720 510" role="img" aria-label={title}>
  <defs><linearGradient id={'es-sky-'+slug} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#252a31"/><stop offset="1" stopColor="#111216"/></linearGradient><linearGradient id={'es-wall-'+slug} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#c8c6bb"/><stop offset="1" stopColor="#8b8e89"/></linearGradient></defs>
  <rect width="720" height="510" rx="18" fill={'url(#es-sky-'+slug+')'}/>
  <circle cx="599" cy="92" r="49" fill="#e5b94b" opacity=".13"/>
  <path d="M0 402C120 365 178 395 290 378S530 367 720 405V510H0Z" fill="#191f1f"/>
  {slug==='gutter-cleaning'?<>
   <path d="M60 224L306 75L629 242" fill="#15181e" stroke="#5e646b" strokeWidth="8" strokeLinejoin="round"/>
   <path d="M111 227L306 109L582 251V414H111Z" fill={'url(#es-wall-'+slug+')'}/>
   <path d="M72 222L310 88L632 245" fill="none" stroke="#3b4148" strokeWidth="19"/>
   <path d="M85 242H620V267H85Z" fill="#e5b94b"/>
   <path d="M615 260V317L642 340V419" fill="none" stroke="#e5b94b" strokeWidth="18" strokeLinejoin="round"/>
   <path d="M122 279H574M122 303H574M122 327H574M122 351H574M122 375H574" stroke="#a7aaa1" strokeWidth="3"/>
   <rect x="181" y="296" width="121" height="118" fill="#242c36" stroke="#eeede4" strokeWidth="9"/>
   <path d="M241 300V414M181 356H302" stroke="#eeede4" strokeWidth="5"/>
   <path d="M394 296H511V414H394Z" fill="#293540" stroke="#eeede4" strokeWidth="9"/>
   <path d="M453 300V414M395 356H510" stroke="#eeede4" strokeWidth="5"/>
   <path d="M102 241H591" stroke="#fff4cb" strokeWidth="3"/>
   <circle cx="113" cy="132" r="31" fill="#ee2635"/>
   <path d="M100 132H126M113 119V145" stroke="white" strokeWidth="4" strokeLinecap="round"/>
   <path d="M113 165V212" stroke="#ee2635" strokeWidth="2" strokeDasharray="5 6"/>
  </>:slug==='pressure-washing'?<>
   <path d="M157 152H580V314H157Z" fill={'url(#es-wall-'+slug+')'}/>
   <path d="M126 156L368 61L610 156" fill="#20242b" stroke="#555d65" strokeWidth="9" strokeLinejoin="round"/>
   <rect x="313" y="196" width="111" height="118" rx="2" fill="#29353c" stroke="#d5d8d2" strokeWidth="7"/>
   <rect x="191" y="200" width="75" height="71" fill="#394c57" stroke="#e1e1d7" strokeWidth="7"/>
   <rect x="468" y="200" width="75" height="71" fill="#394c57" stroke="#e1e1d7" strokeWidth="7"/>
   <path d="M147 314H585L693 479H30Z" fill="#888c88"/>
   <path d="M166 314L85 478M277 314L232 478M387 314L391 478M498 314L552 478M586 315L688 478M124 351H608M88 403H649M49 452H680" fill="none" stroke="#b4b5ac" strokeWidth="4"/>
   <path d="M292 314H446L484 479H232Z" fill="#a9ada7"/>
   <path d="M281 351H454M265 403H466M242 452H478" stroke="#d4d2c8" strokeWidth="4"/>
   <circle cx="593" cy="102" r="45" fill="#e5b94b"/>
   <path d="M593 75C584 88 576 97 576 108A17 17 0 0 0 610 108C610 97 601 88 593 75Z" fill="#24282b"/>
   <path d="M110 349L93 376M615 374L632 403" stroke="#ed2635" strokeWidth="6" strokeLinecap="round"/>
  </>:<>
   <path d="M103 222L351 77L611 225V423H103Z" fill={'url(#es-wall-'+slug+')'}/>
   <path d="M77 223L351 62L638 225" fill="none" stroke="#343b44" strokeWidth="20" strokeLinejoin="round"/>
   <path d="M113 247H604M113 272H604M113 297H604M113 322H604M113 347H604M113 372H604M113 397H604" stroke="#e5e1d2" strokeWidth="3" opacity=".75"/>
   <rect x="164" y="274" width="120" height="129" fill="#354651" stroke="#eff0e4" strokeWidth="9"/>
   <path d="M224 278V402M169 338H278" stroke="#eff0e4" strokeWidth="5"/>
   <rect x="407" y="274" width="120" height="129" fill="#354651" stroke="#eff0e4" strokeWidth="9"/>
   <path d="M467 278V402M412 338H521" stroke="#eff0e4" strokeWidth="5"/>
   <path d="M321 318H370V423H321Z" fill="#31343b" stroke="#e5b94b" strokeWidth="5"/>
   <circle cx="357" cy="371" r="3" fill="#e5b94b"/>
   <path d="M60 415C37 386 40 358 63 344C86 357 92 389 76 415M620 422C591 386 600 346 625 328C654 353 661 395 639 422" fill="#415d49"/>
   <path d="M54 428H98M603 435H662" stroke="#e5b94b" strokeWidth="7" strokeLinecap="round"/>
   <path d="M581 118V153M564 135H598" stroke="#ed2635" strokeWidth="5" strokeLinecap="round"/>
  </>}
  <path d="M49 468H671" stroke="#ef2635" strokeWidth="3"/>
 </svg>;
}

function PropertyChoices({slug,audience}:{slug:ExteriorServiceSlug;audience?:ServiceAudience}){
 if(audience)return <div className="esPropertyChoices"><Link className="esButton" href={exteriorEstimateHref(slug,audience)}>{audience==='residential'?<House size={19} aria-hidden="true"/>:<Building2 size={19} aria-hidden="true"/>}Get a Free Estimate<ArrowRight size={18} aria-hidden="true"/></Link></div>;
 return <div className="esPropertyChoices" role="group" aria-label="Choose your property type">
  <Link className="esButton" href={exteriorEstimateHref(slug,'residential')}><House size={19} aria-hidden="true"/>Home estimate<ArrowRight size={18} aria-hidden="true"/></Link>
  <Link className="esButton esButtonSecondary" href={exteriorEstimateHref(slug,'commercial')}><Building2 size={19} aria-hidden="true"/>Commercial / HOA<ArrowRight size={18} aria-hidden="true"/></Link>
 </div>;
}

export function ExteriorServicesOverview(){
 return <section className="esOverview" id="exterior-services" aria-labelledby="exterior-services-heading">
  <div className="esOverviewHeading"><div><p className="esEyebrow">MORE WAYS TO CARE FOR YOUR PROPERTY</p><h2 id="exterior-services-heading">Beyond the <span>windows.</span></h2></div><p>Explore gutter cleaning, pressure washing and soft washing. Choose a service to start an estimate for your home or commercial property.</p></div>
  <div className="esOverviewGrid">{exteriorServiceSlugs.map(slug=>{const service=exteriorServices[slug];return <Link className="esServiceCard" href={'/'+slug} key={slug}><div className="esCardArtwork"><ServiceIllustration slug={slug}/></div><div className="esServiceCardBody"><h3>{service.title}</h3><p>{service.summary}</p><span>Explore service <ArrowRight size={17} aria-hidden="true"/></span></div></Link>;})}</div>
 </section>;
}

export default function ExteriorServicePage({slug,audience}:{slug:ExteriorServiceSlug;audience?:ServiceAudience}){
 const service=exteriorServices[slug];
 const photo=coreServices.find(item=>item.slug===slug)!.photo;
 return <div className="esPage">
  <ServicePageHeader slug={slug} audience={audience}/>
  <main>
   <section className="esHero esContainer" aria-labelledby="es-title"><div className="esHeroCopy"><p className="esEyebrow">{audience==='residential'?'FOR YOUR HOME':audience==='commercial'?'FOR BUSINESSES & HOA PROPERTIES':'SAMSON EXTERIOR CARE'}</p><h1 id="es-title">{service.headline[0]}<span>{service.headline[1]}</span></h1><p className="esLead">{service.intro}</p><p className="esChoiceLabel">{audience?'Tell Zach what you need. He’ll confirm your estimate.':'Choose your property type for a free estimate.'}</p><PropertyChoices slug={slug} audience={audience}/><a className="esHeroPhone" href="tel:+19802497738"><Phone size={16} aria-hidden="true"/>Call 980-249-7738</a></div><figure className="esHeroVisual esServicePhoto"><img src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} fetchPriority="high" decoding="async" style={{objectPosition:photo.position}}/></figure></section>
   {slug==='gutter-cleaning'&&<section id="gutter-coupon" className="esCoupon esContainer" aria-labelledby="gutter-coupon-heading"><div className="esCouponArtwork"><Image src="/samson-gutter-cleaning-christmas-coupon.png" alt="Samson Christmas offer: 10% off gutter cleaning." width={1671} height={941} unoptimized/></div><div className="esCouponCopy"><p className="esEyebrow">A LITTLE HOLIDAY CHEER</p><h2 id="gutter-coupon-heading"><span>10% off</span><br/>gutter cleaning.</h2><p>Mention this coupon in your estimate request. Zach will confirm the quote with you.</p><PropertyChoices slug={slug} audience={audience}/></div></section>}
   <section className="esScope esContainer" aria-labelledby="es-scope-heading"><div className="esSectionHeading"><p className="esEyebrow">YOUR PROPERTY. YOUR PROJECT.</p><h2 id="es-scope-heading">Tell us what<br/><span>needs attention.</span></h2><p>{service.detail}</p></div><div className="esScopeGrid">{service.scope.map((item,index)=><article key={item.title}><span className="esNumber">0{index+1}</span><h3>{item.title}</h3><p>{item.description}</p></article>)}</div></section>
   <section className="esProcess" aria-labelledby="es-process-heading"><div className="esContainer"><div className="esSectionHeading"><p className="esEyebrow">A CLEAR NEXT STEP</p><h2 id="es-process-heading">From your request<br/><span>to the right plan.</span></h2></div><ol className="esSteps"><li><span>01</span><h3>Share your property</h3><p>Choose home or commercial, tell Zach about the work and add optional photos.</p></li><li><span>02</span><h3>Confirm the estimate</h3><p>Zach reviews your request and discusses the scope, access and price with you.</p></li><li><span>03</span><h3>Arrange your service</h3><p>After you approve the estimate, you and Zach will agree on a service date.</p></li></ol></div></section>
   <section className="esFaq esContainer" aria-labelledby="es-faq-heading"><div className="esSectionHeading"><p className="esEyebrow">BEFORE YOU GET STARTED</p><h2 id="es-faq-heading">A few helpful<br/><span>answers.</span></h2></div><div className="esFaqList">{service.questions.map(item=><details key={item.question}><summary>{item.question}<span aria-hidden="true">+</span></summary><p>{item.answer}</p></details>)}</div></section>
   <section className="esEstimate" id="estimate" aria-labelledby="es-estimate-heading"><div className="esContainer esEstimateInner"><div><p className="esEyebrow">LET’S TALK ABOUT YOUR PROPERTY</p><h2 id="es-estimate-heading">Ready to take<br/><span>the next step?</span></h2><p>Your request starts the review. Zach will confirm the scope, price and scheduling with you.</p></div><div className="esEstimateActions"><PropertyChoices slug={slug} audience={audience}/><a className="esPhone" href="tel:+19802497738"><Phone size={17} aria-hidden="true"/>Prefer to talk? 980-249-7738</a></div></div></section>
   <section className="esRelated esContainer" aria-labelledby="es-related-heading"><h2 id="es-related-heading">More from Samson</h2><div>{exteriorServiceSlugs.filter(item=>item!==slug).map(item=><Link key={item} href={servicePageHref(item,audience)}>{exteriorServices[item].title}<ArrowRight size={17} aria-hidden="true"/></Link>)}<Link href={servicePageHref('window-cleaning',audience)}>Window Cleaning<ArrowRight size={17} aria-hidden="true"/></Link></div></section>
  </main>
  <footer className="esFooter"><Link href="/">Samson Professional Window Cleaning</Link><span>Where strength meets shine.</span><nav aria-label="Footer navigation"><Link href="/">Home</Link><Link href="/privacy">Privacy</Link><Link href="/#quick-contact">Contact Samson</Link></nav></footer>
  <TextContact topic={service.title}/>
 </div>;
}
