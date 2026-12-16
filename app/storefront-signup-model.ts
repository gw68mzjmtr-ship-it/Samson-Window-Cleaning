import {calculateCommercialQuote,interiorPanes,schedules,storefrontPlans} from './commercial-pricing';
import {parseStorefrontSelection,type StorefrontSelection} from './storefront-model';
import {parseCustomer,type BookingCustomer} from './zoho-trial/booking-workflow';
import {validateIntakePhone} from './intake-phone';
import {storefrontSignupConsentVersion,storefrontSignupContactText} from './storefront-signup-consent';
export {storefrontSignupConsentVersion,storefrontSignupContactText} from './storefront-signup-consent';

export type StorefrontSignupEstimate={
 currency:'USD';
 planName:string;
 panels:string;
 frequency:string;
 services:string[];
 monthlyCents:number;
 oneTimeCents:number;
 firstEstimateCents:number;
};
export type StorefrontSignupDetails={
 requestKey:string;
 customer:BookingCustomer&{businessName:string};
 selection:StorefrontSelection;
 estimate:StorefrontSignupEstimate;
 contactConsent:true;
 consentVersion:string;
 consentText:string;
};
export type StorefrontSignup=StorefrontSignupDetails&{
 id:string;
 fingerprint:string;
 createdAt:string;
 status:'new';
};

export function prepareStorefrontSignup(value:unknown):StorefrontSignupDetails{
 if(!value||typeof value!=='object')throw Error('Complete your storefront signup.');
 const input=value as Record<string,unknown>;
 if(input.website||input.contactConsent!==true)throw Error('Allow Samson to contact you about your selected services.');
 if(typeof input.requestKey!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestKey))throw Error('Refresh the signup form before trying again.');
 validateIntakePhone((input.customer as {phone?:unknown}|null)?.phone);
 const customer=parseCustomer(input.customer);
 if(!customer.businessName)throw Error('Enter your business name.');
 const selection=parseStorefrontSelection(input.selection);
 if(selection.subscriptionConsent)throw Error('Submit your signup without payment authorization.');
 const quote=calculateCommercialQuote(selection.planIndex,selection.scheduleIndex,selection.quantities,selection.cadence,selection.ladder);
 const plan=storefrontPlans[selection.planIndex],frequency=schedules[selection.scheduleIndex];
 const services=[plan.name+' storefront exterior · '+plan.panels,frequency.label+' exterior service'];
 if(quote.count){
  services.push(selection.quantities.map((quantity,index)=>quantity?interiorPanes[index].name+' interior panes × '+quantity:'').filter(Boolean).join('; '));
  services.push(selection.cadence==='every'?'Interior glass on every cleaning':'Interior glass on the first cleaning only');
  if(quote.ladderPerVisit)services.push('One $'+quote.ladderPerVisit+' ladder fee per selected interior cleaning');
  else if(selection.ladderChoice==='no')services.push('Step ladder: customer selected No');
  else services.push('Step ladder: not confirmed; technician will advise if needed. One $10 fee covers all windows; not included in this estimate.');
 }
 return {
  requestKey:input.requestKey.toLowerCase(),
  customer:{...customer,businessName:customer.businessName},
  selection:{...selection,subscriptionConsent:false},
  estimate:{currency:'USD',planName:plan.name,panels:plan.panels,frequency:frequency.label,services,monthlyCents:Math.round(quote.monthly*100),oneTimeCents:Math.round(quote.oneTime*100),firstEstimateCents:Math.round(quote.firstBill*100)},
  contactConsent:true,
  consentVersion:storefrontSignupConsentVersion,
  consentText:storefrontSignupContactText,
 };
}
