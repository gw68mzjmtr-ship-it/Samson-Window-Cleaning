import type {Metadata} from 'next';
import Link from 'next/link';
import CommercialPlans from '../CommercialPlans';
import '../pricing-overview.css';
export const metadata:Metadata={title:'Storefront Window Cleaning Subscriptions | Samson',description:'Choose your storefront cleaning plan and sign up. Samson will contact you to confirm the details and arrange your cleaning schedule.'};
export const dynamic='force-dynamic';
export default function StorefrontPricingPage(){
  return <div className="cpFlowPage"><header className="cpPageHeader"><Link href="/" aria-label="Samson home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning" width={1280} height={1280}/></Link><nav aria-label="Pricing page navigation"><Link href="/">Back to Home</Link><Link href="/commercial-assessment">Commercial / HOA Assessment</Link></nav></header><main><CommercialPlans/></main><footer className="cpPageFooter">Larger commercial or HOA project? <Link href="/commercial-assessment">Request an assessment.</Link> · <Link href="/residential-estimate">Free residential estimate</Link> · <Link href="/checkout">Existing booking</Link> · <Link href="/storefront-terms">Subscription terms</Link> · <Link href="/privacy">Privacy</Link></footer></div>;
}
