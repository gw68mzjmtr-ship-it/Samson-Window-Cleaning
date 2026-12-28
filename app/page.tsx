'use client';
import { useEffect, useRef, useState } from 'react';
import QuickContact from './QuickContact';
import PhoneContact from './PhoneContact';
import { CoreServicesOverview, AudienceServicesOverview } from './ServiceDirectory';
import './seasonal-video.css';
import './home-general.css';
import { ArrowRight, Check, Menu, X, Play, Gem, ShieldCheck, ChevronLeft, ChevronRight, ChevronDown, Star } from 'lucide-react';

const homeServiceLinks=[{slug:'window-cleaning',title:'Window Cleaning'},{slug:'gutter-cleaning',title:'Gutter Cleaning'},{slug:'pressure-washing',title:'Pressure Washing'},{slug:'soft-washing',title:'Soft Washing'}] as const;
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
export default function Home(){const [open,setOpen]=useState(false);const [activeVideo,setActiveVideo]=useState<string|null>(null);
const [seasonalThumbnailFailed,setSeasonalThumbnailFailed]=useState(false);
const videoCloseRef=useRef<HTMLButtonElement>(null);
const videoWatchRef=useRef<HTMLAnchorElement>(null);
const activeVideoTitle=activeVideo===seasonalVideo.youtubeId?seasonalVideo.title:videos.find(video=>video.youtubeId===activeVideo)?.name??'Samson project video';
const [serviceMenuOpen,setServiceMenuOpen]=useState(false);
const residentialMenuRef=useRef<HTMLDetailsElement>(null);
const commercialMenuRef=useRef<HTMLDetailsElement>(null);
const navigationToggleRef=useRef<HTMLButtonElement>(null);
const closeAudienceMenus=()=>{if(residentialMenuRef.current)residentialMenuRef.current.open=false;if(commercialMenuRef.current)commercialMenuRef.current.open=false;setServiceMenuOpen(false);};
const closeServicesMenu=()=>{closeAudienceMenus();setOpen(false);};
const audienceToggled=(details:HTMLDetailsElement)=>{if(details.open){const other=details===residentialMenuRef.current?commercialMenuRef.current:residentialMenuRef.current;if(other)other.open=false;}setServiceMenuOpen(Boolean(residentialMenuRef.current?.open||commercialMenuRef.current?.open));};
useEffect(()=>{
  if(!serviceMenuOpen)return;
  const closeOutside=(event:Event)=>{if(event.target instanceof Node&&!residentialMenuRef.current?.contains(event.target)&&!commercialMenuRef.current?.contains(event.target))closeAudienceMenus();};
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
<header className="mockHeader hgHeader">
  <a className="mockLogo" href="#home" onClick={closeServicesMenu}><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/></a>
  <nav id="samson-main-nav" aria-label="Main navigation" className={open?'mockNav hgNav open':'mockNav hgNav'} onKeyDown={event=>{if(event.key==='Escape'&&open){event.preventDefault();closeServicesMenu();navigationToggleRef.current?.focus();}}}>
    <a href="#home" onClick={closeServicesMenu}>Home</a>
    {(['residential','commercial'] as const).map(audience=><details key={audience} ref={audience==='residential'?residentialMenuRef:commercialMenuRef} className="hgAudienceMenu" onToggle={event=>audienceToggled(event.currentTarget)} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeAudienceMenus();event.currentTarget.querySelector('summary')?.focus();}}}>
      <summary>{audience==='residential'?'Residential':'Commercial'}<ChevronDown size={15} aria-hidden="true"/></summary>
      <div className="hgAudienceLinks">
        <a className="hgAudienceHub" href={'/'+audience} onClick={closeServicesMenu}>{audience==='residential'?'All Residential Services':'All Commercial & HOA Services'}<ArrowRight size={15} aria-hidden="true"/></a>
        {homeServiceLinks.map(service=><a key={service.slug} href={'/'+service.slug+'?property='+audience} onClick={closeServicesMenu}>{service.title}</a>)}
        {audience==='commercial'&&<a className="hgStorefrontLink" href="/storefront-pricing" onClick={closeServicesMenu}>Storefront Window Plans</a>}
      </div>
    </details>)}
    <a href="#work" onClick={closeServicesMenu}>Our Work</a><a href="#about" onClick={closeServicesMenu}>About</a>
  </nav>
  <div className="hgHeaderActions"><PhoneContact className="hgHeaderContact" compact/><a href="/get-started" className="mockRedBtn hgEstimate">Get a Free Estimate <ArrowRight size={16} aria-hidden="true"/></a></div>
  <button ref={navigationToggleRef} type="button" aria-label={open?'Close navigation menu':'Open navigation menu'} aria-expanded={open} aria-controls="samson-main-nav" className="mockMenu hgMenu" onClick={()=>{const nextOpen=!open;closeServicesMenu();setOpen(nextOpen);if(nextOpen)requestAnimationFrame(()=>document.getElementById('samson-main-nav')?.querySelector<HTMLAnchorElement>('a')?.focus());}}>{open?<X/>:<Menu/>}</button>
</header>
<main id="home">
<section className="mockHero mockHeroPhoto hgHero">
  <img className="mockHeroPhotoImage" src="/Professional%20Window%20Cleaner%20at%20Work.png" alt="Samson technician cleaning commercial glass with a water-fed pole" fetchPriority="high" />
  <div className="mockHeroPhotoShade" aria-hidden="true"/>
  <div className="mockHeroContent">
    <p className="mockEyebrow white">Residential · Commercial · HOA</p>
    <h1>Window &amp; Exterior<br/><em>Cleaning.</em></h1>
    <p>I’m Zach “Samson” Hulce, Charlotte’s residential exterior cleaning expert. I provide window cleaning, gutter cleaning, pressure washing and soft washing for homes, businesses and HOA properties in Charlotte, Concord and Lake Norman. Work directly with Samson.</p>
    <div className="mockTrust">
      <span><ShieldCheck/>15 Years<br/>In Business</span>
      <span><Gem/>Owner-Operated<br/>Personal Service</span>
      <span><Star/>4.9-Star<br/>Google Rating</span>
    </div>
    <div className="mockButtons">
      <a href="/get-started" className="mockRedBtn">Get a Free Estimate <ArrowRight size={19} aria-hidden="true"/></a>
      <PhoneContact className="hgHeroContact"/>
    </div>
  </div>
</section>
<section className="svFeature" aria-labelledby="samson-seasonal-video-title">
  <div className="svFeatureInner">
    <div className="svFeatureCopy">
      <p className="svEyebrow">Featured this season</p>
      <h2 id="samson-seasonal-video-title">A fresh start.<br/><span>For your whole exterior.</span></h2>
      <p>From clean windows and gutters to refreshed siding and outdoor surfaces, I bring hands-on exterior care to your home or business.</p>
      <a className="svServicesLink" href="#services">Explore our services <ArrowRight size={18} aria-hidden="true"/></a>
    </div>
    <div className="svFeatureMedia">
      <button type="button" className="svVideoPreview" onClick={()=>setActiveVideo(seasonalVideo.youtubeId)} aria-label="Play Samson’s seasonal exterior cleaning video">
        <img src={seasonalThumbnailFailed?seasonalVideo.fallback:seasonalVideo.thumbnail} alt="" loading="lazy" decoding="async" onError={()=>{if(!seasonalThumbnailFailed)setSeasonalThumbnailFailed(true)}}/>
        <span className="svPreviewShade" aria-hidden="true"/>
        <span className="svPlayIcon" aria-hidden="true"><Play size={29} fill="currentColor"/></span>
      </button>
    </div>
  </div>
</section>
<CoreServicesOverview showPhotos/>
<AudienceServicesOverview/>
<section className="mockFleet" aria-labelledby="samson-fleet-heading">
  <div className="mockFleetCopy">
    <p className="mockEyebrow">Owner-operated. Ready for the job.</p>
    <h2 id="samson-fleet-heading">BUILT FOR <span>THE JOB.</span></h2>
    <p>I bring the equipment and hands-on care your home, storefront or commercial property needs. From the estimate to the cleaning, you work directly with Samson.</p>
    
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
      <p>Real feedback from Samson customers.</p>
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
<section className="mockAbout hgAboutOwner" id="about" aria-labelledby="samson-about-heading">
  <div className="mockAboutCopy">
    <p className="mockEyebrow">About Samson</p>
    <h2 id="samson-about-heading">THE SAMSON <span>STANDARD.</span></h2>
    <div className="mockAboutExperience" aria-label="15 years in business"><strong>15</strong><span>YEARS IN<br/>BUSINESS</span></div>
    <p className="mockAboutIntro">I’m on every job. I do the work myself. Work directly with Samson.</p>
    <p>Samson isn’t a large-scale cleaning company. I’m Zach “Samson” Hulce—an owner-operator who works directly for and with my customers.</p>
    <p>For 15 years, I’ve built Samson Professional Window Cleaning on dependable service, attention to detail and professional results.</p>
    <p>I’ll review your property’s needs, confirm the estimate and personally lead your window cleaning, gutter cleaning, pressure washing or soft washing.</p>
    <p>Any extra crew members I bring are background checked and complete my in-house Samson-certified training before assisting me.</p>
    <div className="mockAboutPrinciples">
      <span><Check size={16}/> Direct communication</span>
      <span><Check size={16}/> Dependable scheduling</span>
      <span><Check size={16}/> Long-term relationships</span>
    </div>
    <a className="mockRedBtn mockAboutCta" href="/get-started">Get a Free Estimate <ArrowRight size={17}/></a>
  </div>
  <figure className="hgOwnerPortrait">
    <img className="hgOwnerPhoto" src="/images/zach-owner-portrait.jpg" alt="Zach “Samson” Hulce, owner-operator of Samson" width={1284} height={1591} loading="lazy" decoding="async"/>
    <figcaption><strong>Zach “Samson” Hulce</strong><span>Owner-operator, Samson</span><img className="hgOwnerSignature" src="/images/zach-signature-gold.png" alt="Zach Hulce’s signature" width={2170} height={725} loading="lazy" decoding="async"/></figcaption>
  </figure>
  <div className="hgHistory" aria-labelledby="samson-history-heading">
    <div className="hgHistoryHeading"><div><p className="mockEyebrow">Years of hands-on experience</p><h3 id="samson-history-heading">A look back <span>at Samson.</span></h3><p>Earlier projects, familiar faces and the equipment behind years of real work. Today, you still work directly with me.</p></div><PhoneContact className="hgHistoryContact"/></div>
    <div className="hgHistoryGrid">
      <figure className="hgHistoryCard"><div className="hgHistoryPhoto"><img src="/images/about/samson-trailer.jpg" alt="Two uniformed window cleaners beside a branded Samson trailer" loading="lazy" decoding="async"/></div><figcaption><strong>The Samson trailer</strong><span>An earlier work setup. The phone number and service list printed on the trailer are historical; use this website for today’s services and contact details.</span></figcaption></figure>
      <figure className="hgHistoryCard"><div className="hgHistoryPhoto"><img src="/images/about/samson-earlier-work.jpg" alt="Two window cleaners with ladders and branded work vehicles" loading="lazy" decoding="async"/></div><figcaption><strong>Years in the trade</strong><span>A photo from earlier Samson working days.</span></figcaption></figure>
      <figure className="hgHistoryCard"><div className="hgHistoryPhoto"><img src="/images/about/samson-earlier-team.jpg" alt="An earlier Samson crew in uniform outside a stone building" loading="lazy" decoding="async"/></div><figcaption><strong>Part of the Samson story</strong><span>An earlier crew photo from the Samson archives.</span></figcaption></figure>
      <figure className="hgHistoryCard"><div className="hgHistoryPhoto"><img src="/images/about/residential-window-project.jpg" alt="Window cleaning in progress at a large brick home" loading="lazy" decoding="async"/></div><figcaption><strong>Residential window work</strong><span>Hands-on cleaning at a past residential project.</span></figcaption></figure>
      <figure className="hgHistoryCard"><div className="hgHistoryPhoto"><img src="/images/about/architectural-window-project.jpg" alt="Window cleaners working on tall glass at a contemporary home" loading="lazy" decoding="async"/></div><figcaption><strong>Glass, detail and experience</strong><span>A past project with large architectural windows.</span></figcaption></figure>
      <figure className="hgHistoryCard"><div className="hgHistoryPhoto"><img src="/images/about/exterior-washing-project.jpg" alt="Exterior washing in progress at a white house" loading="lazy" decoding="async"/></div><figcaption><strong>Exterior care in action</strong><span>Real work from an earlier exterior cleaning project.</span></figcaption></figure>
    </div>
  </div>
  <div className="hgOwnerBenefits" aria-label="Working directly with the owner">
    <article><h3>Direct communication</h3><p>I review your estimate, personally work on your property and follow up with you.</p></article>
    <article><h3>Owner-performed work</h3><p>I lead and work on every job. When needed, trained, background-checked crew members assist me.</p></article>
    <article><h3>Personal accountability</h3><p>You work directly with Samson for questions and follow-up. I’m responsible for your cleaning and the details we agreed on.</p></article>
  </div>
  <div className="hgOwnerGuarantee"><h3>My workmanship guarantee</h3><p>“If I miss an area during your cleaning, I’ll return to correct it at no extra cost.”</p><span>— Samson, owner-operator</span></div>
</section>
<section className="hgClosing" id="contact" aria-labelledby="book-service-heading">
  <div><p className="mockEyebrow">Start with a free estimate</p><h2 id="book-service-heading">Let’s care for<br/><span>your property.</span></h2><p>Tell me what needs cleaning. I’ll review your request, confirm the scope and price, and arrange service directly with you.</p></div>
  <div className="hgClosingActions"><a className="mockRedBtn" href="/get-started">Get a Free Estimate <ArrowRight size={18} aria-hidden="true"/></a><PhoneContact className="hgClosingContact"/><div className="hgAudienceShortcuts"><a href="/residential">Residential services</a><a href="/commercial">Commercial &amp; HOA services</a><a href="/storefront-pricing">Storefront window plans</a></div></div>
</section>
<QuickContact blocked={open||serviceMenuOpen||Boolean(activeVideo)}/>
</main><footer className="mockFooter hgFooter"><div className="mockFooterBrand"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/></div><div className="hgFooterContact"><PhoneContact compact/><a href="/get-started">Get a Free Estimate <ArrowRight size={15} aria-hidden="true"/></a></div><div className="hgFooterLinks"><a href="/residential">Residential</a><a href="/commercial">Commercial &amp; HOA</a>{homeServiceLinks.map(service=><a key={service.slug} href={'/'+service.slug}>{service.title}</a>)}<a href="/storefront-pricing">Storefront window plans</a><a href="#quick-contact">Contact Samson</a><a href="https://www.instagram.com/samsoncleans/" target="_blank" rel="noopener noreferrer">Instagram</a><a href="https://www.youtube.com/@samsoncleans" target="_blank" rel="noopener noreferrer">YouTube</a><a href="/checkout">Existing booking</a><a href="/storefront-terms">Existing subscription terms</a><a href="/privacy">Privacy</a></div></footer>
</>}
