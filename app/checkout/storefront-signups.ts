import {createHash,randomBytes} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {prepareStorefrontSignup,type StorefrontSignup} from '../storefront-signup-model';

export async function createStorefrontSignup(input:unknown):Promise<StorefrontSignup>{
 const details=prepareStorefrontSignup(input);
 const fingerprint=createHash('sha256').update(JSON.stringify(details)).digest('hex');
 const record:StorefrontSignup={...details,id:randomBytes(24).toString('hex'),fingerprint,createdAt:new Date().toISOString(),status:'new'};
 const sql=sharedDatabase();
 const rows=await sql`
  INSERT INTO samson_storefront_signups(id,request_key,fingerprint,record,created_at)
  VALUES(${record.id},${record.requestKey},${record.fingerprint},${sql.json(record)},${record.createdAt})
  ON CONFLICT(request_key) DO UPDATE SET request_key=EXCLUDED.request_key
  WHERE samson_storefront_signups.fingerprint=EXCLUDED.fingerprint
  RETURNING record
 `;
 if(rows.length!==1)throw Error('This signup reference belongs to different details. Refresh the form before submitting changed selections.');
 return rows[0].record as StorefrontSignup;
}

export async function listStorefrontSignups():Promise<StorefrontSignup[]>{
 const sql=sharedDatabase();
 const rows=await sql`SELECT record FROM samson_storefront_signups ORDER BY created_at DESC,id DESC LIMIT 200`;
 return rows.map(row=>row.record as StorefrontSignup);
}
