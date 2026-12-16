'use strict';
// Fictional residential/HOA contacts only; the transport cannot access billing.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),{createHash}=require('node:crypto');
const origin='https://connect.squareupsandbox.com';
let phase='safety-check';const requests=[];
(async()=>{
 if(process.argv.length!==3||process.argv[2]!=='--sandbox-only')throw Error();
 const config=JSON.parse(process.env.SAMSON_SQUARE_SANDBOX_JSON||'{}');
 if(config.environment!=='sandbox'||!/^sandbox-sq0idb-[A-Za-z0-9_-]+$/.test(config.applicationId||'')||typeof config.accessToken!=='string'||!config.accessToken||!/^[A-Za-z0-9_-]{1,192}$/.test(config.locationId||''))throw Error();
 const transport=async(url,options={})=>{
  const target=new URL(String(url));
  if(target.origin!==origin||target.username||target.password||target.search||target.hash||!/^\/v2\/(?:locations\/[A-Za-z0-9_%\-]+|customers(?:\/(?:search|[A-Za-z0-9_%:\-]+))?)$/.test(target.pathname))throw Error();
  const request={kind:target.pathname.includes('/locations/')?'location':target.pathname==='/v2/customers'?'create-customer':target.pathname.endsWith('/search')?'search-customer':'customer',method:options.method||'GET'};requests.push(request);
  return fetch(target.href,{...options,redirect:'error'});
 };
 phase='location';const response=await transport(origin+'/v2/locations/'+config.locationId,{headers:{Authorization:'Bearer '+config.accessToken,'Square-Version':'2026-11-18'},signal:AbortSignal.timeout(20000)}),location=(await response.json()).location;
 if(!response.ok||location?.id!==config.locationId||location.status!=='ACTIVE'||location.country!=='US'||location.currency!=='USD'||!location.merchant_id)throw Error();
 const filename=path.resolve(__dirname,'../app/checkout/square-customer-directory.ts'),m=new Module(filename,module),ts=require('typescript');m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));m.require=name=>{
  if(name==='node:crypto')return require(name);
  if(name==='./square')return {liveSquareConfig:()=>{throw Error('Production configuration is unavailable')}};
  throw Error('Unexpected dependency');
 };
 m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename);
 const directory=new m.exports.SquareCustomerDirectory({...config,merchantId:location.merchant_id,sandbox:true},transport);await directory.confirmCapabilities();
 const results=[];
 for(const kind of ['residential','commercial']){
  const residential=kind==='residential',source=createHash('sha256').update('samson-estimate-directory-sandbox-v1:'+kind).digest('hex').slice(0,48);
  const contact=residential?{name:'Samson Residential Sandbox Lead',email:'samson-residential-lead@example.com',phone:'7045550191',street:'SANDBOX HOME ONLY - DO NOT SCHEDULE',city:'Charlotte',state:'NC',zip:'28202'}:{name:'Samson HOA Sandbox Lead',businessName:'SAMSON HOA SANDBOX TEST',email:'samson-hoa-lead@example.com',phone:'7045550192',address:{address_line_1:'SANDBOX HOA SITE ONLY - DO NOT SCHEDULE',country:'US'}};
  phase=kind+'-resolve';const first=await directory.resolveCustomer(source,contact),before=await directory.verifyCustomer(first.customerId,contact),old=before.note||'';
  const summary=(residential?'Residential one-time estimate requested.':'Commercial / HOA assessment requested.')+'\nUnpriced lead; not booked or paid. No Subscription or card authorization.\nProperty details: '+('Fictional exterior scope detail. '.repeat(70))+'\nFull request and any photos remain in Samson private review.';
  phase=kind+'-long-note';await directory.appendSignupNote(first.customerId,source,contact,summary);
  phase=kind+'-saved-id-replay';await directory.verifyCustomer(first.customerId,contact);await directory.appendSignupNote(first.customerId,source,contact,summary);
  const verified=await directory.verifyCustomer(first.customerId,contact),note=String(verified.note||''),marker='[Samson website signup ';
  if(note.length<2000||!note.includes('Fictional exterior scope detail.')||(old&&!note.startsWith(old))||(note.match(/\[Samson website signup /g)||[]).length!==1)throw Error();
  if(!residential&&(verified.address?.address_line_1!==contact.address.address_line_1||verified.address?.locality||verified.address?.administrative_district_level_1||verified.address?.postal_code))throw Error();
  results.push({kind,result:'verified',longNotePreserved:true,existingNotePreserved:!old||note.startsWith(old),savedCustomerIdReused:true,noteReplayCount:(note.match(/\[Samson website signup /g)||[]).length,freeformAddressWithoutInventedFields:residential?undefined:true});
 }
 console.log(JSON.stringify({environment:'sandbox',result:'verified',results,customerCreates:requests.filter(r=>r.kind==='create-customer'&&r.method==='POST').length,financialRequests:0,notice:'Fictional lead contacts only. No production customer, card, payment, invoice, Subscription, customer email, appointment or date hold.'}));
})().catch(()=>{console.error(JSON.stringify({environment:'sandbox',result:'not-verified',phase,requests,notice:'No production API or financial endpoint is permitted.'}));process.exitCode=1});
