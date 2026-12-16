const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const load=require('./scripts/test-module-loader.cjs');
const {StorefrontSignupFlow,canonicalStorefrontSelection}=load('app/storefront-signup-flow.ts');
const {prepareStorefrontSignup}=load('app/storefront-signup-model.ts');
const {calculateCommercialQuote}=load('app/commercial-pricing.ts');
const {storefrontSignupConsentVersion,storefrontSignupContactText}=load('app/storefront-signup-consent.ts');
const requestKey='20e2780c-5cb7-42fb-bba2-e7d35e975253',savedId='a'.repeat(48);
const selection=()=>({kind:'storefront',planIndex:1,scheduleIndex:0,quantities:[0,0,0,0],cadence:'once',ladder:false,billingMode:'storefront-monthly',subscriptionConsent:false});
const draft=()=>({customer:{businessName:'Sample Shop',name:'Sample Owner',email:'sample@example.invalid',phone:'704-555-0100',street:'100 Fictional Street',city:'Charlotte',state:'North Carolina',zip:'28202'},selection:selection(),contactConsent:true,website:'',photos:[{name:'shop.jpg',mime:'image/jpeg',base64:'YWJjZA=='}]});

test('inline submit freezes the complete reviewed selection, contact and photos before its first asynchronous send',async()=>{
 let keys=0,sends=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),input=draft();input.selection.quantities=[2,0,0,0];input.selection.ladder=true;
 assert.equal(keys,0);assert.equal(sends,0);
 const pending=flow.submitDraft(input,async body=>{sends++;const saved=JSON.parse(body);assert.equal(saved.customer.email,'sample@example.invalid');assert.equal(saved.photos[0].base64,'YWJjZA==');assert.equal(saved.selection.planIndex,1);assert.deepEqual(saved.selection.quantities,[2,0,0,0]);assert.equal(saved.selection.ladder,true);assert.equal(saved.requestKey,requestKey);return savedId});
 input.customer.email='changed@example.invalid';input.photos[0].base64='changed';input.selection.planIndex=4;input.selection.quantities[0]=100;
 assert.equal(await pending,savedId);assert.equal(sends,1);assert.equal(keys,1);
});

test('exterior-only signup normalizes unused interior controls and preserves current contact consent without billing authority',async()=>{
 const flow=new StorefrontSignupFlow(()=>requestKey),input=draft();input.selection.cadence='every';input.selection.ladder=true;let saved;
 await flow.submitDraft(input,async body=>{saved=JSON.parse(body);return savedId});assert.deepEqual(saved.selection,selection());assert.equal(saved.contactConsent,true);assert.equal(saved.consentVersion,storefrontSignupConsentVersion);
 for(const key of ['payment','invoice','visits','automaticBillingConsent','signed'])assert.equal(saved[key],undefined);
 const prepared=prepareStorefrontSignup(saved);assert.equal(prepared.consentVersion,storefrontSignupConsentVersion);assert.equal(prepared.consentText,storefrontSignupContactText);assert.equal(prepared.estimate.monthlyCents,4900);assert.equal(prepared.estimate.oneTimeCents,0);
});

test('all four inline pane quantities survive submission and receive only one ten-dollar ladder charge',async()=>{
 const flow=new StorefrontSignupFlow(()=>requestKey),input=draft();input.selection.quantities=[1,2,3,4];input.selection.ladder=true;let saved;
 await flow.submitDraft(input,async body=>{saved=JSON.parse(body);return savedId});assert.deepEqual(saved.selection.quantities,[1,2,3,4]);
 const prepared=prepareStorefrontSignup(saved);assert.equal(prepared.estimate.monthlyCents,4900);assert.equal(prepared.estimate.oneTimeCents,18000);assert.equal(prepared.estimate.firstEstimateCents,22900);assert(prepared.estimate.services.includes('One $10 ladder fee per selected interior cleaning'));assert(prepared.estimate.services.some(text=>text.includes('Small interior panes × 1')&&text.includes('Regular interior panes × 2')&&text.includes('Large interior panes × 3')&&text.includes('Very large interior panes × 4')));
});

test('one-time, twice-monthly and weekly interior estimates match the server calculator and annual weekly rounding',async()=>{
 for(const [scheduleIndex,cadence,quantities,ladder] of [[0,'once',[2,0,0,0],true],[1,'every',[0,1,0,0],true],[2,'every',[1,0,0,0],true]]){
  const flow=new StorefrontSignupFlow(()=>requestKey),input=draft();input.selection={...input.selection,scheduleIndex,quantities,cadence,ladder};let saved;
  await flow.submitDraft(input,async body=>{saved=JSON.parse(body);return savedId});const prepared=prepareStorefrontSignup(saved),quote=calculateCommercialQuote(1,scheduleIndex,quantities,cadence,ladder);
  assert.deepEqual(saved.selection,input.selection);assert.equal(quote.ladderPerVisit,10);assert.equal(prepared.estimate.monthlyCents,Math.round(quote.monthly*100));assert.equal(prepared.estimate.oneTimeCents,Math.round(quote.oneTime*100));assert.equal(prepared.estimate.firstEstimateCents,Math.round(quote.firstBill*100));
  if(scheduleIndex===2)assert.equal(prepared.estimate.monthlyCents,32500);if(scheduleIndex===1)assert.equal(prepared.estimate.monthlyCents,16000);if(cadence==='once'){assert.equal(prepared.estimate.oneTimeCents,2000);assert.equal(prepared.estimate.firstEstimateCents,6900)}
 }
});

test('canonical selection copies quantities without permitting stale zero-pane ladder or cadence settings',()=>{
 const source={...selection(),quantities:[2,1,0,0],cadence:'every',ladder:true},canonical=canonicalStorefrontSelection(source);assert.deepEqual(canonical,source);source.quantities[0]=99;assert.equal(canonical.quantities[0],2);
 assert.deepEqual(canonicalStorefrontSelection({...selection(),cadence:'every',ladder:true}),selection());
});

test('simultaneous identical inline clicks share one promise and one submission identity',async()=>{
 let sends=0,keys=0,release;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),result=new Promise(resolve=>{release=resolve}),send=async()=>{sends++;return result};
 const first=flow.submitDraft(draft(),send),second=flow.submitDraft(draft(),send);assert.equal(first,second);await Promise.resolve();assert.equal(sends,1);assert.equal(keys,1);release(savedId);assert.equal(await first,savedId);assert.equal(await second,savedId);
});

test('a changed draft cannot replace the frozen request while its send is still in flight',async()=>{
 let sends=0,release;const flow=new StorefrontSignupFlow(()=>requestKey),result=new Promise(resolve=>{release=resolve}),first=flow.submitDraft(draft(),async()=>{sends++;return result}),changed=draft();changed.selection.quantities[0]=1;
 await assert.rejects(async()=>flow.submitDraft(changed,async()=>{throw Error('Changed pending requests must not reach transport')}));assert.equal(sends,1);release(savedId);assert.equal(await first,savedId);
});

test('an uncertain network response retries the exact frozen JSON and UUID without silently starting another signup',async()=>{
 let keys=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),input=draft(),bodies=[];input.selection.quantities=[1,0,0,0];input.selection.cadence='every';input.selection.ladder=true;
 await assert.rejects(async()=>flow.submitDraft(input,async body=>{bodies.push(body);throw Error('Fictional response lost')}),/response lost/);
 await flow.submitDraft(input,async body=>{bodies.push(body);return savedId});assert.equal(bodies.length,2);assert.equal(bodies[1],bodies[0]);assert.equal(keys,1);
});

test('same-price selections with different pane scope still need their own review and cannot replace an uncertain signup',async()=>{
 const flow=new StorefrontSignupFlow(()=>requestKey),original=draft();original.selection.quantities=[2,0,0,0];const changed=structuredClone(original);changed.selection.quantities=[0,1,0,0];
 assert.equal(calculateCommercialQuote(1,0,original.selection.quantities,'once',false).oneTime,calculateCommercialQuote(1,0,changed.selection.quantities,'once',false).oneTime);
 await assert.rejects(async()=>flow.submitDraft(original,async()=>{throw Error('Fictional result unknown')}));await assert.rejects(async()=>flow.submitDraft(changed,async()=>{throw Error('Equal totals do not mean equal reviewed scope')}),/unconfirmed|previous|same request/i);
});

test('changed contact, photos, plan, frequency, quantity, cadence or ladder cannot obtain a new key after uncertainty',async()=>{
 let keys=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),original=draft();original.selection.quantities=[1,0,0,0];original.selection.cadence='every';original.selection.ladder=true;
 await assert.rejects(async()=>flow.submitDraft(original,async()=>{throw Error('Fictional result lost')}));
 for(const change of [value=>{value.customer.email='updated@example.invalid'},value=>{value.customer.street='Another property'},value=>{value.customer.name='Another contact'},value=>{value.selection.planIndex=4},value=>{value.selection.scheduleIndex=2},value=>{value.selection.quantities[0]=2},value=>{value.selection.cadence='once'},value=>{value.selection.ladder=false},value=>{value.photos[0].base64='ZWZn'}]){
  const changed=structuredClone(original);change(changed);await assert.rejects(async()=>flow.submitDraft(changed,async()=>{throw Error('Changed requests must not reach transport')}),/unconfirmed|previous|same request/i);
 }
 assert.equal(keys,1);assert.equal(await flow.submitDraft(original,async()=>savedId),savedId);
});

test('invalid success responses remain uncertain, while valid saved results can never submit again',async()=>{
 let keys=0,sends=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),bodies=[];
 await assert.rejects(async()=>flow.submitDraft(draft(),async body=>{sends++;bodies.push(body);return 'invalid-saved-reference'}),/could not be confirmed/);
 const changed=draft();changed.selection.quantities[1]=1;await assert.rejects(async()=>flow.submitDraft(changed,async()=>{throw Error('An invalid prior response cannot authorize another draft')}));
 await flow.submitDraft(draft(),async body=>{sends++;bodies.push(body);return savedId});assert.equal(keys,1);assert.equal(bodies[1],bodies[0]);
 assert.equal(await flow.submitDraft(draft(),async()=>{throw Error('A saved request must not send again')}),savedId);assert.equal(sends,2);
});

test('missing approval, invalid contact, forged payment authority and malformed service selections fail before identity or transport',async()=>{
 for(const change of [value=>{value.contactConsent=false},value=>{value.website='robot'},value=>{value.customer.email='invalid'},value=>{value.customer.zip='bad'},value=>{value.photos=Array(4).fill(value.photos[0])},value=>{value.selection.kind='residential'},value=>{value.selection.planIndex=99},value=>{value.selection.scheduleIndex=99},value=>{value.selection.subscriptionConsent=true},value=>{value.selection.quantities=[-1,0,0,0]},value=>{value.selection.quantities=[1.5,0,0,0]},value=>{value.selection.cadence='invalid'}]){
  let keys=0,sends=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey}),input=draft();change(input);await assert.rejects(async()=>flow.submitDraft(input,async()=>{sends++;return savedId}));assert.equal(keys,0);assert.equal(sends,0);assert.equal(await flow.submitDraft(draft(),async()=>{sends++;return savedId}),savedId);assert.equal(keys,1);assert.equal(sends,1);
 }
});

test('legacy five-size pane selections cannot be submitted or silently mapped into the new four-size menu',async()=>{
 for(const quantities of [[0,0,0,0,0],[0,1,0,0,0],[1,2,3,4,5]]){
  const input=draft();input.selection.quantities=quantities;let keys=0,sends=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey});assert.throws(()=>canonicalStorefrontSelection(input.selection));await assert.rejects(()=>flow.submitDraft(input,async()=>{sends++;return savedId}));assert.equal(keys,0);assert.equal(sends,0);
 }
});

test('unknown ladder and explicit No retain distinct reviewed bodies and fingerprints even at the same price',async()=>{
 const unknown=draft();unknown.selection.quantities=[1,0,0,0];unknown.selection.ladderChoice='';const no=structuredClone(unknown);no.selection.ladderChoice='no';let firstBody,secondBody;
 await new StorefrontSignupFlow(()=>requestKey).submitDraft(unknown,async body=>{firstBody=body;return savedId});await new StorefrontSignupFlow(()=>requestKey).submitDraft(no,async body=>{secondBody=body;return savedId});
 const a=prepareStorefrontSignup(JSON.parse(firstBody)),b=prepareStorefrontSignup(JSON.parse(secondBody));assert.equal(a.estimate.firstEstimateCents,b.estimate.firstEstimateCents);assert.equal(a.selection.ladderChoice,'');assert.equal(b.selection.ladderChoice,'no');assert(a.estimate.services.some(line=>line.includes('not confirmed')));assert(b.estimate.services.includes('Step ladder: customer selected No'));assert.notEqual(firstBody,secondBody);assert.notEqual(createHash('sha256').update(JSON.stringify(a)).digest('hex'),createHash('sha256').update(JSON.stringify(b)).digest('hex'));
 let keys=0,sends=0;const pending=new StorefrontSignupFlow(()=>{keys++;return requestKey});await assert.rejects(()=>pending.submitDraft(unknown,async()=>{sends++;throw Error('Lost result')}));await assert.rejects(()=>pending.submitDraft(no,async()=>{sends++;return savedId}),/unconfirmed|same request|previous/i);assert.equal(keys,1);assert.equal(sends,1);
});

test('inconsistent ladder answers fail before sending and removing all interiors clears its ladder answer',async()=>{
 for(const patch of [{ladder:true,ladderChoice:'no'},{ladder:false,ladderChoice:'yes'},{ladder:true,ladderChoice:''},{ladder:false,ladderChoice:'unknown'}]){
  const input=draft();Object.assign(input.selection,{quantities:[1,0,0,0],...patch});let keys=0,sends=0;const flow=new StorefrontSignupFlow(()=>{keys++;return requestKey});assert.throws(()=>canonicalStorefrontSelection(input.selection));await assert.rejects(()=>flow.submitDraft(input,async()=>{sends++;return savedId}));assert.equal(keys,0);assert.equal(sends,0);
 }
 for(const answer of ['yes','no','']){const cleared=canonicalStorefrontSelection({...selection(),cadence:'every',ladder:answer==='yes',ladderChoice:answer});assert.deepEqual(cleared,{...selection(),ladderChoice:''});const prepared=prepareStorefrontSignup({requestKey,contactConsent:true,website:'',customer:draft().customer,selection:cleared});assert.equal(prepared.estimate.oneTimeCents,0);assert(!prepared.estimate.services.some(line=>line.includes('Step ladder')||line.includes('ladder fee')))}
});
