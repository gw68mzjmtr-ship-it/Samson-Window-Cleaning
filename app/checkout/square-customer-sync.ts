import {createHash} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {readSignup,withSignupLock,type EnrollmentSql,type Enrollment} from './enrollment-store';
import type {StorefrontSignup} from '../storefront-signup-model';
import {SquareCustomerDirectory,SquareCustomerDirectoryReviewError,type SquareDirectoryContact} from './square-customer-directory';
import type {EnrollmentSquareCustomer} from './enrollment-square';
import {liveSquareConfig} from './square';

export type SquareCustomerSyncStatus='none'|'queued'|'syncing'|'synced'|'review_required';
type SyncRow={signup_id:string;fingerprint:string;status:Exclude<SquareCustomerSyncStatus,'none'>;account_key:string|null;identity_key:string|null;customer_id:string|null;attempts:number;next_at:string;synced_at:string|null;last_error:string|null};
type Options={sql?:EnrollmentSql;directory?:SquareCustomerDirectory;enabled?:boolean;now?:()=>number};
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const validId=(id:string)=>typeof id==='string'&&/^[a-f0-9]{48}$/.test(id);
const customerId=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_:\-]{1,192}$/.test(id);
export const squareCustomerSyncEnabled=()=>process.env.SAMSON_SQUARE_CUSTOMER_SYNC==='1';
export function squareContactIdentity(customer:EnrollmentSquareCustomer|SquareDirectoryContact){
 const contact=SquareCustomerDirectory.normalizeContact(customer),emailKey=digest('email:'+contact.email),phoneKey=digest('phone:'+contact.phone);
 return {contact,emailKey,phoneKey,identityKey:digest('samson-square-contact-v1:'+emailKey+':'+phoneKey)};
}
export async function queueSquareCustomerSync(signup:StorefrontSignup,sql:EnrollmentSql,newlyInserted=false){
 // The insert transaction may record a job during a delivery pause. Neither
 // the request handler nor the worker can contact Square while sync is off.
 if((!newlyInserted&&!squareCustomerSyncEnabled())||signup.contactConsent!==true||signup.selection.subscriptionConsent!==false)return;
 await sql`INSERT INTO samson_square_customer_sync(signup_id,fingerprint) VALUES(${signup.id},${signup.fingerprint}) ON CONFLICT(signup_id) DO NOTHING`;
}
async function syncRow(id:string,sql:EnrollmentSql):Promise<SyncRow|null>{
 if(!validId(id))throw Error('Invalid storefront request');
 const rows=await sql`SELECT * FROM samson_square_customer_sync WHERE signup_id=${id}`;return rows.length===1?rows[0] as SyncRow:null;
}
export async function squareCustomerSyncStatus(id:string,sql:EnrollmentSql=sharedDatabase()){
 const row=await syncRow(id,sql);
 if(!row)return {status:'none' as const};
 return {status:row.status,...(row.status==='synced'&&customerId(row.customer_id)?{customerId:row.customer_id}:{}),...(row.synced_at?{syncedAt:new Date(row.synced_at).toISOString()}:{}),...(row.last_error?{notice:row.last_error}:{})};
}
export async function withIdentityLocks<T>(sql:EnrollmentSql,accountKey:string,keys:string[],action:()=>Promise<T>){
 const held:string[]=[];
 try{
  for(const key of [...new Set(keys)].sort()){
   const value=accountKey+':'+key,[lock]=await sql`SELECT pg_try_advisory_lock(715235702,hashtext(${value})) AS held`;
   if(!lock?.held)throw Error('Another customer sync is running');held.push(value);
  }
  return await action();
 }finally{
  let failed=false;for(const key of held.reverse())try{await sql`SELECT pg_advisory_unlock(715235702,hashtext(${key}))`}catch{failed=true}
  if(failed)throw Error('Customer sync lock cleanup needs review');
 }
}
export function squareSignupSummary(signup:StorefrontSignup){
 const money=(value:number)=>(value/100).toFixed(2);
 const address=[signup.customer.street,signup.customer.city,signup.customer.state,signup.customer.zip].join(', ');
 // No photos, private links, billing authority or card data enter the directory.
 const note=['Original request ('+signup.createdAt+') — pending Samson approval. Not signed or paid.','Business: '+signup.customer.businessName,'Requested base estimate: $'+money(signup.estimate.monthlyCents)+'/month; one-time $'+money(signup.estimate.oneTimeCents)+'; first $'+money(signup.estimate.firstEstimateCents)+' before tax.',signup.estimate.services.join('; '),'Service address: '+address].join('\n')
  .replace(/(?:https?:\/\/|www\.|\/\/|\/(?:storefront|checkout|api)\/|\b(?:access|token|key)=|\b(?:cnon|ccof|verf):)\S*/gi,'(private detail omitted)')
  .replace(/(?:\d[ -]?){13,19}/g,'(number omitted)');
 return note.length<=5900?note:note.slice(0,5800)+'\n[Excerpt only; full details retained in private request.]';
}
async function syncLocked(id:string,sql:EnrollmentSql,directory:SquareCustomerDirectory,now:()=>number){
 const row=await syncRow(id,sql);if(!row||row.status==='synced'||row.status==='review_required')return;
 if(Date.parse(String(row.next_at))>now())return;
 const signup=await readSignup(id,sql);
 if(signup.id!==id||signup.contactConsent!==true||signup.selection.subscriptionConsent!==false||signup.fingerprint!==row.fingerprint){await sql`UPDATE samson_square_customer_sync SET status='review_required',last_error='The saved signup requires owner review before Square sync.' WHERE signup_id=${id}`;return}
 const attempts=row.attempts+1;
 if(attempts>10){await sql`UPDATE samson_square_customer_sync SET status='review_required',last_error='Square customer sync needs owner review after ten attempts.' WHERE signup_id=${id}`;return}
 await sql`UPDATE samson_square_customer_sync SET status='syncing',attempts=${attempts},next_at=${new Date(now()+120000).toISOString()},last_error=NULL WHERE signup_id=${id}`;
 try{
  await directory.confirmCapabilities();
  const {contact,emailKey,phoneKey,identityKey}=squareContactIdentity(signup.customer),accountKey=directory.accountKey;
  if(row.account_key&&(row.account_key!==accountKey||row.identity_key!==identityKey))throw new SquareCustomerDirectoryReviewError('binding_changed');
  await withIdentityLocks(sql,accountKey,[emailKey,phoneKey],async()=>{
   const conflicts=await sql`SELECT identity_key FROM samson_square_customer_identities WHERE account_key=${accountKey} AND (email_key=${emailKey} OR phone_key=${phoneKey}) AND identity_key<>${identityKey}`;
   if(conflicts.length)throw new SquareCustomerDirectoryReviewError('identity_conflict');
   await sql`INSERT INTO samson_square_customer_identities(account_key,identity_key,email_key,phone_key,create_source_id) VALUES(${accountKey},${identityKey},${emailKey},${phoneKey},${id}) ON CONFLICT(account_key,identity_key) DO NOTHING`;
   // Pin the destination before any remote create, including uncertain responses.
   await sql`UPDATE samson_square_customer_sync SET account_key=${accountKey},identity_key=${identityKey} WHERE signup_id=${id}`;
   const identities=await sql`SELECT customer_id,create_source_id,create_attempted_at::text AS create_attempted_at,create_contact FROM samson_square_customer_identities WHERE account_key=${accountKey} AND identity_key=${identityKey}`;
   if(identities.length!==1||!validId(identities[0].create_source_id))throw new SquareCustomerDirectoryReviewError('binding_missing');
   const identity=identities[0];let linkedId=identity.customer_id as string|undefined;
   if(!linkedId){
    const firstAttempt=identity.create_attempted_at?Date.parse(identity.create_attempted_at):now();
    if(!Number.isFinite(firstAttempt))throw new SquareCustomerDirectoryReviewError('binding_changed');
    if(!identity.create_attempted_at)await sql`UPDATE samson_square_customer_identities SET create_attempted_at=${new Date(firstAttempt).toISOString()} WHERE account_key=${accountKey} AND identity_key=${identityKey} AND create_attempted_at IS NULL`;
    // The creation body belongs to the original source even if a later request
    // has different services or an updated address. Retries retain the same key/body.
    const originalContact=identity.create_contact??(await readSignup(identity.create_source_id,sql)).customer;
    if(squareContactIdentity(originalContact).identityKey!==identityKey)throw new SquareCustomerDirectoryReviewError('binding_changed');
    const result=await directory.resolveCustomer(identity.create_source_id,originalContact,{allowCreate:now()-firstAttempt<86400000});
    linkedId=result.customerId;
    if(!customerId(linkedId))throw new SquareCustomerDirectoryReviewError('binding_missing');
    await sql`UPDATE samson_square_customer_identities SET customer_id=${linkedId} WHERE account_key=${accountKey} AND identity_key=${identityKey} AND customer_id IS NULL`;
   }
   await directory.verifyCustomer(linkedId,contact);
   // Save the provider ID before the sparse note update. A lost note response
   // retries the same marker; it never creates another directory customer.
   await sql`UPDATE samson_square_customer_sync SET account_key=${accountKey},identity_key=${identityKey},customer_id=${linkedId} WHERE signup_id=${id}`;
   await directory.appendSignupNote(linkedId,id,contact,squareSignupSummary(signup));
   await sql`UPDATE samson_square_customer_sync SET status='synced',synced_at=${new Date(now()).toISOString()},last_error=NULL WHERE signup_id=${id}`;
  });
 }catch(error){
  const review=error instanceof SquareCustomerDirectoryReviewError||attempts>=10;
  await sql`UPDATE samson_square_customer_sync SET status=${review?'review_required':'queued'},next_at=${new Date(now()+Math.min(3600000,60000*2**(attempts-1))).toISOString()},last_error=${review?'Square customer details need owner review. No billing was started.':'Square customer sync is waiting to retry. No billing was started.'} WHERE signup_id=${id}`;
 }
}
export async function syncStorefrontCustomer(id:string,options:Options={}){
 if(!(options.enabled??squareCustomerSyncEnabled()))return;
 const directory=options.directory??new SquareCustomerDirectory(),now=options.now??Date.now;
 if(options.sql)return syncLocked(id,options.sql,directory,now);
 return withSignupLock(id,sql=>syncLocked(id,sql,directory,now));
}
export async function drainSquareCustomerSync(options:Options={}){
 if(!(options.enabled??squareCustomerSyncEnabled()))return {configured:false};
 const sql=options.sql??sharedDatabase(),rows=await sql`SELECT signup_id FROM samson_square_customer_sync WHERE status IN ('queued','syncing') AND next_at<=now() ORDER BY next_at,signup_id LIMIT 5`;
 for(const row of rows)try{await withSignupLock(row.signup_id,locked=>syncLocked(row.signup_id,locked,options.directory??new SquareCustomerDirectory(),options.now??Date.now),sql)}catch{console.warn('A Square customer sync is waiting for review or retry.')}
 return {configured:true,checked:rows.length};
}
/** An immutable local signup, its synced row, and the identity mapping must agree. */
export async function verifiedSignupCustomer(record:Enrollment,sql:EnrollmentSql,accountKey=new SquareCustomerDirectory(liveSquareConfig()).accountKey){
 const row=await syncRow(record.signupId,sql);
 if(!row){
  if(record.requiresSignupLink)throw Error('The Square customer link needs owner review before payment.');
  return null; // historical enrollments predate directory sync
 }
 const signup=await readSignup(record.signupId,sql),identity=squareContactIdentity(record.customer);
 if(row.status!=='synced'||!customerId(row.customer_id)||row.account_key!==accountKey||row.identity_key!==identity.identityKey||row.fingerprint!==signup.fingerprint||signup.contactConsent!==true||squareContactIdentity(signup.customer).identityKey!==identity.identityKey)throw Error('The Square customer link needs owner review before payment.');
 const rows=await sql`SELECT customer_id FROM samson_square_customer_identities WHERE account_key=${accountKey} AND identity_key=${identity.identityKey}`;
 if(rows.length!==1||rows[0].customer_id!==row.customer_id||(record.customerId&&record.customerId!==row.customer_id))throw Error('The Square customer link needs owner review before payment.');
 return row.customer_id;
}
