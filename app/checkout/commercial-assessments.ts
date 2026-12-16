import {createHash,randomBytes} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {prepareCommercialAssessment,type CommercialAssessment} from '../commercial-assessment/assessment-model';
import {storeCommercialPhotos,type NormalizedCommercialPhoto} from './commercial-photos';
import type {EstimateNotificationStatus} from './estimate-notifications';
import {queueSquareEstimateSync} from './square-estimate-sync';

export async function createCommercialAssessment(input:unknown,photos:readonly NormalizedCommercialPhoto[]=[]):Promise<CommercialAssessment>{
 const details=prepareCommercialAssessment(input);
 const fingerprint=createHash('sha256').update(JSON.stringify(photos.length?{...details,photos:photos.map(photo=>({sha256:photo.sha256,mime:photo.mime,size:photo.bytes.length}))}:details)).digest('hex');
 const record:CommercialAssessment={...details,id:randomBytes(24).toString('hex'),fingerprint,createdAt:new Date().toISOString(),status:'new'};
 const sql=sharedDatabase();
 const insert=async(tx:typeof sql)=>{const rows=await tx`
  INSERT INTO samson_commercial_assessments(id,request_key,fingerprint,record,created_at)
  VALUES(${record.id},${record.requestKey},${record.fingerprint},${tx.json(record)},${record.createdAt})
  ON CONFLICT(request_key) DO UPDATE SET request_key=EXCLUDED.request_key
  WHERE samson_commercial_assessments.fingerprint=EXCLUDED.fingerprint
  RETURNING record
 `;
 if(rows.length!==1)throw Error('This request reference belongs to different details. Refresh the form before submitting changed details.');
 return rows[0].record as CommercialAssessment;};
 return sql.begin(async tx=>{const saved=await insert(tx as unknown as typeof sql);if(photos.length)await storeCommercialPhotos(tx,saved.id,photos);await queueSquareEstimateSync('commercial',saved,tx as unknown as typeof sql,saved.id===record.id);return saved}) as Promise<CommercialAssessment>;
}

export async function listCommercialAssessments():Promise<(CommercialAssessment&{notificationStatus:EstimateNotificationStatus;notificationAttempts:number})[]>{
 const rows=await sharedDatabase()`SELECT record,notification_status,notification_attempts FROM samson_commercial_assessments ORDER BY created_at DESC,id DESC LIMIT 200`;
 return rows.map(row=>({...row.record,notificationStatus:row.notification_status,notificationAttempts:row.notification_attempts}));
}
