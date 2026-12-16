'use strict';
// Read-only account/permission check. No customer update or billing operation.
const load=require('./test-module-loader.cjs');
const {createHash}=require('node:crypto');
(async()=>{
 if(process.argv.length!==3||process.argv[2]!=='--read-only'||process.env.RENDER!=='true')throw Error();
 const {liveSquareConfig}=load('app/checkout/square.ts'),{SquareCustomerDirectory}=load('app/checkout/square-customer-directory.ts'),config=liveSquareConfig();
 if(config.locationId!=='LZHEADM1EPGTB')throw Error();
 const expectedId='5R6JTXE302FTTWP39RZS6CP9ZW',expectedEmailHash='8f3ffe13a2418fed311774806c824142e2290c332d88c611874215580210119f';
 const calls=[];
 const transport=async(url,options={})=>{
  const target=new URL(String(url)),method=options.method||'GET';
  if(target.origin!=='https://connect.squareup.com'||target.search||target.hash||target.username||target.password||!((method==='POST'&&target.pathname==='/oauth2/token/status')||(method==='GET'&&[('/v2/locations/'+encodeURIComponent(config.locationId)),('/v2/customers/'+expectedId)].includes(target.pathname))))throw Error();
  calls.push({method,kind:target.pathname.includes('/customers/')?'customer-read':target.pathname.includes('/locations/')?'location-read':'token-status-read'});
  return fetch(target.href,{...options,redirect:'error'});
 };
 const directory=new SquareCustomerDirectory(config,transport);await directory.confirmCapabilities();
 const customer=await directory.retrieveCustomer(expectedId);
 if(customer.id!==expectedId||createHash('sha256').update(String(customer.email_address||'').toLowerCase()).digest('hex')!==expectedEmailHash)throw Error();
 console.log(JSON.stringify({environment:'production',result:'verified-read-only',intendedCustomerFound:true,expectedLocationMatched:true,merchantApplicationAndDirectoryScopesVerified:true,mutations:0,calls}));
})().catch(()=>{console.error(JSON.stringify({environment:'production',result:'not-verified',mutations:0,notice:'Read-only Square account check could not be confirmed. No customer or billing operation was allowed.'}));process.exitCode=1});
