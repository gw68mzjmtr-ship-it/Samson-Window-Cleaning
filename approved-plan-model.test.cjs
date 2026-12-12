const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const model=load('app/checkout/approved-plan-model.ts');
const tax=load('app/checkout/approved-plan-tax.ts');

const now=Date.parse('2026-12-12T14:00:00Z');
const input={version:model.approvedPlanVersion,signupId:'a'.repeat(48),planName:'Small storefront',serviceSummary:'Exterior storefront glass monthly and selected interior panes on the first cleaning.',initialServiceCents:15000,monthlyServiceCents:4900,nextBillingDate:'2027-01-01'};
const plan=model.normalizeApprovedPlan(input,now);
assert.equal(model.approvedPlanVersion,'storefront-approved-plan-2026-12-12-v2');
assert.equal(plan.initialTaxCents,1088);assert.equal(plan.monthlyTaxCents,355);
assert.equal(plan.initialTotalCents,16088);
assert.equal(plan.monthlyTotalCents,5255);
assert.equal(plan.taxRateBasisPoints,725);
assert.equal(plan.ownerEmail,'zach@samsonwindowcleaning.com');
assert.equal(plan.timeZone,'America/New_York');
assert.equal(plan.billingDay,1);
assert(Object.isFrozen(plan));
assert.equal(plan.hash,createHash('sha256').update(plan.summary).digest('hex'));
assert.deepEqual(model.normalizeApprovedPlan({...input,planName:' Small storefront '},now),plan);
assert.deepEqual(model.normalizeApprovedPlan(Object.fromEntries(Object.entries(input).reverse()),now),plan);
assert.deepEqual(model.normalizeApprovedPlan({...input,initialTaxCents:1088,monthlyTaxCents:355,taxRateBasisPoints:725},now),plan);
assert.deepEqual(model.verifyApprovedPlan(JSON.parse(JSON.stringify(plan)),plan.hash),plan);
assert.match(plan.agreementText,/Initial amount due now: \$160\.88/);
assert.match(plan.agreementText,/Recurring monthly amount: \$52\.55/);
assert.match(plan.agreementText,/Sales tax is 7\.25% of the approved initial and recurring service amounts/);
assert.match(plan.agreementText,/January 1, 2027/);
assert.match(plan.agreementText,/7 calendar days before the next monthly billing date/);
assert.match(plan.agreementText,/Withdrawal of payment authorization will stop future automatic charges/);
assert.match(plan.agreementText,/remaining service obligation must be handled separately/);
assert.match(plan.agreementText,/receipt for each charge/);
for(const field of ['signerName','signature','acceptedAt','autopayConsent','invoice','visits','proration'])assert.equal(plan[field],undefined);

assert.equal(tax.approvedPlanTaxRateBasisPoints,725);assert.equal(tax.approvedPlanTaxRateLabel,'7.25%');
for(const [base,expected] of [[0,0],[1,0],[20,1],[200,15],[3900,283],[12000,870],[35000,2538],[2500000,181250]]){
 assert.equal(tax.approvedPlanTaxCents(base),expected);
 if(base>0&&base<2500000){const approved=model.normalizeApprovedPlan({...input,initialServiceCents:base,monthlyServiceCents:base},now);assert.equal(approved.initialTaxCents,expected);assert.equal(approved.monthlyTaxCents,expected)}
}
for(const value of [-1,1.5,NaN,Infinity,'3900',2500001,Number.MAX_SAFE_INTEGER])assert.throws(()=>tax.approvedPlanTaxCents(value));
const taxed=model.normalizeApprovedPlan({...input,initialServiceCents:12000,monthlyServiceCents:35000},now);
assert.equal(taxed.initialTotalCents,12870);assert.equal(taxed.monthlyTotalCents,37538);
assert.match(taxed.agreementText,/\$120\.00 service \+ \$8\.70 tax/);assert.match(taxed.agreementText,/\$350\.00 service \+ \$25\.38 tax/);
assert.equal(model.normalizeApprovedPlan({...input,initialServiceCents:2331002,monthlyServiceCents:2331002},now).initialTotalCents,2500000);
assert.throws(()=>model.normalizeApprovedPlan({...input,initialServiceCents:2331003},now));
assert.equal(model.normalizeApprovedPlan({...input,initialServiceCents:1,monthlyServiceCents:1},now).monthlyTotalCents,1);
assert.equal(model.normalizeApprovedPlan({...input,planName:'x'.repeat(160),serviceSummary:'x'.repeat(2000)},now).serviceSummary.length,2000);

for(const change of [
 {version:'old-version'},{signupId:'b'.repeat(47)},{signupId:'x'.repeat(48)},
 {planName:''},{planName:'x'.repeat(161)},{serviceSummary:' '},{serviceSummary:'x'.repeat(2001)},
 {planName:'Unsafe\nname'},{serviceSummary:'Invalid\u0000summary'},{serviceSummary:'Invalid\u0085summary'},
 {initialServiceCents:-1},{initialTaxCents:1.5},{monthlyServiceCents:'4900'},
 {monthlyTaxCents:NaN},{monthlyServiceCents:Infinity},{initialServiceCents:Number.MAX_SAFE_INTEGER},
 {initialServiceCents:0},{monthlyServiceCents:0},
 {initialServiceCents:2500000},{monthlyServiceCents:2500000},
 {initialTaxCents:0},{monthlyTaxCents:0},{initialTaxCents:1234,monthlyTaxCents:351},
 {initialTaxCents:1087},{monthlyTaxCents:356},{initialTaxCents:'1088'},{taxRateBasisPoints:0},{taxRateBasisPoints:726},
 {nextBillingDate:'2027-01-02'},{nextBillingDate:'2027-13-01'},{nextBillingDate:'2026-12-01'},
 {nextBillingDate:'2027-1-01'},{nextBillingDate:'2027-01-01T00:00:00Z'},
 {ownerEmail:'someone@example.invalid'},{initialTotalCents:1},{monthlyTotalCents:1},
])assert.throws(()=>model.normalizeApprovedPlan({...input,...change},now));

assert.equal(model.nextFirstOfMonth(Date.parse('2027-01-01T04:59:59Z')),'2027-01-01');
assert.equal(model.nextFirstOfMonth(Date.parse('2027-01-01T05:00:00Z')),'2027-02-01');
assert.equal(model.nextFirstOfMonth(Date.parse('2027-07-01T03:59:59Z')),'2027-07-01');
assert.equal(model.nextFirstOfMonth(Date.parse('2027-07-01T04:00:00Z')),'2027-08-01');
assert.equal(model.nextFirstOfMonth(Date.parse('2028-02-29T17:00:00Z')),'2028-03-01');
assert(model.normalizeApprovedPlan(input,Date.parse('2027-01-01T04:59:59Z')));
assert.throws(()=>model.normalizeApprovedPlan(input,Date.parse('2027-01-01T05:00:00Z')));
assert.throws(()=>model.normalizeApprovedPlan(input,NaN));
assert.throws(()=>model.nextFirstOfMonth(NaN));

for(const change of [
 {signupId:'b'.repeat(48)},{planName:'Different plan'},{serviceSummary:'Different work'},
 {initialServiceCents:14999},{initialTaxCents:1},{monthlyServiceCents:4901},{monthlyTaxCents:1},{taxRateBasisPoints:724},
 {nextBillingDate:'2027-02-01'},{ownerEmail:'changed@example.invalid'},{billingDay:2},
 {agreementText:plan.agreementText.replace('7 calendar days','1 calendar day')},
 {summary:plan.summary+' '},{hash:'b'.repeat(64)},
])assert.throws(()=>model.verifyApprovedPlan({...plan,...change},plan.hash));
const changed=model.normalizeApprovedPlan({...input,monthlyServiceCents:5000},now);
assert.throws(()=>model.verifyApprovedPlan(changed,plan.hash));
assert.throws(()=>model.verifyApprovedPlan(input,plan.hash));
assert.throws(()=>model.verifyApprovedPlan(plan,'not-a-hash'));
assert.deepEqual(model.verifyApprovedPlan(plan,plan.hash),plan);
// Captured from v1 before automatic tax was introduced.
const legacyFields={version:'storefront-approved-plan-2026-12-11-v1',signupId:'a'.repeat(48),planName:'Small storefront',serviceSummary:'Exterior storefront glass monthly and selected interior panes on the first cleaning.',initialServiceCents:15000,initialTaxCents:1234,monthlyServiceCents:4900,monthlyTaxCents:351,nextBillingDate:'2027-01-01',currency:'USD',ownerEmail:'zach@samsonwindowcleaning.com',timeZone:'America/New_York',billingDay:1,initialTotalCents:16234,monthlyTotalCents:5251};
const legacyAgreement=[
 'Samson Professional Window Cleaning',
 'Plan: Small storefront',
 'Agreed services: Exterior storefront glass monthly and selected interior panes on the first cleaning.',
 '',
 'Initial amount due now: $162.34 ($150.00 service + $12.34 tax).',
 'Recurring monthly amount: $52.51 ($49.00 service + $3.51 tax).',
 'The first recurring billing date is January 1, 2027. Recurring billing takes place on the 1st of each month in America/New_York.',
 '',
 'I authorize Samson Professional Window Cleaning to process the initial amount due now and to securely store my card with Square for the recurring monthly amount shown above. This authorization applies only to the agreed services and amounts. Changes require my approval.',
 'I will receive a receipt for each charge.',
 '',
 'To cancel the next monthly service period, email zach@samsonwindowcleaning.com at least 7 calendar days before the next monthly billing date, which is the 1st of the month.',
 'I may withdraw automatic-payment authorization by emailing the same address. Withdrawal of payment authorization will stop future automatic charges; any remaining service obligation must be handled separately under the agreed terms.',
].join('\n');
const legacySummary=JSON.stringify({...legacyFields,agreementText:legacyAgreement});
const legacy={...legacyFields,agreementText:legacyAgreement,summary:legacySummary,hash:'34ffefa0573aee6fca89ab3edb0d6a6c9d574f859b8fd77e310a96bcc8574c17'};
assert.equal(createHash('sha256').update(legacySummary).digest('hex'),legacy.hash);
const preserved=model.verifyApprovedPlan(legacy,legacy.hash);
assert.deepEqual(preserved,legacy);assert.equal(preserved.taxRateBasisPoints,undefined);
assert(!Object.hasOwn(preserved,'taxRateBasisPoints'));assert.equal(preserved.agreementText,legacyAgreement);
assert.equal(preserved.initialTaxCents,1234);assert.equal(preserved.monthlyTaxCents,351);
assert.throws(()=>model.normalizeApprovedPlan(legacy,now),/current approved plan version/);
assert.throws(()=>model.verifyApprovedPlan({...legacy,taxRateBasisPoints:725},legacy.hash));
assert.throws(()=>model.verifyApprovedPlan({...legacy,initialTaxCents:1088},legacy.hash));
console.log('PASS: v2 automatic 7.25% integer-cent tax, mismatched-tax rejection, gross limits, Eastern billing boundaries, immutable agreement/hash and pinned unchanged v1 historical verification. No provider or payment calls.');
