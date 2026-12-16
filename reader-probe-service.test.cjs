const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript'),crypto=require('node:crypto');
const {store,pure,config,stamp,proof,database,generic,fakeKey}=require('./reader-probe-store.test.cjs');
const unexpected=()=>{throw Error('Unexpected real provider or database boundary')};
const target=new Module('reader-probe-service');target.require=name=>{
 if(name==='node:crypto')return crypto;if(name==='./enrollment-pos')return pure;if(name==='./reader-probe-store')return store;
 if(name==='./reader-probe-provider')return {liveReaderProbe:unexpected,readerProbeEnabled:unexpected,resolveReaderProbeOwner:unexpected,assertReaderProbeAccount:value=>{if(value.sandbox||value.applicationId!==config.applicationId||value.merchantId!==config.merchantId||value.locationId!==config.locationId||value.callbackUrl!==config.callbackUrl)throw Error('Wrong fictional intended account')}};
 if(name==='../zoho-trial/runtime-store')return {sharedDatabase:unexpected};throw Error('Unexpected probe service dependency '+name);
};target._compile(ts.transpileModule(fs.readFileSync('app/checkout/reader-probe-service.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,'reader-probe-service.js');
const service=target.exports;
function fixture(){
 const db=database(),calls=[];let time=stamp,active=true,ownerMissing=false,badOrder=false;
 const pos={config,confirmCapabilities:async()=>calls.push('capabilities'),verifyOrder:async(attempt,order)=>{calls.push(['verify',order]);if(badOrder||order==='wrong-order')throw Error(config.accessToken);return proof({attempt},order==='second-order'?'second-payment':'payment-one',order)}};
 const runtime={pos,database:db.sql,now:()=>time,enabled:()=>active,resolveOwner:async()=>{calls.push('owner');if(ownerMissing)throw Error(config.accessToken);await pos.confirmCapabilities();return {customerId:'OWNER-FICTIONAL',displayName:'Fictional owner'}}};
 return {db,calls,pos,runtime,time:value=>time=value,enabled:value=>active=value,missing:value=>ownerMissing=value,bad:value=>badOrder=value};
}
const callback=(state,order='order-one',extra={})=>({state,status:'ok',transaction_id:order,...extra});
async function issued(f){const response=await service.issueReaderProbe({confirmed:true},f.runtime),state=JSON.parse(new URL(response.launchUrl).searchParams.get('data')).state;return {response,state,id:response.id}}

test('disabled or unconfirmed issue stops before database provider or owner lookup',async()=>{
 await assert.rejects(()=>service.issueReaderProbe({confirmed:true},{enabled:()=>false}),generic);await assert.rejects(()=>service.issueReaderProbe({confirmed:false},{enabled:()=>true}),generic);
 const f=fixture();f.enabled(false);const status=await service.getReaderProbeStatus(f.runtime);assert.equal(status.enabled,false);assert.equal(status.ready,false);assert.match(status.message,/confirmed.*disabled/);assert.equal(f.db.rows.size,0);assert(f.calls.includes('owner'));
});
test('status reports missing owner while off and creates no profile, payment or marker',async()=>{
 const f=fixture();f.enabled(false);f.missing(true);const status=await service.getReaderProbeStatus(f.runtime);assert.equal(status.ready,false);assert.match(status.message,/owner identity needs review/);assert.equal(f.db.rows.size,0);assert.equal(f.db.claims.size,0);assert(!JSON.stringify(status).includes(config.accessToken));
});
test('one explicitly confirmed issue commits fixed $1 owner attempt before exposing one URL',async()=>{
 const f=fixture(),{response,id}=await issued(f),data=JSON.parse(new URL(response.launchUrl).searchParams.get('data'));assert.equal(data.amount_money.amount,100);assert.equal(data.amount_money.currency_code,'USD');assert.equal(data.customer_id,'OWNER-FICTIONAL');assert.equal(response.attempt.id,id);assert.equal(f.db.rows.get(id).record.enrollmentId,id);assert.equal(f.db.rows.get(id).record.amountCents,100);assert.equal(f.db.events.at(-2).query,'COMMIT');
 await assert.rejects(()=>service.issueReaderProbe({confirmed:true},f.runtime),generic);assert.equal(f.db.rows.size,1);assert.equal(f.calls.filter(value=>value==='owner').length,1);assert(!JSON.stringify(await service.getReaderProbeStatus(f.runtime)).includes('launchUrl'));assert(!JSON.stringify(response.attempt).includes('OWNER-FICTIONAL'));assert(!JSON.stringify(response.attempt).includes(fakeKey));
});
test('concurrent confirmations cannot issue two attempts and later owner failure preserves saved status',async()=>{
 const f=fixture(),results=await Promise.allSettled([issued(f),issued(f)]);assert.equal(results.filter(row=>row.status==='fulfilled').length,1);assert.equal(f.db.rows.size,1);f.missing(true);f.enabled(false);const before=f.calls.length,status=await service.getReaderProbeStatus(f.runtime);assert.equal(status.ready,false);assert(status.attempt);assert.equal(f.calls.length,before);assert.equal(status.attempt.status,'issued');
});
test('lost issuance COMMIT response permanently retains attempt and does not expose a retry URL',async()=>{
 const f=fixture();f.db.fail('commit-after');await assert.rejects(()=>service.issueReaderProbe({confirmed:true},f.runtime),generic);assert.equal(f.db.rows.size,1);await assert.rejects(()=>service.issueReaderProbe({confirmed:true},f.runtime),generic);const status=await service.getReaderProbeStatus(f.runtime);assert(status.attempt);assert.equal(status.ready,false);assert(!Object.hasOwn(status,'launchUrl'));
});
test('unauthenticated purpose-confused or expired callbacks fail before database/provider defaults',async()=>{
 for(const input of [null,'not-json',{state:'a'.repeat(48)+'.1234567890.'+'b'.repeat(43),status:'ok'},'x'.repeat(8193)])await assert.rejects(()=>service.receiveReaderProbeCallback(input,{now:()=>stamp}),generic);
 const f=fixture(),x=await issued(f);f.time(stamp+1800001);await assert.rejects(()=>service.receiveReaderProbeCallback(callback(x.state),f.runtime),generic);assert.equal(f.calls.filter(value=>Array.isArray(value)&&value[0]==='verify').length,0);
});
test('one valid callback authoritatively claims the existing sale; all forged replays are read-only',async()=>{
 const f=fixture(),x=await issued(f);assert.equal(await service.receiveReaderProbeCallback(JSON.stringify(callback(x.state)),f.runtime),x.id);let current=await service.getReaderProbeStatus(f.runtime);assert.equal(current.attempt.status,'verified');assert.equal(current.attempt.paymentId,'payment-one');assert.equal(f.db.claims.size,1);const before=f.calls.length;
 await service.receiveReaderProbeCallback(callback(x.state,'forged-order'),f.runtime);await service.receiveReaderProbeCallback(callback(x.state,undefined,{status:'error',error_code:'payment_canceled'}),f.runtime);assert.equal(f.calls.length,before);current=await service.getReaderProbeStatus(f.runtime);assert.equal(current.attempt.status,'verified');assert.equal(f.db.rows.get(x.id).conflict_at,undefined);assert.equal(f.db.claims.size,1);
});
test('cancel consumes one attempt and forbids public correction or new issuance',async()=>{
 const f=fixture(),x=await issued(f);await service.receiveReaderProbeCallback({state:x.state,status:'error',error_code:'payment_canceled'},f.runtime);assert.equal(f.db.rows.get(x.id).status,'review');const before=f.calls.length;await service.receiveReaderProbeCallback(callback(x.state),f.runtime);assert.equal(f.calls.length,before);await assert.rejects(()=>service.issueReaderProbe({confirmed:true},f.runtime),generic);assert.equal(f.db.rows.size,1);
});
test('owner may correct an unverified hint and recover after expiry without reissuing payment',async()=>{
 const f=fixture(),x=await issued(f);await service.receiveReaderProbeCallback(callback(x.state,'wrong-order'),f.runtime);assert.equal(f.db.claims.size,0);f.time(stamp+1800001);f.enabled(false);const result=await service.recoverReaderProbe({id:x.id,orderId:'order-one'},f.runtime);assert.equal(result.attempt.status,'verified');assert.deepEqual(f.db.rows.get(x.id).callback_order_history,['wrong-order']);assert.equal(f.db.rows.size,1);assert.equal(f.db.claims.size,1);assert(!JSON.stringify(result).includes('launchUrl'));
});
test('lost consume acknowledgment cannot trigger a second public verification and owner can recover it',async()=>{
 const f=fixture(),x=await issued(f);f.db.fail('consume-after');await service.receiveReaderProbeCallback(callback(x.state),f.runtime);assert(f.db.rows.get(x.id).consumed_at);assert.equal(f.calls.filter(value=>Array.isArray(value)&&value[0]==='verify').length,0);await service.receiveReaderProbeCallback(callback(x.state),f.runtime);assert.equal(f.db.claims.size,0);await service.recoverReaderProbe({id:x.id,orderId:'order-one'},f.runtime);assert.equal(f.db.claims.size,1);
});
test('proof COMMIT ambiguity rereads durable state without overwriting the committed identity',async()=>{
 const f=fixture(),x=await issued(f);f.db.fail('commit-after');await service.receiveReaderProbeCallback(callback(x.state),f.runtime);assert.equal(f.db.rows.get(x.id).status,'verified');assert.equal(f.db.rows.get(x.id).proof.paymentId,'payment-one');assert.equal(f.db.claims.size,1);assert.equal(f.db.events.filter(e=>e.query.startsWith("SELECT public.samson_claim_square_payment('reader-probe'")).length,1);
});
test('a proven competing sale requires review, preserves the original global claim and stores only sanitized audit',async()=>{
 const f=fixture(),x=await issued(f);await service.receiveReaderProbeCallback(callback(x.state),f.runtime);const result=await service.recoverReaderProbe({id:x.id,orderId:'second-order'},f.runtime),row=f.db.rows.get(x.id);assert.equal(result.attempt.status,'review');assert.equal(row.proof.paymentId,'payment-one');assert(row.conflict_at);assert.equal(row.competing_proofs.length,1);assert.equal(row.competing_proofs[0].paymentId,'second-payment');assert(!JSON.stringify(row.competing_proofs).includes('fingerprint'));assert.equal(f.db.claims.get('reader-probe:'+x.id).payment_id,'payment-one');
});
test('known-payment verification failure retains immutable proof and explicit review status',async()=>{
 const f=fixture(),x=await issued(f);await service.receiveReaderProbeCallback(callback(x.state),f.runtime);const original=structuredClone(f.db.rows.get(x.id).proof);f.bad(true);const result=await service.recoverReaderProbe({id:x.id,orderId:'order-one'},f.runtime);assert.equal(result.attempt.status,'review');assert.equal(result.attempt.paymentId,'payment-one');assert.equal(f.db.claims.size,1);assert(!JSON.stringify(result).includes(config.accessToken));
 f.bad(false);const previous=f.pos.verifyOrder;f.pos.verifyOrder=async(...args)=>({...await previous(...args),verifiedAt:new Date(stamp+3600000).toISOString()});const restored=await service.recoverReaderProbe({id:x.id,orderId:'order-one'},f.runtime);assert.equal(restored.attempt.status,'verified');assert.deepEqual(f.db.rows.get(x.id).proof,original);assert.equal(f.db.rows.size,1);assert.equal(f.db.claims.size,1);
});
test('a matching original proof cannot clear a proven competing-payment conflict',async()=>{
 const f=fixture(),x=await issued(f);await service.receiveReaderProbeCallback(callback(x.state),f.runtime);await service.recoverReaderProbe({id:x.id,orderId:'second-order'},f.runtime);const original=structuredClone(f.db.rows.get(x.id).proof),conflictAt=f.db.rows.get(x.id).conflict_at;const result=await service.recoverReaderProbe({id:x.id,orderId:'order-one'},f.runtime);assert.equal(result.attempt.status,'review');assert.equal(f.db.rows.get(x.id).conflict_at,conflictAt);assert.deepEqual(f.db.rows.get(x.id).proof,original);assert.equal(f.db.rows.get(x.id).competing_proofs.length,1);assert.equal(f.db.claims.size,1);
});
