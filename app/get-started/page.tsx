import type {Metadata} from 'next';
import Link from 'next/link';
import ServiceChoice from './ServiceChoice';
import './get-started.css';

export const metadata:Metadata={
 title:'Choose Your Window Cleaning Service | Samson',
 description:'Choose a free residential estimate, a storefront cleaning plan, or a commercial and HOA assessment with Samson Professional Window Cleaning.',
};

export default function GetStartedPage(){
 return <div className="gsPage">
  <header className="gsHeader">
   <div className="gsHeaderInner">
    <Link className="gsBrand" href="/" aria-label="Samson Window Cleaning home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning" width={1280} height={1280}/></Link>
    <Link className="gsBack" href="/"><span aria-hidden="true">←</span> Back to Home</Link>
   </div>
  </header>
  <main className="gsMain">
   <div className="gsIntro"><p className="gsEyebrow">LET’S GET STARTED</p><h1>What would you like cleaned?</h1><p>Choose your property type. We’ll take you to the right service or estimate.</p></div>
   <ServiceChoice/>
  </main>
  <footer className="gsFooter"><span>Samson Professional Window Cleaning</span><Link href="/privacy">Privacy</Link></footer>
 </div>;
}
