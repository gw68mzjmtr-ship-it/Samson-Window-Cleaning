import {commercialAssessmentConsentVersion,commercialConsentForScope} from '../estimate-square-consent';
import {commercialWindowAssessmentScopes,exteriorEstimateServices} from '../estimate-services';
import {validateIntakePhone} from '../intake-phone';
export {commercialAssessmentConsentVersion,commercialAssessmentContactText} from '../estimate-square-consent';
export const commercialPropertyTypes=['Small commercial property','Larger single-story commercial building','HOA / community','Multiple commercial buildings','Other / unsure'] as const;
export const commercialAssessmentScopes=[...commercialWindowAssessmentScopes,...exteriorEstimateServices.map(service=>service.label)] as const;
export const commercialAssessmentFrequencies=['Not sure yet','One-time','Monthly','Twice monthly','Weekly','Quarterly / seasonal','Other recurring schedule'] as const;
export type CommercialAssessmentDetails={requestKey:string;name:string;organization:string;email:string;phone:string;address:string;type:typeof commercialPropertyTypes[number];buildings:string;scope:typeof commercialAssessmentScopes[number];frequency:typeof commercialAssessmentFrequencies[number];timing:string;role:string;media:string;details:string;contactConsent:true;consentVersion:string;consentText:string};
export type CommercialAssessment=CommercialAssessmentDetails&{id:string;fingerprint:string;createdAt:string;status:'new'};

function text(input:Record<string,unknown>,key:string,max:number,required=false,multiline=false){
 const value=input[key]??'';
 if(typeof value!=='string'||value.length>max||/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(value)||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/:/[\u0000-\u001f\u007f-\u009f]/).test(value))throw Error('Review the '+key+' field.');
 const normalized=value.trim();if(required&&!normalized)throw Error('Complete the '+key+' field.');return normalized;
}
export function prepareCommercialAssessment(value:unknown):CommercialAssessmentDetails{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Complete your assessment request.');
 const input=value as Record<string,unknown>;
 if(input.website||input.contactConsent!==true)throw Error('Allow Samson to contact you about your assessment.');
 if(typeof input.requestKey!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestKey))throw Error('Refresh the assessment form before trying again.');
 const name=text(input,'name',100,true),organization=text(input,'organization',160,true),email=text(input,'email',200,true).toLowerCase(),phone=text(input,'phone',50,true),address=text(input,'address',500,true);
 validateIntakePhone(phone);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Review your email address.');
 const type=text(input,'type',100,true),scope=text(input,'scope',200,true),frequency=text(input,'frequency',100)||'Not sure yet';
 if(!commercialPropertyTypes.includes(type as typeof commercialPropertyTypes[number])||!commercialAssessmentScopes.includes(scope as typeof commercialAssessmentScopes[number])||!commercialAssessmentFrequencies.includes(frequency as typeof commercialAssessmentFrequencies[number]))throw Error('Choose the property, scope and frequency options.');
 const consent=commercialConsentForScope(scope)!;
 if(consent.version!==commercialAssessmentConsentVersion&&input.consentVersion!==consent.version)throw Error('Review the contact permission for your selected service.');
 return {requestKey:input.requestKey.toLowerCase(),name,organization,email,phone,address,type:type as CommercialAssessmentDetails['type'],buildings:text(input,'buildings',200),scope:scope as CommercialAssessmentDetails['scope'],frequency:frequency as CommercialAssessmentDetails['frequency'],timing:text(input,'timing',200),role:text(input,'role',200),media:text(input,'media',1000,false,true),details:text(input,'details',2000,false,true),contactConsent:true,consentVersion:consent.version,consentText:consent.text};
}
