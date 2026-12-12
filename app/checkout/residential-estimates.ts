import {createHash,randomBytes} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {prepareResidentialEstimate,type ResidentialEstimate} from '../residential-estimate/estimate-model';
import type {EstimateNotificationStatus} from './estimate-notifications';

export type ResidentialEstimateWithNotification=ResidentialEstimate&{
 notificationStatus?:EstimateNotificationStatus;
 notificationAttempts?:number;
 notificationLastError?:string;
 notificationSentAt?:string;
};

export async function createResidentialEstimate(input:unknown):Promise<ResidentialEstimate>{
 const details=prepareResidentialEstimate(input);
 const fingerprint=createHash('sha256').update(JSON.stringify(details)).digest('hex');
 const record:ResidentialEstimate={...details,id:randomBytes(24).toString('hex'),fingerprint,createdAt:new Date().toISOString(),status:'new'};
 const sql=sharedDatabase();
 const rows=await sql`
  INSERT INTO samson_residential_estimates(id,request_key,fingerprint,record,created_at)
  VALUES(${record.id},${record.requestKey},${record.fingerprint},${sql.json(record)},${record.createdAt})
  ON CONFLICT(request_key) DO UPDATE SET request_key=EXCLUDED.request_key
  WHERE samson_residential_estimates.fingerprint=EXCLUDED.fingerprint
  RETURNING record
 `;
 if(rows.length!==1)throw Error('This request reference belongs to different details. Refresh the form before submitting changed details.');
 return rows[0].record as ResidentialEstimate;
}

export async function listResidentialEstimates():Promise<ResidentialEstimateWithNotification[]>{
 const sql=sharedDatabase();
 const rows=await sql`SELECT record,notification_status,notification_attempts,notification_last_error,notification_sent_at FROM samson_residential_estimates ORDER BY created_at DESC,id DESC LIMIT 200`;
 return rows.map(row=>({...row.record,notificationStatus:row.notification_status,notificationAttempts:row.notification_attempts,notificationLastError:row.notification_last_error||undefined,notificationSentAt:row.notification_sent_at?new Date(row.notification_sent_at).toISOString():undefined}) as ResidentialEstimateWithNotification);
}
