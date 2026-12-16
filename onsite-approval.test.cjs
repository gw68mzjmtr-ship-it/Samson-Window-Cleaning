const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const load=require('./scripts/test-module-loader.cjs');
const model=load('app/storefront-signup-model.ts'),plans=load('app/checkout/approved-plan-model.ts'),photos=load('app/checkout/storefront-photos.ts'),access=load('app/checkout/enrollment-access.ts');
function mocked(file,deps){const target=new Module(file);target.require=name=>{if(Object.hasOwn(deps,name))return deps[name];if(name.startsWith('node:'))return require(name);throw Error('Unexpected dependency '+name)};target._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file+'.js');return target.exports}
const id='a'.repeat(48),signupInput={requestKey:'20e2780c-5cb7-42fb-bba2-e7d35e975253',contactConsent:true,consentVersion:model.storefrontSignupConsentVersion,website:'',customer:{businessName:'Fictional Shop',name:'Fictional Owner',email:'fictional@example.invalid',phone:'704-555-0100',street:'100 Fictional Street',city:'Charlotte',state:'NC',zip:'28202'},selection:{kind:'storefront',planIndex:1,scheduleIndex:0,quantities:[0,1,0,0],cadence:'once',ladder:false,ladderChoice:'no',billingMode:'storefront-monthly',subscriptionConsent:false}};
const signup=()=>({...model.prepareStorefrontSignup(signupInput),id,fingerprint:'b'.repeat(64),createdAt:'2026-12-15T20:00:00Z',status:'new'});
const approval=()=>({version:plans.approvedPlanVersion,signupId:id,planName:'Approved fictional plan',serviceSummary:'Small storefront exterior monthly; one regular interior pane on first cleaning only.',initialServiceCents:5900,monthlyServiceCents:4900,nextBillingDate:'2099-01-01'});
function database(){
 const records=new Map(),events=[],connections=[],savedSignup=signup();let lock=false,transaction=null,failInsert=false;
 function connection(reserved=false){const state={reserved,released:false};connections.push(state);
  const sql=async(strings,...values)=>{assert(!state.released);const statement=strings.join('?').replace(/\s+/g,' ').trim();events.push({statement,values:structuredClone(values)});
   if(statement.startsWith('SELECT pg_try_advisory_lock')){assert(reserved);const held=!lock;if(held)lock=true;return [{held}]}
   if(statement.startsWith('SELECT pg_advisory_unlock')){assert(lock);lock=false;return []}
   if(statement.startsWith('SELECT record FROM samson_storefront_signups'))return values[0]===id?[{record:structuredClone(savedSignup)}]:[];
   if(statement.startsWith('SELECT id FROM samson_plan_enrollments'))return [...records.values()].filter(row=>row.record.signupId===values[0]&&row.record.status!=='superseded').map(row=>({id:row.record.id}));
   if(statement.startsWith('SELECT record,plan_hash FROM samson_plan_enrollments')){const row=records.get(values[0]);return row?[{record:structuredClone(row.record),plan_hash:row.record.planHash}]:[]}
   if(statement.startsWith('UPDATE samson_plan_enrollments SET status=\'superseded\'')){assert(transaction);const row=records.get(values[0]);assert(['approved','signed'].includes(row.record.status));row.record.status='superseded';return []}
   if(statement.startsWith('INSERT INTO samson_plan_enrollments')){assert(transaction);if(failInsert){failInsert=false;throw Error('Fictional transaction interruption')}const [reference,sourceId,hash,status,record,createdAt]=values;assert.equal(record.id,reference);assert.equal(record.signupId,sourceId);assert.equal(record.planHash,hash);assert.equal(record.status,status);assert.equal(record.createdAt,createdAt);assert(!records.has(reference));const emailStatus=statement.endsWith(",'none')")?'none':statement.endsWith(",'queued')")?'queued':assert.fail('Unknown email queue selection');records.set(reference,{record:structuredClone(record),emailStatus});return []}
   throw Error('Unexpected SQL '+statement);
  };
  sql.json=value=>structuredClone(value);sql.reserve=async()=>connection(true);sql.release=()=>{assert(!lock);assert(!transaction);state.released=true};sql.unsafe=async statement=>{events.push({statement,values:[]});if(statement==='BEGIN'){assert(!transaction);transaction=structuredClone([...records])}else if(statement==='COMMIT'){assert(transaction);transaction=null}else if(statement==='ROLLBACK'){assert(transaction);records.clear();for(const [key,value]of transaction)records.set(key,value);transaction=null}else throw Error('Unexpected transaction operation')};return sql;
 }
 return {sql:connection(),records,events,connections,signup:savedSignup,failNextInsert:()=>failInsert=true};
}
function store(db){return mocked('app/checkout/enrollment-store.ts',{'../storefront-signup-consent':model,'../zoho-trial/runtime-store':{sharedDatabase:()=>db.sql},'./approved-plan-model':plans,'./enrollment-access':{enrollmentLink:id=>'https://onsite.example/storefront/enroll?id='+id+'#access=fictional-customer-capability'},'./enrollment-square':{enrollmentPaymentReference:id=>'ENROLL-'+id.slice(0,32)}})}
const mutations=db=>db.events.filter(event=>/^(?:INSERT|UPDATE)/.test(event.statement));

test('normal approval still queues email and untrusted input cannot select onsite delivery or a POS route',async()=>{
 const db=database(),api=store(db),result=await api.approvePlan({...approval(),delivery:'onsite',initialRoute:'pos',sourceId:'cnon:must-never-be-stored'}),row=db.records.get(result.id);
 assert.equal(row.record.requiresSignupLink,true);assert.equal(row.emailStatus,'queued');assert.equal(row.record.delivery,'email');assert.equal(row.record.initialRoute,'online-card');assert(!JSON.stringify(row.record).includes('cnon:'));assert.equal(row.record.plan.initialTaxCents,428);assert.equal(row.record.plan.initialTotalCents,6328);assert.equal(row.record.plan.monthlyTaxCents,355);assert.equal(row.record.plan.monthlyTotalCents,5255);assert.equal(row.record.status,'approved');assert.equal(row.record.signed,undefined);assert.match(result.link,/#access=fictional-customer-capability$/);
 const priorWrites=mutations(db).length;assert.equal((await api.approvePlan(approval())).id,result.id);assert.equal(mutations(db).length,priorWrites);assert(db.connections.filter(c=>c.reserved).every(c=>c.released));
});

test('onsite approvals persist none and replay only with the same delivery and initial route',async()=>{
 const db=database(),api=store(db),first=await api.approvePlan(approval(),{delivery:'onsite',initialRoute:'online-card'});assert.equal(db.records.get(first.id).emailStatus,'none');assert.equal(db.records.get(first.id).record.delivery,'onsite');assert.equal((await api.approvePlan(approval(),{delivery:'onsite',initialRoute:'online-card'})).id,first.id);
 const pos=await api.approvePlan(approval(),{delivery:'onsite',initialRoute:'pos'});assert.notEqual(pos.id,first.id);assert.equal(db.records.get(first.id).record.status,'superseded');assert.equal(db.records.get(pos.id).emailStatus,'none');assert.equal(db.records.get(pos.id).record.initialRoute,'pos');assert.equal((await api.approvePlan(approval(),{delivery:'onsite',initialRoute:'pos'})).id,pos.id);
 const email=await api.approvePlan(approval());assert.notEqual(email.id,pos.id);assert.equal(db.records.get(pos.id).record.status,'superseded');assert.equal(db.records.get(email.id).emailStatus,'queued');
});

test('historical default-email approvals can be read idempotently but cannot be mistaken for onsite delivery',async()=>{
 const db=database(),api=store(db),first=await api.approvePlan(approval());delete db.records.get(first.id).record.delivery;delete db.records.get(first.id).record.initialRoute;const before=mutations(db).length;assert.equal((await api.approvePlan(approval())).id,first.id);assert.equal(mutations(db).length,before);
 const onsite=await api.approvePlan(approval(),{delivery:'onsite'});assert.notEqual(onsite.id,first.id);assert.equal(db.records.get(first.id).record.status,'superseded');assert.equal(db.records.get(onsite.id).emailStatus,'none');
});

test('reserved payment and card routes cannot be superseded even while status is signed',async()=>{
 for(const marker of ['initialRouteReservedAt','cardStoreAttemptedAt','posAttemptedAt','posAttemptId']){
  const db=database(),api=store(db),first=await api.approvePlan(approval(),{delivery:'onsite',initialRoute:'pos'}),row=db.records.get(first.id);row.record.status='signed';row.record[marker]=marker==='posAttemptId'?'c'.repeat(48):'2026-12-15T20:00:00Z';const before=mutations(db).length;
  assert.equal((await api.approvePlan(approval(),{delivery:'onsite',initialRoute:'pos'})).id,first.id);await assert.rejects(()=>api.approvePlan({...approval(),monthlyServiceCents:5000},{delivery:'onsite',initialRoute:'pos'}),/already exists/);await assert.rejects(()=>api.approvePlan(approval(),{delivery:'onsite',initialRoute:'online-card'}),/already exists/);assert.equal(mutations(db).length,before);assert.equal(row.record.status,'signed');assert.equal(db.records.size,1);
 }
 for(const status of ['processing','active','setup_review']){const db=database(),api=store(db),first=await api.approvePlan(approval());db.records.get(first.id).record.status=status;await assert.rejects(()=>api.approvePlan({...approval(),monthlyServiceCents:5000},{delivery:'onsite'}),/payment or billing setup/);assert.equal(db.records.size,1)}
});

test('replacement is transactional and invalid options or tax cannot cause enrollment writes',async()=>{
 const db=database(),api=store(db),first=await api.approvePlan(approval());db.failNextInsert();await assert.rejects(()=>api.approvePlan(approval(),{delivery:'onsite'}),/transaction interruption/);assert.equal(db.records.size,1);assert.equal(db.records.get(first.id).record.status,'approved');
 const before=mutations(db).length;for(const options of [{delivery:'other'},{initialRoute:'pos'},{delivery:'onsite',initialRoute:'apple-pay'}])await assert.rejects(()=>api.approvePlan(approval(),options));await assert.rejects(()=>api.approvePlan({...approval(),initialTaxCents:1},{delivery:'onsite'}),/7.25%/);assert.equal(mutations(db).length,before);
});

const previous={};for(const key of ['SAMSON_ONSITE_CHECKOUT','SAMSON_POS_CHECKOUT','SAMSON_LIVE_CHECKOUT_MODE','SAMSON_PUBLIC_CHECKOUT_READY','SAMSON_CHECKOUT_ORIGIN','SAMSON_SERVICE_ZIPS','SAMSON_CHECKOUT_ACCESS_KEY'])previous[key]=process.env[key];
test.before(()=>{process.env.SAMSON_ONSITE_CHECKOUT='1';delete process.env.SAMSON_POS_CHECKOUT;process.env.SAMSON_LIVE_CHECKOUT_MODE='public';process.env.SAMSON_PUBLIC_CHECKOUT_READY='1';process.env.SAMSON_CHECKOUT_ORIGIN='https://onsite.example';process.env.SAMSON_SERVICE_ZIPS='28202';process.env.SAMSON_CHECKOUT_ACCESS_KEY='fictional-onsite-capability-test-only-'.repeat(3)});
test.after(()=>{for(const [key,value]of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value});
const enrollmentId='c'.repeat(48);
function routeFixture(){
 const calls=[],afterTasks=[],readiness={pos:false};let bodyReads=0;const expectedPlan=plans.normalizeApprovedPlan(approval()),record={id:enrollmentId,planHash:expectedPlan.hash,status:'processing',initialRoute:'pos',delivery:'onsite',customerId:'private-customer',cardId:'ccof:private-card'};
 const security=mocked('app/checkout/security.ts',{'../zoho-trial/test-host':{hostedTestAuthorized:async value=>value==='Basic fictional-owner'}});
 const route=mocked('app/api/checkout/onsite/route.ts',{
  '../../../checkout/security':{...security,guardCheckout:async(req,post,owner)=>{calls.push({method:'guard',post,owner});return security.guardCheckout(req,post,owner)}},
  '../../../checkout/engine':{limitCheckout:async(_req,kind)=>calls.push({method:'limit',kind})},
  '../../../checkout/storefront-photos':{...photos,boundedSignupJson:async req=>{bodyReads++;return photos.boundedSignupJson(req)}},
  '../../../storefront-signup-model':model,'../../../storefront-signup-consent':model,
  '../../../checkout/storefront-signups':{createStorefrontSignup:async(details,images)=>{calls.push({method:'signup',details:structuredClone(details),images});return {...details,id,fingerprint:'b'.repeat(64),createdAt:'2026-12-15T20:00:00Z',status:'new'}}},
  '../../../checkout/enrollment-store':{approvePlan:async(input,options)=>{calls.push({method:'approve',input:structuredClone(input),options});return {id:enrollmentId,status:'approved',link:'https://onsite.example/storefront/enroll?id='+enrollmentId+'#access=fictional-customer-capability'}},readEnrollment:async reference=>{calls.push({method:'read-enrollment',id:reference});assert.equal(reference,enrollmentId);return structuredClone(record)}},
  '../../../checkout/square-customer-sync':{syncStorefrontCustomer:async id=>calls.push({method:'sync',id})},
  '../../../checkout/enrollment-access':{validPlanAccess:(purpose,reference,value)=>{calls.push({method:'access',purpose,id:reference});return access.validPlanAccess(purpose,reference,value)}},
  '../../../checkout/enrollment-features':{onsiteCheckoutReady:()=>process.env.SAMSON_ONSITE_CHECKOUT==='1',posCheckoutReady:()=>readiness.pos&&process.env.SAMSON_POS_CHECKOUT==='1'},
  '../../../checkout/enrollment-pos-service':{launchEnrollmentPos:async(reference,input)=>{calls.push({method:'launch',id:reference,input:structuredClone(input)});assert.equal(reference,enrollmentId);assert.equal(input.hash,expectedPlan.hash,'The service must validate the exact current plan hash');if(!readiness.pos||process.env.SAMSON_POS_CHECKOUT!=='1')throw Error('Fictional POS readiness incomplete');return {launchUrl:'square-commerce-v1://payment/create?data=fictional'}},recoverEnrollmentPos:async(reference,input)=>{calls.push({method:'recover-pos',id:reference,input:structuredClone(input)});assert.equal(reference,enrollmentId);assert.equal(input.hash,expectedPlan.hash,'The service must validate the exact current plan hash');assert.equal(input.confirmed,true);assert.match(input.orderId,/^[-A-Za-z0-9_:]{1,192}$/);return reference}},
  '../../../checkout/enrollment-service':{publicEnrollment:value=>{calls.push({method:'public-enrollment',id:value.id});return {id:value.id,status:value.status,initialRoute:value.initialRoute,delivery:value.delivery}}},
  '../../../checkout/enrollment-readiness':{inspectEnrollmentReadiness:async()=>{calls.push({method:'inspect-readiness'});if(readiness.error)throw Error('private-readiness-failure');return {environment:'production',posPreflightPassed:false,applePayPreflightPassed:false,flags:{onsiteCheckout:process.env.SAMSON_ONSITE_CHECKOUT==='1'},checks:{configurationValid:true}}}},
  'next/server':{after:action=>afterTasks.push(action)},
 });
 return {route,calls,afterTasks,readiness,plan:expectedPlan,bodyReads:()=>bodyReads};
}
const request=(body,{owner=true,origin='https://onsite.example',capability,query=''}={})=>new Request('https://onsite.example/api/checkout/onsite'+query,{method:'POST',headers:{host:'onsite.example',origin,...(owner?{authorization:'Basic fictional-owner'}:{}),...(capability?{'X-Samson-Enrollment-Access':capability}:{}),'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)});
const enrollmentCapability=(reference=enrollmentId,now=Date.now())=>new URLSearchParams(new URL(access.enrollmentLink(reference,now)).hash.slice(1)).get('access');
const getRequest=(query='?check=ready',{owner=true,host='onsite.example',capability}={})=>new Request('https://'+host+'/api/checkout/onsite'+query,{headers:{host,...(owner?{authorization:'Basic fictional-owner'}:{}),...(capability?{'X-Samson-Enrollment-Access':capability}:{})}});

test('owner readiness is read only and remains inspectable while the onsite checkout flag is off',async()=>{
 delete process.env.SAMSON_ONSITE_CHECKOUT;
 try{const f=routeFixture(),response=await f.route.GET(getRequest());assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.deepEqual(await response.json(),{environment:'production',posPreflightPassed:false,applePayPreflightPassed:false,flags:{onsiteCheckout:false},checks:{configurationValid:true}});assert.deepEqual(f.calls,[{method:'guard',post:false,owner:true},{method:'inspect-readiness'}]);assert.equal(f.bodyReads(),0);assert.equal(f.afterTasks.length,0)}finally{process.env.SAMSON_ONSITE_CHECKOUT='1'}
});

test('readiness requires owner authentication and the exact single check parameter before calling its helper',async()=>{
 for(const options of [{owner:false},{owner:false,capability:enrollmentCapability()},{host:'other.invalid'}]){const f=routeFixture(),response=await f.route.GET(getRequest('?check=ready',options));assert.equal(response.status,403);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.deepEqual(f.calls,[{method:'guard',post:false,owner:true}]);assert.equal(f.bodyReads(),0);assert.equal(f.afterTasks.length,0)}
 for(const query of ['', '?check=READY','?check=ready&check=ready','?check=ready&check=other','?other=ready','?check=ready&owner=1','?check=ready&access='+encodeURIComponent(enrollmentCapability())]){const f=routeFixture(),response=await f.route.GET(getRequest(query));assert.equal(response.status,403,query);assert.deepEqual(f.calls,[{method:'guard',post:false,owner:true}],query);assert.equal(f.bodyReads(),0);assert.equal(f.afterTasks.length,0)}
 const f=routeFixture();f.readiness.error=true;const response=await f.route.GET(getRequest());assert.equal(response.status,403);assert(!JSON.stringify(await response.json()).includes('private-readiness-failure'));assert.equal(f.calls.filter(call=>call.method==='inspect-readiness').length,1);assert(!f.calls.some(call=>['signup','approve','launch','recover-pos','sync','read-enrollment'].includes(call.method)));
});

test('HEAD readiness declines without invoking authentication helper storage or provider operations',async()=>{
 const f=routeFixture(),response=await f.route.HEAD();assert.equal(response.status,405);assert.equal(response.headers.get('Allow'),'GET, POST');assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.equal(await response.text(),'');assert.deepEqual(f.calls,[]);assert.equal(f.bodyReads(),0);assert.equal(f.afterTasks.length,0);
});

test('onsite API fails closed without owner auth or runtime flag before reading customer data',async()=>{
 let f=routeFixture();assert.equal((await f.route.POST(request({action:'signup',...signupInput},{owner:false}))).status,403);assert.equal(f.bodyReads(),0);assert.deepEqual(f.calls,[{method:'guard',post:true,owner:true}]);
 f=routeFixture();assert.equal((await f.route.POST(request({action:'signup',...signupInput},{origin:'https://other.invalid'}))).status,403);assert.equal(f.bodyReads(),0);
 delete process.env.SAMSON_ONSITE_CHECKOUT;f=routeFixture();assert.equal((await f.route.POST(request({action:'signup',...signupInput}))).status,404);assert.equal(f.bodyReads(),0);assert.equal(f.calls.length,1);process.env.SAMSON_ONSITE_CHECKOUT='1';
});

test('onsite signup recomputes the selected menu and saves private photos before scheduling contact-only sync',async()=>{
 const f=routeFixture(),png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',response=await f.route.POST(request({action:'signup',...signupInput,estimate:{firstEstimateCents:1},photos:[{name:'shop.png',mime:'image/png',base64:png}]}));assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');const result=await response.json();assert.equal(result.id,id);assert.equal(result.signup.estimate.firstEstimateCents,5900);assert.equal(result.signup.estimate.monthlyCents,4900);assert.equal(result.signup.selection.subscriptionConsent,false);assert(!JSON.stringify(result).includes('access='));assert.equal(f.calls.find(c=>c.method==='signup').images.length,1);assert.equal(f.calls.filter(c=>c.method==='sync').length,0);assert.equal(f.afterTasks.length,1);await f.afterTasks[0]();assert.equal(f.calls.at(-1).method,'sync');assert.equal(f.calls.at(-1).id,id);assert(!f.calls.some(c=>c.method==='approve'));
});

test('onsite signup uses current Square contact consent without granting signature or billing permission',async()=>{
 const f=routeFixture(),response=await f.route.POST(request({action:'signup',...signupInput,automaticBillingConsent:true,signed:{signerName:'forged'}})),result=await response.json();assert.equal(response.status,200);assert.equal(result.signup.consentVersion,model.storefrontSignupConsentVersion);assert.match(result.signup.consentVersion,/-v4$/);assert.match(result.signup.consentText,/signing and payment status/);assert.equal(result.signup.consentText,model.storefrontSignupContactText);assert.match(result.signup.consentText,/Square/);assert.match(result.signup.consentText,/does not authorize a payment/i);assert.equal(result.signup.selection.subscriptionConsent,false);assert.equal(result.signup.signed,undefined);assert.equal(result.signup.automaticBillingConsent,undefined);assert(!f.calls.some(call=>call.method==='approve'));
});

test('onsite approval uses a trusted no-email option and requires an explicit enabled route',async()=>{
 let f=routeFixture(),response=await f.route.POST(request({action:'approve',confirmed:true,...approval(),initialRoute:'online-card',delivery:'email'}));assert.equal(response.status,200);const result=await response.json();assert.equal(result.emailStatus,'none');assert.equal(result.status,'approved');assert.match(result.link,/storefront\/enroll/);assert(!JSON.stringify(result).includes('owner-review'));assert.deepEqual(f.calls.find(c=>c.method==='approve').options,{delivery:'onsite',initialRoute:'online-card'});assert.equal(f.afterTasks.length,0);
 for(const patch of [{confirmed:false},{initialRoute:undefined},{initialRoute:'apple-pay'},{initialRoute:'pos'},{extra:'x'.repeat(17000)}]){f=routeFixture();assert.equal((await f.route.POST(request({action:'approve',confirmed:true,...approval(),initialRoute:'online-card',...patch}))).status,409);assert(!f.calls.some(c=>c.method==='approve'))}
 process.env.SAMSON_POS_CHECKOUT='1';f=routeFixture();assert.equal((await f.route.POST(request({action:'approve',confirmed:true,...approval(),initialRoute:'pos'}))).status,409);assert(!f.calls.some(call=>call.method==='approve'),'The env flag alone cannot replace complete callback/binding readiness');f=routeFixture();f.readiness.pos=true;assert.equal((await f.route.POST(request({action:'approve',confirmed:true,...approval(),initialRoute:'pos'}))).status,200);assert.deepEqual(f.calls.find(c=>c.method==='approve').options,{delivery:'onsite',initialRoute:'pos'});delete process.env.SAMSON_POS_CHECKOUT;
});

test('launch and recovery require owner authentication as well as a valid enrollment capability',async()=>{
 for(const action of ['launch','recover-pos']){const f=routeFixture(),body={action,id:enrollmentId,hash:f.plan.hash,orderId:'order-confirmed',confirmed:true};assert.equal((await f.route.POST(request(body,{owner:false,capability:enrollmentCapability()}))).status,403);assert.equal(f.bodyReads(),0);assert.deepEqual(f.calls,[{method:'guard',post:true,owner:true}]);
  delete process.env.SAMSON_ONSITE_CHECKOUT;try{const closed=routeFixture();assert.equal((await closed.route.POST(request(body,{capability:enrollmentCapability()}))).status,404);assert.equal(closed.bodyReads(),0);assert(!closed.calls.some(call=>['launch','recover-pos'].includes(call.method)))}finally{process.env.SAMSON_ONSITE_CHECKOUT='1'}
 }
});

test('missing wrong-purpose wrong-ID expired and query-only capabilities cannot launch or recover',async()=>{
 const reviewCapability=new URLSearchParams(new URL(access.reviewLink(id)).hash.slice(1)).get('access');
 for(const action of ['launch','recover-pos'])for(const options of [{},{capability:reviewCapability},{capability:enrollmentCapability('f'.repeat(48))},{capability:enrollmentCapability(enrollmentId,Date.now()-8*86400000)},{query:'?access='+encodeURIComponent(enrollmentCapability())}]){const f=routeFixture();assert.equal((await f.route.POST(request({action,id:enrollmentId,hash:f.plan.hash,confirmed:true,orderId:'order-confirmed'},options))).status,409);assert(!f.calls.some(call=>['launch','recover-pos','read-enrollment'].includes(call.method)));assert.equal(f.afterTasks.length,0)}
});

test('launch forwards the exact frozen hash to the guarded service and returns only its launch result',async()=>{
 process.env.SAMSON_POS_CHECKOUT='1';try{let f=routeFixture();f.readiness.pos=true;const body={action:'launch',id:enrollmentId,hash:f.plan.hash},response=await f.route.POST(request(body,{capability:enrollmentCapability()}));assert.equal(response.status,200);assert.deepEqual(await response.json(),{launchUrl:'square-commerce-v1://payment/create?data=fictional'});assert.deepEqual(f.calls.find(call=>call.method==='launch').input,body);assert(f.calls.some(call=>call.method==='access'&&call.purpose==='enrollment'&&call.id===enrollmentId));assert.equal(f.afterTasks.length,0);
  f=routeFixture();f.readiness.pos=true;assert.equal((await f.route.POST(request({...body,hash:'0'.repeat(64)},{capability:enrollmentCapability()}))).status,409);assert.equal(f.calls.find(call=>call.method==='launch').input.hash,'0'.repeat(64));
  f=routeFixture();assert.equal((await f.route.POST(request(body,{capability:enrollmentCapability()}))).status,409);assert.equal(f.calls.filter(call=>call.method==='launch').length,1);
 }finally{delete process.env.SAMSON_POS_CHECKOUT}
});

test('owner recovery forwards exact hash and confirmation then returns the sanitized fresh enrollment',async()=>{
 let f=routeFixture(),body={action:'recover-pos',id:enrollmentId,hash:f.plan.hash,orderId:'order-confirmed',confirmed:true},response=await f.route.POST(request(body,{capability:enrollmentCapability()}));assert.equal(response.status,200);assert.deepEqual(f.calls.find(call=>call.method==='recover-pos').input,body);const result=await response.json();assert.deepEqual(result,{id:enrollmentId,status:'processing',initialRoute:'pos',delivery:'onsite'});assert(!JSON.stringify(result).includes('private-customer'));assert(!JSON.stringify(result).includes('ccof:'));assert.deepEqual(f.calls.slice(-2).map(call=>call.method),['read-enrollment','public-enrollment']);assert.equal(f.afterTasks.length,0);
 for(const patch of [{hash:'0'.repeat(64)},{confirmed:false},{orderId:'invalid/order'}]){f=routeFixture();assert.equal((await f.route.POST(request({...body,...patch},{capability:enrollmentCapability()}))).status,409);assert(!f.calls.some(call=>call.method==='read-enrollment'))}
});

test('invalid signup consent address photos or action never reach storage or an agreement',async()=>{
 for(const patch of [{contactConsent:false},{consentVersion:'legacy-v1'},{customer:{...signupInput.customer,zip:'99999'}},{customer:{...signupInput.customer,state:'SC'}},{selection:{...signupInput.selection,quantities:[0,0,0,0,0]}},{photos:[{name:'bad.jpg',mime:'image/jpeg',base64:'bad'}]},{action:'other'}]){const f=routeFixture();assert.equal((await f.route.POST(request({action:'signup',...signupInput,...patch}))).status,409);assert(!f.calls.some(c=>['signup','approve','sync'].includes(c.method)));assert.equal(f.afterTasks.length,0)}
 const source=fs.readFileSync('app/api/checkout/onsite/route.ts','utf8');assert(!source.includes('agreement-emails'));assert(!source.includes('reviewLink'));const migration=fs.readFileSync('database/011-agreement-emails.sql','utf8');assert.match(migration,/agreement_email_status IN \('none','queued','sending','sent','review_required'\)/);
});
