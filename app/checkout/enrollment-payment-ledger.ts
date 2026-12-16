import type {Enrollment,EnrollmentSql} from './enrollment-store';
import type {EnrollmentSquare} from './enrollment-square';
/** Claim a verified API initial payment globally before storing a card or creating billing. */
export async function bindApiInitialPayment(record:Enrollment,sql:EnrollmentSql,square:EnrollmentSquare,payment:{id:string;order_id?:string}){
 const orderId=payment.order_id,route=record.initialRoute||'online-card',environment=square.config.sandbox?'sandbox':'production',merchantId=square.config.merchantId;
 if(!record.paymentId||payment.id!==record.paymentId||!orderId||!/^[A-Za-z0-9_:\-]{1,192}$/.test(orderId)||!record.customerId||!merchantId||!['online-card','apple-pay'].includes(route))throw Error('The verified initial payment needs review.');
 const proof={route,paymentId:payment.id,orderId,customerId:record.customerId,locationId:square.config.locationId,amountCents:record.plan.initialTotalCents,reference:record.paymentReference};
 const check=(row:Record<string,any>)=>row.environment===environment&&row.merchant_id===merchantId&&row.payment_id===payment.id&&row.order_id===orderId&&row.proof?.route===route&&row.proof.customerId===proof.customerId&&row.proof.locationId===proof.locationId&&row.proof.amountCents===proof.amountCents&&row.proof.reference===proof.reference;
 const prior=await sql`SELECT environment,merchant_id,payment_id,order_id,proof FROM samson_enrollment_initial_payments WHERE enrollment_id=${record.id}`;
 if(prior.length){if(prior.length!==1||!check(prior[0]))throw Error('Conflicting initial payment ownership needs review.');return}
 // Global payment/order unique constraints stop another enrollment claiming this sale.
 await sql`INSERT INTO samson_enrollment_initial_payments(enrollment_id,environment,merchant_id,payment_id,order_id,proof) VALUES(${record.id},${environment},${merchantId},${payment.id},${orderId},${sql.json(proof)})`;
}
