const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const model=load('app/checkout/approved-plan-model.ts');
const tax=load('app/checkout/approved-plan-tax.ts');

const now=Date.parse('2026-12-12T14:00:00Z');
const input={version:model.approvedPlanVersion,signupId:'a'.repeat(48),planName:'Small storefront',serviceSummary:'Exterior storefront glass monthly and selected interior panes on the first cleaning.',initialServiceCents:15000,monthlyServiceCents:4900,nextBillingDate:'2027-01-01'};
const plan=model.normalizeApprovedPlan(input,now);
assert.equal(model.approvedPlanVersion,'storefront-approved-plan-2026-12-16-v3');
assert.equal(model.taxedApprovedPlanVersion,'storefront-approved-plan-2026-12-12-v2');
assert.equal(model.legacyApprovedPlanVersion,'storefront-approved-plan-2026-12-11-v1');
assert.equal(plan.initialTaxCents,1088);assert.equal(plan.monthlyTaxCents,355);
assert.equal(plan.initialTotalCents,16088);
assert.equal(plan.monthlyTotalCents,5255);
assert.equal(plan.taxRateBasisPoints,725);
assert.equal(plan.ownerEmail,'zach@samsonwindowcleaning.com');
assert.equal(plan.timeZone,'America/New_York');
assert.equal(plan.billingDay,1);
assert(Object.isFrozen(plan));
assert.equal(plan.hash,createHash('sha256').update(plan.summary).digest('hex'));
// Pin the first published v3 wording; later wording changes need a new version.
assert.equal(plan.hash,'711c2b4bfe6e70047f73566213c0f2eaf8f019876e1675779aa2519912a547ae');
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
assert.match(plan.agreementText,/ongoing, month-to-month storefront Subscription/);
assert.match(plan.agreementText,/initial cleaning is part of this Subscription/);
assert.match(plan.agreementText,/not charged a second time as another initial payment/);
assert.match(plan.agreementText,/No second monthly enrollment is required/);
assert.match(plan.agreementText,/billing date is not a cleaning appointment/);
assert.match(plan.agreementText,/initial payment may be collected separately from recurring-card setup/);
assert.match(plan.agreementText,/new or changed recurring interior charge requires an updated approved Subscription and automatic-payment authorization/);
assert.match(plan.agreementText,/Unapproved extras and variable additional charges are not covered/);
assert(!/Apple Pay|Square Reader|CHARGE_AND_STORE|ccof:/.test(plan.agreementText));
assert.equal(model.normalizeApprovedPlan({...input,customerName:'Fictional customer private name',customerEmail:'fictional-contact@example.invalid',initialRoute:'pos'},now).agreementText,plan.agreementText);
for(const field of ['signerName','signature','acceptedAt','autopayConsent','invoice','visits','proration'])assert.equal(plan[field],undefined);

const exteriorScope='Exterior storefront glass every two weeks. No interior panes are selected. Excludes signage and glass requiring ladder access.';
const exteriorOnly=model.normalizeApprovedPlan({...input,planName:'Exterior every two weeks',serviceSummary:exteriorScope,initialServiceCents:3900,monthlyServiceCents:3900},now);
assert(exteriorOnly.agreementText.includes('Plan: Exterior every two weeks'));
assert(exteriorOnly.agreementText.includes('Agreed services, location and any exclusions: '+exteriorScope));
assert.match(exteriorOnly.agreementText,/Initial amount due now: \$41\.83/);assert.match(exteriorOnly.agreementText,/Recurring monthly amount: \$41\.83/);
assert.match(exteriorOnly.agreementText,/they are not automatically included with exterior service/);
assert(!exteriorOnly.agreementText.includes(input.serviceSummary));
const onceScope='Exterior glass monthly. Initial visit includes 3 Small interior panes at $5 each, one time only. Excludes paint removal and restoration.';
const onceInterior=model.normalizeApprovedPlan({...input,planName:'Monthly exterior with initial interiors',serviceSummary:onceScope,initialServiceCents:5400,monthlyServiceCents:3900},now);
assert(onceInterior.agreementText.includes(onceScope));
assert.match(onceInterior.agreementText,/Initial amount due now: \$57\.92 \(\$54\.00 service \+ \$3\.92 tax\)/);
assert.match(onceInterior.agreementText,/Recurring monthly amount: \$41\.83 \(\$39\.00 service \+ \$2\.83 tax\)/);
const everyVisitScope='Exterior storefront glass weekly. Regular entry-door interior panes are included every visit. Excludes upper-story and construction debris removal.';
const recurringInterior=model.normalizeApprovedPlan({...input,planName:'Weekly exterior and agreed interiors',serviceSummary:everyVisitScope,initialServiceCents:12000,monthlyServiceCents:12000,nextBillingDate:'2027-02-01'},now);
assert(recurringInterior.agreementText.includes(everyVisitScope));
assert.match(recurringInterior.agreementText,/Initial amount due now: \$128\.70/);assert.match(recurringInterior.agreementText,/Recurring monthly amount: \$128\.70/);
assert.match(recurringInterior.agreementText,/The first recurring billing date is February 1, 2027/);
assert.notEqual(exteriorOnly.hash,onceInterior.hash);assert.notEqual(onceInterior.hash,recurringInterior.hash);
assert.throws(()=>model.verifyApprovedPlan({...recurringInterior,serviceSummary:onceScope},recurringInterior.hash));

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

// Captured from the unchanged v2 model before version 3 terms were introduced.
const taxedFields={"version":"storefront-approved-plan-2026-12-12-v2","signupId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","planName":"Small storefront","serviceSummary":"Exterior storefront glass monthly and selected interior panes on the first cleaning.","initialServiceCents":15000,"initialTaxCents":1088,"monthlyServiceCents":4900,"monthlyTaxCents":355,"taxRateBasisPoints":725,"nextBillingDate":"2027-01-01","currency":"USD","ownerEmail":"zach@samsonwindowcleaning.com","timeZone":"America/New_York","billingDay":1,"initialTotalCents":16088,"monthlyTotalCents":5255};
const taxedAgreement="Samson Professional Window Cleaning\nPlan: Small storefront\nAgreed services: Exterior storefront glass monthly and selected interior panes on the first cleaning.\n\nInitial amount due now: $160.88 ($150.00 service + $10.88 tax).\nRecurring monthly amount: $52.55 ($49.00 service + $3.55 tax).\nSales tax is 7.25% of the approved initial and recurring service amounts.\nThe first recurring billing date is January 1, 2027. Recurring billing takes place on the 1st of each month in America/New_York.\n\nI authorize Samson Professional Window Cleaning to process the initial amount due now and to securely store my card with Square for the recurring monthly amount shown above. This authorization applies only to the agreed services and amounts. Changes require my approval.\nI will receive a receipt for each charge.\n\nTo cancel the next monthly service period, email zach@samsonwindowcleaning.com at least 7 calendar days before the next monthly billing date, which is the 1st of the month.\nI may withdraw automatic-payment authorization by emailing the same address. Withdrawal of payment authorization will stop future automatic charges; any remaining service obligation must be handled separately under the agreed terms.";
const taxedSummary=JSON.stringify({...taxedFields,agreementText:taxedAgreement});
const historicalTaxed={...taxedFields,agreementText:taxedAgreement,summary:taxedSummary,hash:"39f3d4c872561312b6168c801833f088e90230bb71f3bec111c47c1d304d4cd1"};
assert.equal(createHash('sha256').update(taxedSummary).digest('hex'),historicalTaxed.hash);
assert.deepEqual(model.verifyApprovedPlan(historicalTaxed,historicalTaxed.hash),historicalTaxed);
assert.equal(model.verifyApprovedPlan(historicalTaxed,historicalTaxed.hash).agreementText,taxedAgreement);
assert.equal(historicalTaxed.taxRateBasisPoints,725);
assert.equal(historicalTaxed.version,model.taxedApprovedPlanVersion);
assert.throws(()=>model.normalizeApprovedPlan(historicalTaxed,now),/current approved plan version/);
for(const patch of [{taxRateBasisPoints:724},{initialTaxCents:1087},{monthlyTaxCents:356},{agreementText:taxedAgreement+' '},{summary:taxedSummary+' '},{version:model.approvedPlanVersion}])assert.throws(()=>model.verifyApprovedPlan({...historicalTaxed,...patch},historicalTaxed.hash));
assert.throws(()=>model.verifyApprovedPlan({...legacy,version:model.taxedApprovedPlanVersion},legacy.hash));
assert.throws(()=>model.verifyApprovedPlan({...historicalTaxed,version:model.legacyApprovedPlanVersion},historicalTaxed.hash));
console.log('PASS: current v3 terms, automatic 7.25% tax, gross limits, Eastern billing boundaries, immutable agreement/hash and pinned unchanged v1/v2 verification. No provider or payment calls.');
