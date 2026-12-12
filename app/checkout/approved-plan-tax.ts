export const approvedPlanTaxRateBasisPoints=725;
export const approvedPlanTaxRateLabel='7.25%';

export function approvedPlanTaxCents(serviceCents:number){
 if(!Number.isSafeInteger(serviceCents)||serviceCents<0||serviceCents>2500000)throw Error('Use a nonnegative whole-cent service amount at most $25,000.');
 return Math.floor((serviceCents*approvedPlanTaxRateBasisPoints+5000)/10000);
}
