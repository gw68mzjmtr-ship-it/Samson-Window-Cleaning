const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {deflateSync}=require('node:zlib');
const load=require('./scripts/test-module-loader.cjs');
const photos=load('app/checkout/storefront-photos.ts');

function chunk(type,data){
 const bytes=Buffer.alloc(data.length+12);
 bytes.writeUInt32BE(data.length);bytes.write(type,4,'ascii');data.copy(bytes,8);
 let crc=0xffffffff;
 for(let index=4;index<bytes.length-4;index++){
  crc^=bytes[index];
  for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 bytes.writeUInt32BE((crc^0xffffffff)>>>0,bytes.length-4);
 return bytes;
}
function png(width=1,height=1,totalBytes){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const chunks=[Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc(5)))];
 const end=chunk('IEND',Buffer.alloc(0));
 if(totalBytes)chunks.push(chunk('npAD',Buffer.alloc(totalBytes-chunks.reduce((sum,value)=>sum+value.length,0)-end.length-12)));
 return Buffer.concat([...chunks,end]);
}
function jpeg(width=320,height=240){
 const frame=Buffer.from([0xff,0xc0,0,11,8,0,0,0,0,1,1,0x11,0]);
 frame.writeUInt16BE(height,5);frame.writeUInt16BE(width,7);
 return Buffer.concat([Buffer.from([0xff,0xd8]),frame,Buffer.from([0xff,0xda,0,8,1,1,0,0,63,0,1,2,3,0xff,0xd9])]);
}
function webp(width=20,height=10){
 const image=Buffer.alloc(6);image[0]=0x2f;image.writeUInt32LE((width-1)|((height-1)<<14),1);
 const bytes=Buffer.alloc(26);bytes.write('RIFF');bytes.writeUInt32LE(18,4);bytes.write('WEBPVP8L',8);bytes.writeUInt32LE(5,16);image.copy(bytes,20);
 return bytes;
}
function lossyWebp(width=40,height=30,extended=false){
 const image=Buffer.alloc(18);image.write('VP8 ');image.writeUInt32LE(10,4);image[11]=0x9d;image[12]=1;image[13]=0x2a;image.writeUInt16LE(width,14);image.writeUInt16LE(height,16);
 const header=Buffer.alloc(18);header.write('VP8X');header.writeUInt32LE(10,4);header.writeUIntLE(width-1,12,3);header.writeUIntLE(height-1,15,3);
 const bytes=Buffer.concat([Buffer.alloc(12),...(extended?[header]:[]),image]);
 bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WEBP',8);
 return bytes;
}
const photo=(bytes=png(),mime='image/png',name='My shop.png')=>({name,mime,base64:bytes.toString('base64')});
const normalized=photos.normalizeStorefrontPhotos([photo(),photo(jpeg(),'image/jpeg','shop.jpeg'),photo(webp(),'image/webp','shop.webp')]);
assert(Object.isFrozen(normalized));
assert.deepEqual(normalized.map(value=>[value.name,value.width,value.height,value.sortOrder]),[['storefront-photo-1.png',1,1,0],['storefront-photo-2.jpg',320,240,1],['storefront-photo-3.webp',20,10,2]]);
assert.equal(normalized[0].sha256,createHash('sha256').update(png()).digest('hex'));
for(const bytes of [lossyWebp(),lossyWebp(40,30,true)])assert.deepEqual(photos.normalizeStorefrontPhotos([photo(bytes,'image/webp')]).map(value=>[value.width,value.height]),[[40,30]]);
const progressive=jpeg();progressive[3]=0xc2;
assert.equal(photos.normalizeStorefrontPhotos([photo(progressive,'image/jpeg')])[0].width,320);
const animated=lossyWebp(40,30,true);animated[20]=2;
assert.throws(()=>photos.normalizeStorefrontPhotos([photo(animated,'image/webp')]));
assert.deepEqual(photos.normalizeStorefrontPhotos([]),[]);
const knownPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
assert.equal(photos.normalizeStorefrontPhotos([photo(knownPng)])[0].width,1);
const maximum=png(1,1,photos.maxStorefrontPhotoBytes);
assert.equal(photos.normalizeStorefrontPhotos([photo(maximum),photo(maximum),photo(maximum)]).reduce((sum,value)=>sum+value.bytes.length,0),photos.maxStorefrontPhotoTotalBytes);
for(const value of [
 undefined,{},[photo(),photo(),photo(),photo()],
 [photo(Buffer.from('<svg/>'),'image/svg+xml','shop.svg')],
 [photo(jpeg(),'image/png')],[photo(png(),'image/jpeg')],
 [photo(png(12001,1))],[photo(png(7000,7000))],
 [photo(png(1,1,photos.maxStorefrontPhotoBytes+1))],
 [{...photo(),name:'../shop.png'}],[{...photo(),name:'shop\n.png'}],
 [{...photo(),base64:photo().base64+'\n'}],[{...photo(),base64:'data:image/png;base64,'+photo().base64}],
 [{...photo(),base64:'AB=='}],[photo(png().subarray(0,-1))],
 [photo(Buffer.concat([jpeg(),Buffer.from('trailing')]),'image/jpeg')],
 [photo(Buffer.from('RIFFnot-real-WEBP'),'image/webp')],
])assert.throws(()=>photos.normalizeStorefrontPhotos(value));
const damaged=png();damaged[damaged.length-1]^=1;
assert.throws(()=>photos.normalizeStorefrontPhotos([photo(damaged)]));

(async()=>{
 const signupId='a'.repeat(48),stored=[];
 const sql=(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();
  if(statement.startsWith('SELECT id FROM samson_storefront_signups')){assert.match(statement,/FOR UPDATE$/);return [{id:signupId}]}
  if(statement.startsWith('SELECT id,sort_order,mime,octet_length(bytes) AS size_bytes,sha256,created_at'))return stored.map(value=>({...value,size_bytes:value.bytes.length}));
  assert.match(statement,/^INSERT INTO samson_storefront_photos\(/);
  const [id,signup_id,sort_order,mime,bytes,sha256]=values;
  assert.equal(signup_id,signupId);
  assert(!stored.some(value=>value.sort_order===sort_order));
  stored.push({id,signup_id,sort_order,mime,bytes,sha256,created_at:'2026-12-11T14:00:00Z'});
  return [];
 };
 const first=await photos.storeStorefrontPhotos(sql,signupId,normalized);
 const repeated=await photos.storeStorefrontPhotos(sql,signupId,normalized);
 assert.deepEqual(repeated,first);
 assert.equal(stored.length,3);
 assert(first.every(value=>/^[a-f0-9]{48}$/.test(value.id)&&!Object.hasOwn(value,'bytes')&&!Object.hasOwn(value,'base64')));
 assert.deepEqual(await photos.listStorefrontPhotoMetadata(sql,signupId),first);
 await assert.rejects(photos.storeStorefrontPhotos(sql,signupId,normalized.slice(0,2)),/different photos/);
 await assert.rejects(photos.storeStorefrontPhotos(sql,signupId,photos.normalizeStorefrontPhotos([photo(png(2,2)),photo(jpeg(),'image/jpeg','shop.jpeg'),photo(webp(),'image/webp','shop.webp')])) ,/different photos/);
 const changed=normalized.map(value=>({...value}));changed[0].sha256='b'.repeat(64);
 await assert.rejects(photos.storeStorefrontPhotos(sql,signupId,changed),/changed before storage/);
 await assert.rejects(photos.listStorefrontPhotoMetadata(sql,'not-a-signup'));

 const request=body=>new Request('https://signup.example/api/checkout/signup',{method:'POST',body});
 assert.deepEqual(await photos.boundedSignupJson(request(JSON.stringify({photos:[photo()]}))),{photos:[photo()]});
 const encoded=JSON.stringify({photos:[photo(maximum),photo(maximum),photo(maximum)]});
 assert(Buffer.byteLength(encoded)<photos.maxSignupJsonBytes);
 assert.equal((await photos.boundedSignupJson(request(encoded))).photos.length,3);
 await assert.rejects(photos.boundedSignupJson(request('x'.repeat(photos.maxSignupJsonBytes+1))),/too large/);
 await assert.rejects(photos.boundedSignupJson(new Request('https://signup.example',{method:'POST',headers:{'content-length':String(photos.maxSignupJsonBytes+1)},body:'{}'})),/too large/);
 await assert.rejects(photos.boundedSignupJson(request('{bad-json')));
 console.log('PASS: JPEG/PNG/WebP headers and dimensions, strict canonical base64, filenames, three-photo/size bounds, private metadata, transaction-safe unchanged retries and bounded JSON intake. No provider or live database calls.');
})().catch(error=>{console.error(error);process.exitCode=1});
