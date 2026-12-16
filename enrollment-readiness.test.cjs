const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const {createHash}=require('node:crypto');

// Every default external/configuration boundary throws. Tests must inject an
// explicit fake; importing this module cannot read credentials or call a host.
const unexpected=()=>{throw Error('Unexpected default boundary in mock-only readiness test')};
let fakeFileOpen;
const target=new Module('enrollment-readiness');
target.require=name=>{
 if(name==='node:path')return require(name);
 if(name==='node:crypto')return require(name);
 if(name==='node:fs/promises')return {open:(...args)=>fakeFileOpen?fakeFileOpen(...args):unexpected()};
 if(name==='./enrollment-features')return {onsiteCheckoutReady:unexpected,posCheckoutReady:unexpected,applePayCheckoutReady:unexpected};
 if(name==='./enrollment-square')return {EnrollmentSquare:class{constructor(){unexpected()}}};
 if(name==='./enrollment-pos')return {EnrollmentPos:class{constructor(){unexpected()}}};
 if(name==='./square-customer-directory')return {SquareCustomerDirectory:class{constructor(){unexpected()}}};
 if(name==='./security')return {checkoutOrigin:unexpected};
 if(name==='./square')return {liveSquareConfig:unexpected};
 throw Error('Unexpected readiness dependency '+name);
};
target._compile(ts.transpileModule(fs.readFileSync('app/checkout/enrollment-readiness.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'enrollment-readiness.js');
const {inspectEnrollmentReadiness}=target.exports;
const config={applicationId:'sq0idp-fictional-app',accessToken:'fictional-readiness-token-never-expose',locationId:'LZHEADM1EPGTB',merchantId:'FICTIONAL-MERCHANT'};
const origin='https://readiness.example',associationUrl=origin+'/.well-known/apple-developer-merchantid-domain-association';
const bytes=()=>new TextEncoder().encode('fictional-only-apple-association-body\n');
const customer={id:'known-account-customer-fictional',email_address:'proof@example.invalid',given_name:'private-name-never-return',reference_id:'private-reference-never-return',cards:[{id:'ccof:private-never-return'}]};
const allFlags=()=>({approvedPlanCheckout:true,squareCustomerSync:true,squareEstimateSync:true,onsiteCheckout:true,posCheckout:true,posCallbackRegistered:true,posBindingVerified:true,applePayCheckout:true,applePayDomainVerified:true,onsiteReady:true,posReady:true,applePayReady:true});
function response(body=bytes(),patch={}){
 const value=new Response(body,{status:200});
 return {ok:true,status:200,redirected:false,url:associationUrl,headers:value.headers,body:value.body,...patch};
}
function fixture(options={}){
 const calls=[],settings={...config,...options.config},featureFlags=options.flags||allFlags();
 const deps={
  readConfig:()=>{calls.push(['config']);if(options.configError)throw Error(config.accessToken);return settings},
  readFlags:()=>featureFlags,
  readProof:()=>options.proof===undefined?{customerId:customer.id,emailDigest:createHash('sha256').update(customer.email_address.trim().toLowerCase()).digest('hex')}:options.proof,
  origin:()=>options.origin===undefined?origin:options.origin,
  readAssociation:async()=>{calls.push(['file']);if(options.fileError)throw Error('private filesystem detail');return options.local===undefined?{present:true,bytes:bytes()}:options.local},
  createSquare:current=>{
   calls.push(['square-created']);if(options.squareConstructError)throw Error(config.accessToken);
   return {config:options.squareConfig||current,confirmCapabilities:()=>{calls.push(['square-permissions']);if(options.squareError)throw Error('private-scope-list '+config.accessToken);return Promise.resolve()},customer:async id=>{calls.push(['customer',id]);if(options.customerError)throw Error(config.accessToken);return options.customer===undefined?structuredClone(customer):options.customer}};
  },
  createPos:current=>{
   calls.push(['pos-created']);if(options.posConstructError)throw Error(config.accessToken);
   return {config:options.posConfig||current,confirmCapabilities:()=>{calls.push(['pos-permissions']);if(options.posError)throw Error('private-scope-list '+config.accessToken);return Promise.resolve()}};
  },
  createDirectory:current=>{
   calls.push(['directory-created']);if(options.directoryConstructError)throw Error(config.accessToken);
   return {config:options.directoryConfig||current,confirmCapabilities:()=>{calls.push(['directory-permissions']);if(options.directoryError)throw Error('private-directory-scope-list '+config.accessToken);return Promise.resolve()},retrieveCustomer:async id=>{calls.push(['customer',id]);if(options.customerError)throw Error(config.accessToken);return options.customer===undefined?structuredClone(customer):options.customer}};
  },
  transport:async(url,request)=>{calls.push(['http',url,request]);if(options.httpError)throw Error('private-publication-error '+config.accessToken);return options.response?options.response():response()},
 };
 return {calls,deps,settings,run:()=>inspectEnrollmentReadiness(deps)};
}
function assertPrivate(result){
 const serialized=JSON.stringify(result);
 for(const forbidden of [config.accessToken,customer.id,customer.email_address,customer.given_name,customer.reference_id,customer.cards[0].id,'private-scope-list','private-publication-error','private filesystem detail'])assert(!serialized.includes(forbidden),forbidden);
 const strings=[];function walk(value,path=''){if(value&&typeof value==='object'){for(const [key,entry]of Object.entries(value))walk(entry,path?path+'.'+key:key)}else if(typeof value==='string')strings.push(path);else assert.equal(typeof value,'boolean',path)}walk(result);
 assert(strings.every(key=>['environment','applicationId','locationId','merchantId'].includes(key)));
 assert(!Object.keys(result).some(key=>/token|customer|card|email|reference|capabilities|scopes|error/i.test(key)));
}

test('owner preflight verifies current app merchant location permissions and intended account without any mutation',async()=>{
 const f=fixture(),result=await f.run();
 assert.equal(result.environment,'production');assert.equal(result.applicationId,config.applicationId);assert.equal(result.locationId,config.locationId);assert.equal(result.merchantId,config.merchantId);
 assert(Object.values(result.checks).every(value=>value===true));assert.equal(result.posPreflightPassed,true);assert.equal(result.applePayPreflightPassed,true);
 assert.equal(f.calls.filter(c=>c[0]==='square-permissions').length,1);assert.equal(f.calls.filter(c=>c[0]==='pos-permissions').length,1);assert.deepEqual(f.calls.filter(c=>c[0]==='customer'),[['customer',customer.id]]);
 assert(f.calls.every(c=>['config','file','square-created','pos-created','directory-created','square-permissions','pos-permissions','directory-permissions','customer','http'].includes(c[0])));assertPrivate(result);
});

test('all activation flags may remain false while read-only production account and scope proof succeeds',async()=>{
 const flags=Object.fromEntries(Object.keys(allFlags()).map(key=>[key,false])),f=fixture({flags}),result=await f.run();
 assert.equal(result.checks.futureBillingPermissionsVerified,true);assert.equal(result.checks.posReadPermissionsVerified,true);assert.equal(result.checks.intendedAccountVerified,true);
 assert(Object.values(result.flags).every(value=>value===false));assert.equal(result.posPreflightPassed,false);assert.equal(result.applePayPreflightPassed,false);assertPrivate(result);
});

test('onsite readiness requires the approved-plan and customer-sync base gates as well as the onsite flag',async()=>{
 for(const key of ['approvedPlanCheckout','squareCustomerSync','onsiteCheckout']){const result=await fixture({flags:{...allFlags(),[key]:false}}).run();assert.equal(result.flags.onsiteReady,false,key);assert.equal(result.posPreflightPassed,false)}
});

test('missing or syntactically invalid configuration is closed and cannot expose metadata or construct a provider',async()=>{
 const patches=[{applicationId:''},{applicationId:'not-an-application'},{applicationId:config.accessToken},{applicationId:'sandbox-sq0idb-example'},{locationId:'../other'},{merchantId:'line\nbreak'},{accessToken:'too-short'},{accessToken:'x'.repeat(21)+'\r\n'},{sandbox:'false'}];
 for(const patch of patches){const f=fixture({config:patch,local:{present:false}}),result=await f.run();assert.equal(result.environment,'unconfigured');assert.equal(result.checks.configurationValid,false);assert.equal(result.applicationId,undefined);assert.equal(result.locationId,undefined);assert.equal(result.merchantId,undefined);assert(!f.calls.some(c=>/created|permissions|customer|http/.test(c[0])));assertPrivate(result)}
 const f=fixture({configError:true,local:{present:false}}),result=await f.run();assert.equal(result.checks.configurationValid,false);assert.equal(result.posPreflightPassed,false);assertPrivate(result);
});

test('a different verified production location is disclosed as metadata but never probes the intended customer or passes readiness',async()=>{
 const f=fixture({config:{locationId:'OTHER-LOCATION'}}),result=await f.run();
 assert.equal(result.checks.accountMetadataVerified,true);assert.equal(result.locationId,'OTHER-LOCATION');assert.equal(result.checks.intendedAccountVerified,false);assert(!f.calls.some(c=>c[0]==='customer'));assert.equal(result.posPreflightPassed,false);assert.equal(result.applePayPreflightPassed,false);
});

test('sandbox is labeled explicitly and can never claim production account or readiness',async()=>{
 const f=fixture({config:{sandbox:true,applicationId:'sandbox-sq0idb-fictional'}}),result=await f.run();
 assert.equal(result.environment,'sandbox');assert.equal(result.checks.configurationValid,true);assert.equal(result.checks.accountMetadataVerified,true);assert.equal(result.checks.intendedAccountVerified,false);assert(!f.calls.some(c=>c[0]==='customer'));assert.equal(result.posPreflightPassed,false);assert.equal(result.applePayPreflightPassed,false);assertPrivate(result);
});

test('sandbox directory-only verification cannot authenticate the application ID or expose unverified metadata',async()=>{
 const result=await fixture({config:{sandbox:true,applicationId:'sandbox-sq0idb-fictional'},squareError:true,posError:true}).run();
 assert.equal(result.environment,'sandbox');assert.equal(result.checks.directoryPermissionsVerified,true);assert.equal(result.checks.accountMetadataVerified,false);assert.equal(result.applicationId,undefined);assert.equal(result.locationId,undefined);assert.equal(result.merchantId,undefined);assert.equal(result.checks.intendedAccountVerified,false);assertPrivate(result);
});

test('customer identity and email are read only and must match; personal fields never reach output',async()=>{
 for(const value of [{...customer,id:'another-customer'},{...customer,email_address:'someone@example.invalid'},{...customer,email_address:undefined},{...customer,email_address:customer.email_address+'x'},null]){const f=fixture({customer:value}),result=await f.run();assert.equal(result.checks.intendedAccountVerified,false);assert.equal(result.posPreflightPassed,false);assert.equal(result.applePayPreflightPassed,false);assertPrivate(result)}
 const f=fixture({customer:{...customer,email_address:'  '+customer.email_address.toUpperCase()+'  '}});assert.equal((await f.run()).checks.intendedAccountVerified,true);
 const failed=await fixture({customerError:true}).run();assert.equal(failed.checks.intendedAccountVerified,false);assertPrivate(failed);
 for(const proof of [{customerId:'../bad',emailDigest:'0'.repeat(64)},{customerId:customer.id,emailDigest:'not-a-digest'},{customerId:customer.id,emailDigest:'0'.repeat(64)}]){const f=fixture({proof}),result=await f.run();assert.equal(result.checks.intendedAccountVerified,false);assertPrivate(result)}
});

test('future-billing and POS-read permission failures stay independent and expose no raw provider details',async()=>{
 let f=fixture({posError:true}),result=await f.run();assert.equal(result.checks.futureBillingPermissionsVerified,true);assert.equal(result.checks.posReadPermissionsVerified,false);assert.equal(result.checks.intendedAccountVerified,true);assert.equal(result.posPreflightPassed,false);assert.equal(result.applePayPreflightPassed,true);assertPrivate(result);
 f=fixture({squareError:true});result=await f.run();assert.equal(result.checks.futureBillingPermissionsVerified,false);assert.equal(result.checks.posReadPermissionsVerified,true);assert.equal(result.checks.accountMetadataVerified,true);assert.equal(result.checks.intendedAccountVerified,true);assert.equal(result.posPreflightPassed,false);assert.equal(result.applePayPreflightPassed,false);assertPrivate(result);
 f=fixture({squareError:true,posError:true,directoryError:true});result=await f.run();assert.equal(result.checks.accountMetadataVerified,false);assert.equal(result.applicationId,undefined);assert.equal(result.locationId,undefined);assert.equal(result.merchantId,undefined);assert(!f.calls.some(c=>c[0]==='customer'));assertPrivate(result);
});

test('existing directory-only permissions prove intended account metadata while both financial permission checks remain false',async()=>{
 const f=fixture({squareError:true,posError:true}),result=await f.run();
 assert.equal(result.checks.directoryPermissionsVerified,true);assert.equal(result.checks.futureBillingPermissionsVerified,false);assert.equal(result.checks.posReadPermissionsVerified,false);assert.equal(result.checks.accountMetadataVerified,true);assert.equal(result.checks.intendedAccountVerified,true);assert.equal(result.applicationId,config.applicationId);assert.equal(result.locationId,config.locationId);assert.equal(result.merchantId,config.merchantId);assert.equal(result.posPreflightPassed,false);assert.equal(result.applePayPreflightPassed,false);assert.equal(f.calls.filter(c=>c[0]==='customer').length,1);assertPrivate(result);
});

test('mismatched injected provider accounts are never used or treated as proof for configured metadata',async()=>{
 const f=fixture({squareConfig:{...config,merchantId:'OTHER'},posConfig:{...config,callbackUrl:origin+'/not-the-callback'},directoryConfig:{...config,applicationId:'sq0idp-other'}}),result=await f.run();
 assert.equal(result.checks.accountMetadataVerified,false);assert(!f.calls.some(c=>c[0]==='square-permissions'||c[0]==='pos-permissions'||c[0]==='customer'));assert.equal(result.applicationId,undefined);assertPrivate(result);
 for(const options of [{squareConstructError:true,posConstructError:true,directoryConstructError:true},{squareConfig:{...config,accessToken:'other-fictional-access-token'},posConstructError:true,directoryConstructError:true}]){const result=await fixture(options).run();assert.equal(result.checks.accountMetadataVerified,false);assertPrivate(result)}
});

test('absence invalid size or read failure of the fixed local association file prevents any HTTP request',async()=>{
 for(const options of [{local:{present:false}},{local:{present:true}},{local:{present:true,bytes:new Uint8Array()}},{local:{present:true,bytes:new Uint8Array(65537)}},{local:{present:false,bytes:bytes()}},{fileError:true}]){
  const f=fixture(options),result=await f.run();assert.equal(result.checks.applePayAssociationFileValid,false);assert.equal(result.checks.applePayAssociationPubliclyVerified,false);assert.equal(result.applePayPreflightPassed,false);assert(!f.calls.some(c=>c[0]==='http'));
 }
});

test('the default local-file reader uses only its fixed path and reads at most one bounded buffer',async()=>{
 for(const options of [{size:65537},{size:0},{size:5,isFile:false},{size:5,grew:true},{size:bytes().length}]){
  const f=fixture();delete f.deps.readAssociation;const io=[];
  fakeFileOpen=async(file,mode)=>{io.push(['open',file,mode]);return {stat:async()=>({size:options.size,isFile:()=>options.isFile!==false}),read:async(buffer,offset,length,position)=>{io.push(['read',offset,length,position]);assert.equal(buffer.length,65537);assert.equal(length,65537);if(options.grew)return {bytesRead:65537};buffer.set(bytes());return {bytesRead:bytes().length}},close:async()=>io.push(['close'])}};
  let result;try{result=await f.run()}finally{fakeFileOpen=undefined}
  assert(io[0][1].endsWith(require('node:path').join('public','.well-known','apple-developer-merchantid-domain-association')));assert.equal(io[0][2],'r');assert.equal(io.at(-1)[0],'close');
  const valid=options.size===bytes().length;assert.equal(result.checks.applePayAssociationFilePresent,true);assert.equal(result.checks.applePayAssociationFileValid,valid);assert.equal(f.calls.filter(c=>c[0]==='http').length,valid?1:0);assert.equal(io.filter(c=>c[0]==='read').length,options.size>0&&options.size<=65536&&options.isFile!==false?1:0);
 }
});

test('association verification uses only the canonical public HTTPS URL with redirects and credentials disabled',async()=>{
 const f=fixture(),result=await f.run(),calls=f.calls.filter(c=>c[0]==='http');assert.equal(calls.length,1);
 const [,url,request]=calls[0];assert.equal(url,associationUrl);assert.equal(request.method,'GET');assert.equal(request.redirect,'error');assert.equal(request.credentials,'omit');assert.equal(request.cache,'no-store');assert.deepEqual(request.headers,{Accept:'application/octet-stream'});assert(request.signal instanceof AbortSignal);assert.equal(result.checks.applePayAssociationPubliclyVerified,true);assertPrivate(result);
});

test('noncanonical origins cannot create a POS reader or make an association request',async()=>{
 for(const value of ['http://readiness.example','https://readiness.example/','https://READINESS.EXAMPLE','https://owner:secret@readiness.example','https://readiness.example?next=elsewhere','https://readiness.example#fragment','https://readiness.example/some-path','not-a-url']){
  const f=fixture({origin:value}),result=await f.run();assert.equal(result.checks.futureBillingPermissionsVerified,true);assert.equal(result.checks.posReadPermissionsVerified,false);assert.equal(result.checks.applePayAssociationFileValid,true);assert.equal(result.checks.applePayAssociationPubliclyVerified,false);assert(!f.calls.some(c=>c[0]==='pos-created'||c[0]==='http'));
 }
});

test('public association must be HTTP 200 without auth redirect canonical changes or a different body',async()=>{
 const options=[{response:()=>response(bytes(),{status:401,ok:false})},{response:()=>response(bytes(),{status:302,ok:false})},{response:()=>response(bytes(),{status:200,redirected:true})},{response:()=>response(bytes(),{url:'https://other.example/.well-known/file'})},{response:()=>response(new TextEncoder().encode('not-the-local-file'))},{response:()=>response(new Uint8Array())},{response:()=>response(bytes(),{headers:new Headers({'content-length':'65537'})})},{response:()=>response(bytes(),{headers:new Headers({'content-length':'not-a-number'})})},{response:()=>response(bytes(),{headers:new Headers({'content-length':'1'})})},{httpError:true}];
 for(const value of options){const result=await fixture(value).run();assert.equal(result.checks.applePayAssociationFilePresent,true);assert.equal(result.checks.applePayAssociationFileValid,true);assert.equal(result.checks.applePayAssociationPubliclyVerified,false);assert.equal(result.applePayPreflightPassed,false);assertPrivate(result)}
});

test('association stream equality is bounded to 64 KiB and exact across chunks',async()=>{
 const local=new Uint8Array(65536).fill(65),f=fixture({local:{present:true,bytes:local},response:()=>response(local,{headers:new Headers({'content-length':'65536'})})});assert.equal((await f.run()).checks.applePayAssociationPubliclyVerified,true);
 let canceled=false;
 const streamed=fixture({response:()=>({ok:true,status:200,redirected:false,url:associationUrl,headers:new Headers(),body:new ReadableStream({start(controller){controller.enqueue(new Uint8Array(65537))},cancel(){canceled=true}})})});assert.equal((await streamed.run()).checks.applePayAssociationPubliclyVerified,false);assert.equal(canceled,true);
 const expected=bytes(),parts=[expected.slice(0,3),expected.slice(3,9),expected.slice(9)];
 const split=fixture({response:()=>({ok:true,status:200,redirected:false,url:associationUrl,headers:new Headers(),body:new ReadableStream({start(controller){for(const part of parts)controller.enqueue(part);controller.close()}})})});assert.equal((await split.run()).checks.applePayAssociationPubliclyVerified,true);
});

test('every required gate stays closed when its own raw flag is false even if a computed gate is inconsistent',async()=>{
 for(const name of ['approvedPlanCheckout','squareCustomerSync','onsiteCheckout','posCheckout','posCallbackRegistered','posBindingVerified','posReady']){const result=await fixture({flags:{...allFlags(),[name]:false}}).run();assert.equal(result.posPreflightPassed,false,name)}
 for(const name of ['approvedPlanCheckout','squareCustomerSync','applePayCheckout','applePayDomainVerified','applePayReady']){const result=await fixture({flags:{...allFlags(),[name]:false}}).run();assert.equal(result.applePayPreflightPassed,false,name)}
 const result=await fixture({flags:{...allFlags(),posCheckout:'1',applePayCheckout:'true',unexpectedSecret:config.accessToken}}).run();assert.equal(result.flags.posCheckout,false);assert.equal(result.flags.applePayCheckout,false);assert.equal(result.flags.unexpectedSecret,undefined);assertPrivate(result);
});

test('estimate sync requires both settings and remains independent of payment readiness',async()=>{
 for(const [customer,estimate,enabled] of [[false,true,false],[true,false,false],[true,true,true],[true,'1',false],[true,undefined,false]]){
  const result=await fixture({flags:{...allFlags(),squareCustomerSync:customer,squareEstimateSync:estimate}}).run();
  assert.equal(result.flags.squareCustomerSync,customer);
  assert.equal(result.flags.squareEstimateSync,enabled);
  assert.equal(result.applePayPreflightPassed,customer);
  assert.equal(result.posPreflightPassed,customer);
  assertPrivate(result);
 }
});

test('payment checks stay pending when customer directory permissions cannot be verified',async()=>{
 const result=await fixture({directoryError:true}).run();
 assert.equal(result.checks.intendedAccountVerified,true);
 assert.equal(result.checks.directoryPermissionsVerified,false);
 assert.equal(result.posPreflightPassed,false);
 assert.equal(result.applePayPreflightPassed,false);
 assertPrivate(result);
});

test('owner panel separates website settings, connection checks and physical Reader status',async()=>{
 const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const panel=new Module('ConnectionStatus');
 panel.require=name=>{
  if(name==='react'||name==='react/jsx-runtime')return require(name);
  throw Error('Unexpected client dependency '+name);
 };
 panel._compile(ts.transpileModule(fs.readFileSync('app/storefront/onsite/ConnectionStatus.tsx','utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}
 }).outputText,'ConnectionStatus.js');
 const results=async options=>renderToStaticMarkup(createElement(panel.exports.ConnectionResults,{status:await fixture(options).run()}));
 const mixed=await results({flags:{...allFlags(),squareEstimateSync:false},httpError:true,posError:true});
 assert.match(mixed,/Storefront customer sync<\/dt><dd data-ok="true">On/);
 assert.match(mixed,/Home and commercial estimate sync<\/dt><dd data-ok="false">Off/);
 assert.match(mixed,/Domain registration setting<\/dt><dd data-ok="true">On/);
 assert.match(mixed,/Public domain file matches<\/dt><dd data-ok="false">Pending/);
 assert.match(mixed,/Online checkout checks<\/dt><dd data-ok="false">Pending/);
 assert.match(mixed,/Reader checkout checks<\/dt><dd data-ok="false">Pending/);
 assert.match(mixed,/href="\/storefront\/onsite\/reader-test"/);
 assert.match(mixed,/charges \$1 with no automatic refund/);
 const all=await results({});
 assert.match(all,/Online checkout checks<\/dt><dd data-ok="true">Passed/);
 assert.match(all,/Reader checkout checks<\/dt><dd data-ok="true">Passed/);
 for(const markup of [mixed,all]){
  assert.match(markup,/Only the app shows pairing status/);
  for(const value of [config.accessToken,config.applicationId,config.merchantId,config.locationId,customer.email_address,customer.id])assert(!markup.includes(value));
 }
});
