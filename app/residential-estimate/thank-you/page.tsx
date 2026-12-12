import Link from 'next/link';
import '../../pricing-overview.css';
import '../../commercial-assessment/assessment.css';

export const metadata={title:'Thank You for Your Estimate Request | Samson',robots:{index:false,follow:false}};

export default function EstimateThankYou(){
  return <>
    <header className="cpPageHeader"><Link href="/" aria-label="Samson home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning"/></Link></header>
    <main className="assessmentPage"><div className="assessmentIntro">
      <p className="poEyebrow">YOUR FREE-ESTIMATE REQUEST IS RECEIVED</p>
      <h1>Thank you<br/><span>for reaching out!</span></h1>
      <p>Thank you for considering Samson for your home’s window cleaning. We’ve received your request, and <strong>Samson will be in touch within 24 hours</strong> to discuss your needs and help with your free estimate.</p>
      <p>We look forward to helping your windows shine.</p>
      <Link href="/">Return to the homepage →</Link>
    </div></main>
    <footer className="cpPageFooter"><a href="mailto:zach@samsonwindowcleaning.com">zach@samsonwindowcleaning.com</a> · <Link href="/privacy">Privacy</Link></footer>
  </>;
}
