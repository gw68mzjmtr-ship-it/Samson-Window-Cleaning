import {createHash} from 'node:crypto';
import {sharedDatabase} from '../zoho-trial/runtime-store';
import {withSignupLock,readSignup,type EnrollmentSql} from './enrollment-store';
import {squareContactIdentity,withIdentityLocks,squareCustomerSyncEnabled,type SquareCustomerSyncStatus} from './square-customer-sync';
import {SquareCustomerDirectory,SquareCustomerDirectoryReviewError,type SquareDirectoryContact} from './square-customer-directory';
import type {ResidentialEstimate} from '../residential-estimate/estimate-model';
import type {CommercialAssessment} from '../commercial-assessment/assessment-model';
import {residentialConsentForScope,commercialConsentForScope} from '../estimate-square-consent';
import {exteriorEstimateService} from '../estimate-services';

export type SquareEstimateKind='residential'|'commercial';
type Lead=ResidentialEstimate|CommercialAssessment;
type Options={sql?:EnrollmentSql;directory?:SquareCustomerDirectory;enabled?:boolean;now?:()=>number};
type Row={source_kind:SquareEstimateKind;source_id:string;fingerprint:string;status:Exclude<SquareCustomerSyncStatus,'none'>;account_key:string|null;identity_key:string|null;customer_id:string|null;attempts:number;next_at:string;synced_at:string|null;last_error:string|null};
const sources={residential:'samson_residential_estimates',commercial:'samson_commercial_assessments'} as const;
const validId=(id:string)=>typeof id==='string'&&/^[a-f0-9]{48}$/.test(id);
const validCustomer=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_:\-]{1,192}$/.test(id);
function requireSource(kind:SquareEstimateKind,id:string){if(!Object.hasOwn(sources,kind)||!validId(id))throw Error('Invalid estimate request')}
export const squareEstimateSyncEnabled=()=>squareCustomerSyncEnabled()&&process.env.SAMSON_SQUARE_ESTIMATE_SYNC==='1';
export function squareEstimateSource(kind:SquareEstimateKind,id:string){requireSource(kind,id);return createHash('sha256').update('samson-square-estimate-source-v1:'+kind+':'+id).digest('hex').slice(0,48)}
export function squareEstimateConsent(kind:SquareEstimateKind,record:Lead){
 const consent=kind==='residential'?residentialConsentForScope(record.scope):commercialConsentForScope(record.scope);
 return !!consent&&record.contactConsent===true&&record.consentVersion===consent.version&&record.consentText===consent.text;
}
export function squareEstimateContact(kind:SquareEstimateKind,record:Lead):SquareDirectoryContact{
 requireSource(kind,record.id);
 if(kind==='residential')return SquareCustomerDirectory.normalizeContact((record as ResidentialEstimate).customer);
 const lead=record as CommercialAssessment;
 // The assessment asks for a freeform site address. Do not invent city/state/ZIP.
 return SquareCustomerDirectory.normalizeContact({name:lead.name,businessName:lead.organization,email:lead.email,phone:lead.phone,address:{address_line_1:lead.address,country:'US'}});
}
function safeNote(value:string){return value.replace(/(?:\d[ -]?){13,19}/g,'(number omitted)').replace(/\b(?:(?:access|token|key)=|(?:cnon|ccof|verf):)\S*/gi,'(private detail omitted)').replace(/(?:https?:\/\/|www\.|\/\/)[^\s<>]+/gi,'[link retained in private request]').replace(/\/(?:storefront\/(?:review|enroll)|residential-estimate\/review|commercial-assessment\/review)[^\s<>]*/gi,'[private link omitted]').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g,' ')}
export function squareEstimateSummary(kind:SquareEstimateKind,record:Lead){
 requireSource(kind,record.id);
 const header=[kind==='residential'?'Residential one-time estimate requested.':'Commercial / HOA assessment requested.','Unpriced lead; not booked or paid. No Subscription or card authorization.','Submitted '+record.createdAt+'; request '+record.id+'.'];
 const lines=kind==='residential'?(()=>{const lead=record as ResidentialEstimate;return ['Contact: '+lead.customer.name,'Service address: '+[lead.customer.street,lead.customer.city,lead.customer.state,lead.customer.zip].join(', '),'Requested scope: '+(exteriorEstimateService(lead.scope)?.label||lead.scope),'Property details: '+lead.details]})():(()=>{const lead=record as CommercialAssessment;return ['Contact: '+lead.name,'Organization / HOA: '+lead.organization,'Property / site: '+lead.address,'Property type: '+lead.type,'Buildings: '+lead.buildings,'Requested scope: '+lead.scope,'Requested frequency: '+lead.frequency,'Timing: '+lead.timing,'Contact role: '+lead.role,'Request details: '+lead.details,...(lead.media?['Photo/video links provided; retained in private request.']:[])]})();
 const note=safeNote([...header,...lines,'Full request and any photos remain in Samson’s private review.'].join('\n'));
 return note.length<=5900?note:note.slice(0,5800)+'\n[Excerpt only; full details retained in private request.]';
}
export async function queueSquareEstimateSync(kind:SquareEstimateKind,record:Lead,sql:EnrollmentSql,newlyInserted=false){
 requireSource(kind,record.id);
 // Preserve the consented job during a delivery pause. It cannot leave
 // the website until both flags are on. No historical sweep.
 if((!newlyInserted&&!squareEstimateSyncEnabled())||!squareEstimateConsent(kind,record))return;
 await sql`INSERT INTO samson_square_estimate_sync(source_kind,source_id,residential_id,commercial_id,fingerprint) VALUES(${kind},${record.id},${kind==='residential'?record.id:null},${kind==='commercial'?record.id:null},${record.fingerprint}) ON CONFLICT(source_kind,source_id) DO NOTHING`;
}
async function readRow(kind:SquareEstimateKind,id:string,sql:EnrollmentSql):Promise<Row|null>{requireSource(kind,id);const rows=await sql`SELECT * FROM samson_square_estimate_sync WHERE source_kind=${kind} AND source_id=${id}`;return rows.length===1?rows[0] as Row:null}
export async function squareEstimateCustomerStatus(kind:SquareEstimateKind,id:string,sql:EnrollmentSql=sharedDatabase()){
 const row=await readRow(kind,id,sql);if(!row)return {status:'none' as const};
 return {status:row.status,...(row.status==='synced'&&validCustomer(row.customer_id)?{customerId:row.customer_id}:{}),...(row.synced_at?{syncedAt:new Date(row.synced_at).toISOString()}:{}),...(row.last_error?{notice:row.last_error}:{})};
}
async function readLead(kind:SquareEstimateKind,id:string,sql:EnrollmentSql):Promise<Lead>{
 const rows=await sql`SELECT record FROM ${sql(sources[kind])} WHERE id=${id}`;if(rows.length!==1)throw new SquareCustomerDirectoryReviewError('binding_missing');return rows[0].record as Lead;
}
async function syncLocked(kind:SquareEstimateKind,id:string,sql:EnrollmentSql,directory:SquareCustomerDirectory,now:()=>number){
 const row=await readRow(kind,id,sql);if(!row||['synced','review_required'].includes(row.status)||Date.parse(String(row.next_at))>now())return;
 const attempts=row.attempts+1;
 try{
  const record=await readLead(kind,id,sql);
  if(row.source_kind!==kind||row.source_id!==id||record.id!==id||record.fingerprint!==row.fingerprint||!squareEstimateConsent(kind,record)||attempts>10)throw new SquareCustomerDirectoryReviewError('binding_changed');
  await sql`UPDATE samson_square_estimate_sync SET status='syncing',attempts=${attempts},next_at=${new Date(now()+120000).toISOString()},last_error=NULL WHERE source_kind=${kind} AND source_id=${id}`;
  await directory.confirmCapabilities();
  const contact=squareEstimateContact(kind,record),{emailKey,phoneKey,identityKey}=squareContactIdentity(contact),accountKey=directory.accountKey,source=squareEstimateSource(kind,id);
  if(row.account_key&&(row.account_key!==accountKey||row.identity_key!==identityKey))throw new SquareCustomerDirectoryReviewError('binding_changed');
  await withIdentityLocks(sql,accountKey,[emailKey,phoneKey],async()=>{
   const conflicts=await sql`SELECT identity_key FROM samson_square_customer_identities WHERE account_key=${accountKey} AND (email_key=${emailKey} OR phone_key=${phoneKey}) AND identity_key<>${identityKey}`;
   if(conflicts.length)throw new SquareCustomerDirectoryReviewError('identity_conflict');
   await sql`INSERT INTO samson_square_customer_identities(account_key,identity_key,email_key,phone_key,create_source_id,create_contact) VALUES(${accountKey},${identityKey},${emailKey},${phoneKey},${source},${sql.json(contact)}) ON CONFLICT(account_key,identity_key) DO NOTHING`;
   await sql`UPDATE samson_square_estimate_sync SET account_key=${accountKey},identity_key=${identityKey} WHERE source_kind=${kind} AND source_id=${id}`;
   const identities=await sql`SELECT customer_id,create_source_id,create_attempted_at::text AS create_attempted_at,create_contact FROM samson_square_customer_identities WHERE account_key=${accountKey} AND identity_key=${identityKey}`;
   if(identities.length!==1||!validId(identities[0].create_source_id))throw new SquareCustomerDirectoryReviewError('binding_missing');
   const identity=identities[0];let linkedId=identity.customer_id;
   if(!linkedId){
    const firstAttempt=identity.create_attempted_at?Date.parse(identity.create_attempted_at):now();
    if(!Number.isFinite(firstAttempt))throw new SquareCustomerDirectoryReviewError('binding_changed');
    if(!identity.create_attempted_at)await sql`UPDATE samson_square_customer_identities SET create_attempted_at=${new Date(firstAttempt).toISOString()} WHERE account_key=${accountKey} AND identity_key=${identityKey} AND create_attempted_at IS NULL`;
    const originalContact=identity.create_contact??(await readSignup(identity.create_source_id,sql)).customer;
    if(squareContactIdentity(originalContact).identityKey!==identityKey)throw new SquareCustomerDirectoryReviewError('binding_changed');
    linkedId=(await directory.resolveCustomer(identity.create_source_id,originalContact,{allowCreate:now()-firstAttempt<86400000})).customerId;
    if(!validCustomer(linkedId))throw new SquareCustomerDirectoryReviewError('binding_missing');
    await sql`UPDATE samson_square_customer_identities SET customer_id=${linkedId} WHERE account_key=${accountKey} AND identity_key=${identityKey} AND customer_id IS NULL`;
   }
   await directory.verifyCustomer(linkedId,contact);
   await sql`UPDATE samson_square_estimate_sync SET account_key=${accountKey},identity_key=${identityKey},customer_id=${linkedId} WHERE source_kind=${kind} AND source_id=${id}`;
   await directory.appendSignupNote(linkedId,source,contact,squareEstimateSummary(kind,record));
   await sql`UPDATE samson_square_estimate_sync SET status='synced',synced_at=${new Date(now()).toISOString()},last_error=NULL WHERE source_kind=${kind} AND source_id=${id}`;
  });
 }catch(error){
  const review=error instanceof SquareCustomerDirectoryReviewError||attempts>=10;
  await sql`UPDATE samson_square_estimate_sync SET status=${review?'review_required':'queued'},next_at=${new Date(now()+Math.min(3600000,60000*2**(attempts-1))).toISOString()},last_error=${review?'Square estimate contact needs owner review. The request remains saved; no booking or billing was started.':'Square estimate contact sync will retry. The request remains saved; no booking or billing was started.'} WHERE source_kind=${kind} AND source_id=${id}`;
 }
}
export async function syncSquareEstimate(kind:SquareEstimateKind,id:string,options:Options={}){
 requireSource(kind,id);if(!(options.enabled??squareEstimateSyncEnabled()))return;
 const directory=options.directory??new SquareCustomerDirectory(),now=options.now??Date.now;
 if(options.sql)return syncLocked(kind,id,options.sql,directory,now);
 return withSignupLock(squareEstimateSource(kind,id),sql=>syncLocked(kind,id,sql,directory,now));
}
export async function drainSquareEstimateSync(options:Options={}){
 if(!(options.enabled??squareEstimateSyncEnabled()))return {configured:false};
 const sql=options.sql??sharedDatabase(),rows=await sql`SELECT source_kind,source_id FROM samson_square_estimate_sync WHERE status IN ('queued','syncing') AND next_at<=now() ORDER BY next_at,source_kind,source_id LIMIT 5`;
 for(const row of rows)try{requireSource(row.source_kind,row.source_id);await withSignupLock(squareEstimateSource(row.source_kind,row.source_id),locked=>syncLocked(row.source_kind,row.source_id,locked,options.directory??new SquareCustomerDirectory(),options.now??Date.now),sql)}catch{console.warn('A Square estimate contact sync is waiting for review or retry.')}
 return {configured:true,checked:rows.length};
}
