// The hosted trial uses durable shared records; live checkout remains disabled.
export async function register(){
 if(process.env.NEXT_RUNTIME==='nodejs'){
 if(process.env.SAMSON_ZOHO_TRIAL!=='1'&&process.env.SAMSON_HOSTED_TEST!=='1')return;
 const {bookingWorkflow}=await import('./app/zoho-trial/booking-adapter');
 let running=false;const lastChecked=new Map<string,number>();
 const timer=setInterval(async()=>{
  if(running)return;running=true;
  try{
    try{const {drainEstimateNotifications}=await import('./app/checkout/estimate-notifications');await drainEstimateNotifications()}catch{console.warn('An estimate notification needs attention; other checks continue.')}
    try{const {drainSquareCustomerSync}=await import('./app/checkout/square-customer-sync');await drainSquareCustomerSync()}catch{console.warn('A Square customer sync needs attention; other checks continue.')}
    try{const {drainSquarePlanSync}=await import('./app/checkout/square-plan-sync');await drainSquarePlanSync()}catch{console.warn('A Square plan update needs attention; other checks continue.')}
    try{const {drainSquareEstimateSync}=await import('./app/checkout/square-estimate-sync');await drainSquareEstimateSync()}catch{console.warn('A Square estimate contact sync needs attention; other checks continue.')}
    try{const {drainAgreementEmails}=await import('./app/checkout/agreement-emails');await drainAgreementEmails()}catch{console.warn('An approved agreement email needs attention; other checks continue.')}
    try{const {resumeEnrollmentSetups}=await import('./app/checkout/enrollment-service');await resumeEnrollmentSetups()}catch{console.warn('An approved-plan billing setup needs attention; other checks continue.')}
   if(process.env.SAMSON_LIVE_CHECKOUT_MODE){const {processLivePaymentEvents,expireLiveOrders,emailConfirmedOrder,activateStorefront}=await import('./app/checkout/engine');await processLivePaymentEvents();await expireLiveOrders();const {sharedBookings}=await import('./app/zoho-trial/runtime-store');for(const booking of await sharedBookings().records())if(booking.paymentEnvironment==='production'&&booking.phase==='confirmed')try{await activateStorefront(booking.id);await emailConfirmedOrder(booking.id)}catch{console.warn('A booking confirmation email needs review.')}}
   if(process.env.SAMSON_LIVE_CHECKOUT_MODE){const {processStorefrontRenewals}=await import('./app/checkout/storefront-worker');await processStorefrontRenewals()}
   const workflow=bookingWorkflow();for(const b of await workflow.records()){
   if(b.context?.billingPeriodId||['confirmed','review_required','expired'].includes(b.phase))continue;
   // Older payable invoices still need reconciliation. Check them less frequently,
   // rather than silently abandoning them after the first hour.
   const interval=Date.now()-Date.parse(b.createdAt)<3600000?60000:300000;
   if(Date.now()-(lastChecked.get(b.id)||0)<interval)continue;
   lastChecked.set(b.id,Date.now());
   try{
    if(b.paymentEnvironment==='production'){const {livePaymentService}=await import('./app/checkout/engine');const {readSquareState}=await import('./app/zoho-trial/runtime-store');const state=await readSquareState<{paymentId?:string}>(b.id,'production');if(state?.paymentId)await livePaymentService().synchronize(b.id);continue}
    if(process.env.SAMSON_HOSTED_TEST==='1'){
     const {sandboxPaymentResult}=await import('./app/zoho-trial/square-sandbox');
     const proof=await sandboxPaymentResult(b.id);
     if(proof?.phase==='completed'&&!proof.zoho){const {synchronizeSandboxTest}=await import('./app/zoho-trial/square-test-bookkeeping');await synchronizeSandboxTest(b.id);continue}
    }
    await workflow.reconcile(b.id)
   }catch{console.warn('A private booking check needs attention; other checks continue.')}
  }}catch{console.warn('Private booking payment check deferred; existing bookings preserved.')}finally{running=false}
 },60000);
 timer.unref();
 }
}
