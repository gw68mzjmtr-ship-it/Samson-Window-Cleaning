import {commercialWindowAssessmentScopes,exteriorEstimateService,exteriorServiceForCommercialScope} from './estimate-services';
export const residentialEstimateConsentVersion='residential-estimate-contact-2026-12-15-v2';
export const residentialEstimateContactText='Samson may save my contact details and estimate request in Square and contact me about my free window cleaning estimate.';
export const commercialAssessmentConsentVersion='commercial-assessment-contact-2026-12-15-v2';
export const commercialAssessmentContactText='Samson may save my contact and property details in Square and contact me about my commercial or HOA window cleaning assessment.';
export const residentialExteriorEstimateConsentVersion='residential-exterior-estimate-contact-2026-12-24-v1';
export const residentialExteriorEstimateContactText='Samson may save my contact details and estimate request in Square and contact me about my free cleaning estimate.';
export const commercialExteriorAssessmentConsentVersion='commercial-exterior-assessment-contact-2026-12-24-v1';
export const commercialExteriorAssessmentContactText='Samson may save my contact and property details in Square and contact me about my commercial or HOA cleaning assessment.';
export function residentialConsentForScope(scope:unknown){
 if(exteriorEstimateService(scope))return {version:residentialExteriorEstimateConsentVersion,text:residentialExteriorEstimateContactText};
 if(typeof scope==='string'&&['exterior','inside-and-out','unsure'].includes(scope))return {version:residentialEstimateConsentVersion,text:residentialEstimateContactText};
 return undefined;
}
export function commercialConsentForScope(scope:unknown){
 if(exteriorServiceForCommercialScope(scope))return {version:commercialExteriorAssessmentConsentVersion,text:commercialExteriorAssessmentContactText};
 if(typeof scope==='string'&&(commercialWindowAssessmentScopes as readonly string[]).includes(scope))return {version:commercialAssessmentConsentVersion,text:commercialAssessmentContactText};
 return undefined;
}
