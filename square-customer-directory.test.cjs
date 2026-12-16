const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./scripts/test-module-loader.cjs');
const {SquareCustomerDirectory,SquareCustomerDirectoryReviewError,normalizeSquareDirectoryContact}=load('app/checkout/square-customer-directory.ts');
const source='a'.repeat(48),now=Date.parse('2026-12-15T15:00:00Z');
const config={accessToken:'fake-directory-token-never-leak',applicationId:'sq0idp-directory',merchantId:'merchant-directory',locationId:'location-directory'};
const contact={name:'Example Owner',email:'Example@Example.invalid',phone:'(704) 555-0100',businessName:'Example Store',street:'100 Fictional Street',city:'Charlotte',state:'NC',zip:'28202'};
const profile=()=>({id:'customer-one',given_name:'Example',family_name:'Owner',company_name:contact.businessName,email_address:contact.email.toLowerCase(),phone_number:'+17045550100',reference_id:'EXISTING-ACCOUNT-REF',note:'Existing owner note',version:3});
const generic=/Square customer directory operation could not be confirmed/;
function fixture({customers=[],alter,throws}={}){
 const calls=[],saved=new Map(customers.map(c=>[c.id,structuredClone(c)]));
 const transport=async(url,options={})=>{
  const path=new URL(url).pathname,method=options.method||'GET',body=options.body?JSON.parse(options.body):undefined,call={path,method,body,url,headers:options.headers,redirect:options.redirect};calls.push(call);
  if(throws)await throws(call);
  let value;
  if(path==='/oauth2/token/status')value={client_id:config.applicationId,merchant_id:config.merchantId,scopes:['CUSTOMERS_READ','CUSTOMERS_WRITE','MERCHANT_PROFILE_READ'],expires_at:'2027-01-01T00:00:00Z'};
  else if(path==='/v2/locations/'+config.locationId)value={location:{id:config.locationId,merchant_id:config.merchantId,status:'ACTIVE',currency:'USD',country:'US'}};
  else if(path==='/v2/customers/search'){const filter=body.query.filter,field=Object.keys(filter)[0],expected=filter[field].exact;value={customers:[...saved.values()].filter(c=>field==='email_address'?c.email_address?.toLowerCase()===expected:c.phone_number?.replace(/\D/g,'')===expected.replace(/\D/g,''))}}
  else if(path==='/v2/customers'&&method==='POST'){let customer=saved.get('customer-created');if(!customer){const {idempotency_key,...rest}=body;customer={...rest,id:'customer-created',version:0};saved.set(customer.id,customer)}value={customer}}
  else if(path.startsWith('/v2/customers/')){const id=decodeURIComponent(path.split('/').at(-1)),customer=saved.get(id);if(method==='PUT'){assert.equal(body.version,customer.version);saved.set(id,{...customer,note:body.note,version:customer.version+1})}value={customer:saved.get(id)}}
  else throw Error('Unexpected test request');
  if(alter){const changed=await alter(call,structuredClone(value));if(changed!==undefined)value=changed}
  return {ok:true,json:async()=>structuredClone(value)};
 };
 return {provider:new SquareCustomerDirectory(config,transport,()=>now),transport,calls,saved};
}
const writes=f=>f.calls.filter(c=>c.path==='/v2/customers'||c.method==='PUT');
const isReview=reason=>error=>error instanceof SquareCustomerDirectoryReviewError&&error.reason===reason&&!error.message.includes(contact.email)&&!error.message.includes(config.accessToken);

test('normalization is stable and account binding separates merchants, apps, locations and environments',()=>{
 const normalized=normalizeSquareDirectoryContact(contact);
 assert.equal(normalized.email,'example@example.invalid');assert.equal(normalized.phone,'+17045550100');assert.deepEqual(normalized.address,{address_line_1:contact.street,locality:contact.city,administrative_district_level_1:'NC',postal_code:'28202',country:'US'});
 assert.deepEqual(normalized,SquareCustomerDirectory.normalizeContact({...contact,email:' example@example.invalid ',phone:'+1 704-555-0100'}));
 const base=new SquareCustomerDirectory(config,()=>{}).accountKey;assert.match(base,/^[a-f0-9]{64}$/);assert.equal(base,new SquareCustomerDirectory({...config,accessToken:'rotated-token'},()=>{}).accountKey);
 for(const change of [{sandbox:true},{merchantId:'other'},{applicationId:'other'},{locationId:'other'}])assert.notEqual(base,new SquareCustomerDirectory({...config,...change},()=>{}).accountKey);
 for(const change of [{phone:'+44 1234 567890'},{email:'bad'},{name:'Bad\nName'},{street:'',city:'Charlotte'},{zip:'a'.repeat(13)}])assert.throws(()=>normalizeSquareDirectoryContact({...contact,...change}),isReview('invalid_contact'));
});

test('production confirms only directory scopes plus correct app merchant location and expiry',async()=>{
 const good=fixture();await good.provider.confirmCapabilities();assert.deepEqual(good.calls.map(c=>[c.method,c.path]),[['POST','/oauth2/token/status'],['GET','/v2/locations/'+config.locationId]]);assert.equal(writes(good).length,0);
 for(const patch of [{client_id:'other'},{merchant_id:'other'},{scopes:['CUSTOMERS_READ','MERCHANT_PROFILE_READ']},{scopes:['CUSTOMERS_READ','CUSTOMERS_WRITE']},{expires_at:'2026-12-15T14:59:59Z'},{expires_at:'invalid'},{expires_at:null},{errors:[{detail:config.accessToken}]}]){const f=fixture({alter:(call,value)=>call.path==='/oauth2/token/status'?{...value,...patch}:value});await assert.rejects(()=>f.provider.confirmCapabilities(),error=>generic.test(error.message)&&!error.message.includes(config.accessToken));assert.equal(writes(f).length,0)}
 for(const patch of [{id:'other'},{merchant_id:'other'},{status:'INACTIVE'},{currency:'CAD'},{country:'CA'}]){const f=fixture({alter:(call,value)=>call.path.startsWith('/v2/locations/')?{location:{...value.location,...patch}}:value});await assert.rejects(()=>f.provider.confirmCapabilities(),generic);assert.equal(writes(f).length,0)}
 const f=fixture();const sandbox=new SquareCustomerDirectory({...config,sandbox:true,applicationId:'sandbox-sq0idb-fake'},f.transport,()=>now);await sandbox.confirmCapabilities();assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'https://connect.squareupsandbox.com/v2/locations/'+config.locationId);
});

test('new customer creation uses one frozen stable key and stores contact without financial requests',async()=>{
 const f=fixture();const result=await f.provider.resolveCustomer(source,contact);assert.deepEqual(result,{customerId:'customer-created',created:true});
 const searches=f.calls.filter(c=>c.path==='/v2/customers/search');assert.deepEqual(searches.map(c=>c.body),[{query:{filter:{email_address:{exact:'example@example.invalid'}}},limit:100},{query:{filter:{phone_number:{exact:'+17045550100'}}},limit:100}]);
 const create=writes(f)[0].body;assert.match(create.idempotency_key,/^[a-f0-9]{40}$/);assert.match(create.reference_id,/^SIGNUP-[a-f0-9]{32}$/);assert.equal(create.phone_number,'+17045550100');assert.equal(create.company_name,'Example Store');assert.equal(create.address.postal_code,'28202');assert(!('note'in create));assert(!JSON.stringify(create).includes('authorization'));
 const again=await f.provider.resolveCustomer(source,contact);assert.deepEqual(again,{customerId:'customer-created',created:false});assert.equal(writes(f).length,1);
 assert(f.calls.every(c=>/^\/(?:oauth2\/token\/status|v2\/(?:customers|locations)(?:\/|$))/.test(c.path)));assert(f.calls.every(c=>c.headers['Square-Version']==='2026-11-18'&&c.redirect==='error'));
});

test('a lost create response can only replay the identical key and body, despite stale searches',async()=>{
 let lost=true;
 const f=fixture({alter:(call,value)=>{if(call.path==='/v2/customers/search')return {};if(call.path==='/v2/customers'&&lost){lost=false;throw Error(config.accessToken)}return value}});
 await assert.rejects(()=>f.provider.resolveCustomer(source,contact),error=>generic.test(error.message)&&!error.message.includes(config.accessToken));
 const result=await f.provider.resolveCustomer(source,contact);assert.equal(result.customerId,'customer-created');const creates=writes(f);assert.equal(creates.length,2);assert.deepEqual(creates[0].body,creates[1].body);assert.equal(f.saved.size,1);
 const missing=fixture();await assert.rejects(()=>missing.provider.resolveCustomer(source,contact,{allowCreate:false}),isReview('customer_missing'));assert.equal(writes(missing).length,0);
});

test('a unique exact pair reuses migrated customer and preserves all existing profile data',async()=>{
 const original=profile(),f=fixture({customers:[original]});const result=await f.provider.resolveCustomer(source,contact);assert.deepEqual(result,{customerId:'customer-one',created:false});assert.equal(writes(f).length,0);assert.deepEqual(f.saved.get('customer-one'),original);
 await f.provider.verifyCustomer('customer-one',{...contact,email:'EXAMPLE@example.invalid',phone:'17045550100'});assert.equal(writes(f).length,0);
});

test('partial matches, split identities, duplicate pairs and name/company conflicts require review without writes',async()=>{
 for(const customers of [[{...profile(),phone_number:'+17045550101'}],[{...profile(),email_address:'other@example.invalid'}],[profile(),{...profile(),id:'customer-two'}],[{...profile(),phone_number:'+17045550101'},{...profile(),id:'customer-two',email_address:'other@example.invalid'}],[{...profile(),given_name:'Different'}],[{...profile(),company_name:'Different Store'}]]){
  const f=fixture({customers});await assert.rejects(()=>f.provider.resolveCustomer(source,contact),isReview('identity_conflict'));assert.equal(writes(f).length,0);
 }
});

test('search follows all pages and fails closed on repeated or unbounded cursors and malformed results',async()=>{
 const f=fixture({customers:[profile()],alter:(call,value)=>call.path==='/v2/customers/search'&&call.body.query.filter.email_address&&!call.body.cursor?{customers:[],cursor:'next-page'}:value});assert.equal((await f.provider.resolveCustomer(source,contact)).customerId,'customer-one');assert.equal(f.calls.filter(c=>c.body?.cursor==='next-page').length,1);
 for(const scenario of ['repeated','unbounded','malformed','wrong-match']){let pages=0;const bad=fixture({alter:(call,value)=>{if(call.path!=='/v2/customers/search')return value;pages++;if(scenario==='repeated')return {cursor:'same'};if(scenario==='unbounded')return {cursor:'page-'+pages};if(scenario==='malformed')return {customers:{}};return {customers:[{...profile(),email_address:'other@example.invalid'}]}}});await assert.rejects(()=>bad.provider.resolveCustomer(source,contact),isReview(scenario==='wrong-match'?'search_mismatch':'search_incomplete'));assert.equal(writes(bad).length,0);assert(pages<=10)}
});

test('signup notes preserve old text through sparse versioned update and replay without duplicate note',async()=>{
 const f=fixture({customers:[profile()]}),summary='Premium storefront exterior; monthly base estimate $35.00; interior first visit $10.00.';
 await f.provider.appendSignupNote('customer-one',source,contact,summary);const update=writes(f)[0];assert.equal(update.method,'PUT');assert.deepEqual(Object.keys(update.body).sort(),['note','version']);assert.equal(update.body.version,3);assert(update.body.note.startsWith('Existing owner note\n\n[Samson website signup SIGNUP-'));assert(update.body.note.includes(summary));assert(update.body.note.endsWith('Unsigned service request; no payment or automatic billing authorized.'));assert(update.body.note.length<=1000);
 assert.equal(f.saved.get('customer-one').reference_id,'EXISTING-ACCOUNT-REF');assert.equal(f.saved.get('customer-one').version,4);await f.provider.appendSignupNote('customer-one',source,contact,summary);assert.equal(writes(f).length,1);
});

test('note capacity conflicts and unverifiable updates preserve remote data without blind replacement',async()=>{
 const full=fixture({customers:[{...profile(),note:'x'.repeat(11900)}]});await assert.rejects(()=>full.provider.appendSignupNote('customer-one',source,contact,'Selected service estimate.'),isReview('note_capacity'));assert.equal(writes(full).length,0);assert.equal(full.saved.get('customer-one').note.length,11900);
 const conflict=fixture({customers:[profile()],throws:call=>{if(call.method==='PUT')throw Error('CONFLICT '+config.accessToken)}});await assert.rejects(()=>conflict.provider.appendSignupNote('customer-one',source,contact,'Selected service estimate.'),error=>generic.test(error.message)&&!error.message.includes(config.accessToken));assert.equal(conflict.saved.get('customer-one').note,'Existing owner note');
 const mismatch=fixture({customers:[profile()],alter:(call,value)=>call.method==='PUT'?{customer:{...value.customer,note:'overwritten'}}:value});await assert.rejects(()=>mismatch.provider.appendSignupNote('customer-one',source,contact,'Selected service estimate.'),isReview('note_changed'));assert.equal(writes(mismatch).length,1);
});

test('network and non-JSON failures remain generic and invalid source causes no requests',async()=>{
 const f=fixture();await assert.rejects(()=>f.provider.resolveCustomer('bad',contact),isReview('invalid_source'));assert.equal(f.calls.length,0);
 const p=new SquareCustomerDirectory(config,async()=>({ok:true,json:async()=>{throw Error('raw '+config.accessToken)}}),()=>now);await assert.rejects(()=>p.resolveCustomer(source,contact),error=>generic.test(error.message)&&!error.message.includes(config.accessToken));
});

test('freeform commercial addresses remain freeform without invented locality state or ZIP',async()=>{
 const freeform={name:contact.name,email:contact.email,phone:contact.phone,businessName:contact.businessName,address:{address_line_1:'Sample HOA clubhouse, main entrance, Charlotte area',country:'US'}};
 assert.deepEqual(SquareCustomerDirectory.normalizeContact(freeform).address,freeform.address);
 const f=fixture();await f.provider.resolveCustomer(source,freeform);assert.deepEqual(writes(f)[0].body.address,freeform.address);assert(!('locality'in writes(f)[0].body.address));assert(!('postal_code'in writes(f)[0].body.address));
 for(const address of [{country:'US'},{address_line_1:'Sample address',country:'CA'},{address_line_1:'Sample address',locality:'',country:'US'}])assert.throws(()=>SquareCustomerDirectory.normalizeContact({...freeform,address}),isReview('invalid_contact'));
});

test('long lead descriptions are retained within explicit local summary and cumulative note caps',async()=>{
 const f=fixture({customers:[profile()]}),summary='Assessment details: '+'x'.repeat(5800);await f.provider.appendSignupNote('customer-one',source,contact,summary);const note=writes(f)[0].body.note;assert(note.includes(summary));assert(note.length>5900&&note.length<12000);
 const tooLong=fixture({customers:[profile()]});await assert.rejects(()=>tooLong.provider.appendSignupNote('customer-one',source,contact,'x'.repeat(6001)),isReview('note_capacity'));assert.equal(writes(tooLong).length,0);
});

test('plan updates replace only their own portion, preserve staff and other leads and support a lost response',async()=>{
 let lost=false;
 const f=fixture({customers:[profile()],alter(call){
  if(lost&&call.method==='PUT'){lost=false;throw Error('Response lost after provider write')}
 }});
 const id=profile().id;
 await assert.rejects(f.provider.updatePlanNote(id,source,contact,'Example scope'),isReview('note_changed'));
 await f.provider.appendSignupNote(id,source,contact,'Original quote');
 await f.provider.appendSignupNote(id,'e'.repeat(48),contact,'Other lead');
 const staff='\n\nStaff note after the managed section';
 const original=f.saved.get(id).note;
 lost=true;
 await assert.rejects(f.provider.updatePlanNote(id,source,contact,'Plan approved'),generic);
 const before=writes(f).length;
 await f.provider.updatePlanNote(id,source,contact,'Plan approved');
 assert.equal(writes(f).length,before);
 f.saved.get(id).note+=staff;
 await f.provider.updatePlanNote(id,source,contact,'Monthly setup confirmed');
 const final=f.saved.get(id).note;
 assert(!final.includes('Plan approved'));assert(final.endsWith(original+staff));
 assert.equal(final.split('Monthly setup confirmed').length,2);
 assert.deepEqual(Object.keys(writes(f).at(-1).body).sort(),['note','version']);
 f.saved.get(id).note=final.replace('Monthly setup confirmed','Staff correction');
 await assert.rejects(f.provider.updatePlanNote(id,source,contact,'New details'),isReview('note_changed'));
 f.saved.get(id).note=final+'x'.repeat(12000);
 await assert.rejects(f.provider.updatePlanNote(id,source,contact,'New details'),isReview('note_capacity'));
 f.saved.get(id).email_address='other@example.invalid';
 await assert.rejects(f.provider.updatePlanNote(id,source,contact,'New details'),isReview('identity_conflict'));
 assert.equal(writes(f).length,before+1);
});
