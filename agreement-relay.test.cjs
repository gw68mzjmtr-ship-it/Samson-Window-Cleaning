const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('scripts/estimate-mail-relay.gs','utf8'),id='a'.repeat(48),token='1797650000.'+'A'.repeat(43);
function harness({http=200,message,quota=100,sendFails=false}={}){
 const properties=new Map(),sends=[],reads=[];
 const approved=message||{id,recipient:'approved-customer@example.invalid',subject:'Your Samson storefront plan is approved',body:'The exact approved agreement and private payment link.'};
 const context={JSON,Date,Number,Object,Array,Error,isFinite,
  LockService:{getScriptLock(){let held=false;return {tryLock(){held=true;return true},hasLock(){return held},releaseLock(){held=false}}}},
  PropertiesService:{getScriptProperties(){return {getProperty:key=>properties.get(key)||null,setProperty:(key,value)=>properties.set(key,value)}}},
  MailApp:{getRemainingDailyQuota:()=>quota,sendEmail(value){sends.push(value);if(sendFails)throw Error('Uncertain provider response')}},
  UrlFetchApp:{fetch(url,options){reads.push({url,options});return {getResponseCode:()=>http,getContentText:()=>JSON.stringify(approved)}}},
  ContentService:{MimeType:{JSON:'application/json'},createTextOutput(text){return {text,setMimeType(){return this}}}},
  Utilities:{formatDate:()=>''}
 };
 vm.runInNewContext(source,context);
 return {sends,reads,properties,run:(extra={})=>JSON.parse(context.doPost({postData:{contents:JSON.stringify({id,kind:'approved-plan',mailAccess:token,...extra})}}).text)};
}
test('approved customer email uses only the authenticated saved destination and content',()=>{
 const h=harness(),result=h.run({to:'attacker@example.invalid',recipient:'attacker@example.invalid',subject:'forged',body:'forged',verificationUrl:'https://attacker.example/'});
 assert.equal(result.status,'sent');assert.equal(h.sends.length,1);assert.equal(h.sends[0].to,'approved-customer@example.invalid');assert.equal(h.sends[0].replyTo,'zach@samsonwindowcleaning.com');assert.equal(h.reads[0].url,'https://www.samsonwindowcleaning.com/api/checkout/agreement-email?id='+id);assert.equal(h.reads[0].options.followRedirects,false);assert.equal(h.reads[0].options.headers['X-Samson-Agreement-Mail-Access'],token);
 assert.equal(h.run().status,'sent');assert.equal(h.sends.length,1);assert.equal(h.reads.length,1);
});
test('invalid capabilities, unverified approvals and malformed trusted responses cannot send',()=>{
 const invalid=harness();assert.equal(invalid.run({mailAccess:'bad'}).status,'retry');assert.equal(invalid.sends.length,0);assert.equal(invalid.reads.length,0);
 for(const options of [{http:403},{message:{id:'b'.repeat(48),recipient:'a@example.invalid',subject:'Your Samson plan',body:'approved'}},{message:{id,recipient:'a@example.invalid\r\nBcc: b@example.invalid',subject:'Your Samson plan',body:'approved'}},{message:{id,recipient:'a@example.invalid',subject:'Your Samson plan\nBcc: forged',body:'approved'}},{message:{id,recipient:'a@example.invalid',subject:'Your Samson plan',body:'x'.repeat(14001)}}]){const h=harness(options);assert.equal(h.run().status,'retry');assert.equal(h.sends.length,0)}
});
test('quota failures retry before sending, while an uncertain send never sends twice',()=>{
 const empty=harness({quota:0});assert.equal(empty.run().status,'retry');assert.equal(empty.sends.length,0);assert.equal(empty.reads.length,0);
 const uncertain=harness({sendFails:true});assert.equal(uncertain.run().status,'review_required');assert.equal(uncertain.run().status,'review_required');assert.equal(uncertain.sends.length,1);
});
