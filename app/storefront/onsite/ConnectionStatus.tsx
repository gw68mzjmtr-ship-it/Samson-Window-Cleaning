'use client';
import {useState} from 'react';
import type {EnrollmentReadiness} from '../../checkout/enrollment-readiness';

function Indicator({label,value,setting=false}:{label:string;value:boolean;setting?:boolean}){
 const yes=value===true;
 return <div>
  <dt>{label}</dt>
  <dd data-ok={yes}>{setting?(yes?'On':'Off'):(yes?'Passed':'Pending')}</dd>
 </div>;
}

export function ConnectionResults({status}:{status:EnrollmentReadiness}){
 const {flags,checks}=status;
 const production=status.environment==='production';
 const account=production&&checks.intendedAccountVerified;
 return <div className="soConnections">
  <p role="status" className="soEnvironment">
   <strong>{production?'Production':status.environment==='sandbox'?'Sandbox':'Unconfigured'}</strong>
   {' · '}On and Off show website settings. Passed and Pending show the results of this check.
  </p>
  <div className="soConnectionGrid">
   <section>
    <h3>Square customers</h3>
    <dl>
     <Indicator label="Samson production account" value={account}/>
     <Indicator label="Customer directory access" value={checks.directoryPermissionsVerified}/>
     <Indicator label="Storefront customer sync" setting value={flags.squareCustomerSync}/>
     <Indicator label="Home and commercial estimate sync" setting value={flags.squareEstimateSync}/>
     <Indicator label="Card and billing permissions" value={checks.futureBillingPermissionsVerified}/>
     <Indicator label="Approved plan checkout" setting value={flags.approvedPlanCheckout}/>
    </dl>
    <p>{!account?'Check the production account and location in Square.':!checks.directoryPermissionsVerified?'Confirm customer read and write permissions in Square.':!flags.squareCustomerSync?'Enable storefront customer sync before syncing estimates.':!flags.squareEstimateSync?'Enable estimate sync to include residential and commercial requests.':'Check individual requests in Square’s Customer Directory to confirm delivery.'}</p>
   </section>
   <section>
    <h3>Apple Pay online</h3>
    <dl>
     <Indicator label="Public domain file matches" value={checks.applePayAssociationPubliclyVerified}/>
     <Indicator label="Domain registration setting" setting value={flags.applePayDomainVerified}/>
     <Indicator label="Apple Pay checkout" setting value={flags.applePayCheckout}/>
     <Indicator label="Online checkout checks" value={status.applePayPreflightPassed}/>
    </dl>
    <p>{!checks.applePayAssociationPubliclyVerified?'Publish Square’s domain file on www.samsonwindowcleaning.com and check again.':!flags.applePayDomainVerified?'Confirm www.samsonwindowcleaning.com in Square’s production Apple Pay settings before enabling checkout.':'Customers can check availability in Safari on their own device after signing. Monthly billing requires a separate card.'}</p>
   </section>
   <section>
    <h3>Square Reader in person</h3>
    <dl>
     <Indicator label="Order and payment access" value={checks.posReadPermissionsVerified}/>
     <Indicator label="On-site signup" setting value={flags.onsiteCheckout}/>
     <Indicator label="Return address setting" setting value={flags.posCallbackRegistered}/>
     <Indicator label="Payment matching setting" setting value={flags.posBindingVerified}/>
     <Indicator label="Reader checkout" setting value={flags.posCheckout}/>
     <Indicator label="Reader checkout checks" value={status.posPreflightPassed}/>
    </dl>
    <p>Pair the reader in Square Point of Sale under More → Settings → Hardware → Square Readers. Only the app shows pairing status.</p>
    <a href="/storefront/onsite/reader-test">Review Reader test status</a>
    <p className="soReaderCost">Checking status is free. Completing the optional test charges $1 with no automatic refund.</p>
   </section>
  </div>
  <p className="soFine">These checks do not test a physical payment or confirm registration in Square. Check the Apple Pay domain and the Point of Sale return address in Square’s Developer Console.</p>
 </div>;
}

export default function ConnectionStatus(){
 const [status,setStatus]=useState<EnrollmentReadiness|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function check(){
  if(busy)return;
  setBusy(true);setStatus(null);setError('');
  try{
   const response=await fetch('/api/checkout/onsite?check=ready',{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw Error();
   const value=await response.json();
   if(!value?.checks||!value?.flags||!['production','sandbox','unconfigured'].includes(value.environment)||
      typeof value.posPreflightPassed!=='boolean'||typeof value.applePayPreflightPassed!=='boolean')throw Error();
   setStatus(value);
  }catch{setError('The connection check could not finish. Confirm your owner sign-in and try again.')}
  finally{setBusy(false)}
 }
 return <section className="soPanel">
  <p className="soEyebrow">Private connection check</p>
  <h2>Square setup</h2>
  <p>Check customer sync and payment settings without creating a customer, saving a card or taking a payment.</p>
  <button className="soSecondary" type="button" disabled={busy} onClick={()=>void check()}>{busy?'Checking Square…':status?'Check again':'Check connection'}</button>
  {error&&<p role="alert">{error}</p>}
  {status&&<ConnectionResults status={status}/>}
 </section>;
}
