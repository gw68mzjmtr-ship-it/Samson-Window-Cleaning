const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('scripts/estimate-mail-relay.gs','utf8'),id='a'.repeat(48),token='1797650000.'+'A'.repeat(43);
const reviewUrl=reference=>'https://www.samsonwindowcleaning.com/commercial-assessment/review#id='+reference+'&access='+token;
const customer={name:'Fictional Property Manager',email:'manager+assessment@example.invalid',phone:'704-555-0100'};
const assessment={organization:'Fictional HOA',address:'TEST PROPERTY — NOT A SERVICE ADDRESS',type:'HOA community',buildings:'Four buildings, two stories',scope:'Exterior windows',frequency:'Quarterly',timing:'Contact owner directly',role:'Property manager',media:'https://example.invalid/property-photos',details:'Clearly fictional relay verification.'};
const payload={id,kind:'commercial-assessment',customer,assessment,createdAt:'2026-12-12T05:00:00Z',ownerReviewUrl:reviewUrl(id)};
function harness({quota=100,sendFails=false,lockAvailable=true,prior}={}){
 const properties=new Map(prior?[[`request-${id}`,prior]]:[]),sends=[],formats=[];let currentQuota=quota,available=lockAvailable,held=false,quotaReads=0,fetches=0,releases=0;
 const context={JSON,Date,Number,Object,Array,Error,isFinite,
  LockService:{getScriptLock:()=>({tryLock(timeout){assert.equal(timeout,5000);if(!available)return false;held=true;return true},hasLock:()=>held,releaseLock(){held=false;releases++}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties.get(key)||null,setProperty:(key,value)=>properties.set(key,value)})},
  MailApp:{getRemainingDailyQuota(){quotaReads++;return currentQuota},sendEmail(value){sends.push(JSON.parse(JSON.stringify(value)));if(sendFails)throw Error('private-provider-marker')}},
  UrlFetchApp:{fetch(){fetches++;throw Error('Commercial notifications must not fetch an external recipient')}},
  ContentService:{MimeType:{JSON:'application/json'},createTextOutput(text){return {text,setMimeType(){return this}}}},
  Utilities:{formatDate(date,zone,format){formats.push({valid:Number.isFinite(date.getTime()),zone,format});return 'Dec 12, 2026 12:00 AM'}}
 };
 vm.runInNewContext(source,context);
 const run=extra=>JSON.parse(context.doPost({postData:{contents:JSON.stringify({...payload,...extra})}}).text);
 return {run,raw:contents=>JSON.parse(context.doPost({postData:{contents}}).text),sends,properties,formats,setQuota:value=>currentQuota=value,setLock:value=>available=value,stats:()=>({quotaReads,fetches,releases,held})};
}

test('commercial assessments notify only the fixed owner with the complete assessment and matching private review link',()=>{
 const h=harness(),result=h.run({to:'attacker@example.invalid',recipient:'attacker@example.invalid',cc:'attacker@example.invalid',bcc:'attacker@example.invalid',subject:'forged',body:'forged',verificationUrl:'https://attacker.example/'});
 assert.deepEqual(result,{id,status:'sent'});assert.equal(h.sends.length,1);const sent=h.sends[0];assert.equal(sent.to,'zach@samsonwindowcleaning.com');assert.equal(sent.replyTo,customer.email);assert.equal(sent.name,'Samson Website');assert.equal(sent.subject,'New commercial / HOA assessment — '+customer.name);assert.equal(sent.cc,undefined);assert.equal(sent.bcc,undefined);assert.equal(sent.htmlBody,undefined);
 for(const value of [customer.name,customer.email,customer.phone,...Object.values(assessment),reviewUrl(id),'within 24 hours','Dec 12, 2026 12:00 AM Eastern',id])assert(sent.body.includes(value));
 assert.deepEqual(h.formats,[{valid:true,zone:'America/New_York',format:'MMM d, yyyy h:mm a'}]);assert.equal(h.stats().fetches,0);assert.equal(h.stats().held,false);assert.equal(h.properties.get('request-'+id),'sent');
});

test('required contacts and assessment fields, lengths and dates fail before sending or claiming an ID',()=>{
 for(const field of ['name','email','phone'])for(const value of [undefined,123,'   ','x'.repeat(201)]){const h=harness(),result=h.run({customer:{...customer,[field]:value}});assert.equal(result.status,'retry');assert.equal(h.sends.length,0);assert.equal(h.properties.size,0);assert.equal(h.stats().quotaReads,0)}
 const limits={organization:160,address:500,type:100,buildings:300,scope:200,frequency:100,timing:300,role:300,media:1000,details:2000};
 for(const [field,max] of Object.entries(limits))for(const value of [undefined,{},'x'.repeat(max+1)]){const h=harness(),result=h.run({assessment:{...assessment,[field]:value}});assert.equal(result.status,'retry',field);assert.equal(h.sends.length,0);assert.equal(h.properties.size,0)}
 for(const field of ['organization','address','type','scope']){const h=harness();assert.equal(h.run({assessment:{...assessment,[field]:' '}}).status,'retry');assert.equal(h.sends.length,0)}
 for(const createdAt of [undefined,Date.now(),'not-a-date']){const h=harness();assert.equal(h.run({createdAt}).status,'retry');assert.equal(h.sends.length,0);assert.equal(h.stats().quotaReads,0)}
 for(const email of ['missing-domain','one@example.invalid two@example.invalid','one@example.invalid,other@example.invalid','one@example.invalid\r\nBcc: other@example.invalid']){const h=harness();assert.equal(h.run({customer:{...customer,email}}).status,'retry');assert.equal(h.sends.length,0)}
});

test('optional assessment fields may be blank and documented length boundaries remain sendable',()=>{
 const h=harness(),blank={...assessment,buildings:'',frequency:'',timing:'',role:'',media:'',details:''};assert.equal(h.run({assessment:blank}).status,'sent');assert(h.sends[0].body.includes('No additional details provided.'));assert(h.sends[0].body.includes('Not sure yet'));assert(h.sends[0].body.includes('None provided'));
 const limits={organization:160,address:500,type:100,buildings:300,scope:200,frequency:100,timing:300,role:300,media:1000,details:2000},maximum=Object.fromEntries(Object.entries(limits).map(([field,max])=>[field,'x'.repeat(max)])),bounded=harness();assert.equal(bounded.run({assessment:maximum,customer:{name:'n'.repeat(200),email:'e'.repeat(200-'@example.invalid'.length)+'@example.invalid',phone:'1'.repeat(200)}}).status,'sent');assert.equal(bounded.sends.length,1);
});
test('additional commercial cleaning service labels reach the fixed owner without changing property routing',()=>{
 for(const scope of ['Gutter cleaning','Pressure washing','Soft washing']){const h=harness();assert.equal(h.run({assessment:{...assessment,scope,frequency:'One-time'}}).status,'sent');assert.equal(h.sends[0].to,'zach@samsonwindowcleaning.com');assert(h.sends[0].body.includes('Requested cleaning: '+scope));assert(h.sends[0].body.includes(assessment.address));assert(h.sends[0].body.includes(reviewUrl(id)))}
});

test('private review links require the exact host, route, token shape and the current assessment ID',()=>{
 const invalid=[reviewUrl('b'.repeat(48)),reviewUrl(id).replace('https:','http:'),reviewUrl(id).replace('www.samsonwindowcleaning.com','attacker.example'),reviewUrl(id).replace('/commercial-assessment/review','/storefront/review'),reviewUrl(id).replace('https://','https://attacker@'),reviewUrl(id)+'&extra=1',reviewUrl(id).replace('#id=','?id='),reviewUrl(id).replace('&access='+token,'&access=bad'),reviewUrl(id).replace('/review#','/review/?extra=1#')];
 for(const ownerReviewUrl of invalid){const h=harness(),result=h.run({ownerReviewUrl});assert.equal(result.status,'retry');assert.equal(h.sends.length,0);assert.equal(h.properties.size,0);assert.equal(h.stats().quotaReads,0)}
});

test('subjects remove CR/LF and arbitrary caller fields never become outgoing headers',()=>{
 const h=harness();assert.equal(h.run({customer:{...customer,name:'Example\r\nBcc: victim@example.invalid'},from:'forged@example.invalid',replyTo:'forged@example.invalid'}).status,'sent');const sent=h.sends[0];assert(!/[\r\n]/.test(sent.subject));assert.equal(sent.to,'zach@samsonwindowcleaning.com');assert.equal(sent.replyTo,customer.email);assert.equal(sent.from,undefined);assert.equal(sent.bcc,undefined);
});

test('quota and unavailable locks return retry without a claim, and a later successful retry sends once',()=>{
 const empty=harness({quota:0});assert.deepEqual(empty.run(),{id,status:'retry'});assert.equal(empty.sends.length,0);assert.equal(empty.properties.size,0);assert.equal(empty.stats().held,false);empty.setQuota(10);assert.equal(empty.run().status,'sent');assert.equal(empty.sends.length,1);
 const locked=harness({lockAvailable:false});assert.equal(locked.run().status,'retry');assert.equal(locked.stats().quotaReads,0);assert.equal(locked.properties.size,0);locked.setLock(true);assert.equal(locked.run().status,'sent');assert.equal(locked.sends.length,1);
});

test('successful and uncertain sends preserve ID-based deduplication without repeating MailApp',()=>{
 const h=harness();assert.equal(h.run().status,'sent');assert.equal(h.run().status,'sent');assert.equal(h.sends.length,1);assert.equal(h.stats().quotaReads,1);
 const uncertain=harness({sendFails:true});assert.deepEqual(uncertain.run(),{id,status:'review_required'});assert.equal(uncertain.properties.get('request-'+id),'review_required');assert.equal(uncertain.run().status,'review_required');assert.equal(uncertain.sends.length,1);assert.equal(uncertain.stats().held,false);assert(!JSON.stringify(uncertain.run()).includes('private-provider-marker'));
 const previouslyClaimed=harness({prior:'sending'});assert.equal(previouslyClaimed.run().status,'review_required');assert.equal(previouslyClaimed.sends.length,0);assert.equal(previouslyClaimed.stats().quotaReads,0);
});

test('malformed or oversized envelopes cannot send a commercial notification',()=>{
 for(const contents of ['not-json',JSON.stringify({...payload,id:'invalid'}),JSON.stringify({...payload,extra:'x'.repeat(10000)})]){const h=harness(),result=h.raw(contents);assert.equal(result.status,'retry');assert.equal(h.sends.length,0);assert.equal(h.stats().fetches,0);assert.equal(h.properties.size,0)}
});
