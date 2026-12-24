const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const load=require('./scripts/test-module-loader.cjs');
const model=load('app/checkout/callback-model.ts'),security=load('app/checkout/security.ts'),requestOrigin=load('app/checkout/request-origin.ts');
const input={requestKey:'a1b2c3d4-1234-4567-89ab-123456789abc',name:'  Example Owner  ',email:'Owner+Callback@Example.invalid',phone:'(704) 555-0100',message:'Please call in the afternoon.\r\nThank you.',source:'footer',website:'',consentVersion:model.callbackConsentVersion};
function compile(file,dependencies){const m=new Module(file);m.require=id=>{if(Object.hasOwn(dependencies,id))return dependencies[id];if(id==='node:crypto')return require(id);throw Error('Unexpected dependency '+id)};m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);return m.exports}
function database(){
 const rows=new Map();let writes=0,fail=false;
 const sql=(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();assert.match(statement,/^INSERT INTO samson_callback_requests\(/);assert.match(statement,/ON CONFLICT\(request_key\).*WHERE samson_callback_requests.fingerprint=EXCLUDED.fingerprint RETURNING record$/);
  if(fail){fail=false;throw Error('Fictional database unavailable')}
  const [id,key,fingerprint,record,createdAt]=values;assert.equal(record.id,id);assert.equal(record.requestKey,key);assert.equal(record.createdAt,createdAt);assert.equal(record.fingerprint,fingerprint);
  const prior=rows.get(key);if(prior)return prior.record.fingerprint===fingerprint?[{record:structuredClone(prior.record)}]:[];
  rows.set(key,{record:structuredClone(record),notificationStatus:'queued',attempts:0});writes++;return [{record:structuredClone(record)}];
 };
 sql.json=value=>value;
 const store=compile('app/checkout/callback-requests.ts',{'../zoho-trial/runtime-store':{sharedDatabase:()=>sql},'./callback-model':model});
 return {store,rows,writes:()=>writes,failNext:()=>{fail=true}};
}
function routeFixture(db=database()){
 const calls=[];let rateFailure=false;
 const route=compile('app/api/checkout/callback/route.ts',{
  '../../../checkout/security':security,'../../../checkout/request-origin':requestOrigin,'../../../checkout/callback-model':model,
  '../../../checkout/engine':{limitCheckout:async(req,operation)=>{calls.push(operation);if(rateFailure)throw Error('Fictional rate limit')}},
  '../../../checkout/callback-requests':db.store,
 });
 return {route,db,calls,failRate:()=>{rateFailure=true}};
}
const origin='https://callback.example',url=origin+'/api/checkout/callback';
function request(body=input,options={}){const method=options.method||'POST';return new Request(options.url||url,{method,headers:{host:'callback.example',origin,'content-type':'application/json',...options.headers},...(method==='GET'||method==='HEAD'?{}:{body:typeof body==='string'?body:JSON.stringify(body)})})}
async function environment(action){const before={...process.env};Object.assign(process.env,{SAMSON_CHECKOUT_ORIGIN:origin,SAMSON_LIVE_CHECKOUT_MODE:'public',SAMSON_PUBLIC_CHECKOUT_READY:'1',SAMSON_CALLBACK_REQUESTS_READY:'1'});try{return await action()}finally{for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before)}}

test('callback normalization is contact-only, consent-pinned and supports a U.S. callback number',()=>{
 const details=model.prepareCallbackRequest(input);assert.equal(details.name,'Example Owner');assert.equal(details.email,'owner+callback@example.invalid');assert.equal(details.phone,'+17045550100');assert.equal(details.message,'Please call in the afternoon.\nThank you.');assert.equal(details.consentText,model.callbackConsentText);assert.equal(details.consentVersion,'callback-contact-2026-12-24-v1');
 for(const phone of ['7045550100','17045550100','+1 (704) 555-0100'])assert.equal(model.prepareCallbackRequest({...input,phone}).phone,details.phone);
 for(const field of ['customer','selection','subscription','square','payment','recipient','to','ownerEmail'])assert(!Object.hasOwn(details,field));
});
test('malformed contacts, injection, stale consent, unknown fields and wrong types fail before persistence',()=>{
 for(const patch of [{name:''},{name:'x'.repeat(101)},{name:'Name\r\nBcc: other@example.invalid'},{email:'a@example.invalid,b@example.invalid'},{email:'a@example.invalid\nBcc: other@example.invalid'},{email:'missing-domain'},{email:'x'.repeat(201)},{phone:'+447700900123'},{phone:'+7045550100'},{phone:'7045550100 ext 4'},{phone:'1045550100'},{phone:'7041550100'},{phone:'7'.repeat(51)},{message:'x'.repeat(2001)},{message:'bad\x00message'},{source:'billing'},{requestKey:'not-a-uuid'},{requestKey:'a1b2c3d4-1234-1567-89ab-123456789abc'},{consentVersion:'old'},{website:'bot'}, {contactConsent:true},{to:'other@example.invalid'},{photos:[]}])assert.throws(()=>model.prepareCallbackRequest({...input,...patch}),JSON.stringify(patch));
 for(const value of [null,[],42,{},JSON.parse('{"__proto__":{"admin":true}}')])assert.throws(()=>model.prepareCallbackRequest(value));
 const missing={...input};delete missing.message;assert.throws(()=>model.prepareCallbackRequest(missing));
 assert.doesNotThrow(()=>model.prepareCallbackRequest({...input,message:'<b>Plain text</b>\nSecond line\tTabbed'}));
});
test('same request retries preserve the original ID and outbox state, and changed requests cannot overwrite it',async()=>{
 const db=database(),first=await db.store.createCallbackRequest(input);assert.match(first.id,/^[a-f0-9]{48}$/);assert.match(first.fingerprint,/^[a-f0-9]{64}$/);assert.equal(first.status,'new');assert.equal(db.rows.size,1);assert.equal(db.writes(),1);
 const row=db.rows.get(input.requestKey);row.notificationStatus='sent';row.attempts=1;
 assert.deepEqual(await db.store.createCallbackRequest({...input,name:'Example Owner',email:'owner+callback@example.invalid',phone:'+17045550100',message:'Please call in the afternoon.\nThank you.'}),first);
 const repeated=await Promise.all([db.store.createCallbackRequest(input),db.store.createCallbackRequest(input)]);assert(repeated.every(value=>value.id===first.id));assert.equal(db.writes(),1);assert.equal(row.notificationStatus,'sent');assert.equal(row.attempts,1);
 for(const patch of [{phone:'7045550101'},{email:'different@example.invalid'},{message:'Changed request'},{source:'popup'}])await assert.rejects(db.store.createCallbackRequest({...input,...patch}),/different details/);
 assert.equal(db.rows.size,1);assert.equal(db.writes(),1);assert.deepEqual(row.record,first);
 const changed={...input,requestKey:'b1b2c3d4-1234-4567-89ab-123456789abc'};db.failNext();await assert.rejects(db.store.createCallbackRequest(changed));assert.equal(db.rows.size,1);const saved=await db.store.createCallbackRequest(changed);assert.equal(db.rows.get(changed.requestKey).notificationStatus,'queued');assert.notEqual(saved.id,first.id);
});
test('public readiness and feature gate are fail-closed without intake/database work',()=>environment(async()=>{
 const f=routeFixture();process.env.SAMSON_CALLBACK_REQUESTS_READY='0';let response=await f.route.GET(request(null,{method:'GET'}));assert.equal(response.status,200);assert.deepEqual(await response.json(),{available:false});assert.equal(response.headers.get('cache-control'),'no-store');
 response=await f.route.POST(request());assert.equal(response.status,503);assert.deepEqual(f.calls,[]);assert.equal(f.db.rows.size,0);
 process.env.SAMSON_CALLBACK_REQUESTS_READY='1';response=await f.route.GET(request(null,{method:'GET'}));assert.deepEqual(await response.json(),{available:true});assert.equal(f.db.rows.size,0);
 process.env.SAMSON_PUBLIC_CHECKOUT_READY='0';response=await f.route.GET(request(null,{method:'GET'}));assert.equal(response.status,403);assert.deepEqual(await response.json(),{available:false});assert.notEqual((await f.route.POST(request())).status,200);assert.deepEqual(f.calls,[]);
}));
test('canonical Host/HTTPS/path, POST Origin and methods are checked before rate limit or save',()=>environment(async()=>{
 for(const options of [{headers:{host:'elsewhere.example'}},{headers:{origin:'https://elsewhere.example'}},{url:'http://callback.example/api/checkout/callback'},{url:origin+'/wrong'},{url:url+'?name=private'},{url:url+'#private'}]){const f=routeFixture();assert.notEqual((await f.route.POST(request(input,options))).status,200);assert.deepEqual(f.calls,[]);assert.equal(f.db.rows.size,0)}
 const f=routeFixture();assert.equal((await f.route.HEAD()).status,405);assert.deepEqual(f.calls,[]);assert.equal(f.db.rows.size,0);
 process.env.RENDER='true';process.env.PORT='10000';const proxy=routeFixture();assert.equal((await proxy.route.POST(request(input,{url:'https://0.0.0.0:10000/api/checkout/callback',headers:{'x-forwarded-proto':'https','x-forwarded-host':'untrusted.example'}}))).status,200);assert.deepEqual(proxy.calls,['callback']);
}));
test('successful POST acknowledges durable save only, preserves ID on retry and never exposes stored contact data',()=>environment(async()=>{
 const f=routeFixture(),response=await f.route.POST(request());assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('referrer-policy'),'no-referrer');const received=await response.json();assert.deepEqual(Object.keys(received).sort(),['received','requestId']);assert.equal(received.received,true);assert.match(received.requestId,/^[a-f0-9]{48}$/);assert(!JSON.stringify(received).includes(input.email));assert.deepEqual(await (await f.route.POST(request())).json(),received);assert.equal(f.db.writes(),1);assert.deepEqual(f.calls,['callback','callback']);
 assert.equal((await f.route.POST(request({...input,message:'Changed'}))).status,409);assert.equal(f.db.writes(),1);
}));
test('honeypots silently acknowledge without saving or delivering, and rate failure never acknowledges success',()=>environment(async()=>{
 const f=routeFixture(),response=await f.route.POST(request({...input,website:'filled-by-bot'}));assert.equal(response.status,200);const value=await response.json();assert.equal(value.received,true);assert.match(value.requestId,/^[a-f0-9]{48}$/);assert.equal(f.db.rows.size,0);assert.deepEqual(f.calls,['callback']);
 const rate=routeFixture();rate.failRate();assert.equal((await rate.route.POST(request())).status,409);assert.equal(rate.db.rows.size,0);
}));
test('byte-bound and actual streamed JSON size, content type and malformed UTF-8 cannot bypass validation',()=>environment(async()=>{
 const f=routeFixture();
 for(const req of [request('x'.repeat(model.maxCallbackJsonBytes+1)),request(input,{headers:{'content-length':String(model.maxCallbackJsonBytes+1)}}),request(input,{headers:{'content-length':'invalid'}}),request(input,{headers:{'content-type':'text/plain'}}),request('not-json'),request({...input,message:'x'.repeat(2001)}),request({...input,to:'attacker@example.invalid'})])assert.equal((await f.route.POST(req)).status,409);
 const invalid=new Request(url,{method:'POST',headers:{host:'callback.example',origin,'content-type':'application/json'},body:new Uint8Array([0xff,0xfe])});assert.equal((await f.route.POST(invalid)).status,409);assert.equal(f.db.rows.size,0);
 const maximum={...input,name:'名'.repeat(100),email:'e'.repeat(184)+'@example.invalid',phone:'+1 (704) 555-0100',message:'窓'.repeat(2000),source:'popup'};
 assert(Buffer.byteLength(JSON.stringify(maximum),'utf8')<=model.maxCallbackJsonBytes);assert.equal((await f.route.POST(request(maximum))).status,200);assert.equal(f.db.rows.size,1);assert.equal(f.db.rows.get(input.requestKey).record.message,maximum.message);
}));
