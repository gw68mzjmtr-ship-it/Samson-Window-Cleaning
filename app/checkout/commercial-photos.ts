import {createHash,randomBytes} from 'node:crypto';
import type postgres from 'postgres';
import {normalizePrivatePhotos,boundedPhotoJson,maxStorefrontPhotoBytes,type NormalizedStorefrontPhoto,type StorefrontPhotoMetadata,type StorefrontPhotoMime} from './storefront-photos';

export const maxCommercialPhotos=4;
export const maxCommercialPhotoBytes=maxStorefrontPhotoBytes;
export const maxCommercialPhotoTotalBytes=maxCommercialPhotos*maxCommercialPhotoBytes;
export const maxCommercialJsonBytes=5650000;
export type NormalizedCommercialPhoto=NormalizedStorefrontPhoto;
export type CommercialPhotoMetadata=StorefrontPhotoMetadata;
type PhotoSql=postgres.Sql|postgres.TransactionSql;
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'} as const;
const photoName=(sortOrder:number,mime:StorefrontPhotoMime)=>'commercial-photo-'+(sortOrder+1)+'.'+extensions[mime];

export function normalizeCommercialPhotos(value:unknown):readonly NormalizedCommercialPhoto[]{
 return normalizePrivatePhotos(value,{maxPhotos:maxCommercialPhotos,namePrefix:'commercial-photo'});
}

export async function boundedCommercialJson(req:Request):Promise<unknown>{
 return boundedPhotoJson(req,maxCommercialJsonBytes,'assessment');
}

export async function listCommercialPhotoMetadata(sql:PhotoSql,assessmentId:string):Promise<CommercialPhotoMetadata[]>{
 if(!/^[a-f0-9]{48}$/.test(assessmentId))throw Error('Use a valid assessment reference.');
 const rows=await sql`SELECT id,sort_order,mime,octet_length(bytes) AS size_bytes,sha256,created_at FROM samson_commercial_photos WHERE assessment_id=${assessmentId} ORDER BY sort_order`;
 return rows.map(row=>({id:row.id,name:photoName(row.sort_order,row.mime),mime:row.mime,sizeBytes:row.size_bytes,sha256:row.sha256,sortOrder:row.sort_order,createdAt:new Date(row.created_at).toISOString()}));
}

// Call inside the transaction that creates or verifies the assessment request.
export async function storeCommercialPhotos(sql:postgres.TransactionSql,assessmentId:string,photos:readonly NormalizedCommercialPhoto[]):Promise<CommercialPhotoMetadata[]>{
 if(!/^[a-f0-9]{48}$/.test(assessmentId)||photos.length>maxCommercialPhotos)throw Error('Use a valid assessment and photo selection.');
 for(const [index,photo] of photos.entries()){
  if(photo.sortOrder!==index||!Object.hasOwn(extensions,photo.mime)||photo.name!==photoName(index,photo.mime)||!Buffer.isBuffer(photo.bytes)||!photo.bytes.length||photo.bytes.length>maxCommercialPhotoBytes||createHash('sha256').update(photo.bytes).digest('hex')!==photo.sha256)throw Error('The normalized photo changed before storage.');
 }
 const assessment=await sql`SELECT id FROM samson_commercial_assessments WHERE id=${assessmentId} FOR UPDATE`;
 if(assessment.length!==1)throw Error('The commercial assessment was not found.');
 const existing=await listCommercialPhotoMetadata(sql,assessmentId);
 if(existing.length){
  if(existing.length!==photos.length||existing.some((photo,index)=>photo.sortOrder!==index||photo.mime!==photos[index].mime||photo.sizeBytes!==photos[index].bytes.length||photo.sha256!==photos[index].sha256))throw Error('This assessment already contains different photos.');
  return existing;
 }
 for(const photo of photos){
  const id=randomBytes(24).toString('hex');
  await sql`INSERT INTO samson_commercial_photos(id,assessment_id,sort_order,mime,bytes,sha256) VALUES(${id},${assessmentId},${photo.sortOrder},${photo.mime},${photo.bytes},${photo.sha256})`;
 }
 return listCommercialPhotoMetadata(sql,assessmentId);
}
