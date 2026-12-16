const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
const originalKey=process.env.SAMSON_CHECKOUT_ACCESS_KEY;
process.env.SAMSON_CHECKOUT_ACCESS_KEY='fictional-commercial-review-purpose-key-'.repeat(3);
test.after(()=>{if(originalKey===undefined)delete process.env.SAMSON_CHECKOUT_ACCESS_KEY;else process.env.SAMSON_CHECKOUT_ACCESS_KEY=originalKey});
const origin='https://www.samsonwindowcleaning.com',id='a'.repeat(48),otherId='b'.repeat(48),photoId='c'.repeat(48),otherPhotoId='d'.repeat(48);
function compile(filename,dependencies){const target=new Module(filename);target.require=name=>{if(Object.hasOwn(dependencies,name))return dependencies[name];throw Error('Unexpected dependency '+name)};target._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename+'.js');return target.exports}
const access=compile('app/checkout/enrollment-access.ts',{'node:crypto':require('node:crypto'),'./security':{checkoutOrigin:()=>origin}});
const assessment={id,customer:{name:'Fictional Homeowner',email:'homeowner@example.invalid'},details:'Front and rear windows',scope:'exterior',status:'new'};
const privateBytes=Buffer.from('fictional-private-image-bytes'),otherBytes=Buffer.from('another-assessment-private-image');
const {squareEstimateCustomerStatus}=require('./scripts/test-module-loader.cjs')('app/checkout/square-estimate-sync.ts');
let calls,mutations,guardRejected,dbRejected,missingEstimate,syncRows;
function reset(){calls=[];mutations=0;guardRejected=dbRejected=missingEstimate=false;syncRows=[]}
reset();
const sql=async(strings,...values)=>{
 const statement=strings.join('?').replace(/\s+/g,' ').trim();calls.push({statement,values});
 if(!statement.startsWith('SELECT ')){mutations++;throw Error('Unexpected mutation')}
 if(dbRejected)throw Error('private-database-marker');
 if(statement==='SELECT * FROM samson_square_estimate_sync WHERE source_kind=? AND source_id=?'){
  assert.deepEqual(values,['commercial',id]);return syncRows;
 }
 if(statement==='SELECT record,notification_status,notification_sent_at FROM samson_commercial_assessments WHERE id=?'){assert.deepEqual(values,[id]);return missingEstimate?[]:[{record:assessment,notification_status:'sent',notification_sent_at:'2026-12-12T05:00:00Z'}]}
 if(statement==='SELECT id,mime,sort_order FROM samson_commercial_photos WHERE assessment_id=? ORDER BY sort_order'){assert.deepEqual(values,[id]);return [{id:photoId,mime:'image/jpeg',sort_order:0}]}
 if(statement==='SELECT mime,bytes FROM samson_commercial_photos WHERE assessment_id=? AND id=?'){
  assert.equal(values.length,2);const photos=[{assessmentId:id,id:photoId,mime:'image/jpeg',bytes:privateBytes},{assessmentId:otherId,id:otherPhotoId,mime:'image/png',bytes:otherBytes}];return photos.filter(photo=>photo.assessmentId===values[0]&&photo.id===values[1]).map(({mime,bytes})=>({mime,bytes}));
 }
 throw Error('Unexpected test database read');
};
const route=compile('app/api/checkout/commercial-review/route.ts',{
 '../../../checkout/security':{privateHeaders:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'},guardCheckout:async req=>{if(guardRejected||req.headers.get('host')!==new URL(origin).host)throw Error('Private guard detail')}},
 '../../../checkout/enrollment-access':access,
 '../../../checkout/square-estimate-sync':{squareEstimateCustomerStatus:async(kind,sourceId,db)=>{
  assert.equal(db,sql);return squareEstimateCustomerStatus(kind,sourceId,db);
 }},
 '../../../zoho-trial/runtime-store':{sharedDatabase:()=>sql},
});
test.afterEach(()=>assert.equal(mutations,0,'A commercial review must never mutate data'));
const tokenFromLink=link=>new URLSearchParams(new URL(link).hash.slice(1)).get('access');
const commercialToken=(requestId=id,time=Date.now())=>tokenFromLink(access.commercialReviewLink(requestId,time));
function request(token,extra={}){const params=new URLSearchParams({id:extra.id??id});if(extra.photo)params.set('photo',extra.photo);if(extra.queryAccess)params.set('access',extra.queryAccess);return new Request(origin+'/api/checkout/commercial-review?'+params,{headers:{host:extra.host||new URL(origin).host,...(token?{'x-samson-commercial-review-access':token}:{}),...extra.headers}})}
const assertPrivate=response=>{assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('referrer-policy'),'no-referrer')};
async function assertRefused(response){assert.equal(response.status,403);assertPrivate(response);const body=await response.json();assert.deepEqual(body,{error:'This private commercial assessment review could not be opened. Use the link in your Samson notification email.'});assert(!JSON.stringify(body).includes('private-database-marker'));return body}

test('a commercial review includes only the selected assessment, photo metadata and scoped Square status',async()=>{
 reset();
 const syncedAt='2026-12-16T07:00:00.000Z';
 syncRows=[{status:'synced',customer_id:'fictional-commercial',synced_at:syncedAt,account_key:'private-account',identity_key:'private-identity'}];
 const response=await route.GET(request(commercialToken()));
 assert.equal(response.status,200);assertPrivate(response);
 assert.deepEqual(await response.json(),{assessment,photos:[{id:photoId,mime:'image/jpeg',sort_order:0}],notificationStatus:'sent',squareCustomer:{status:'synced',customerId:'fictional-commercial',syncedAt}});
 assert(calls.every(call=>call.statement.startsWith('SELECT ')));
 assert.deepEqual(calls.map(call=>call.values),[[id],[id],['commercial',id]]);
});

test('commercial directory status never exposes an unconfirmed customer ID',async()=>{
 for(const [rows,expected] of [
  [[],{status:'none'}],
  [[{status:'queued',customer_id:'unconfirmed'}],{status:'queued'}],
  [[{status:'review_required',customer_id:'unconfirmed',last_error:'Check phone number.'}],{status:'review_required',notice:'Check phone number.'}],
 ]){
  reset();syncRows=rows;
  const response=await route.GET(request(commercialToken()));
  assert.equal(response.status,200);assertPrivate(response);
  assert.deepEqual((await response.json()).squareCustomer,expected);
 }
});

test('a private photo is returned with its validated image MIME and private no-sniff headers',async()=>{
 reset();const response=await route.GET(request(commercialToken(),{photo:photoId}));assert.equal(response.status,200);assertPrivate(response);assert.equal(response.headers.get('content-type'),'image/jpeg');assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.equal(response.headers.get('content-disposition'),'inline');assert.deepEqual(Buffer.from(await response.arrayBuffer()),privateBytes);assert.equal(calls.length,2);assert.match(calls[1].statement,/WHERE assessment_id=\? AND id=\?$/);assert.deepEqual(calls[1].values,[id,photoId]);
});

test('storefront owner-review, customer-enrollment and mail capabilities cannot access commercial records',async()=>{
 for(const token of [tokenFromLink(access.reviewLink(id)),tokenFromLink(access.residentialReviewLink(id)),tokenFromLink(access.enrollmentLink(id)),access.agreementEmailAccess(id)]){reset();await assertRefused(await route.GET(request(token)));assert.equal(calls.length,0)}
});

test('missing, expired, tampered, wrong-ID or query-only capabilities fail before any database read',async()=>{
 const now=Date.now(),valid=commercialToken(),badLast=valid.slice(0,-1)+(valid.endsWith('A')?'B':'A');
 for(const token of [null,'bad',commercialToken(otherId),commercialToken(id,now-8*86400000),commercialToken(id,now+2*86400000),badLast]){reset();await assertRefused(await route.GET(request(token)));assert.equal(calls.length,0)}
 for(const extra of [{id:otherId},{id:'invalid'},{id:''}]){reset();await assertRefused(await route.GET(request(valid,extra)));assert.equal(calls.length,0)}
 for(const extra of [{queryAccess:valid},{headers:{'x-samson-owner-review-access':valid}},{headers:{'x-samson-agreement-mail-access':valid}}]){reset();await assertRefused(await route.GET(request(null,extra)));assert.equal(calls.length,0)}
});

test('a photo belonging to another assessment cannot be fetched through an authorized assessment link',async()=>{
 reset();const response=await route.GET(request(commercialToken(),{photo:otherPhotoId}));await assertRefused(response);assert.equal(calls.length,2);assert.match(calls[1].statement,/WHERE assessment_id=\? AND id=\?$/);assert.deepEqual(calls[1].values,[id,otherPhotoId]);assert(!calls.some(call=>call.values[0]===otherId));
});

test('invalid photo IDs, absent assessments, host failures and database errors reveal no private image or customer details',async()=>{
 reset();await assertRefused(await route.GET(request(commercialToken(),{photo:'not-a-photo-id'})));assert.equal(calls.length,1);
 reset();missingEstimate=true;await assertRefused(await route.GET(request(commercialToken())));assert.equal(calls.length,1);
 reset();dbRejected=true;await assertRefused(await route.GET(request(commercialToken())));assert.equal(calls.length,1);
 reset();guardRejected=true;await assertRefused(await route.GET(request(commercialToken())));assert.equal(calls.length,0);
 reset();await assertRefused(await route.GET(request(commercialToken(),{host:'untrusted.example'})));assert.equal(calls.length,0);
});
