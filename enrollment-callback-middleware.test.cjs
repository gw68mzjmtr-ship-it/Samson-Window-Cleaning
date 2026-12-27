const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const load=require('./scripts/test-module-loader.cjs');
const routes=load('app/checkout/public-routes.ts'),hosts=load('app/zoho-trial/test-host.ts');
const keys=['SAMSON_HOSTED_TEST','SAMSON_TEST_ORIGIN','SAMSON_TEST_ACCESS_KEY','SAMSON_LIVE_CHECKOUT_MODE','SAMSON_PUBLIC_CHECKOUT_READY','SAMSON_CHECKOUT_ORIGIN'];
const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
const ownerHost='private-owner.example',checkoutHost='checkout.example',association='/.well-known/apple-developer-merchantid-domain-association';
const key='fictional-owner-middleware-key-not-a-credential-'.repeat(2),authorization='Basic '+Buffer.from('samson:'+key).toString('base64');
test.beforeEach(()=>{process.env.SAMSON_HOSTED_TEST='1';process.env.SAMSON_TEST_ORIGIN='https://'+ownerHost;process.env.SAMSON_TEST_ACCESS_KEY=key;process.env.SAMSON_LIVE_CHECKOUT_MODE='owner-test';process.env.SAMSON_PUBLIC_CHECKOUT_READY='0';process.env.SAMSON_CHECKOUT_ORIGIN='https://'+checkoutHost});
test.after(()=>{for(const [name,value]of Object.entries(previous))if(value===undefined)delete process.env[name];else process.env[name]=value});
function fixture(){
 const calls=[];
 class NextResponse extends Response{
  static next(options){calls.push({kind:'next',options});const response=new NextResponse(null);response.continued=true;return response}
 }
 const target=new Module('mocked-callback-middleware');
 target.require=name=>{
  if(name==='next/server')return {NextResponse};
  if(name==='./app/zoho-trial/test-host')return {...hosts,hostedTestAuthorized:async value=>{calls.push({kind:'owner-auth',supplied:!!value});return hosts.hostedTestAuthorized(value)}};
  if(name==='./app/checkout/public-routes')return routes;
  throw Error('Unexpected external boundary in middleware test '+name);
 };
 target._compile(ts.transpileModule(fs.readFileSync('middleware.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'mocked-callback-middleware.js');
 return {calls,run:target.exports.middleware};
}
function request(path='/api/checkout/pos-return',{host=checkoutHost,method='GET',owner=false}={}){return {method,nextUrl:new URL('https://'+host+path),headers:new Headers({host,...(owner?{authorization}:{})})}}
function publicReady(){process.env.SAMSON_LIVE_CHECKOUT_MODE='public';process.env.SAMSON_PUBLIC_CHECKOUT_READY='1'}
function assertBasic(response){assert.equal(response.status,401);assert.match(response.headers.get('WWW-Authenticate'),/^Basic realm=/);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal(response.headers.get('X-Robots-Tag'),'noindex, nofollow');assert(!response.continued)}
function assertPrivateCallback(response){assert.equal(response.status,200);assert.equal(response.continued,true);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.equal(response.headers.get('X-Robots-Tag'),'noindex, nofollow')}

test('only the configured canonical HTTPS host is eligible for the signed POS callback exemption',()=>{
 assert.equal(routes.publicSiteHost(checkoutHost),false);assert.equal(routes.checkoutCallbackHost(checkoutHost),true);
 for(const value of [null,ownerHost,'other.example',checkoutHost+'.evil.invalid',checkoutHost+':443',checkoutHost.toUpperCase()])assert.equal(routes.checkoutCallbackHost(value),false,String(value));
 for(const origin of ['','not-a-url','http://'+checkoutHost,'https://owner:secret@'+checkoutHost,'https://'+checkoutHost+'/other','https://'+checkoutHost+'?next=other','https://'+checkoutHost+'#fragment']){process.env.SAMSON_CHECKOUT_ORIGIN=origin;assert.equal(routes.checkoutCallbackHost(checkoutHost),false,origin);assert.equal(routes.publicSiteHost(checkoutHost),false,origin)}
});

test('the exact GET callback reaches its own state verification even while ordinary public checkout is closed',async()=>{
 const f=fixture(),response=await f.run(request('/api/checkout/pos-return?state=fictional-state-for-route-validation'));
 assertPrivateCallback(response);assert.deepEqual(f.calls.map(call=>call.kind),['next']);assert.equal(await response.text(),'');
 for(const host of ['other.example',checkoutHost+'.evil.invalid',checkoutHost+':443']){const current=fixture(),blocked=await current.run(request('/api/checkout/pos-return',{host}));assert.equal(blocked.status,404);assert(!blocked.continued);assert.deepEqual(current.calls,[])}
});

test('similar callback paths and every non-GET method remain private or unavailable in owner-test mode',async()=>{
 for(const path of ['/api/checkout/pos-return/','/api/checkout/pos-return/extra','/api/checkout/pos-return.json','/api/checkout/POS-return']){
  let f=fixture(),response=await f.run(request(path));assert.equal(response.status,404,path);assert(!response.continued);
  f=fixture();response=await f.run(request(path+'?owner=1',{host:ownerHost}));assertBasic(response);assert.deepEqual(f.calls.map(call=>call.kind),['owner-auth']);
 }
 for(const method of ['POST','PUT','PATCH','DELETE','HEAD','OPTIONS']){const f=fixture(),response=await f.run(request('/api/checkout/pos-return?owner=1',{method}));assert.equal(response.status,404,method);assert(!response.continued);assert.deepEqual(f.calls,[])}
});

test('public-ready mode cannot let callback POST HEAD or other methods use the generic public route exemption',async()=>{
 publicReady();const get=fixture();assertPrivateCallback(await get.run(request()));assert.deepEqual(get.calls.map(call=>call.kind),['next']);
 for(const method of ['POST','PUT','PATCH','DELETE','HEAD','OPTIONS']){const f=fixture(),response=await f.run(request('/api/checkout/pos-return?owner=1',{method}));assertBasic(response);assert.deepEqual(f.calls.map(call=>call.kind),['owner-auth'],method);const authorized=fixture(),passed=await authorized.run(request('/api/checkout/pos-return',{method,owner:true}));assert.equal(passed.continued,true,method);assert.deepEqual(authorized.calls.map(call=>call.kind),['owner-auth','next'])}
});

test('owner onsite pages and launch API never become public through query parameters or the callback allowlist',async()=>{
 publicReady();
 for(const path of ['/storefront/onsite','/storefront/onsite/preview','/storefront/onsite/reader-test','/api/checkout/reader-probe','/api/checkout/onsite','/api/checkout/onsite/launch']){
  assert.equal(routes.publicSiteRoute(path),false,path);
  for(const method of ['GET','POST']){const f=fixture(),response=await f.run(request(path+'?owner=1&check=ready',{method}));assertBasic(response);assert.deepEqual(f.calls.map(call=>call.kind),['owner-auth']);const owner=fixture(),allowed=await owner.run(request(path,{method,owner:true}));assert.equal(allowed.continued,true);assert.equal(allowed.headers.get('X-Robots-Tag'),'noindex, nofollow')}
 }
});

test('get-started is public only on the configured host after the public site gates are ready',async()=>{
 assert.equal(routes.publicSiteRoute('/get-started'),true);
 let f=fixture();assert.equal((await f.run(request('/get-started'))).status,404);
 f=fixture();assertBasic(await f.run(request('/get-started',{host:ownerHost})));
 publicReady();f=fixture();const response=await f.run(request('/get-started'));assert.equal(response.continued,true);assert.equal(response.headers.get('X-Robots-Tag'),null);assert.deepEqual(f.calls.map(call=>call.kind),['next']);
 for(const host of ['other.example',checkoutHost+'.evil.invalid']){f=fixture();assert.equal((await f.run(request('/get-started',{host}))).status,404)}
 process.env.SAMSON_PUBLIC_CHECKOUT_READY='0';f=fixture();assert.equal((await f.run(request('/get-started'))).status,404);
});

test('quick contact reaches its own validation only on the ready public host without widening private owner routes',async()=>{
 const path='/api/checkout/callback';
 assert.equal(routes.publicSiteRoute(path),true);
 let f=fixture();assert.equal((await f.run(request(path))).status,404);
 f=fixture();assertBasic(await f.run(request(path,{host:ownerHost})));
 publicReady();
 for(const method of ['GET','POST']){f=fixture();assertPrivateCallback(await f.run(request(path,{method})));assert.deepEqual(f.calls.map(call=>call.kind),['next'])}
 for(const similar of [path+'/',path+'/private',path+'.json','/api/checkout/callback-admin']){assert.equal(routes.publicSiteRoute(similar),false);f=fixture();assertBasic(await f.run(request(similar)))}
 for(const privatePath of ['/api/checkout/onsite','/api/checkout/reader-probe']){f=fixture();assertBasic(await f.run(request(privatePath)))}
 f=fixture();assert.equal((await f.run(request(path,{host:'other.example'}))).status,404);
});

test('service pages and audience hubs are public only on the ready website host',async()=>{
 const pages=['/window-cleaning','/gutter-cleaning','/pressure-washing','/soft-washing','/residential','/commercial'];
 for(const path of pages){
  assert.equal(routes.publicSiteRoute(path),true);
  let f=fixture();assert.equal((await f.run(request(path))).status,404);
  f=fixture();assertBasic(await f.run(request(path,{host:ownerHost})));
 }
 publicReady();
 for(const path of pages){
  const f=fixture(),response=await f.run(request(path));assert.equal(response.continued,true);assert.equal(response.headers.get('X-Robots-Tag'),null);
  assert.equal((await fixture().run(request(path,{host:'other.example'}))).status,404);
  assert.equal(routes.publicSiteRoute(path+'/private'),false);
  assert.equal(routes.publicSiteRoute(path+'.json'),false);
 }
 process.env.SAMSON_PUBLIC_CHECKOUT_READY='0';
 for(const path of pages)assert.equal((await fixture().run(request(path))).status,404);
 publicReady();
 assertBasic(await fixture().run(request('/api/checkout/onsite')));
});

test('only the exact Apple association path is allowlisted and middleware does not manufacture a missing file',async()=>{
 assert.equal(routes.publicSiteRoute(association),true);
 let f=fixture();assert.equal((await f.run(request(association))).status,404);f=fixture();assertBasic(await f.run(request(association,{host:ownerHost})));
 publicReady();f=fixture();const response=await f.run(request(association));assert.equal(response.continued,true);assert.deepEqual(f.calls.map(call=>call.kind),['next']);assert.equal(await response.text(),'');assert.equal(response.headers.get('Content-Type'),null);assert.equal(response.headers.get('Location'),null);
 // Passing to Next preserves its ordinary file lookup and missing-file 404;
 // no file, rewrite, provider, or network dependency exists in this fixture.
 for(const path of [association+'/',association+'.txt','/.well-known/other','/.well-known/private.png','/.well-known/nested/file.css','/.well-known/apple-developer-merchantid-domain-association.json']){assert.equal(routes.publicSiteRoute(path),false,path);const current=fixture();assertBasic(await current.run(request(path+'?owner=1')))}
 f=fixture();assert.equal((await f.run(request(association,{host:'other.example'}))).status,404);
});

test('an invalid callback origin cannot gain an exemption from otherwise valid public flags',async()=>{
 publicReady();
 for(const origin of ['http://'+checkoutHost,'https://'+checkoutHost+'/not-root','https://owner:secret@'+checkoutHost,'https://'+checkoutHost+'?a=b','not-a-url']){process.env.SAMSON_CHECKOUT_ORIGIN=origin;const f=fixture(),response=await f.run(request());assert.equal(response.status,404,origin);assert(!response.continued);assert.deepEqual(f.calls,[])}
});
