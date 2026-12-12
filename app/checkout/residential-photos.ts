import {createHash,randomBytes} from 'node:crypto';
import type postgres from 'postgres';
import {normalizePrivatePhotos,boundedPhotoJson,maxStorefrontPhotoBytes,type NormalizedStorefrontPhoto,type StorefrontPhotoMetadata,type StorefrontPhotoMime} from './storefront-photos';

export const maxResidentialPhotos=4;
export const maxResidentialPhotoBytes=maxStorefrontPhotoBytes;
export const maxResidentialPhotoTotalBytes=maxResidentialPhotos*maxResidentialPhotoBytes;
export const maxResidentialJsonBytes=5650000;
export type NormalizedResidentialPhoto=NormalizedStorefrontPhoto;
export type ResidentialPhotoMetadata=StorefrontPhotoMetadata;
type PhotoSql=postgres.Sql|postgres.TransactionSql;
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'} as const;
const photoName=(sortOrder:number,mime:StorefrontPhotoMime)=>'house-photo-'+(sortOrder+1)+'.'+extensions[mime];

export function normalizeResidentialPhotos(value:unknown):readonly NormalizedResidentialPhoto[]{
 return normalizePrivatePhotos(value,{maxPhotos:maxResidentialPhotos,namePrefix:'house-photo'});
}

export async function boundedResidentialJson(req:Request):Promise<unknown>{
 return boundedPhotoJson(req,maxResidentialJsonBytes,'estimate');
}

export async function listResidentialPhotoMetadata(sql:PhotoSql,estimateId:string):Promise<ResidentialPhotoMetadata[]>{
 if(!/^[a-f0-9]{48}$/.test(estimateId))throw Error('Use a valid estimate reference.');
 const rows=await sql`SELECT id,sort_order,mime,octet_length(bytes) AS size_bytes,sha256,created_at FROM samson_residential_photos WHERE estimate_id=${estimateId} ORDER BY sort_order`;
 return rows.map(row=>({id:row.id,name:photoName(row.sort_order,row.mime),mime:row.mime,sizeBytes:row.size_bytes,sha256:row.sha256,sortOrder:row.sort_order,createdAt:new Date(row.created_at).toISOString()}));
}

// Call inside the transaction that creates or verifies the estimate request.
export async function storeResidentialPhotos(sql:postgres.TransactionSql,estimateId:string,photos:readonly NormalizedResidentialPhoto[]):Promise<ResidentialPhotoMetadata[]>{
 if(!/^[a-f0-9]{48}$/.test(estimateId)||photos.length>maxResidentialPhotos)throw Error('Use a valid estimate and photo selection.');
 for(const [index,photo] of photos.entries()){
  if(photo.sortOrder!==index||!Object.hasOwn(extensions,photo.mime)||photo.name!==photoName(index,photo.mime)||!Buffer.isBuffer(photo.bytes)||!photo.bytes.length||photo.bytes.length>maxResidentialPhotoBytes||createHash('sha256').update(photo.bytes).digest('hex')!==photo.sha256)throw Error('The normalized photo changed before storage.');
 }
 const estimate=await sql`SELECT id FROM samson_residential_estimates WHERE id=${estimateId} FOR UPDATE`;
 if(estimate.length!==1)throw Error('The residential estimate was not found.');
 const existing=await listResidentialPhotoMetadata(sql,estimateId);
 if(existing.length){
  if(existing.length!==photos.length||existing.some((photo,index)=>photo.sortOrder!==index||photo.mime!==photos[index].mime||photo.sizeBytes!==photos[index].bytes.length||photo.sha256!==photos[index].sha256))throw Error('This estimate already contains different photos.');
  return existing;
 }
 for(const photo of photos){
  const id=randomBytes(24).toString('hex');
  await sql`INSERT INTO samson_residential_photos(id,estimate_id,sort_order,mime,bytes,sha256) VALUES(${id},${estimateId},${photo.sortOrder},${photo.mime},${photo.bytes},${photo.sha256})`;
 }
 return listResidentialPhotoMetadata(sql,estimateId);
}
