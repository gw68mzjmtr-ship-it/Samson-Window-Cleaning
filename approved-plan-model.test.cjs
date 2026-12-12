const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const model=load('app/checkout/approved-plan-model.ts');

const now=Date.parse('2026-12-11T14:00:00Z');
const input={version:model.approvedPlanVersion,signupId:'a'.repeat(48),planName:'Small storefront',serviceSummary:'Exterior storefront glass monthly and selected interior panes on the first cleaning.',initialServiceCents:15000,initialTaxCents:0,monthlyServiceCents:4900,monthlyTaxCents:0,nextBillingDate:'2027-01-01'};
const plan=model.normalizeApprovedPlan(input,now);
assert.equal(plan.initialTotalCents,15000);
assert.equal(plan.monthlyTotalCents,4900);
assert.equal(plan.ownerEmail,'zach@samsonwindowcleaning.com');
assert.equal(plan.timeZone,'America/New_York');
assert.equal(plan.billingDay,1);
assert(Object.isFrozen(plan));
assert.equal(plan.hash,createHash('sha256').update(plan.summary).digest('hex'));
assert.deepEqual(model.normalizeApprovedPlan({...input,planName:' Small storefront '},now),plan);
assert.deepEqual(model.normalizeApprovedPlan(Object.fromEntries(Object.entries(input).reverse()),now),plan);
assert.deepEqual(model.verifyApprovedPlan(JSON.parse(JSON.stringify(plan)),plan.hash),plan);
assert.match(plan.agreementText,/Initial amount due now: \$150\.00/);
assert.match(plan.agreementText,/Recurring monthly amount: \$49\.00/);
assert.match(plan.agreementText,/January 1, 2027/);
assert.match(plan.agreementText,/7 calendar days before the next monthly billing date/);
assert.match(plan.agreementText,/Withdrawal of payment authorization will stop future automatic charges/);
assert.match(plan.agreementText,/remaining service obligation must be handled separately/);
assert.match(plan.agreementText,/receipt for each charge/);
for(const field of ['signerName','signature','acceptedAt','autopayConsent','invoice','visits','proration'])assert.equal(plan[field],undefined);

const taxed=model.normalizeApprovedPlan({...input,initialTaxCents:1234,monthlyTaxCents:351},now);
assert.equal(taxed.initialTotalCents,16234);
assert.equal(taxed.monthlyTotalCents,5251);
assert.match(taxed.agreementText,/\$150\.00 service \+ \$12\.34 tax/);
assert.match(taxed.agreementText,/\$49\.00 service \+ \$3\.51 tax/);
assert.equal(model.normalizeApprovedPlan({...input,initialServiceCents:2500000,monthlyServiceCents:2500000},now).initialTotalCents,2500000);
assert.equal(model.normalizeApprovedPlan({...input,initialServiceCents:1,monthlyServiceCents:1},now).monthlyTotalCents,1);
assert.equal(model.normalizeApprovedPlan({...input,planName:'x'.repeat(160),serviceSummary:'x'.repeat(2000)},now).serviceSummary.length,2000);

for(const change of [
 {version:'old-version'},{signupId:'b'.repeat(47)},{signupId:'x'.repeat(48)},
 {planName:''},{planName:'x'.repeat(161)},{serviceSummary:' '},{serviceSummary:'x'.repeat(2001)},
 {planName:'Unsafe\nname'},{serviceSummary:'Invalid\u0000summary'},{serviceSummary:'Invalid\u0085summary'},
 {initialServiceCents:-1},{initialTaxCents:1.5},{monthlyServiceCents:'4900'},
 {monthlyTaxCents:NaN},{monthlyServiceCents:Infinity},{initialServiceCents:Number.MAX_SAFE_INTEGER},
 {initialServiceCents:0},{monthlyServiceCents:0},
 {initialServiceCents:2500000,initialTaxCents:1},{monthlyServiceCents:2500000,monthlyTaxCents:1},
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
 {initialServiceCents:14999},{initialTaxCents:1},{monthlyServiceCents:4901},{monthlyTaxCents:1},
 {nextBillingDate:'2027-02-01'},{ownerEmail:'changed@example.invalid'},{billingDay:2},
 {agreementText:plan.agreementText.replace('7 calendar days','1 calendar day')},
 {summary:plan.summary+' '},{hash:'b'.repeat(64)},
])assert.throws(()=>model.verifyApprovedPlan({...plan,...change},plan.hash));
const changed=model.normalizeApprovedPlan({...input,monthlyServiceCents:5000},now);
assert.throws(()=>model.verifyApprovedPlan(changed,plan.hash));
assert.throws(()=>model.verifyApprovedPlan(input,plan.hash));
assert.throws(()=>model.verifyApprovedPlan(plan,'not-a-hash'));
assert.deepEqual(model.verifyApprovedPlan(plan,plan.hash),plan);
console.log('PASS: approved cent amounts and explicit tax, bounded text, Eastern first-of-month boundaries, immutable canonical agreement/hash, historical verification and trusted-hash tamper rejection. No provider or payment calls.');
