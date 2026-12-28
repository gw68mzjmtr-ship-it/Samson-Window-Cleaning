export const serviceAudiences=['residential','commercial'] as const;
export type ServiceAudience=typeof serviceAudiences[number];

export const coreServices=[
 {
  slug:'window-cleaning',title:'Window Cleaning',
  photo:{src:'/images/services/window-cleaning.jpg',alt:'Window cleaning at a home using a water-fed pole',width:1200,height:900,position:'50% 65%'},
  summary:'Professional window cleaning for homes, storefronts and commercial properties. A clearer view starts here.',
  audienceSummaries:{residential:'One-time window cleaning for your home, with interior cleaning available on request.',commercial:'Window cleaning for storefronts, commercial properties and HOA common areas.'},
 },
 {
  slug:'gutter-cleaning',title:'Gutter Cleaning',
  photo:{src:'/images/services/gutter-cleaning-v2.jpg',alt:'Gutter cleaning at a gray two-story home with a raised deck',width:1200,height:900,position:'43% 40%'},
  summary:'Clear leaves and debris from your gutters. Get an estimate that accounts for your property and access.',
  audienceSummaries:{residential:'Clear leaves and debris from the gutters around your home.',commercial:'Gutter cleaning for your building, with scope and access confirmed in your estimate.'},
 },
 {
  slug:'pressure-washing',title:'Pressure Washing',
  photo:{src:'/images/services/pressure-washing.jpg',alt:'Samson technician surface-cleaning a driveway',width:1200,height:1600,position:'50% 45%'},
  summary:'Refresh driveways, walkways and patios with pressure washing tailored to the surfaces that need attention.',
  audienceSummaries:{residential:'Refresh driveways, walkways and patios around your home.',commercial:'Pressure washing for outdoor hard surfaces at your business or property.'},
 },
 {
  slug:'soft-washing',title:'Soft Washing',
  photo:{src:'/images/services/soft-washing.jpg',alt:'Samson technician soft washing a home exterior',width:1200,height:1600,position:'50% 60%'},
  summary:'Freshen up siding and property exteriors. Start with an estimate for the areas you want cleaned.',
  audienceSummaries:{residential:'Soft washing for siding and exterior surfaces around your home.',commercial:'Soft washing for siding and property exteriors, with a project-specific scope.'},
 },
] as const;

export type CoreServiceSlug=typeof coreServices[number]['slug'];

export function parseServiceAudience(value:unknown):ServiceAudience|undefined{
 return value==='residential'||value==='commercial'?value:undefined;
}

function knownService(slug:CoreServiceSlug){
 if(!coreServices.some(service=>service.slug===slug))throw Error('Unknown Samson service.');
 return slug;
}

export function servicePageHref(slug:CoreServiceSlug,audience?:ServiceAudience){
 const property=parseServiceAudience(audience);
 return '/'+knownService(slug)+(property?'?property='+property:'');
}

export function serviceEstimateHref(slug:CoreServiceSlug,audience:ServiceAudience){
 const property=parseServiceAudience(audience);
 if(!property)throw Error('Choose a property type.');
 const route=property==='residential'?'/residential-estimate':'/commercial-assessment';
 return route+(knownService(slug)==='window-cleaning'?'':'?service='+slug);
}

export const serviceAudienceDetails={
 residential:{
  title:'Residential',label:'For your home',hubHref:'/residential',estimateHref:'/residential-estimate',
  headline:['Your home.','A fresh outlook.'],
  intro:'I’m Zach “Samson” Hulce, Charlotte’s residential exterior cleaning expert. From your free estimate through window cleaning, gutter cleaning, pressure washing or soft washing, I’m your direct contact and personally work on your home.',
  image:'/Residential%20Homes.png',imageAlt:'Residential home with large windows and outdoor living areas',
 },
 commercial:{
  title:'Commercial',label:'For your business',hubHref:'/commercial',estimateHref:'/commercial-assessment',
  headline:['Your property.','A stronger impression.'],
  intro:'I’m Zach “Samson” Hulce, Samson’s owner-operator. I provide window cleaning, gutter cleaning, pressure washing and soft washing for businesses and HOA properties. You work directly with me, and I personally work on every job.',
  image:'/Commercial%20Properties.png',imageAlt:'Commercial building with exterior glass and landscaping',
 },
} as const;
