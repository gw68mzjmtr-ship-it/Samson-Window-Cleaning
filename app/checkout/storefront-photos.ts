import {createHash,randomBytes} from 'node:crypto';
import type postgres from 'postgres';

export const maxStorefrontPhotos=3;
export const maxStorefrontPhotoBytes=1048576;
export const maxStorefrontPhotoTotalBytes=3145728;
export const maxSignupJsonBytes=4250000;
const maxDimension=12000,maxPixels=40000000;
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'} as const;
export type StorefrontPhotoMime=keyof typeof extensions;
export type StorefrontPhotoInput={name:string;mime:StorefrontPhotoMime;base64:string};
export type NormalizedStorefrontPhoto=Readonly<{name:string;mime:StorefrontPhotoMime;bytes:Buffer;sha256:string;width:number;height:number;sortOrder:number}>;
export type StorefrontPhotoMetadata={id:string;name:string;mime:StorefrontPhotoMime;sizeBytes:number;sha256:string;sortOrder:number;createdAt:string};
type PhotoSql=postgres.Sql|postgres.TransactionSql;

function photoName(sortOrder:number,mime:StorefrontPhotoMime){
 return 'storefront-photo-'+(sortOrder+1)+'.'+extensions[mime];
}

function pngDimensions(bytes:Buffer){
 if(bytes.length<45||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Use a valid PNG photo.');
 let offset=8,width=0,height=0,hasImage=false,hasEnd=false;
 while(offset+12<=bytes.length){
  const length=bytes.readUInt32BE(offset),end=offset+12+length;
  if(end>bytes.length)throw Error('The PNG photo is incomplete.');
  const type=bytes.toString('latin1',offset+4,offset+8);
  if(!/^[A-Za-z]{4}$/.test(type)||['acTL','fcTL','fdAT'].includes(type))throw Error('Use a still PNG photo.');
  let crc=0xffffffff;
  for(let i=offset+4;i<end-4;i++){
   crc^=bytes[i];
   for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  if(((crc^0xffffffff)>>>0)!==bytes.readUInt32BE(end-4))throw Error('The PNG photo is damaged.');
  if(offset===8){
   if(type!=='IHDR'||length!==13)throw Error('The PNG header is invalid.');
   width=bytes.readUInt32BE(offset+8);height=bytes.readUInt32BE(offset+12);
   const depth=bytes[offset+16],color=bytes[offset+17];
   const depths:Record<number,number[]>={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
   if(!depths[color]?.includes(depth)||bytes[offset+18]!==0||bytes[offset+19]!==0||bytes[offset+20]>1)throw Error('The PNG header is unsupported.');
  }else if(type==='IHDR')throw Error('The PNG contains multiple headers.');
  if(type==='IDAT')hasImage=true;
  offset=end;
  if(type==='IEND'){
   if(length!==0)throw Error('The PNG end marker is invalid.');
   hasEnd=true;break;
  }
 }
 if(!hasImage||!hasEnd||offset!==bytes.length)throw Error('Use a complete PNG photo.');
 return {width,height};
}

function jpegDimensions(bytes:Buffer){
 if(bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8)throw Error('Use a valid JPEG photo.');
 let offset=2,width=0,height=0,inScan=false,hasScan=false;
 while(offset<bytes.length){
  if(inScan){
   while(offset<bytes.length&&bytes[offset]!==0xff)offset++;
  }
  if(bytes[offset++]!==0xff)throw Error('The JPEG header is invalid.');
  while(bytes[offset]===0xff)offset++;
  const marker=bytes[offset++];
  if(inScan&&(marker===0||marker>=0xd0&&marker<=0xd7))continue;
  inScan=false;
  if(marker===0xd9){
   if(!hasScan||!width||offset!==bytes.length)throw Error('Use a complete JPEG photo.');
   return {width,height};
  }
  if(marker===0||marker===0xd8||marker===undefined||marker>=0xd0&&marker<=0xd7||offset+2>bytes.length)throw Error('The JPEG marker is invalid.');
  if(marker===1)continue;
  const length=bytes.readUInt16BE(offset);
  if(length<2||offset+length>bytes.length)throw Error('The JPEG photo is incomplete.');
  if([0xc0,0xc1,0xc2].includes(marker)){
   const components=bytes[offset+7];
   if(width||length<8||bytes[offset+2]!==8||!components||length!==8+components*3)throw Error('The JPEG frame is unsupported.');
   height=bytes.readUInt16BE(offset+3);width=bytes.readUInt16BE(offset+5);
  }
  if(marker===0xda){
   if(!width||length<6)throw Error('The JPEG scan is invalid.');
   hasScan=true;inScan=true;
  }
  offset+=length;
 }
 throw Error('Use a complete JPEG photo.');
}

function webpDimensions(bytes:Buffer){
 if(bytes.length<20||bytes.toString('latin1',0,4)!=='RIFF'||bytes.toString('latin1',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)throw Error('Use a valid WebP photo.');
 let offset=12,width=0,height=0,canvasWidth=0,canvasHeight=0;
 while(offset+8<=bytes.length){
  const type=bytes.toString('latin1',offset,offset+4),length=bytes.readUInt32LE(offset+4),data=offset+8,end=data+length;
  if(end+(length%2)>bytes.length||['ANIM','ANMF'].includes(type))throw Error('Use a complete still WebP photo.');
  if(type==='VP8X'){
   if(offset!==12||length!==10||bytes[data]&0xc3||bytes[data+1]||bytes[data+2]||bytes[data+3])throw Error('The WebP header is unsupported.');
   canvasWidth=bytes.readUIntLE(data+4,3)+1;canvasHeight=bytes.readUIntLE(data+7,3)+1;
  }
  if(type==='VP8 '){
   if(width||length<10||bytes[data]&1||bytes[data+3]!==0x9d||bytes[data+4]!==1||bytes[data+5]!==0x2a)throw Error('The WebP image header is invalid.');
   width=bytes.readUInt16LE(data+6)&0x3fff;height=bytes.readUInt16LE(data+8)&0x3fff;
  }
  if(type==='VP8L'){
   if(width||length<5||bytes[data]!==0x2f)throw Error('The WebP image header is invalid.');
   const bits=bytes.readUInt32LE(data+1);
   if(bits>>>29)throw Error('The WebP image version is unsupported.');
   width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;
  }
  offset=end+(length%2);
 }
 if(offset!==bytes.length||!width||canvasWidth&&(width!==canvasWidth||height!==canvasHeight))throw Error('The WebP dimensions are invalid.');
 return {width,height};
}

export function normalizePrivatePhotos(value:unknown,options:{maxPhotos:3|4;namePrefix:'storefront-photo'|'house-photo'|'commercial-photo'}):readonly NormalizedStorefrontPhoto[]{
 const {maxPhotos,namePrefix}=options;
 if(!Array.isArray(value)||value.length>maxPhotos)throw Error('Choose up to '+(maxPhotos===3?'three':'four')+' JPEG, PNG or WebP photos.');
 let total=0;
 return Object.freeze(value.map((entry,sortOrder)=>{
  if(!entry||typeof entry!=='object')throw Error('Choose a valid photo.');
  const photo=entry as Record<string,unknown>;
  if(typeof photo.name!=='string'||!photo.name.trim()||photo.name.length>160||/[\u0000-\u001f\u007f-\u009f/\\]/.test(photo.name)||photo.name==='.'||photo.name==='..')throw Error('Use a valid photo filename.');
  if(typeof photo.mime!=='string'||!Object.hasOwn(extensions,photo.mime))throw Error('Choose a JPEG, PNG or WebP photo.');
  const mime=photo.mime as StorefrontPhotoMime;
  if(typeof photo.base64!=='string'||!photo.base64||photo.base64.length%4!==0||photo.base64.length>4*Math.ceil(maxStorefrontPhotoBytes/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(photo.base64))throw Error('The photo encoding is invalid or too large.');
  const bytes=Buffer.from(photo.base64,'base64');
  if(!bytes.length||bytes.length>maxStorefrontPhotoBytes||bytes.toString('base64')!==photo.base64)throw Error('The photo encoding is invalid or too large.');
  total+=bytes.length;
  if(total>maxPhotos*maxStorefrontPhotoBytes)throw Error('Keep all photos within '+maxPhotos+' MB.');
  const dimensions=mime==='image/jpeg'?jpegDimensions(bytes):mime==='image/png'?pngDimensions(bytes):webpDimensions(bytes);
  if(dimensions.width<1||dimensions.height<1||dimensions.width>maxDimension||dimensions.height>maxDimension||dimensions.width*dimensions.height>maxPixels)throw Error('Resize the photo to at most 12,000 pixels per side and 40 megapixels.');
  return Object.freeze({name:namePrefix+'-'+(sortOrder+1)+'.'+extensions[mime],mime,bytes,sha256:createHash('sha256').update(bytes).digest('hex'),...dimensions,sortOrder});
 }));
}

export function normalizeStorefrontPhotos(value:unknown):readonly NormalizedStorefrontPhoto[]{
 return normalizePrivatePhotos(value,{maxPhotos:maxStorefrontPhotos,namePrefix:'storefront-photo'});
}

export async function boundedPhotoJson(req:Request,maxBytes:number,kind:'signup'|'estimate'|'assessment'):Promise<unknown>{
 const length=req.headers.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw Error('The '+kind+' request is too large.');
 const reader=req.body?.getReader();
 if(!reader)throw Error('The '+kind+' request body is missing.');
 const chunks:Uint8Array[]=[];
 let size=0;
 try{
  while(true){
   const result=await reader.read();
   if(result.done)break;
   size+=result.value.byteLength;
   if(size>maxBytes){await reader.cancel();throw Error('The '+kind+' request is too large.')}
   chunks.push(result.value);
  }
 }finally{reader.releaseLock()}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function boundedSignupJson(req:Request):Promise<unknown>{
 return boundedPhotoJson(req,maxSignupJsonBytes,'signup');
}

export async function listStorefrontPhotoMetadata(sql:PhotoSql,signupId:string):Promise<StorefrontPhotoMetadata[]>{
 if(!/^[a-f0-9]{48}$/.test(signupId))throw Error('Use a valid signup reference.');
 const rows=await sql`SELECT id,sort_order,mime,octet_length(bytes) AS size_bytes,sha256,created_at FROM samson_storefront_photos WHERE signup_id=${signupId} ORDER BY sort_order`;
 return rows.map(row=>({id:row.id,name:photoName(row.sort_order,row.mime),mime:row.mime,sizeBytes:row.size_bytes,sha256:row.sha256,sortOrder:row.sort_order,createdAt:new Date(row.created_at).toISOString()}));
}

// Call inside the same transaction that creates or verifies the signup record.
export async function storeStorefrontPhotos(sql:postgres.TransactionSql,signupId:string,photos:readonly NormalizedStorefrontPhoto[]):Promise<StorefrontPhotoMetadata[]>{
 if(!/^[a-f0-9]{48}$/.test(signupId)||photos.length>maxStorefrontPhotos)throw Error('Use a valid signup and photo selection.');
 for(const [index,photo] of photos.entries()){
  if(photo.sortOrder!==index||!Object.hasOwn(extensions,photo.mime)||photo.name!==photoName(index,photo.mime)||!Buffer.isBuffer(photo.bytes)||!photo.bytes.length||photo.bytes.length>maxStorefrontPhotoBytes||createHash('sha256').update(photo.bytes).digest('hex')!==photo.sha256)throw Error('The normalized photo changed before storage.');
 }
 const signup=await sql`SELECT id FROM samson_storefront_signups WHERE id=${signupId} FOR UPDATE`;
 if(signup.length!==1)throw Error('The storefront signup was not found.');
 const existing=await listStorefrontPhotoMetadata(sql,signupId);
 if(existing.length){
  if(existing.length!==photos.length||existing.some((photo,index)=>photo.sortOrder!==index||photo.mime!==photos[index].mime||photo.sizeBytes!==photos[index].bytes.length||photo.sha256!==photos[index].sha256))throw Error('This signup already contains different photos.');
  return existing;
 }
 for(const photo of photos){
  const id=randomBytes(24).toString('hex');
  await sql`INSERT INTO samson_storefront_photos(id,signup_id,sort_order,mime,bytes,sha256) VALUES(${id},${signupId},${photo.sortOrder},${photo.mime},${photo.bytes},${photo.sha256})`;
 }
 return listStorefrontPhotoMetadata(sql,signupId);
}
