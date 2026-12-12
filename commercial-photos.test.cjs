const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {deflateSync}=require('node:zlib');
const load=require('./scripts/test-module-loader.cjs');
const photos=load('app/checkout/commercial-photos.ts');

function chunk(type,data){
 const bytes=Buffer.alloc(data.length+12);
 bytes.writeUInt32BE(data.length);bytes.write(type,4,'ascii');data.copy(bytes,8);
 let crc=0xffffffff;
 for(let index=4;index<bytes.length-4;index++){
  crc^=bytes[index];for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 bytes.writeUInt32BE((crc^0xffffffff)>>>0,bytes.length-4);return bytes;
}
function png(width=1,height=1,totalBytes){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const chunks=[Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc(5)))],end=chunk('IEND',Buffer.alloc(0));
 if(totalBytes)chunks.push(chunk('npAD',Buffer.alloc(totalBytes-chunks.reduce((sum,value)=>sum+value.length,0)-end.length-12)));
 return Buffer.concat([...chunks,end]);
}
const photo=(bytes=png(),mime='image/png',name='My home.png')=>({name,mime,base64:bytes.toString('base64')});
const jpeg=Buffer.from([255,216,255,192,0,11,8,0,1,0,1,1,1,17,0,255,218,0,8,1,1,0,0,63,0,1,2,3,255,217]);
const webp=Buffer.alloc(26);webp.write('RIFF');webp.writeUInt32LE(18,4);webp.write('WEBPVP8L',8);webp.writeUInt32LE(5,16);webp[20]=0x2f;webp.writeUInt32LE(19|(9<<14),21);
const normalized=photos.normalizeCommercialPhotos([photo(),photo(jpeg,'image/jpeg','back.jpeg'),photo(webp,'image/webp','side.webp'),photo(png(2,2))]);
assert(Object.isFrozen(normalized));assert(normalized.every(Object.isFrozen));
assert.deepEqual(normalized.map(value=>[value.name,value.width,value.height,value.sortOrder]),[['commercial-photo-1.png',1,1,0],['commercial-photo-2.jpg',1,1,1],['commercial-photo-3.webp',20,10,2],['commercial-photo-4.png',2,2,3]]);
assert.equal(normalized[0].sha256,createHash('sha256').update(png()).digest('hex'));
assert.deepEqual(photos.normalizeCommercialPhotos([]),[]);
const maximum=png(1,1,photos.maxCommercialPhotoBytes),fourMaximum=Array.from({length:4},()=>photo(maximum));
assert.equal(photos.normalizeCommercialPhotos(fourMaximum).reduce((sum,value)=>sum+value.bytes.length,0),photos.maxCommercialPhotoTotalBytes);
for(const value of [
 undefined,{},[photo(),photo(),photo(),photo(),photo()],
 [photo(Buffer.from('<svg/>'),'image/svg+xml','home.svg')],
 [photo(jpeg,'image/png')],[photo(png(),'image/jpeg')],
 [photo(png(12001,1))],[photo(png(7000,7000))],[photo(png(1,1,photos.maxCommercialPhotoBytes+1))],
 [{...photo(),name:'../home.png'}],[{...photo(),name:'home\n.png'}],
 [{...photo(),base64:photo().base64+'\n'}],[{...photo(),base64:'data:image/png;base64,'+photo().base64}],
 [{...photo(),base64:'AB=='}],[photo(png().subarray(0,-1))],
 [photo(Buffer.concat([jpeg,Buffer.from('trailing')]),'image/jpeg')],
])assert.throws(()=>photos.normalizeCommercialPhotos(value));

(async()=>{
 const assessmentId='a'.repeat(48),stored=[];let parentExists=true;
 const sql=(strings,...values)=>{
  const statement=strings.join('?').replace(/\s+/g,' ').trim();
  if(statement.startsWith('SELECT id FROM samson_commercial_assessments')){assert.match(statement,/FOR UPDATE$/);assert.equal(values[0],assessmentId);return parentExists?[{id:assessmentId}]:[]}
  if(statement.startsWith('SELECT id,sort_order,mime,octet_length(bytes)')){
   assert.match(statement,/FROM samson_commercial_photos WHERE assessment_id=/);assert.equal(values[0],assessmentId);
   return stored.map(value=>({...value,size_bytes:value.bytes.length}));
  }
  assert.match(statement,/^INSERT INTO samson_commercial_photos\(/);
  const [id,assessment_id,sort_order,mime,bytes,sha256]=values;
  assert.equal(assessment_id,assessmentId);assert(!stored.some(value=>value.sort_order===sort_order));
  stored.push({id,assessment_id,sort_order,mime,bytes,sha256,created_at:'2026-12-12T14:00:00Z'});return [];
 };
 const first=await photos.storeCommercialPhotos(sql,assessmentId,normalized);
 assert.deepEqual(await photos.storeCommercialPhotos(sql,assessmentId,normalized),first);assert.equal(stored.length,4);
 assert(first.every(value=>/^[a-f0-9]{48}$/.test(value.id)&&!Object.hasOwn(value,'bytes')&&!Object.hasOwn(value,'base64')&&!Object.hasOwn(value,'url')));
 assert.deepEqual(await photos.listCommercialPhotoMetadata(sql,assessmentId),first);
 await assert.rejects(photos.storeCommercialPhotos(sql,assessmentId,normalized.slice(0,3)),/different photos/);
 await assert.rejects(photos.storeCommercialPhotos(sql,assessmentId,photos.normalizeCommercialPhotos([photo(png(3,3)),photo(jpeg,'image/jpeg'),photo(webp,'image/webp'),photo(png(2,2))])),/different photos/);
 const changed=normalized.map(value=>({...value}));changed[0].sha256='b'.repeat(64);
 await assert.rejects(photos.storeCommercialPhotos(sql,assessmentId,changed),/changed before storage/);
 parentExists=false;await assert.rejects(photos.storeCommercialPhotos(sql,assessmentId,normalized),/not found/);
 await assert.rejects(photos.listCommercialPhotoMetadata(sql,'not-an-assessment'));
 const request=body=>new Request('https://estimate.example/api/checkout/commercial-estimate',{method:'POST',body});
 const encoded=JSON.stringify({photos:fourMaximum});assert(Buffer.byteLength(encoded)<photos.maxCommercialJsonBytes);
 assert.equal((await photos.boundedCommercialJson(request(encoded))).photos.length,4);
 await assert.rejects(photos.boundedCommercialJson(request('x'.repeat(photos.maxCommercialJsonBytes+1))),/too large/);
 await assert.rejects(photos.boundedCommercialJson(new Request('https://estimate.example',{method:'POST',headers:{'content-length':String(photos.maxCommercialJsonBytes+1)},body:'{}'})),/too large/);
 await assert.rejects(photos.boundedCommercialJson(request('{bad-json')));
 console.log('PASS: four private JPEG/PNG/WebP property photos, canonical filenames, image headers/dimensions, strict base64 and size bounds, parent lock, immutable retries, metadata-only reads and bounded JSON intake. No external calls.');
})().catch(error=>{console.error(error);process.exitCode=1});
