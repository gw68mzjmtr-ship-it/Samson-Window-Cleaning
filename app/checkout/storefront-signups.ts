import {createHash,randomBytes} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {prepareStorefrontSignup,type StorefrontSignup} from '../storefront-signup-model';
import type {EstimateNotificationStatus} from './estimate-notifications';
import {storeStorefrontPhotos,type NormalizedStorefrontPhoto} from './storefront-photos';
import {queueSquareCustomerSync} from './square-customer-sync';

export type StorefrontSignupWithNotification=StorefrontSignup&{
 notificationStatus?:EstimateNotificationStatus;
 notificationAttempts?:number;
 notificationLastError?:string;
 notificationSentAt?:string;
};

export async function createStorefrontSignup(input:unknown,photos:readonly NormalizedStorefrontPhoto[]=[]):Promise<StorefrontSignup>{
 const details=prepareStorefrontSignup(input);
 const fingerprint=createHash('sha256').update(JSON.stringify(photos.length?{...details,photos:photos.map(photo=>({sha256:photo.sha256,mime:photo.mime,size:photo.bytes.length}))}:details)).digest('hex');
 const record:StorefrontSignup={...details,id:randomBytes(24).toString('hex'),fingerprint,createdAt:new Date().toISOString(),status:'new'};
 const sql=sharedDatabase();
 const insert=async(tx:typeof sql)=>{const rows=await tx`
  INSERT INTO samson_storefront_signups(id,request_key,fingerprint,record,created_at)
  VALUES(${record.id},${record.requestKey},${record.fingerprint},${tx.json(record)},${record.createdAt})
  ON CONFLICT(request_key) DO UPDATE SET request_key=EXCLUDED.request_key
  WHERE samson_storefront_signups.fingerprint=EXCLUDED.fingerprint
  RETURNING record
 `;
 if(rows.length!==1)throw Error('This signup reference belongs to different details. Refresh the form before submitting changed selections.');
 return rows[0].record as StorefrontSignup;};
 return sql.begin(async tx=>{const saved=await insert(tx as unknown as typeof sql);if(photos.length)await storeStorefrontPhotos(tx,saved.id,photos);await queueSquareCustomerSync(saved,tx as unknown as typeof sql,saved.id===record.id);return saved}) as Promise<StorefrontSignup>;
}

export async function listStorefrontSignups():Promise<StorefrontSignupWithNotification[]>{
 const sql=sharedDatabase();
 const rows=await sql`SELECT record,notification_status,notification_attempts,notification_last_error,notification_sent_at FROM samson_storefront_signups ORDER BY created_at DESC,id DESC LIMIT 200`;
 return rows.map(row=>({...row.record,notificationStatus:row.notification_status,notificationAttempts:row.notification_attempts,notificationLastError:row.notification_last_error||undefined,notificationSentAt:row.notification_sent_at?new Date(row.notification_sent_at).toISOString():undefined}) as StorefrontSignupWithNotification);
}
