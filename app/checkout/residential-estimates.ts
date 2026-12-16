import {createHash,randomBytes} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {prepareResidentialEstimate,type ResidentialEstimate} from '../residential-estimate/estimate-model';
import type {EstimateNotificationStatus} from './estimate-notifications';
import {storeResidentialPhotos,type NormalizedResidentialPhoto} from './residential-photos';
import {queueSquareEstimateSync} from './square-estimate-sync';

export type ResidentialEstimateWithNotification=ResidentialEstimate&{
 notificationStatus?:EstimateNotificationStatus;
 notificationAttempts?:number;
 notificationLastError?:string;
 notificationSentAt?:string;
};

export async function createResidentialEstimate(input:unknown,photos:readonly NormalizedResidentialPhoto[]=[]):Promise<ResidentialEstimate>{
 const details=prepareResidentialEstimate(input);
 const fingerprint=createHash('sha256').update(JSON.stringify(photos.length?{...details,photos:photos.map(photo=>({sha256:photo.sha256,mime:photo.mime,size:photo.bytes.length}))}:details)).digest('hex');
 const record:ResidentialEstimate={...details,id:randomBytes(24).toString('hex'),fingerprint,createdAt:new Date().toISOString(),status:'new'};
 const sql=sharedDatabase();
 const insert=async(tx:typeof sql)=>{const rows=await tx`
  INSERT INTO samson_residential_estimates(id,request_key,fingerprint,record,created_at)
  VALUES(${record.id},${record.requestKey},${record.fingerprint},${tx.json(record)},${record.createdAt})
  ON CONFLICT(request_key) DO UPDATE SET request_key=EXCLUDED.request_key
  WHERE samson_residential_estimates.fingerprint=EXCLUDED.fingerprint
  RETURNING record
 `;
 if(rows.length!==1)throw Error('This request reference belongs to different details. Refresh the form before submitting changed details.');
 return rows[0].record as ResidentialEstimate;};
 return sql.begin(async tx=>{const saved=await insert(tx as unknown as typeof sql);if(photos.length)await storeResidentialPhotos(tx,saved.id,photos);await queueSquareEstimateSync('residential',saved,tx as unknown as typeof sql,saved.id===record.id);return saved}) as Promise<ResidentialEstimate>;
}

export async function listResidentialEstimates():Promise<ResidentialEstimateWithNotification[]>{
 const sql=sharedDatabase();
 const rows=await sql`SELECT record,notification_status,notification_attempts,notification_last_error,notification_sent_at FROM samson_residential_estimates ORDER BY created_at DESC,id DESC LIMIT 200`;
 return rows.map(row=>({...row.record,notificationStatus:row.notification_status,notificationAttempts:row.notification_attempts,notificationLastError:row.notification_last_error||undefined,notificationSentAt:row.notification_sent_at?new Date(row.notification_sent_at).toISOString():undefined}) as ResidentialEstimateWithNotification);
}
