import {approvedPlanTaxRateLabel} from './approved-plan-tax';

export type CurrentApprovedPlanTerms={
 planName:string;
 serviceSummary:string;
 initialServiceCents:number;
 initialTaxCents:number;
 monthlyServiceCents:number;
 monthlyTaxCents:number;
 nextBillingDate:string;
};

/** The current wording only. Historical signed wording stays in its versioned model. */
export function buildCurrentApprovedPlanTerms(fields:CurrentApprovedPlanTerms){
 const money=(amount:number)=>(amount/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
 const firstDate=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'}).format(new Date(fields.nextBillingDate+'T12:00:00Z'));
 return [
  'Samson Professional Window Cleaning',
  'Storefront Subscription and automatic-payment authorization',
  '',
  'AGREED SERVICES',
  'Plan: '+fields.planName,
  'Agreed services, location and any exclusions: '+fields.serviceSummary,
  'This is an ongoing, month-to-month storefront Subscription. The initial cleaning is part of this Subscription, not a separate one-time service plan. The agreed scope above identifies the exterior service, cleaning frequency, any selected interior work and what the initial payment covers.',
  'Only the glass and services identified in the agreed scope are included. Each separately framed piece of glass counts as a pane, including entry-door glass and separately framed panes above it.',
  '',
  'INITIAL AND MONTHLY PAYMENTS',
  'Initial amount due now: '+money(fields.initialServiceCents+fields.initialTaxCents)+' ('+money(fields.initialServiceCents)+' service + '+money(fields.initialTaxCents)+' tax).',
  'Recurring monthly amount: '+money(fields.monthlyServiceCents+fields.monthlyTaxCents)+' ('+money(fields.monthlyServiceCents)+' service + '+money(fields.monthlyTaxCents)+' tax).',
  'Sales tax is '+approvedPlanTaxRateLabel+' of the approved initial and recurring service amounts.',
  'The initial payment covers the initial Subscription service or agreed period described above. It may differ from the monthly payment when agreed initial work or a partial period is included. A verified initial payment is recorded against this enrollment and is not charged a second time as another initial payment.',
  'The first recurring billing date is '+firstDate+'. Recurring billing takes place on the 1st of each month in America/New_York and continues until canceled under this Subscription. Samson arranges cleaning visits directly with the customer; the billing date is not a cleaning appointment.',
  'Subscription signup requires the signed Subscription, explicit automatic-payment authorization, a valid recurring card securely provided through Square, a verified initial payment and confirmation of the monthly billing setup. No second monthly enrollment is required.',
  '',
  'ACCESS AND OPTIONAL INTERIOR CLEANING',
  'No one needs to be present for exterior-only cleaning if safe access to the agreed glass is available. Interior cleaning requires arranged access to the inside of the building.',
  'Interior cleaning is optional and priced by the size of each selected pane. Only the interior panes, price and cadence expressly included in the agreed services and amounts above are authorized. Selected interiors may be included every visit or only on agreed selected visits; they are not automatically included with exterior service.',
  'Any additional panes, interior visits, ladder or access charge must be agreed before the extra work. A new or changed recurring interior charge requires an updated approved Subscription and automatic-payment authorization before charging. Unapproved extras and variable additional charges are not covered by this authorization.',
  '',
  'AUTOMATIC-PAYMENT AUTHORIZATION',
  'I authorize Samson Professional Window Cleaning to process the initial amount shown above once and to securely store my regular credit or debit card with Square for the recurring monthly amount shown above, starting on the stated date. My initial payment may be collected separately from recurring-card setup. This authorization applies only to the agreed services and amounts. Changes require my approval.',
  'I will receive a receipt for each charge.',
  '',
  'MONTH-TO-MONTH SERVICE AND CANCELLATION',
  'To cancel the next monthly service period, email zach@samsonwindowcleaning.com at least 7 calendar days before the next monthly billing date, which is the 1st of the month. This renewal notice applies to the next monthly period and does not cancel the agreed initial service retroactively.',
  'I may withdraw automatic-payment authorization by emailing the same address. Withdrawal of payment authorization will stop future automatic charges; any remaining service obligation must be handled separately under the agreed terms.',
 ].join('\n');
}
