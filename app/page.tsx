'use client';
import { useEffect, useRef, useState } from 'react';
import PricingOverview from './PricingOverview';
import QuickContact from './QuickContact';
import NewYearOffer from './NewYearOffer';
import { ExteriorServicesOverview } from './ExteriorServicePage';
import { exteriorServices, exteriorServiceSlugs } from './exterior-services';
import './seasonal-video.css';
import { ArrowRight, Check, Menu, X, Play, Gem, ShieldCheck, CalendarDays, ChevronLeft, ChevronRight, ChevronDown, Star } from 'lucide-react';

const services=[{name:'Residential Homes',img:'/Residential%20Homes.png',desc:'One-time window cleaning for your home. Request a free estimate.'},{name:'Storefronts',img:'/Storefront%20for%20exterior%20window%20cleanng%20section.png',desc:'Retail, restaurants, and small businesses.'},{name:'HOA Common Areas',img:'/HOAs%20and%20TownHomes.png',desc:'Clubhouses, shared facilities, and managed common areas.'},{name:'Commercial Properties',img:'/Commercial%20Properties.png',desc:'Accessible commercial glass, including larger single-story facilities.'}];
const videos: {name:string;img:string;youtubeId?:string}[]=[{name:'CARMEL COUNTRY CLUB',img:'/1021%20(2)-Cover.jpg',youtubeId:'g4onoyqjLv4'},{name:'$14 MILLION MANSION',img:'/Mansion%20POV%20Slattery-Cover.jpg',youtubeId:'W3kXIDsKGtc'},{name:'COMMERCIAL STOREFRONT',img:'/Commercial%20Store%20Front-Cover.jpg',youtubeId:'avdkKhzj1qs'},{name:'$4.7 MILLION HOME — INTERIOR DETAIL',img:'/4.7%20Million%20Dollar%20Home%20Cover.jpg',youtubeId:'9yBsoffK3Nw'},{name:'$4.5 MILLION HOME',img:'/%244.5%20Million%20Home-Cover.jpg',youtubeId:'MAMio9fC26c'},{name:'$3.4 MILLION HOME',img:'/%243.4%20Million%20Home-Cover.jpg',youtubeId:'ugxOxgmcm3g'},{name:'$2.8 MILLION HOME',img:'/%242.8%20Million%20Home-Cover.jpg',youtubeId:'ZJkllNbgvAc'},{name:'$2.5 MILLION HOME',img:'/%242.5%20Million%20Dollar%20Home-Cover.jpg',youtubeId:'bQy_nXQYnSo'},{name:'$1.7 MILLION HOME',img:'/%241.7%20Million%20Home-Cover.jpg',youtubeId:'k2gaQRM7In4'},{name:'$1.5 MILLION HOME',img:'/%241.5%20Million%20Dollar%20Home-Cover.jpg',youtubeId:'yaf29e2TusM'},{name:'$1.3 MILLION HOME',img:'/%241.3%20Million%20Home-Cover.jpg',youtubeId:'YzOJTUiOkQ4'},{name:'$1 MILLION HOME',img:'/%241%20Million%20Home-Cover.jpg',youtubeId:'QWvdpQKI2dk'}];
const googleReviewsUrl='https://maps.google.com/maps?cid=1169625489972585955';
const seasonalVideo={youtubeId:'avv4EEVD5zM',title:'Samson exterior cleaning — seasonal feature',thumbnail:'https://i.ytimg.com/vi/avv4EEVD5zM/hqdefault.jpg',fallback:'/Professional%20Window%20Cleaner%20at%20Work.png'};
const customerReviews=[
  {
    "name": "Don Stamas",
    "text": "…The communication was on point from scheduling to reminders to invoicing. Since our initial experience, we have continued to hire them for our office as well as our home and referred them to friends.…"
  },
  {
    "name": "Philip Stokes",
    "text": "I recently hired Samson to clean the windows at both my home and office, and I couldn’t be more impressed.…"
  },
  {
    "name": "Kamaro Man",
    "text": "Great group to use for window cleaning. They cleaned my storefront on a local business in Charlotte NC and i would recommend them to everyone."
  },
  {
    "name": "Mindy Sypher",
    "text": "…He was at my clients home for about 5 hours and got every window inside and outside.…"
  },
  {
    "name": "Heather King",
    "text": "Great company, from start to finish. Very responsive, shows up when they say they will, stick to the estimate and do an excellent job. My windows have never looked better. Couldn’t recommend them any more highly."
  },
  {
    "name": "Grace Jackson",
    "text": "I highly recommend Zach. He is professional, punctual and is meticulous with his work. I schedule with him every year and am always impressed when he is finished."
  },
  {
    "name": "Patrick Wilson",
    "text": "…We are on his regular schedule, coming twice/yr and he even gives a discount for that!…"
  },
  {
    "name": "Eli Walker",
    "text": "…Zach was incredibly prompt, arriving exactly when he said he would, and he carried himself with the utmost professionalism throughout the entire job. The windows looked flawless when he was done, crystal clear and streak-free.…"
  },
  {
    "name": "Sonia Cleven",
    "text": "I cannot recommend Samson Window Cleaning enough. Zach and his team are thorough, clean, neat, polite and professional!"
  },
  {
    "name": "Scott Lowe (Scott and Lee Ann)",
    "text": "Couldn’t ask for a more professional group of guys. Zach and crew did an amazing job on our windows and exterior trim. Very punctual and communication was off the charts."
  },
  {
    "name": "Sandy Andrews",
    "text": "…They are thorough, use clean tools, and leave the windows sparkling clean.…"
  },
  {
    "name": "Marc Rinaldi",
    "text": "Very professional highly satisfied with the service provided. Samson was easy to work with and conducted his business efficiently and effectively. Will definitely be a repeat customer."
  }
];
const email=process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'zach@samsonwindowcleaning.com';
const contact=(subject='Window cleaning service')=>{window.location.href='mailto:'+email+'?subject='+encodeURIComponent('Samson — '+subject)+'&body='+encodeURIComponent('Hello Samson,\n\nI would like to request service.\nProperty address:\nWindow count:\nService frequency:\nPhone:\n')};
export default function Home(){const [open,setOpen]=useState(false);const [activeVideo,setActiveVideo]=useState<string|null>(null);
const [seasonalThumbnailFailed,setSeasonalThumbnailFailed]=useState(false);
const videoCloseRef=useRef<HTMLButtonElement>(null);
const videoWatchRef=useRef<HTMLAnchorElement>(null);
const activeVideoTitle=activeVideo===seasonalVideo.youtubeId?seasonalVideo.title:videos.find(video=>video.youtubeId===activeVideo)?.name??'Samson project video';
const [newYearOfferOpen,setNewYearOfferOpen]=useState(false);
const [serviceMenuOpen,setServiceMenuOpen]=useState(false);
const serviceMenuRef=useRef<HTMLDetailsElement>(null);
const closeServicesMenu=()=>{if(serviceMenuRef.current)serviceMenuRef.current.open=false;setServiceMenuOpen(false);setOpen(false);};
useEffect(()=>{
  if(!serviceMenuOpen)return;
  const closeOutside=(event:Event)=>{if(event.target instanceof Node&&!serviceMenuRef.current?.contains(event.target)){if(serviceMenuRef.current)serviceMenuRef.current.open=false;setServiceMenuOpen(false);}};
  document.addEventListener('pointerdown',closeOutside);document.addEventListener('focusin',closeOutside);
  return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('focusin',closeOutside);};
},[serviceMenuOpen]);
const videoRailRef=useRef<HTMLDivElement>(null);
const reviewRailRef=useRef<HTMLDivElement>(null);
const [reviewScroll,setReviewScroll]=useState({left:false,right:true});
const syncReviewScroll=()=>{
  const rail=reviewRailRef.current;
  if(!rail)return;
  setReviewScroll({left:rail.scrollLeft>3,right:rail.scrollLeft+rail.clientWidth<rail.scrollWidth-3});
};
useEffect(()=>{
  syncReviewScroll();
  window.addEventListener('resize',syncReviewScroll);
  return()=>window.removeEventListener('resize',syncReviewScroll);
},[]);
const scrollReviews=(direction:-1|1)=>{
  const rail=reviewRailRef.current;
  if(!rail)return;
  const card=rail.querySelector<HTMLElement>('.mockReviewCard');
  const gap=Number.parseFloat(window.getComputedStyle(rail).columnGap)||14;
  const distance=(card?.offsetWidth ?? rail.clientWidth*.8)+gap;
  rail.scrollBy({left:direction*distance,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
};

const [videoScroll,setVideoScroll]=useState({left:false,right:true});
const syncVideoScroll=()=>{
  const rail=videoRailRef.current;
  if(!rail)return;
  setVideoScroll({left:rail.scrollLeft>3,right:rail.scrollLeft+rail.clientWidth<rail.scrollWidth-3});
};
useEffect(()=>{
  syncVideoScroll();
  window.addEventListener('resize',syncVideoScroll);
  return()=>window.removeEventListener('resize',syncVideoScroll);
},[]);
const scrollVideos=(direction:-1|1)=>{
  const rail=videoRailRef.current;
  if(!rail)return;
  const card=rail.querySelector<HTMLElement>('.mockVideoCard');
  const distance=(card?.offsetWidth ?? rail.clientWidth*.8)+18;
  rail.scrollBy({left:direction*distance,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
};
useEffect(()=>{if(!activeVideo)return;const previous=document.body.style.overflow,trigger=document.activeElement;document.body.style.overflow='hidden';videoCloseRef.current?.focus();const onEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setActiveVideo(null);if(event.key==='Tab'){if(event.shiftKey&&document.activeElement===videoCloseRef.current){event.preventDefault();videoWatchRef.current?.focus()}else if(!event.shiftKey&&document.activeElement===videoWatchRef.current){event.preventDefault();videoCloseRef.current?.focus()}}};window.addEventListener('keydown',onEscape);return()=>{document.body.style.overflow=previous;window.removeEventListener('keydown',onEscape);if(trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus()}},[activeVideo]);return <>
<header className="mockHeader"><a className="mockLogo" href="#home" onClick={closeServicesMenu}><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/></a><nav id="samson-main-nav" aria-label="Main navigation" className={open?'mockNav open':'mockNav'}><a className="active" href="#home" onClick={closeServicesMenu}>Home</a><details ref={serviceMenuRef} className="esNavGroup" onToggle={event=>setServiceMenuOpen(event.currentTarget.open)} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(serviceMenuRef.current)serviceMenuRef.current.open=false;setServiceMenuOpen(false);serviceMenuRef.current?.querySelector('summary')?.focus();}}}><summary>Services<ChevronDown size={15} aria-hidden="true"/></summary><div className="esNavLinks"><div><strong>Window Cleaning</strong><a href="/residential-estimate" onClick={closeServicesMenu}>Residential</a><a href="/storefront-pricing" onClick={closeServicesMenu}>Storefronts</a><a href="/commercial-assessment" onClick={closeServicesMenu}>Commercial / HOA</a></div><div><strong>Exterior Care</strong>{exteriorServiceSlugs.map(slug=><a key={slug} href={'/'+slug} onClick={closeServicesMenu}>{exteriorServices[slug].title}</a>)}</div></div></details><a href="#work" onClick={closeServicesMenu}>Our Work</a><a href="#about" onClick={closeServicesMenu}>About</a></nav><a href="/get-started" className="mockRedBtn mockHeaderCta">Explore Subscriptions <ArrowRight size={18}/></a><button aria-label="Toggle menu" aria-expanded={open} aria-controls="samson-main-nav" className="mockMenu" onClick={()=>{closeServicesMenu();setOpen(!open);}}>{open?<X/>:<Menu/>}</button></header>
<main id="home">
<NewYearOffer blocked={open||serviceMenuOpen||Boolean(activeVideo)} onOpenChange={setNewYearOfferOpen}/>
<section className="mockHero mockHeroPhoto">
  <img className="mockHeroPhotoImage" src="/Professional%20Window%20Cleaner%20at%20Work.png" alt="Samson technician cleaning commercial glass with a water-fed pole" fetchPriority="high" />
  <div className="mockHeroPhotoShade" aria-hidden="true"/>
  <div className="mockHeroContent">
    <p className="mockEyebrow white">Residential &amp; Commercial Window Cleaning</p>
    <h1>Clean Windows.<br/><em>On Subscription.</em></h1>
    <p>Professional window cleaning for homes and businesses in Charlotte, Concord and Lake Norman. Request a free estimate for one-time residential cleaning, or choose a regular storefront subscription. We’ll confirm the details and arrange your service directly.</p>
    <div className="mockTrust">
      <span><ShieldCheck/>15 Years<br/>In Business</span>
      <span><Gem/>Residential &amp;<br/>Commercial Experts</span>
      <span><Star/>4.9-Star<br/>Google Rating</span>
    </div>
    <div className="mockButtons">
      <a href="/get-started" className="mockRedBtn">Explore Subscriptions <ArrowRight size={19}/></a>
      <a href="/residential-estimate" className="mockOutlineBtn">Free Residential Estimate <ArrowRight size={17}/></a>
    </div>
  </div>
</section>
<section className="svFeature" aria-labelledby="samson-seasonal-video-title">
  <div className="svFeatureInner">
    <div className="svFeatureCopy">
      <p className="svEyebrow">Featured this season</p>
      <h2 id="samson-seasonal-video-title">A fresh start.<br/><span>For your whole exterior.</span></h2>
      <p>Window cleaning, gutter cleaning, pressure washing and soft washing. Explore exterior care for your home or business, with one team to contact.</p>
      <a className="svServicesLink" href="#services">Explore our services <ArrowRight size={18} aria-hidden="true"/></a>
    </div>
    <div className="svFeatureMedia">
      <button type="button" className="svVideoPreview" onClick={()=>setActiveVideo(seasonalVideo.youtubeId)} aria-label="Play Samson’s seasonal exterior cleaning video">
        <img src={seasonalThumbnailFailed?seasonalVideo.fallback:seasonalVideo.thumbnail} alt="" loading="lazy" decoding="async" onError={()=>{if(!seasonalThumbnailFailed)setSeasonalThumbnailFailed(true)}}/>
        <span className="svPreviewShade" aria-hidden="true"/>
        <span className="svPlayIcon" aria-hidden="true"><Play size={29} fill="currentColor"/></span>
        <span className="svPlayLabel">Play seasonal video <ArrowRight size={16} aria-hidden="true"/></span>
      </button>
      <a className="svYouTubeLink" href={'https://www.youtube.com/watch?v='+seasonalVideo.youtubeId} target="_blank" rel="noopener noreferrer">Watch on YouTube <ArrowRight size={14} aria-hidden="true"/></a>
    </div>
  </div>
</section>
<section id="services" className="mockServices"><div className="mockHeading"><div><p className="mockEyebrow">Our Services</p><h2>Exterior Window Cleaning</h2></div><p>Streak-free results using professional water-fed pole systems.<br/>One-time residential cleaning and regular care for storefronts, commercial properties, and HOA common areas.</p></div><div className="mockServiceGrid">{services.map(s=><article key={s.name}><img src={s.img} alt={s.name}/><h3>{s.name}</h3><p>{s.desc}</p>{s.name==='Residential Homes'&&<a href="/residential-estimate" className="mockTextLink">Request a free estimate →</a>}</article>)}</div></section>
<ExteriorServicesOverview/>
<PricingOverview/>


<section id="commercial" className="mockCommercial"><div className="mockCommercialIntro"><p className="mockEyebrow">Commercial Focus</p><h2>Built for<br/>Business</h2><p>Storefront cleaning subscriptions make routine glass care part of your business schedule. Larger single-story properties and HOA common areas start with a project assessment; we arrange a walkthrough when needed.</p><a href="/commercial-assessment" className="mockRedBtn">Request an Assessment <ArrowRight size={17}/></a></div><div className="mockCommercialPic"/><div className="mockBenefits">{['Recurring cleaning subscriptions','Competitive commercial pricing','Minimal disruption to your business','Professional and insured','Lake Norman / Concord area'].map(s=><p key={s}><Check size={17}/>{s}</p>)}</div></section>
<section className="mockFleet" aria-labelledby="samson-fleet-heading">
  <div className="mockFleetCopy">
    <p className="mockEyebrow">The Samson Vision</p>
    <h2 id="samson-fleet-heading">BUILT FOR <span>THE JOB.</span></h2>
    <p>We're building Samson around organized equipment, efficient service, and consistently high standards — for homes, storefronts, commercial properties, and managed common areas.</p>
    
    <a href="#work" className="mockFleetLink">See Our Work <ArrowRight size={17}/></a>
  </div>
  <figure className="mockFleetArt">
    <img src="/samson-van-white-tagline.png" alt="Black SAMSON window cleaning van with the approved white, gold and red branding" loading="lazy" decoding="async"/>
  </figure>
</section>
<section className="mockWork" id="work">
  <div><p className="mockEyebrow">Our Work</p><h2>Real Results</h2></div>
  <div className="mockVideoCarousel">
    <div className="mockVideoToolbar">
      <span>Scroll to see more projects</span>
      <div className="mockVideoArrows">
        <button type="button" aria-label="Scroll projects left" aria-controls="samson-video-strip" onClick={()=>scrollVideos(-1)} disabled={!videoScroll.left}><ChevronLeft size={19}/></button>
        <button type="button" aria-label="Scroll projects right" aria-controls="samson-video-strip" onClick={()=>scrollVideos(1)} disabled={!videoScroll.right}><ChevronRight size={19}/></button>
      </div>
    </div>
    <div id="samson-video-strip" className="mockVideoGrid" ref={videoRailRef} role="region" aria-label="Window cleaning project videos" tabIndex={0} onScroll={syncVideoScroll}>
      {videos.map(v=>v.youtubeId?<button type="button" className="mockVideoCard" key={v.name} onClick={()=>setActiveVideo(v.youtubeId ?? null)} aria-label={'Play '+v.name+' video'}><div className="mockVideo"><img src={v.img} alt={v.name}/><span><Play size={17} fill="white"/></span></div><strong>{v.name}</strong></button>:<a key={v.name} href="https://www.youtube.com/@samsoncleans" target="_blank" rel="noopener noreferrer" aria-label={'View Samson videos: '+v.name}><div className="mockVideo"><img src={v.img} alt={v.name}/><span><Play size={17} fill="white"/></span></div><strong>{v.name}</strong></a>)}
    </div>
  </div>
</section>
{activeVideo&&<div className="mockVideoOverlay" role="presentation" onClick={()=>setActiveVideo(null)}><div className="mockVideoDialog" role="dialog" aria-modal="true" aria-labelledby="samson-active-video-title" onClick={event=>event.stopPropagation()}><div className="mockVideoDialogTop"><strong id="samson-active-video-title">{activeVideoTitle}</strong><button ref={videoCloseRef} type="button" className="mockVideoClose" onClick={()=>setActiveVideo(null)} aria-label="Close video"><X size={24}/></button></div><div className="mockVideoFrame"><iframe title={activeVideoTitle+' | Samson Professional Window Cleaning'} src={'https://www.youtube-nocookie.com/embed/'+activeVideo+(activeVideo===seasonalVideo.youtubeId?'?autoplay=0&controls=1&playsinline=1&rel=0':'?autoplay=1&rel=0')} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/></div><a ref={videoWatchRef} href={'https://www.youtube.com/watch?v='+activeVideo} target="_blank" rel="noopener noreferrer" className="mockVideoYouTubeLink">Watch on YouTube if playback is unavailable</a></div></div>}
<section className="mockReviews" id="reviews" aria-labelledby="samson-reviews-title">
  <div className="mockReviewsHeading">
    <div>
      <p className="mockEyebrow">Google Reviews</p>
      <h2 id="samson-reviews-title">Trusted by Our Customers</h2>
      <p>Real feedback from customers we've served.</p>
    </div>
    <a href={googleReviewsUrl} target="_blank" rel="noopener noreferrer" className="mockGoogleRating" aria-label="Read all Samson Google reviews, rated 4.9 out of 5">
      <strong>4.9 <span>/ 5</span></strong>
      <span className="mockGoogleRatingStars" aria-hidden="true">{Array.from({length:5},(_,i)=><Star key={i} size={14} fill="currentColor"/>)}</span>
      <small>178 Google reviews <ArrowRight size={13}/></small>
    </a>
  </div>
  <div className="mockVideoToolbar mockReviewsToolbar">
    <span>Scroll to read more customer reviews</span>
    <div className="mockVideoArrows">
      <button type="button" aria-label="Scroll reviews left" aria-controls="samson-review-strip" onClick={()=>scrollReviews(-1)} disabled={!reviewScroll.left}><ChevronLeft size={19}/></button>
      <button type="button" aria-label="Scroll reviews right" aria-controls="samson-review-strip" onClick={()=>scrollReviews(1)} disabled={!reviewScroll.right}><ChevronRight size={19}/></button>
    </div>
  </div>
  <div id="samson-review-strip" className="mockReviewsGrid" role="region" aria-label="Google customer review carousel" tabIndex={0} ref={reviewRailRef} onScroll={syncReviewScroll}>
    {customerReviews.map(review=><article key={review.name} className="mockReviewCard">
      <div className="mockReviewStars" aria-label="5 out of 5 stars">{Array.from({length:5},(_,i)=><Star key={i} size={14} fill="currentColor"/>)}</div>
      <blockquote>“{review.text}”</blockquote>
      <p><strong>{review.name}</strong><span>Google review</span></p>
    </article>)}
  </div>
  <a className="mockReviewsReadAll" href={googleReviewsUrl} target="_blank" rel="noopener noreferrer">Read more customer reviews on Google <ArrowRight size={16}/></a>
</section>
<section className="mockAbout" id="about" aria-labelledby="samson-about-heading">
  <div className="mockAboutCopy">
    <p className="mockEyebrow">About Samson</p>
    <h2 id="samson-about-heading">THE SAMSON <span>STANDARD.</span></h2>
    <div className="mockAboutExperience" aria-label="15 years in business"><strong>15</strong><span>YEARS IN<br/>BUSINESS</span></div>
    <p className="mockAboutIntro">Built on experience. Driven by higher standards.</p>
    <p>For 15 years, Samson Professional Window Cleaning has built its reputation on dependable service, attention to detail, and professional results.</p>
    <p>For homes, commercial storefronts and managed properties, our focus is consistent window cleaning, clear communication, and service you can count on. Choose a one-time residential cleaning or ongoing storefront service, with interior cleaning available on request.</p>
    <div className="mockAboutPrinciples">
      <span><Check size={16}/> Consistent standards</span>
      <span><Check size={16}/> Dependable scheduling</span>
      <span><Check size={16}/> Long-term relationships</span>
    </div>
    <a className="mockRedBtn mockAboutCta" href="#contact">Work With Samson <ArrowRight size={17}/></a>
  </div>
</section>
<section className="mockClose mockBookingSplit" id="contact" aria-labelledby="book-service-heading">
  <div>
    <h2 id="book-service-heading">Book Your Service</h2>
    <p>Choose the type of property you’d like us to clean.</p>
  </div>
  <div className="mockBookingOptions">
    <a className="mockBookingOption" href="/residential-estimate"><h3><span>Residential Cleaning</span><ArrowRight size={19} aria-hidden="true"/></h3><p>Request a free estimate for a one-time home cleaning.</p></a>
    <a className="mockBookingOption" href="/storefront-pricing"><h3><span>Storefront Subscriptions</span><ArrowRight size={19} aria-hidden="true"/></h3><p>Choose your services and sign up. We’ll contact you to arrange cleaning.</p></a>
    <a className="mockBookingOption" href="/commercial-assessment"><h3><span>Commercial &amp; HOA</span><ArrowRight size={19} aria-hidden="true"/></h3><p>Request an assessment for a commercial property or HOA.</p></a>
  </div>
</section>
<QuickContact blocked={open||serviceMenuOpen||Boolean(activeVideo)||newYearOfferOpen}/>
</main><footer className="mockFooter"><div className="mockFooterBrand"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/></div><div className="esHomeFooterLinks"><a href="https://www.instagram.com/samsoncleans/" target="_blank" rel="noopener noreferrer">Instagram</a><a href="https://www.youtube.com/@samsoncleans" target="_blank" rel="noopener noreferrer">YouTube</a><a href="#quick-contact">Contact</a>{exteriorServiceSlugs.map(slug=><a key={slug} href={'/'+slug}>{exteriorServices[slug].title}</a>)}<a href="/checkout">Existing booking</a><a href="/storefront-terms">Existing subscription terms</a><a href="/privacy">Privacy</a></div></footer>
</>}
