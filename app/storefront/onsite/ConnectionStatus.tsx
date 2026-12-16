'use client';
import {useState} from 'react';
type Status={environment:string;flags:Record<string,boolean>;checks:Record<string,boolean>};
export default function ConnectionStatus(){
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function check(){
  if(busy)return;setBusy(true);setError('');
  try{
   const response=await fetch('/api/checkout/onsite?check=ready',{credentials:'same-origin',cache:'no-store'}),value=await response.json();
   if(!response.ok||!value.checks||!value.flags)throw Error();setStatus(value);
  }catch{setError('The connection check could not finish. Confirm your owner sign-in and try again.')}
  finally{setBusy(false)}
 }
 const checks=status?[
  ['Correct production Square account',status.environment==='production'&&status.checks.intendedAccountVerified],
  ['Card and automatic monthly billing permissions',status.checks.futureBillingPermissionsVerified],
  ['Reader payment lookup permissions',status.checks.posReadPermissionsVerified],
  ['Reader return address registered',status.flags.posCallbackRegistered],
  ['Reader payment identification verified',status.flags.posBindingVerified],
  ['Apple Pay domain connected',status.flags.applePayDomainVerified&&status.checks.applePayAssociationPubliclyVerified],
  ['On-site signup enabled',status.flags.onsiteCheckout],
 ] as const:[];
 return <section className="soPanel"><p className="soEyebrow">PRIVATE CONNECTION CHECK</p><h2>Check what is ready.</h2><p>This check reads the saved connection and permissions. It creates no customer, card, payment or monthly billing.</p><button className="soSecondary" type="button" disabled={busy} onClick={()=>void check()}>{busy?'Checking the connection…':'Check connection'}</button>{error&&<p role="alert">{error}</p>}{status&&<ul className="soTruthList" aria-live="polite">{checks.map(([label,ready])=><li key={label}><strong>{ready?'Ready':'Pending'}</strong> · {label}</li>)}</ul>}</section>;
}
