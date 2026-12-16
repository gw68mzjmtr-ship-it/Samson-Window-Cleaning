const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const load=require('./scripts/test-module-loader.cjs');
const {checkoutJson}=load('app/checkout/security.ts');
const {checkoutRequestUrl}=load('app/checkout/request-origin.ts');
const origin='https://owner.example',endpoint=origin+'/api/checkout/reader-probe',id='a'.repeat(48),privateMarker='private-provider-detail-must-not-return';
const auth='Basic mock-owner-authorization';
function compile(file,dependencies){const target=new Module(file);target.require=name=>{if(Object.hasOwn(dependencies,name))return dependencies[name];throw Error('Unexpected mock-only dependency '+name)};target._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,file);return target.exports}
const launch=(patch={})=>'square-commerce-v1://payment/create?data='+encodeURIComponent(JSON.stringify({amount_money:{amount:100,currency_code:'USD'},callback_url:origin+'/api/checkout/pos-return',state:'fictional-one-use-state-not-a-credential',...patch}));
const attempt=()=>({id,reference:'READERTEST-fictional-attempt',status:'issued',amountCents:100,currency:'USD',createdAt:'2026-12-16T20:00:00.000Z'});
function fixture(options={}){
 const calls=[];let enabled=options.enabled===true;
 const guard=async(req,post=false,owner=false)=>{calls.push(['guard',post,owner]);if(req.headers.get('authorization')!==auth||req.headers.get('host')!==new URL(origin).host||(post&&req.headers.get('origin')!==origin))throw Error(privateMarker)};
 const route=compile('app/api/checkout/reader-probe/route.ts',{
  '../../../checkout/security':{guardCheckout:guard,checkoutOrigin:()=>origin,checkoutJson:async req=>{calls.push(['json']);return checkoutJson(req)},privateHeaders:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}},
  '../../../checkout/engine':{limitCheckout:async(req,operation)=>{calls.push(['limit',operation]);if(options.rateError)throw Error(privateMarker)}},
  '../../../checkout/reader-probe-provider':{readerProbeEnabled:()=>{calls.push(['gate']);return enabled}},
  '../../../checkout/request-origin':{checkoutRequestUrl},
  '../../../checkout/reader-probe-service':{
   getReaderProbeStatus:async()=>{calls.push(['status']);if(options.statusError)throw Error(privateMarker);return options.status||{enabled,ready:enabled,message:'Reader test is prepared.'}},
   issueReaderProbe:async input=>{calls.push(['issue',input]);if(options.issueError)throw Error(privateMarker);return options.issue||{id,launchUrl:launch(),accessToken:privateMarker}},
   recoverReaderProbe:async input=>{calls.push(['recover',input]);if(options.recoverError)throw Error(privateMarker);return options.recovered||{enabled:false,ready:false,attempt:{...attempt(),status:'verified',orderId:input.orderId,paymentId:'payment-fictional',entryMethod:'EMV',paidAt:'2026-12-16T20:00:30.000Z'}}},
  },
 });
 return {route,calls,setEnabled:value=>enabled=value};
}
function request({method='GET',url=endpoint,body,headers={},raw}={}){return new Request(url,{method,headers:{host:new URL(origin).host,authorization:auth,...(method==='POST'?{origin,'content-type':'application/json'}:{}),...headers},...((body!==undefined||raw!==undefined)?{body:raw===undefined?JSON.stringify(body):raw}:{})})}
const issue=()=>({action:'issue',confirmed:true});
const recovery=()=>({action:'recover',id,orderId:'order-fictional'});
const operations=f=>f.calls.filter(call=>['status','issue','recover','limit'].includes(call[0]));
async function asRender(action){const before={RENDER:process.env.RENDER,PORT:process.env.PORT};process.env.RENDER='true';process.env.PORT='10000';try{return await action()}finally{for(const [key,value]of Object.entries(before))if(value===undefined)delete process.env[key];else process.env[key]=value}}

test('owner-only GET is available while issuance is off and returns only safe fixed-amount status fields',async()=>{
 const f=fixture({status:{enabled:false,ready:false,ownerLabel:'Samson test owner',message:'Prepared.',accessToken:privateMarker,launchUrl:launch(),customer:{email:privateMarker},attempt:{...attempt(),cardId:privateMarker,state:privateMarker,proof:{privateMarker}}}}),response=await f.route.GET(request()),value=await response.json();
 assert.equal(response.status,200);assert.deepEqual(f.calls,[['guard',false,true],['status']]);assert.equal(value.enabled,false);assert.equal(value.ready,false);assert.equal(value.attempt.amountCents,100);assert.equal(value.attempt.currency,'USD');assert.equal(value.attempt.id,id);assert(!JSON.stringify(value).includes(privateMarker));assert(!('launchUrl'in value));assert(!('proof'in value.attempt));assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('referrer-policy'),'no-referrer');assert.equal(response.headers.get('x-robots-tag'),'noindex, nofollow');
});

test('authentication and canonical host/method/query checks precede status and every mutation boundary',async()=>{
 for(const options of [{headers:{authorization:''}},{headers:{host:'wrong.example'}},{url:'http://owner.example/api/checkout/reader-probe'},{url:'https://wrong.example/api/checkout/reader-probe'},{url:origin+'/other'},{url:endpoint+'?action=issue'},{url:endpoint+'?owner=1'},{url:endpoint+'#fragment'},{method:'HEAD'}]){const f=fixture({enabled:true}),response=await f.route.GET(request(options));assert.equal(response.status,403);assert.deepEqual(operations(f),[])}
 for(const options of [{headers:{authorization:''}},{headers:{origin:'https://wrong.example'}},{headers:{host:'wrong.example'}},{url:'http://owner.example/api/checkout/reader-probe'},{url:endpoint+'?action=issue'},{url:endpoint+'?owner=1'}]){const f=fixture({enabled:true}),response=await f.route.POST(request({method:'POST',body:issue(),...options}));assert.equal(response.status,403);assert.deepEqual(operations(f),[]);assert(!f.calls.some(call=>call[0]==='json'))}
});

test('actual checkout URL helper accepts Render bind GET and POST only behind canonical public Host and HTTPS proxy metadata',async()=>asRender(async()=>{
 const url='https://0.0.0.0:10000/api/checkout/reader-probe',proxy={'x-forwarded-proto':'https','x-forwarded-host':'ignored-untrusted.example'};
 const status=fixture(),read=await status.route.GET(request({url,headers:proxy}));assert.equal(read.status,200);assert.deepEqual(status.calls,[['guard',false,true],['status']]);
 const issued=fixture({enabled:true}),payment=await issued.route.POST(request({method:'POST',url,headers:proxy,body:issue()}));assert.equal(payment.status,200);assert.deepEqual(operations(issued),[['limit','payment'],['issue',{confirmed:true}]]);assert.deepEqual(issued.calls[0],['guard',true,true]);const wire=JSON.parse(new URL((await payment.json()).launchUrl).searchParams.get('data'));assert.equal(wire.amount_money.amount,100);assert.equal(wire.callback_url,origin+'/api/checkout/pos-return','Returned callbacks retain the public canonical origin');
 const recovered=fixture(),checked=await recovered.route.POST(request({method:'POST',url,headers:proxy,body:recovery()}));assert.equal(checked.status,200);assert.deepEqual(operations(recovered),[['limit','payment'],['recover',{id,orderId:'order-fictional'}]]);
}));

test('Render proxy handling cannot bypass owner authentication, canonical Host, POST Origin or URL constraints',async()=>asRender(async()=>{
 const bind='https://0.0.0.0:10000/api/checkout/reader-probe';
 const invalid=[{headers:{authorization:''}},{headers:{host:'wrong.example','x-forwarded-host':'owner.example'}},{headers:{'x-forwarded-proto':'http'}},{headers:{'x-forwarded-proto':'https,http'}},{headers:{'x-forwarded-proto':'HTTPS'}},{headers:{'x-forwarded-proto':''}},{url:'http://0.0.0.0:10000/api/checkout/reader-probe'},{url:'https://0.0.0.0:10001/api/checkout/reader-probe'},{url:'https://localhost:10000/api/checkout/reader-probe'},{url:'https://attacker.example:10000/api/checkout/reader-probe'},{url:bind+'?action=issue'},{url:bind+'?owner=1'},{url:bind+'#state'},{url:'https://0.0.0.0:10000/other'}];
 for(const bad of invalid){const f=fixture({enabled:true}),req=request({url:bad.url||bind,headers:{'x-forwarded-proto':'https',...bad.headers}}),response=await f.route.GET(req);assert.equal(response.status,403);assert.deepEqual(operations(f),[])}
 for(const headers of [{authorization:''},{host:'wrong.example','x-forwarded-host':'owner.example'},{origin:'https://wrong.example'},{origin:'http://owner.example'},{origin:''}]){const f=fixture({enabled:true}),response=await f.route.POST(request({method:'POST',url:bind,headers:{'x-forwarded-proto':'https',...headers},body:issue()}));assert.equal(response.status,403);assert.deepEqual(operations(f),[]);assert(!f.calls.some(call=>call[0]==='json'),'Owner/Origin checks run before parsing or issuance')}
}));

test('the bind URL exception is closed outside Render or without the exact configured port',async()=>asRender(async()=>{
 const url='https://0.0.0.0:10000/api/checkout/reader-probe';
 for(const [render,port]of [['false','10000'],['','10000'],['true',''],['true','10001'],['true','0'],['true','65536'],['true','10000invalid']]){process.env.RENDER=render;process.env.PORT=port;const f=fixture({enabled:true}),response=await f.route.GET(request({url,headers:{'x-forwarded-proto':'https','x-forwarded-host':'owner.example'}}));assert.equal(response.status,403);assert.deepEqual(operations(f),[])}
}));

test('explicit HEAD returns 405 without authentication reads, service calls or state consumption',async()=>{
 const f=fixture({enabled:true}),response=await f.route.HEAD();assert.equal(response.status,405);assert.equal(response.headers.get('allow'),'GET, POST');assert.equal(response.headers.get('cache-control'),'no-store');assert.deepEqual(f.calls,[]);
});

test('disabled issue is rejected before rate storage or provider/service work even with owner confirmation',async()=>{
 const f=fixture(),response=await f.route.POST(request({method:'POST',body:issue()}));assert.equal(response.status,409);assert.deepEqual(operations(f),[]);assert(f.calls.some(call=>call[0]==='gate'));assert(!JSON.stringify(await response.json()).includes(privateMarker));
});

test('only an explicit exact single-test body can invoke issuance and the response excludes all unrelated fields',async()=>{
 const f=fixture({enabled:true}),response=await f.route.POST(request({method:'POST',body:issue()})),value=await response.json();assert.equal(response.status,200);assert.deepEqual(operations(f),[['limit','payment'],['issue',{confirmed:true}]]);assert.deepEqual(Object.keys(value).sort(),['id','launchUrl']);assert.equal(value.id,id);assert.equal(JSON.parse(new URL(value.launchUrl).searchParams.get('data')).amount_money.amount,100);assert(!JSON.stringify(value).includes(privateMarker));assert.deepEqual(f.calls[0],['guard',true,true]);
 for(const body of [{action:'issue'},{action:'issue',confirmed:false},{action:'issue',confirmed:'true'},{...issue(),amountCents:200},{...issue(),currency:'USD'},{...issue(),owner:1},{...issue(),sourceId:'card-token'},{action:'status'},{action:'launch'},{action:'recover'},null,[]]){const denied=fixture({enabled:true}),result=await denied.route.POST(request({method:'POST',body}));assert.equal(result.status,409);assert.deepEqual(operations(denied),[])}
});

test('JSON content and 16 KiB bounds are enforced before any test or payment operation',async()=>{
 for(const options of [{headers:{'content-type':'text/plain'},body:issue()},{raw:'not-json'},{headers:{'content-length':'16385'},body:issue()},{headers:{'content-length':'not-a-length'},body:issue()},{raw:JSON.stringify({action:'issue',confirmed:true,extra:'x'.repeat(17000)})}]){const f=fixture({enabled:true}),response=await f.route.POST(request({method:'POST',...options}));assert.equal(response.status,409);assert.deepEqual(operations(f),[])}
});

test('a failed rate check cannot issue a test and raw internal errors never enter the response',async()=>{
 const limited=fixture({enabled:true,rateError:true}),response=await limited.route.POST(request({method:'POST',body:issue()}));assert.equal(response.status,409);assert.deepEqual(operations(limited),[['limit','payment']]);assert(!JSON.stringify(await response.json()).includes(privateMarker));
 for(const options of [{statusError:true},{status:{enabled:true,ready:true,attempt:{...attempt(),amountCents:200}}},{status:{enabled:true,ready:true,attempt:{...attempt(),currency:'CAD'}}}]){const f=fixture(options),result=await f.route.GET(request());assert.equal(result.status,409);assert(!JSON.stringify(await result.json()).includes(privateMarker))}
 const failed=fixture({enabled:true,issueError:true}),result=await failed.route.POST(request({method:'POST',body:issue()}));assert.equal(result.status,409);assert(!JSON.stringify(await result.json()).includes(privateMarker));
});

test('the sole issuance URL is restricted to exact Square scheme/path callback and fixed $1 USD',async()=>{
 const bad=['https://attacker.example/payment', 'javascript:alert(1)',launch({amount_money:{amount:101,currency_code:'USD'}}),launch({amount_money:{amount:100,currency_code:'CAD'}}),launch({callback_url:'https://attacker.example/return'}),launch()+'&data=second',launch()+'&next=other',launch()+'#fragment',launch().replace('payment/create','other/create')];
 for(const launchUrl of bad){const f=fixture({enabled:true,issue:{id,launchUrl}}),response=await f.route.POST(request({method:'POST',body:issue()}));assert.equal(response.status,409,launchUrl);assert(!JSON.stringify(await response.json()).includes(launchUrl))}
});

test('owner recovery remains read-only and available with issuance disabled, using only existing test and order IDs',async()=>{
 const f=fixture({enabled:false}),response=await f.route.POST(request({method:'POST',body:recovery()})),value=await response.json();assert.equal(response.status,200);assert.deepEqual(operations(f),[['limit','payment'],['recover',{id,orderId:'order-fictional'}]]);assert(!f.calls.some(call=>call[0]==='gate'));assert.equal(value.enabled,false);assert.equal(value.ready,false);assert.equal(value.attempt.status,'verified');assert.equal(value.attempt.amountCents,100);assert.equal(value.attempt.paymentId,'payment-fictional');assert(!('launchUrl'in value));
 for(const patch of [{id:'not-a-saved-test'},{orderId:'../payment'},{confirmed:true},{amountCents:100},{launchUrl:launch()}]){const denied=fixture(),result=await denied.route.POST(request({method:'POST',body:{...recovery(),...patch}}));assert.equal(result.status,409);assert.deepEqual(operations(denied),[])}
});

test('protected diagnostic page authenticates the owner without inspecting status or rendering a live provider',async()=>{
 const calls=[];const page=compile('app/storefront/onsite/reader-test/page.tsx',{'next/headers':{headers:async()=>new Headers({host:'owner.example',authorization:auth})},'next/navigation':{notFound:()=>{throw Error('not found')}},'../../../checkout/security':{checkoutOrigin:()=>origin,guardCheckout:async(req,post,owner)=>{calls.push({url:req.url,post,owner,host:req.headers.get('host')});assert.equal(req.headers.get('authorization'),auth)}},'./ReaderProbeClient':{default:function ReaderProbeClient(){}},'../onsite.css':{},'./reader-probe.css':{},'react/jsx-runtime':require('react/jsx-runtime')});
 await page.default();assert.deepEqual(calls,[{url:origin+'/storefront/onsite/reader-test',post:false,owner:true,host:'owner.example'}]);assert.equal(page.dynamic,'force-dynamic');assert.equal(page.metadata.robots.index,false);assert.equal(page.metadata.robots.follow,false);
});
