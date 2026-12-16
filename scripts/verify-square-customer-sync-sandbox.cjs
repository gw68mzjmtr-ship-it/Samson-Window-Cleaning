'use strict';
// Customer directory only. Never reads local secrets or calls financial APIs.
const {createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const sandboxOrigin='https://connect.squareupsandbox.com';
let phase='safety-check';const requests=[];
(async()=>{
 if(process.argv.length!==3||process.argv[2]!=='--sandbox-only')throw Error();
 phase='sandbox-configuration';
 const config=JSON.parse(process.env.SAMSON_SQUARE_SANDBOX_JSON||'{}');
 if(config.environment!=='sandbox'||!/^sandbox-sq0idb-[A-Za-z0-9_-]+$/.test(config.applicationId||'')||typeof config.accessToken!=='string'||!config.accessToken||!/^[A-Za-z0-9_\-]{1,192}$/.test(config.locationId||''))throw Error();
 const transport=async(url,options={})=>{
  const target=new URL(String(url));
  if(target.origin!==sandboxOrigin||target.username||target.password||target.search||target.hash||!/^\/v2\/(?:locations\/[A-Za-z0-9_%\-]+|customers(?:\/(?:search|[A-Za-z0-9_%:\-]+))?)$/.test(target.pathname))throw Error();
  requests.push({path:target.pathname,method:options.method||'GET'});
  return fetch(target.href,{...options,redirect:'error'});
 };
 const locationResponse=await transport(sandboxOrigin+'/v2/locations/'+config.locationId,{headers:{Authorization:'Bearer '+config.accessToken,'Square-Version':'2026-11-18'},signal:AbortSignal.timeout(20000)}),location=(await locationResponse.json()).location;
 if(!locationResponse.ok||location?.id!==config.locationId||location.status!=='ACTIVE'||location.currency!=='USD'||location.country!=='US'||typeof location.merchant_id!=='string')throw Error();
 const filename=path.resolve(__dirname,'../app/checkout/square-customer-directory.ts'),m=new Module(filename,module),ts=require('typescript');
 m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));m.require=name=>{
  if(name==='node:crypto')return require(name);
  if(name==='./square')return {liveSquareConfig:()=>{throw Error('Production configuration is unavailable')}};
  throw Error('Unexpected dependency');
 };
 m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename);
 const directory=new m.exports.SquareCustomerDirectory({...config,merchantId:location.merchant_id,sandbox:true},transport);
 phase='capabilities';await directory.confirmCapabilities();
 const source=createHash('sha256').update('samson-directory-sandbox-only-v2').digest('hex').slice(0,48);
 const contact={name:'Samson Directory Sandbox Test',businessName:'SAMSON DIRECTORY SANDBOX TEST',email:'samson-directory-test-v2@example.com',phone:'7045550190',street:'SANDBOX ONLY - DO NOT SCHEDULE',city:'Charlotte',state:'NC',zip:'28202'};
 phase='resolve-contact';const first=await directory.resolveCustomer(source,contact);
 phase='selected-services-note';await directory.appendSignupNote(first.customerId,source,contact,'Starter monthly exterior; initial estimate $39 and $39/month before tax. Fictional request only.');
 // The worker persists this ID before notes and reuses it on immediate replay.
 // Search indexing can lag creation; lookup-only retry must never create a duplicate.
 phase='replay-saved-mapping';const repeated=await directory.verifyCustomer(first.customerId,contact);await directory.appendSignupNote(first.customerId,source,contact,'Starter monthly exterior; initial estimate $39 and $39/month before tax. Fictional request only.');
 phase='replay-new-source';let other;
 for(let attempt=0;attempt<12;attempt++){
  try{other=await directory.resolveCustomer('f'.repeat(48),contact,{allowCreate:false});break}
  catch(error){if(error.reason!=='customer_missing'||attempt===11)throw error;await new Promise(resolve=>setTimeout(resolve,5000))}
 }
 if(first.customerId!==repeated.id||first.customerId!==other?.customerId||other.created)throw Error();
 phase='authoritative-read';const verified=await directory.verifyCustomer(first.customerId,contact);
 const markers=String(verified.note||'').match(/\[Samson website signup /g)||[];
 if(markers.length!==1||!String(verified.note||'').includes('Starter monthly exterior'))throw Error();
 console.log(JSON.stringify({environment:'sandbox',result:'verified',sameSourceSameCustomer:true,newSourceSameCustomer:true,noteReplayCount:markers.length,customerCreates:requests.filter(r=>r.path==='/v2/customers'&&r.method==='POST').length,financialRequests:0,notice:'Fictional sandbox contact only. No payment, card, invoice, subscription, email, appointment or date hold.'}));
})().catch(()=>{console.error(JSON.stringify({environment:'sandbox',result:'not-verified',phase,requests:requests.map(r=>({path:r.path.replace(/\/customers\/[^/]+$/,'/customers/[id]'),method:r.method})),notice:'No production API or financial operation is allowed by this script.'}));process.exitCode=1});
