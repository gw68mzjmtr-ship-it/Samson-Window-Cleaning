export function publicSiteReady(){return process.env.SAMSON_LIVE_CHECKOUT_MODE==='public'&&process.env.SAMSON_PUBLIC_CHECKOUT_READY==='1'}
export function checkoutCallbackHost(host:string|null){
 try{const origin=new URL(process.env.SAMSON_CHECKOUT_ORIGIN||'');return origin.protocol==='https:'&&origin.pathname==='/'&&!origin.username&&!origin.password&&!origin.search&&!origin.hash&&host===origin.host}catch{return false}
}
export function publicSiteHost(host:string|null){
 if(!publicSiteReady())return false;
 try{const origin=new URL(process.env.SAMSON_CHECKOUT_ORIGIN||'');return origin.protocol==='https:'&&origin.pathname==='/'&&!origin.username&&!origin.password&&!origin.search&&!origin.hash&&host===origin.host}catch{return false}
}
export function publicSiteRoute(path:string){
 if(path==='/api/checkout/pos-return'||path==='/.well-known/apple-developer-merchantid-domain-association')return true;
 if(path.startsWith('/.well-known/'))return false;
 if(['/','/get-started','/window-cleaning','/gutter-cleaning','/pressure-washing','/soft-washing','/residential','/commercial','/residential-estimate','/residential-estimate/thank-you','/residential-estimate/review','/booking','/booking/walkthrough','/checkout','/service-terms','/privacy','/storefront-pricing','/commercial-assessment','/commercial-assessment/review','/samson-logo.png','/storefront-terms','/storefront/manage','/storefront/review','/storefront/enroll'].includes(path))return true;
 if(/^\/api\/checkout\/(?:availability|orders|payment|storefront-orders|subscription|signup|residential-estimate|residential-review|commercial-assessment|commercial-review|enrollment|review|agreement-email|callback)$/.test(path))return true;
 return !path.startsWith('/api/')&&!path.startsWith('/zoho-trial')&&!path.startsWith('/checkout/')&&/\.(?:png|jpe?g|webp|svg|ico|woff2?|css|mp4)$/i.test(path);
}
