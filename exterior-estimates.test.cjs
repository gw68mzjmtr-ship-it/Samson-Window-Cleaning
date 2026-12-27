const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const services=load('app/estimate-services.ts'),consents=load('app/estimate-square-consent.ts'),residential=load('app/residential-estimate/estimate-model.ts'),commercial=load('app/commercial-assessment/assessment-model.ts');
const customer={name:'Fictional Resident',email:'resident@example.invalid',phone:'7045550100',street:'123 Fictional Street',city:'Concord',state:'North Carolina',zip:'28025'};
const key='32d5b476-04ad-48fe-8189-cc6c59d09598';
const homeInput={requestKey:key,website:'',customer,scope:'exterior',details:'One-time estimate only.',contactConsent:true,consentVersion:'residential-estimate-contact-2026-12-15-v2'};
const businessInput={requestKey:key,website:'',name:'Fictional Manager',organization:'Fictional HOA',email:'manager@example.invalid',phone:'7045550100',address:'123 Fictional Street, Concord NC 28025',type:'HOA / community',scope:'Commercial exterior glass',frequency:'One-time',details:'Estimate only.',contactConsent:true,consentVersion:'commercial-assessment-contact-2026-12-15-v2'};

test('only three exact single service query values preselect a service; duplicates and arbitrary values cannot change scope',()=>{
 for(const {slug,label} of services.exteriorEstimateServices){assert.equal(services.exteriorEstimateService(slug).label,label);assert.equal(services.exteriorServiceForCommercialScope(label).slug,slug)}
 for(const value of [undefined,null,[],['gutter-cleaning'],['gutter-cleaning','soft-washing'],'Gutter-cleaning','gutter-cleaning ','https://other.invalid/','__proto__','constructor','gutter-cleaning&owner=1','pressure-washing<script>','window-cleaning'])assert.equal(services.exteriorEstimateService(value),undefined);
});
test('legacy window normalization, consent text and request fingerprints remain byte-identical',()=>{
 const expected={requestKey:key,customer,scope:'exterior',details:'One-time estimate only.',contactConsent:true,consentVersion:'residential-estimate-contact-2026-12-15-v2',consentText:'Samson may save my contact details and estimate request in Square and contact me about my free window cleaning estimate.'};
 const normalized=residential.prepareResidentialEstimate(homeInput);
 assert.equal(JSON.stringify(normalized),JSON.stringify(expected));
 assert.equal(createHash('sha256').update(JSON.stringify(normalized)).digest('hex'),createHash('sha256').update(JSON.stringify(expected)).digest('hex'));
 assert.equal(consents.commercialAssessmentContactText,'Samson may save my contact and property details in Square and contact me about my commercial or HOA window cleaning assessment.');
 assert.equal(commercial.prepareCommercialAssessment(businessInput).consentVersion,'commercial-assessment-contact-2026-12-15-v2');
});
test('each new property-specific service persists its exact scope and matching new consent without financial claims',()=>{
 for(const service of services.exteriorEstimateServices){
  const homeConsent=consents.residentialConsentForScope(service.slug),businessConsent=consents.commercialConsentForScope(service.label);
  for(const [prepare,input,scope,consent] of [[residential.prepareResidentialEstimate,homeInput,service.slug,homeConsent],[commercial.prepareCommercialAssessment,businessInput,service.label,businessConsent]]){
   const normalized=prepare({...input,scope,consentVersion:consent.version,payment:{sourceId:'fake'},visits:[{date:'2099-01-01'}],monthlyCents:100,subscriptionConsent:true});
   assert.equal(normalized.scope,scope);assert.equal(normalized.consentVersion,consent.version);assert.equal(normalized.consentText,consent.text);assert(!normalized.consentText.includes('window cleaning'));
   for(const field of ['payment','visits','monthlyCents','subscriptionConsent','price','invoice','autoRenewAuthorized'])assert.equal(normalized[field],undefined);
   for(const version of [undefined,input.consentVersion,'stale-v0'])assert.throws(()=>prepare({...input,scope,consentVersion:version}),/contact permission/);
  }
 }
 for(const scope of ['unknown','__proto__','constructor']){assert.equal(consents.residentialConsentForScope(scope),undefined);assert.equal(consents.commercialConsentForScope(scope),undefined);assert.throws(()=>residential.prepareResidentialEstimate({...homeInput,scope}))}
});
