// Shared, bounded labels for public links, saved estimate scopes and owner views.
export const exteriorEstimateServices=[
 {slug:'gutter-cleaning',label:'Gutter cleaning',description:'Tell us about the gutters, property height and access around the building.',photoHelp:'Show the gutters, roofline and access around the property from ground level.',placeholder:'Number of stories, gutter concerns, affected sides and access details'},
 {slug:'pressure-washing',label:'Pressure washing',description:'Tell us which outdoor surfaces you would like cleaned and share their condition and access.',photoHelp:'Show the outdoor surfaces you want cleaned and the surrounding access.',placeholder:'Driveways, walkways, patios or other surfaces, approximate size, condition and access'},
 {slug:'soft-washing',label:'Soft washing',description:'Tell us which exterior surfaces you would like cleaned. Samson will review the material, condition and access.',photoHelp:'Show the exterior surfaces you want cleaned and access around each affected side.',placeholder:'Exterior surfaces and materials, number of stories, areas of concern and access details'},
] as const;
export type ExteriorEstimateService=typeof exteriorEstimateServices[number];
export type ExteriorEstimateServiceSlug=ExteriorEstimateService['slug'];
export function exteriorEstimateService(value:unknown):ExteriorEstimateService|undefined{return typeof value==='string'?exteriorEstimateServices.find(service=>service.slug===value):undefined}
export const residentialEstimateScopeLabels={exterior:'Exterior windows','inside-and-out':'Interior and exterior windows',unsure:'Help choosing services','gutter-cleaning':'Gutter cleaning','pressure-washing':'Pressure washing','soft-washing':'Soft washing'} as const;
export type ResidentialEstimateScope=keyof typeof residentialEstimateScopeLabels;
export const commercialWindowAssessmentScopes=['Commercial exterior glass','Commercial exterior and interior glass','HOA clubhouse / common areas','Other / need help defining scope'] as const;
export function exteriorServiceForCommercialScope(scope:unknown){return typeof scope==='string'?exteriorEstimateServices.find(service=>service.label===scope):undefined}
