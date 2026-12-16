export const recurringCardConsentVersion='samson-recurring-card-2026-12-16-v1';
export function recurringCardConsentText(plan:{monthlyTotalCents:number;nextBillingDate:string}){
 const amount=(plan.monthlyTotalCents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
 const date=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(new Date(plan.nextBillingDate+'T12:00:00Z'));
 return `I authorize Square to securely store the regular card I enter here for ${amount} automatically on ${date} and the first of each month thereafter, under my signed Subscription. Saving this card does not take another service payment. My initial payment uses the separate payment method shown on this page.`;
}
