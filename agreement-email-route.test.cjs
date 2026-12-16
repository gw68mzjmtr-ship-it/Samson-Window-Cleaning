const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const originalKey=process.env.SAMSON_CHECKOUT_ACCESS_KEY;
process.env.SAMSON_CHECKOUT_ACCESS_KEY='fictional-mail-purpose-capability-key-'.repeat(3);
test.after(()=>{if(originalKey===undefined)delete process.env.SAMSON_CHECKOUT_ACCESS_KEY;else process.env.SAMSON_CHECKOUT_ACCESS_KEY=originalKey});
const origin='https://www.samsonwindowcleaning.com',id='a'.repeat(48),otherId='b'.repeat(48);
function compile(filename,dependencies){const target=new Module(filename);target.require=name=>{if(Object.hasOwn(dependencies,name))return dependencies[name];throw Error('Unexpected dependency '+name)};target._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename+'.js');return target.exports}
const capabilities=compile('app/checkout/enrollment-access.ts',{'node:crypto':require('node:crypto'),'./security':{checkoutOrigin:()=>origin}});
let record,reads,builds,guardRejected,readRejected,buildRejected;
const trustedMessage={id,recipient:'customer@example.invalid',subject:'Your Samson plan is ready',body:'Frozen approved agreement and the private customer enrollment link.'};
function reset(){record={id,status:'approved',customer:{email:trustedMessage.recipient},cardId:'ccof:private-provider-marker',ownerReviewUrl:'private-owner-marker'};reads=[];builds=[];guardRejected=readRejected=buildRejected=false}
reset();
const route=compile('app/api/checkout/agreement-email/route.ts',{
 '../../../checkout/security':{privateHeaders:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'},guardCheckout:async req=>{if(guardRejected||req.headers.get('host')!==new URL(origin).host)throw Error('Private guard detail')}},
 '../../../checkout/enrollment-access':capabilities,
 '../../../checkout/enrollment-store':{readEnrollment:async requestId=>{reads.push(requestId);if(readRejected)throw Error('private-read-marker');assert.equal(requestId,id);return structuredClone(record)}},
 '../../../checkout/agreement-emails':{agreementEmailMessage:value=>{builds.push(value);if(buildRejected)throw Error('private-message-marker');return trustedMessage}},
});
function request(token,requestId=id,extra={}){return new Request(origin+'/api/checkout/agreement-email?id='+encodeURIComponent(requestId)+(extra.query||''),{headers:{host:extra.host||new URL(origin).host,...(token?{'x-samson-agreement-mail-access':token}:{}),...extra.headers}})}
const tokenFromLink=link=>new URLSearchParams(new URL(link).hash.slice(1)).get('access');
const assertPrivate=response=>{assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('referrer-policy'),'no-referrer')};

test('the mail-purpose capability releases only the trusted server-built approved message',async()=>{
 reset();const response=await route.GET(request(capabilities.agreementEmailAccess(id)));assert.equal(response.status,200);assertPrivate(response);assert.deepEqual(await response.json(),trustedMessage);assert.deepEqual(reads,[id]);assert.equal(builds.length,1);assert.equal(builds[0].customer.email,trustedMessage.recipient);
 const serialized=JSON.stringify(trustedMessage);assert(!serialized.includes('ccof:'));assert(!serialized.includes('private-owner-marker'));assert(!serialized.includes(process.env.SAMSON_CHECKOUT_ACCESS_KEY));
});

test('owner-review and customer-enrollment capabilities cannot be reused for the email callback',async()=>{
 const tokens=[tokenFromLink(capabilities.reviewLink(id)),tokenFromLink(capabilities.enrollmentLink(id))];
 if(capabilities.residentialReviewLink)tokens.push(tokenFromLink(capabilities.residentialReviewLink(id)));
 for(const token of tokens){reset();const response=await route.GET(request(token));assert.equal(response.status,403);assertPrivate(response);assert.deepEqual(await response.json(),{error:'This agreement email could not be verified.'});assert.equal(reads.length,0);assert.equal(builds.length,0)}
});

test('missing, wrong-ID, expired, malformed and implausibly future mail capabilities fail before reading customer data',async()=>{
 const now=Date.now(),valid=capabilities.agreementEmailAccess(id),tokens=[null,'invalid',capabilities.agreementEmailAccess(otherId),capabilities.agreementEmailAccess(id,now-8*86400000),capabilities.agreementEmailAccess(id,now+2*86400000),valid.slice(0,-1)+(valid.endsWith('A')?'B':'A')];
 for(const token of tokens){reset();const response=await route.GET(request(token));assert.equal(response.status,403);assertPrivate(response);assert.equal(reads.length,0);assert.equal(builds.length,0)}
 for(const requestId of ['', 'not-an-id']){reset();assert.equal((await route.GET(request(valid,requestId))).status,403);assert.equal(reads.length,0)}
});

test('mail access must be in its dedicated header, never a customer header or query parameter',async()=>{
 const token=capabilities.agreementEmailAccess(id);
 for(const extra of [{headers:{'x-samson-enrollment-access':token}},{query:'&access='+encodeURIComponent(token)},{query:'&mailAccess='+encodeURIComponent(token)}]){reset();const response=await route.GET(request(null,id,extra));assert.equal(response.status,403);assert.equal(reads.length,0);assert.equal(builds.length,0)}
});

test('a valid mail capability cannot email a superseded agreement',async()=>{
 reset();record.status='superseded';const response=await route.GET(request(capabilities.agreementEmailAccess(id)));assert.equal(response.status,403);assertPrivate(response);assert.deepEqual(reads,[id]);assert.equal(builds.length,0);assert.deepEqual(await response.json(),{error:'This agreement email could not be verified.'});
});

test('host guards and trusted-record/message failures reveal only a generic refusal',async()=>{
 for(const scenario of ['guard','read','message','host']){reset();guardRejected=scenario==='guard';readRejected=scenario==='read';buildRejected=scenario==='message';const response=await route.GET(request(capabilities.agreementEmailAccess(id),id,scenario==='host'?{host:'untrusted.example'}:{}));assert.equal(response.status,403);assertPrivate(response);const body=await response.json();assert.deepEqual(body,{error:'This agreement email could not be verified.'});assert(!JSON.stringify(body).includes('private-'));if(['guard','host'].includes(scenario))assert.equal(reads.length,0)}
});

test('the private customer agreement callback accepts only canonical access values',async()=>{
 const valid=capabilities.agreementEmailAccess(id),encoded=valid.split('.')[1],alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
 const noncanonical=valid.slice(0,-1)+alphabet[alphabet.indexOf(encoded.at(-1))+1];
 reset();const response=await route.GET(request(noncanonical));assert.equal(response.status,403);
 assertPrivate(response);assert.deepEqual(reads,[]);assert.deepEqual(builds,[]);
});
