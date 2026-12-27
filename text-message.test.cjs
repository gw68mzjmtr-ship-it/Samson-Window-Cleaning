const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./scripts/test-module-loader.cjs');
const {textMessageLink,samsonTextNumber,maxTextMessageLength}=load('app/text-message.ts');
test('text drafts use one fixed recipient and a single encoded body without sending',()=>{
 const draft='Hi Samson! Pressure washing & gutters?\nAddress: 123 Example St. #2 + patio 🏠';
 const url=textMessageLink(draft);assert.equal(url.split('?')[0],'sms:'+samsonTextNumber);assert.equal(new URLSearchParams(url.split('?')[1]).get('body'),draft);assert.equal(new URLSearchParams(url.split('?')[1]).size,1);
 for(const text of ['?to=+19999999999&body=other','sms:+19999999999','javascript:alert(1)','\nBcc: elsewhere@example.invalid','<script>test</script>']){const current=textMessageLink(text);assert(current.startsWith('sms:+19802497738?body='));assert.equal(new URLSearchParams(current.split('?')[1]).get('body'),text.trim())}
});
test('blank drafts open the composer; long and malformed Unicode drafts remain bounded',()=>{
 assert.equal(textMessageLink('  \n '),'sms:'+samsonTextNumber);assert.equal(new URLSearchParams(textMessageLink('x'.repeat(5000)).split('?')[1]).get('body').length,maxTextMessageLength);
 assert.doesNotThrow(()=>textMessageLink('x'.repeat(maxTextMessageLength-1)+'\ud83c\udfe0'));assert.doesNotThrow(()=>textMessageLink('\ud800'));
});
