import type {Metadata} from 'next';
import Link from 'next/link';
import ServiceChoice from './ServiceChoice';
import PhoneContact from '../PhoneContact';
import {exteriorEstimateService} from '../estimate-services';
import './get-started.css';

export const metadata:Metadata={
 title:'Get a Free Cleaning Estimate | Samson',
 description:'Get a free residential or commercial estimate for window cleaning, gutter cleaning, pressure washing or soft washing with Samson.',
};

export default async function GetStartedPage({searchParams}:{searchParams:Promise<{service?:string|string[]}>}){
 const service=exteriorEstimateService((await searchParams).service);
 return <div className="gsPage">
  <header className="gsHeader">
   <div className="gsHeaderInner">
    <Link className="gsBrand" href="/" aria-label="Samson Window Cleaning home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning" width={1280} height={1280}/></Link>
    <PhoneContact className="gsPhoneContact" compact/>
   </div>
  </header>
  <main className="gsMain">
   <div className="gsIntro"><p className="gsEyebrow">Work directly with Samson</p><h1>Get a free estimate.</h1><p>{service?'Let’s talk about '+service.label.toLowerCase()+'. ':''}Is it for your home or your business? Choose below to send your request.</p></div>
   <ServiceChoice initialService={service?.slug}/>
  </main>
  <footer className="gsFooter"><span>Samson Professional Window Cleaning</span><Link href="/">Back to Home</Link><Link href="/privacy">Privacy</Link></footer>
 </div>;
}
