import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {localTrialAllowed} from '../server';
import {listStorefrontSignups} from '../../checkout/storefront-signups';
import type {StorefrontSignup} from '../../storefront-signup-model';
import {listResidentialEstimates} from '../../checkout/residential-estimates';
import type {ResidentialEstimate} from '../../residential-estimate/estimate-model';
import '../../booking/walkthrough/walkthrough.css';

export const dynamic='force-dynamic';
export const metadata={title:'Samson signups and estimate requests',robots:{index:false,follow:false}};
const money=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});

export default async function Page(){
 if(!localTrialAllowed((await headers()).get('host')))notFound();
 let signups:StorefrontSignup[]|undefined;
 let estimates:ResidentialEstimate[]|undefined;
 const [signupResult,estimateResult]=await Promise.allSettled([listStorefrontSignups(),listResidentialEstimates()]);
 if(signupResult.status==='fulfilled')signups=signupResult.value;
 if(estimateResult.status==='fulfilled')estimates=estimateResult.value;
 return <main className="bw" style={{padding:24,maxWidth:1100,margin:'auto'}}>
  <p>PRIVATE SAMSON SIGNUP INBOX</p>
  <h1>Customer requests</h1>
  <p>Contact each customer to confirm scope, pricing and the service schedule.</p>
  <p><a href="/zoho-trial/operations">Scheduling desk</a> · <a href="/zoho-trial/subscriptions">Existing subscriptions</a> · <a href="/zoho-trial/bookings">Invoices and appointments</a></p>
  <h2>Storefront signups</h2>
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
  <h2 style={{marginTop:40}}>Residential free estimates</h2>
  {!estimates?<p role="alert">Estimate requests could not be loaded. Reload this inbox to check again.</p>:estimates.length?estimates.map(estimate=><article key={estimate.id} className="bwPanel" style={{marginTop:24}}>
   <h3>{estimate.customer.name}</h3>
   <p><a href={'mailto:'+estimate.customer.email}>{estimate.customer.email}</a> · <a href={'tel:'+estimate.customer.phone}>{estimate.customer.phone}</a></p>
   <p>{[estimate.customer.street,estimate.customer.city,estimate.customer.state,estimate.customer.zip].join(', ')}</p>
   <p>Requested service · {({'exterior':'Exterior window cleaning','inside-and-out':'Inside and outside window cleaning','unsure':'Needs help choosing services'})[estimate.scope]}</p>
   {estimate.details&&<p style={{whiteSpace:'pre-wrap'}}>{estimate.details}</p>}
   <p>Contact permission received {new Date(estimate.createdAt).toLocaleString('en-US',{timeZone:'America/New_York'})} Eastern · {estimate.consentText}</p>
   <small>Estimate request {estimate.id} · {estimate.status}</small>
  </article>):<p>No residential estimate requests have been received yet.</p>}
  <p>Latest 200 requests of each type shown. Reload to refresh.</p>
 </main>;
}
