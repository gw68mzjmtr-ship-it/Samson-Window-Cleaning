import {createHmac,timingSafeEqual} from 'node:crypto';
import {checkoutOrigin} from './security';

function key(){const value=process.env.SAMSON_CHECKOUT_ACCESS_KEY;if(!value||value.length<43)throw Error('Secure plan access is not configured');return value}
function signature(purpose:string,id:string,expiry:string){return createHmac('sha256',key()).update('samson-approved-plan-v1:'+purpose+':'+id+':'+expiry).digest()}
function access(purpose:string,id:string,now=Date.now()){
 if(!/^[a-f0-9]{48}$/.test(id))throw Error('Invalid request reference');
 const expiry=String(Math.floor(now/1000)+7*86400);return expiry+'.'+signature(purpose,id,expiry).toString('base64url');
}
export function validPlanAccess(purpose:'review'|'enrollment'|'email'|'residential-review'|'commercial-review',id:string,value:string|null,now=Date.now()){
 if(!/^[a-f0-9]{48}$/.test(id)||!value||!/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(value))return false;
 const [expiry,provided]=value.split('.');if(Number(expiry)<now/1000||Number(expiry)>now/1000+8*86400)return false;
 const actual=Buffer.from(provided,'base64url'),expected=signature(purpose,id,expiry);return actual.length===expected.length&&actual.toString('base64url')===provided&&timingSafeEqual(actual,expected);
}
export function reviewLink(id:string,now=Date.now()){return checkoutOrigin()+'/storefront/review#id='+id+'&access='+access('review',id,now)}
export function enrollmentLink(id:string,now=Date.now()){return checkoutOrigin()+'/storefront/enroll?id='+id+'#access='+access('enrollment',id,now)}
// This purpose-specific capability is sent only from the server to the mail relay.
export function agreementEmailAccess(id:string,now=Date.now()){return access('email',id,now)}
export function residentialReviewLink(id:string,now=Date.now()){return checkoutOrigin()+'/residential-estimate/review#id='+id+'&access='+access('residential-review',id,now)}
export function commercialReviewLink(id:string,now=Date.now()){return checkoutOrigin()+'/commercial-assessment/review#id='+id+'&access='+access('commercial-review',id,now)}
