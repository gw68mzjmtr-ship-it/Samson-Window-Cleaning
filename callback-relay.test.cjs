const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('scripts/estimate-mail-relay.gs','utf8'),id='d'.repeat(48);
const payload={id,kind:'callback-request',customer:{name:'Fictional Callback Customer',email:'callback@example.invalid',phone:'+17045550100'},message:'Please call about windows.\n<b>This remains plain text.</b>',source:'footer',consentVersion:'callback-contact-2026-12-24-v1',createdAt:'2026-12-24T15:00:00Z'};
function harness({quota=100,locked=false,sendFails=false,prior}={}){
 const properties=new Map(prior?[[`callback-${id}`,prior]]:[]),sends=[];let held=false,quotaReads=0,fetches=0;
 const context={JSON,Date,Number,Object,Array,Error,isFinite,
  LockService:{getScriptLock:()=>({tryLock(){if(locked)return false;held=true;return true},hasLock:()=>held,releaseLock(){held=false}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties.get(key)||null,setProperty:(key,value)=>properties.set(key,value)})},
  MailApp:{getRemainingDailyQuota(){quotaReads++;return quota},sendEmail(value){sends.push(JSON.parse(JSON.stringify(value)));if(sendFails)throw Error('Private mail provider detail')}},
  UrlFetchApp:{fetch(){fetches++;throw Error('Callback must not look up a destination')}},
  ContentService:{MimeType:{JSON:'application/json'},createTextOutput(text){return {text,setMimeType(){return this}}}},
  Utilities:{formatDate(date,zone){assert(Number.isFinite(date.getTime()));assert.equal(zone,'America/New_York');return 'Dec 24, 2026 10:00 AM'}}
 };
 vm.runInNewContext(source,context);
 const raw=contents=>JSON.parse(context.doPost({postData:{contents}}).text);
 return {run:patch=>raw(JSON.stringify({...payload,...patch})),raw,sends,properties,stats:()=>({held,quotaReads,fetches})};
}
test('callback relay uses only the fixed owner recipient, fixed subject and plain-text message',()=>{
 const h=harness();assert.deepEqual(h.run(),{id,status:'sent'});assert.equal(h.sends.length,1);const sent=h.sends[0];assert.equal(sent.to,'zach@samsonwindowcleaning.com');assert.equal(sent.replyTo,payload.customer.email);assert.equal(sent.subject,'New Samson callback request');assert.equal(sent.name,'Samson Website');assert.equal(sent.htmlBody,undefined);assert.equal(sent.cc,undefined);assert.equal(sent.bcc,undefined);
 for(const text of [payload.customer.name,payload.customer.email,payload.customer.phone,payload.message,'Footer','Call or email about this request only','No text-message or marketing signup','Eastern',id])assert(sent.body.includes(text));assert.equal(h.properties.get('callback-'+id),'sent');assert.deepEqual(h.stats(),{held:false,quotaReads:1,fetches:0});
 const popup=harness();assert.equal(popup.run({source:'popup',message:''}).status,'sent');assert(popup.sends[0].body.includes('Callback popup'));assert(popup.sends[0].body.includes('No additional message provided.'));
});
test('recipient/header injection, unknown fields and invalid callback data fail before claiming or sending',()=>{
 const patches=[...['to','recipient','cc','bcc','replyTo','from','subject','body','htmlBody','verificationUrl'].map(field=>({[field]:'attacker@example.invalid'})),{customer:{...payload.customer,email:'victim@example.invalid\r\nBcc: attacker@example.invalid'}},{customer:{...payload.customer,email:'a@example.invalid,b@example.invalid'}},{customer:{...payload.customer,name:'Someone\r\nBcc: attacker@example.invalid'}},{customer:{...payload.customer,name:'n'.repeat(101)}},{customer:{...payload.customer,phone:'7045550100'}},{customer:{...payload.customer,phone:'+447700900123'}},{customer:{...payload.customer,extra:'x'}},{message:'x'.repeat(2001)},{message:'bad\x00message'},{source:'billing'},{consentVersion:'old'},{createdAt:'invalid'},{id:'invalid'}];
 for(const patch of patches){const h=harness();assert.equal(h.run(patch).status,'retry',JSON.stringify(patch));assert.equal(h.sends.length,0);assert.equal(h.properties.size,0);assert.equal(h.stats().quotaReads,0)}
 for(const contents of ['not-json',JSON.stringify({...payload,message:'x'.repeat(10001)})]){const h=harness();assert.equal(h.raw(contents).status,'retry');assert.equal(h.sends.length,0)}
});
test('maximum validated callback fields fit the relay envelope without losing the optional message',()=>{
 const h=harness(),maximum={...payload,customer:{name:'N'.repeat(100),email:'e'.repeat(184)+'@example.invalid',phone:'+17045550100'},message:'"'.repeat(2000)};assert(JSON.stringify(maximum).length<=10000);assert.equal(h.run(maximum).status,'sent');assert(h.sends[0].body.includes(maximum.message));
});
test('quota/lock deferrals do not claim; success, uncertain sends and existing claims never send twice',()=>{
 for(const options of [{quota:0},{locked:true}]){const h=harness(options);assert.equal(h.run().status,'retry');assert.equal(h.properties.size,0);assert.equal(h.sends.length,0);assert.equal(h.stats().held,false)}
 const sent=harness();assert.equal(sent.run().status,'sent');assert.equal(sent.run().status,'sent');assert.equal(sent.sends.length,1);assert.equal(sent.stats().quotaReads,1);
 const uncertain=harness({sendFails:true});assert.equal(uncertain.run().status,'review_required');assert.equal(uncertain.run().status,'review_required');assert.equal(uncertain.sends.length,1);assert.equal(uncertain.properties.get('callback-'+id),'review_required');assert(!JSON.stringify(uncertain.run()).includes('Private mail'));assert.equal(uncertain.stats().held,false);
 for(const prior of ['sending','review_required']){const h=harness({prior});assert.equal(h.run().status,'review_required');assert.equal(h.sends.length,0);assert.equal(h.stats().quotaReads,0)}
});
