import {guardCheckout,privateHeaders} from '../../../checkout/security';
import {validPlanAccess} from '../../../checkout/enrollment-access';
import {sharedDatabase} from '../../../zoho-trial/runtime-store';
import {squareEstimateCustomerStatus} from '../../../checkout/square-estimate-sync';
export const runtime='nodejs';
export async function GET(req:Request){try{
 await guardCheckout(req);const params=new URL(req.url).searchParams,id=params.get('id')||'';
 if(!validPlanAccess('commercial-review',id,req.headers.get('x-samson-commercial-review-access')))throw Error();
 const sql=sharedDatabase(),rows=await sql`SELECT record,notification_status,notification_sent_at FROM samson_commercial_assessments WHERE id=${id}`;if(rows.length!==1)throw Error();
 const photo=params.get('photo');
 if(photo){if(!/^[a-f0-9]{48}$/.test(photo))throw Error();const images=await sql`SELECT mime,bytes FROM samson_commercial_photos WHERE assessment_id=${id} AND id=${photo}`;if(images.length!==1)throw Error();return new Response(new Uint8Array(images[0].bytes),{headers:{...privateHeaders,'Content-Type':images[0].mime,'X-Content-Type-Options':'nosniff','Content-Disposition':'inline'}})}
 const photos=await sql`SELECT id,mime,sort_order FROM samson_commercial_photos WHERE assessment_id=${id} ORDER BY sort_order`;
 return Response.json({assessment:rows[0].record,photos,notificationStatus:rows[0].notification_status,squareCustomer:await squareEstimateCustomerStatus('commercial',id,sql)},{headers:privateHeaders});
 }catch{return Response.json({error:'This private commercial assessment review could not be opened. Use the link in your Samson notification email.'},{status:403,headers:privateHeaders})}}
