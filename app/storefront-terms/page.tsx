import Link from 'next/link';
import {storefrontTerms,storefrontConsentVersion} from '../storefront-terms';
import '../booking/walkthrough/walkthrough.css';
export const metadata={title:'Storefront subscription terms | Samson'};
export default function Page(){return <main className="bw" style={{maxWidth:900,margin:'auto',padding:24}}><Link href="/storefront-pricing">← Storefront subscriptions</Link><h1>Existing storefront subscription terms</h1><p>New website signups request services. Samson confirms scope, scheduling and billing directly with you. The terms below describe existing online subscription agreements.</p><p>Version {storefrontConsentVersion}.</p>{storefrontTerms.map(section=><section key={section.title}><h2>{section.title}</h2><p>{section.text}</p></section>)}<p>Questions: <a href="mailto:zach@samsonwindowcleaning.com">zach@samsonwindowcleaning.com</a></p></main>}
