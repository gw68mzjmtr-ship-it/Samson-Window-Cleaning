import {existsSync} from 'node:fs';
import {join} from 'node:path';
export const onsiteCheckoutReady=()=>process.env.SAMSON_ONSITE_CHECKOUT==='1';
const baseReady=()=>process.env.SAMSON_APPROVED_PLAN_CHECKOUT==='1'&&process.env.SAMSON_SQUARE_CUSTOMER_SYNC==='1';
export const posCheckoutReady=()=>baseReady()&&onsiteCheckoutReady()&&process.env.SAMSON_POS_CHECKOUT==='1'&&process.env.SAMSON_POS_CALLBACK_REGISTERED==='1'&&process.env.SAMSON_POS_BINDING_VERIFIED==='1';
export const applePayCheckoutReady=()=>baseReady()&&process.env.SAMSON_APPLE_PAY_CHECKOUT==='1'&&process.env.SAMSON_APPLE_PAY_DOMAIN_VERIFIED==='1'&&existsSync(join(process.cwd(),'public','.well-known','apple-developer-merchantid-domain-association'));
