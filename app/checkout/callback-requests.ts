import {createHash,randomBytes} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {prepareCallbackRequest,type CallbackRequest} from './callback-model';

// The queued notification is part of this one atomic insert. No estimate,
// customer-directory, booking, subscription or payment records are created.
export async function createCallbackRequest(input:unknown):Promise<CallbackRequest>{
 const details=prepareCallbackRequest(input);
 const fingerprint=createHash('sha256').update(JSON.stringify(details)).digest('hex');
 const record:CallbackRequest={...details,id:randomBytes(24).toString('hex'),fingerprint,createdAt:new Date().toISOString(),status:'new'};
 const sql=sharedDatabase();
 const rows=await sql`
  INSERT INTO samson_callback_requests(id,request_key,fingerprint,record,created_at)
  VALUES(${record.id},${record.requestKey},${record.fingerprint},${sql.json(record)},${record.createdAt})
  ON CONFLICT(request_key) DO UPDATE SET request_key=EXCLUDED.request_key
  WHERE samson_callback_requests.fingerprint=EXCLUDED.fingerprint
  RETURNING record
 `;
 if(rows.length!==1)throw Error('This callback reference belongs to different details.');
 return rows[0].record as CallbackRequest;
}
