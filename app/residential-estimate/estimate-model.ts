import {parseCustomer,type BookingCustomer} from '../zoho-trial/booking-workflow';
import {validateIntakePhone} from '../intake-phone';
import {residentialEstimateConsentVersion,residentialEstimateContactText} from '../estimate-square-consent';
export {residentialEstimateConsentVersion,residentialEstimateContactText} from '../estimate-square-consent';

export type ResidentialEstimateScope='exterior'|'inside-and-out'|'unsure';
export type ResidentialEstimateDetails={
 requestKey:string;
 customer:Omit<BookingCustomer,'businessName'>;
 scope:ResidentialEstimateScope;
 details:string;
 contactConsent:true;
 consentVersion:string;
 consentText:string;
};
export type ResidentialEstimate=ResidentialEstimateDetails&{
 id:string;
 fingerprint:string;
 createdAt:string;
 status:'new';
};

export function prepareResidentialEstimate(value:unknown):ResidentialEstimateDetails{
 if(!value||typeof value!=='object')throw Error('Complete your estimate request.');
 const input=value as Record<string,unknown>;
 if(input.website||input.contactConsent!==true)throw Error('Allow Samson to contact you about your free estimate.');
 if(typeof input.requestKey!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestKey))throw Error('Refresh the request form before trying again.');
 if(!['exterior','inside-and-out','unsure'].includes(input.scope as string))throw Error('Choose the services you would like estimated.');
 if(typeof input.details!=='string'||input.details.length>2000)throw Error('Use up to 2,000 characters for your property details.');
 validateIntakePhone((input.customer as {phone?:unknown}|null)?.phone);
 const {name,email,phone,street,city,state,zip}=parseCustomer(input.customer);
 return {
  requestKey:input.requestKey.toLowerCase(),
  customer:{name,email,phone,street,city,state,zip},
  scope:input.scope as ResidentialEstimateScope,
  details:input.details.trim(),
  contactConsent:true,
  consentVersion:residentialEstimateConsentVersion,
  consentText:residentialEstimateContactText,
 };
}
