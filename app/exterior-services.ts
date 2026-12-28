export const exteriorServiceSlugs=['gutter-cleaning','pressure-washing','soft-washing'] as const;
export type ExteriorServiceSlug=typeof exteriorServiceSlugs[number];
type ServiceScope={title:string;description:string};
type ServiceQuestion={question:string;answer:string};
export type ExteriorService={
 slug:ExteriorServiceSlug;
 title:string;
 headline:[string,string];
 intro:string;
 summary:string;
 detail:string;
 scope:ServiceScope[];
 questions:ServiceQuestion[];
};

export const exteriorServices:Record<ExteriorServiceSlug,ExteriorService>={
 'gutter-cleaning':{
  slug:'gutter-cleaning',title:'Gutter Cleaning',headline:['Gutter','Cleaning'],
  intro:'I’m Zach “Samson” Hulce. I personally clear leaves and debris from your gutters and remain your direct contact. Your estimate accounts for your gutter sections, roofline and access.',
  summary:'Gutter cleaning to clear leaves and debris, with an estimate tailored to your property.',
  detail:'Every property has a different roofline, layout and access. Share the areas you want cleaned and any concerns you’ve noticed so Samson can review your request.',
  scope:[
   {title:'Leaves & buildup',description:'Tell us about visible debris and the gutter sections you want cleaned.'},
   {title:'Overflow concerns',description:'Point out where you’ve noticed overflow so Samson can discuss it with you as part of your request.'},
   {title:'Property access',description:'Share the building layout, height and any access restrictions that may affect the work.'},
  ],
  questions:[
   {question:'How much does gutter cleaning cost?',answer:'Samson prepares an estimate for your property. The sections to be cleaned, building layout and access help him confirm the scope and price.'},
   {question:'Can I ask about other exterior cleaning too?',answer:'Yes. Mention any window cleaning, pressure washing or soft washing you’d like to discuss in your estimate request. Samson will review the services with you.'},
   {question:'Does my request book a cleaning date?',answer:'Your request starts a conversation. Samson will review the details, confirm the work and estimate, and arrange scheduling with you after approval.'},
  ],
 },
 'pressure-washing':{
  slug:'pressure-washing',title:'Pressure Washing',headline:['Pressure','Washing'],
  intro:'I’m Zach “Samson” Hulce. I personally pressure wash driveways, walkways and patios, and you work directly with me. Your estimate is based on the surfaces, condition and access.',
  summary:'Pressure washing for driveways, walkways and patios. Refresh the outdoor areas you use every day.',
  detail:'Start with the areas you have in mind. Samson will review the material, condition and access with you, then agree on the appropriate work and price.',
  scope:[
   {title:'Driveways & walkways',description:'Include the areas and surface details in your request so Samson can review the fit.'},
   {title:'Patios & outdoor areas',description:'Tell us which spaces need attention and any concerns about their condition.'},
   {title:'Your project details',description:'Share photos, approximate areas and access information to help Samson prepare the estimate.'},
  ],
  questions:[
   {question:'Can you quote my property online?',answer:'Share your property details and photos in the estimate form. Samson will review the information and contact you to confirm the scope or discuss any details that need a closer look.'},
   {question:'Which surfaces can you clean?',answer:'Tell Samson the surface material and the areas you want cleaned. He’ll confirm whether the project is a fit before agreeing on the work.'},
   {question:'Can I include window cleaning?',answer:'Mention any additional services in your request. Samson will discuss the scope and pricing with you before scheduling.'},
  ],
 },
 'soft-washing':{
  slug:'soft-washing',title:'Soft Washing',headline:['Soft','Washing'],
  intro:'I’m Zach “Samson” Hulce. I personally soft wash siding and exterior surfaces, and you work directly with me. Your estimate is based on the areas to be cleaned, their condition and access.',
  summary:'Soft washing for siding and property exteriors, with an estimate for the areas you want cleaned.',
  detail:'Share the areas you want cleaned, the surface materials and any concerns you’ve noticed. Samson will discuss the condition and access with you before confirming your estimate.',
  scope:[
   {title:'House exteriors',description:'Tell Samson which parts of your property’s exterior you’d like him to review.'},
   {title:'Siding & exterior trim',description:'Include the material and condition so Samson can confirm the appropriate scope.'},
   {title:'Areas of concern',description:'Photos and a short description help Samson understand what you want to address.'},
  ],
  questions:[
   {question:'Is soft washing right for my property?',answer:'Samson will review the surface material, condition and access with you. Start with an estimate request and share the areas you want cleaned.'},
   {question:'What should I include in my request?',answer:'Your property address, the areas you want cleaned, surface details and optional photos give Samson a useful starting point.'},
   {question:'When can the work be scheduled?',answer:'Samson will discuss timing with you after reviewing the property and confirming the scope and estimate. Sending a request does not reserve a service date.'},
  ],
 },
};

export function exteriorEstimateHref(slug:ExteriorServiceSlug,property:'residential'|'commercial'){
 return (property==='residential'?'/residential-estimate':'/commercial-assessment')+'?service='+slug;
}
