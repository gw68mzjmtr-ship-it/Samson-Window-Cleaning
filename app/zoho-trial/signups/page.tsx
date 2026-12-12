import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {localTrialAllowed} from '../server';
import {listStorefrontSignups} from '../../checkout/storefront-signups';
import type {StorefrontSignup} from '../../storefront-signup-model';
import '../../booking/walkthrough/walkthrough.css';

export const dynamic='force-dynamic';
export const metadata={title:'Samson storefront signups',robots:{index:false,follow:false}};
const money=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});

export default async function Page(){
 if(!localTrialAllowed((await headers()).get('host')))notFound();
 let signups:StorefrontSignup[]|undefined;
 try{signups=await listStorefrontSignups()}catch{}
 return <main className="bw" style={{padding:24,maxWidth:1100,margin:'auto'}}>
  <p>PRIVATE SAMSON SIGNUP INBOX</p>
  <h1>Storefront signups</h1>
  <p>Contact each customer to confirm scope, pricing and the service schedule.</p>
  <p><a href="/zoho-trial/operations">Scheduling desk</a> · <a href="/zoho-trial/subscriptions">Existing subscriptions</a> · <a href="/zoho-trial/bookings">Invoices and appointments</a></p>
  {!signups?<p role="alert">Signups could not be loaded. Reload this inbox to check again.</p>:signups.length?signups.map(signup=><article key={signup.id} className="bwPanel" style={{marginTop:24}}>
   <h2>{signup.customer.businessName}</h2>
   <p>{signup.customer.name} · <a href={'mailto:'+signup.customer.email}>{signup.customer.email}</a> · <a href={'tel:'+signup.customer.phone}>{signup.customer.phone}</a></p>
   <p>{[signup.customer.street,signup.customer.city,signup.customer.state,signup.customer.zip].join(', ')}</p>
   <ul>{signup.estimate.services.map((service,index)=><li key={index}>{service}</li>)}</ul>
   <p>Estimated monthly service {money(signup.estimate.monthlyCents)} · One-time work {money(signup.estimate.oneTimeCents)} · First full-month estimate {money(signup.estimate.firstEstimateCents)}</p>
   <p>Confirm the first service period and final amount with the customer.</p>
   <p>Contact permission received {new Date(signup.createdAt).toLocaleString('en-US',{timeZone:'America/New_York'})} Eastern · {signup.consentText}</p>
   <small>Signup {signup.id} · {signup.status}</small>
  </article>):<p>No storefront signups have been received yet.</p>}
  <p>Latest 200 signups shown. Reload to refresh.</p>
 </main>;
}
