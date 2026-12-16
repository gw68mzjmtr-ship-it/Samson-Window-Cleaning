/**
 * Verify the public checkout address without confusing Next's server bind URL
 * with the browser URL. Owner authentication, POST Origin and callback state
 * checks remain mandatory in the caller. Never consult X-Forwarded-Host.
 */
export function checkoutRequestUrl(req:Request,expectedOrigin:string,path:string){
 const origin=new URL(expectedOrigin),url=new URL(req.url);
 if(origin.protocol!=='https:'||origin.origin!==expectedOrigin||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||req.headers.get('host')!==origin.host||url.username||url.password||url.hash||url.pathname!==path)throw Error('Wrong checkout origin');
 if(url.origin!==origin.origin){
  // The existing Render start command binds Next to 0.0.0.0:$PORT. Next 15
  // constructs its Node Request URL from that bind address and the proxy's
  // HTTPS protocol, while retaining the original canonical public Host header.
  const port=process.env.PORT||'';
  if(process.env.RENDER!=='true'||!/^\d{1,5}$/.test(port)||Number(port)<1||Number(port)>65535||req.headers.get('x-forwarded-proto')!=='https'||url.origin!==new URL('https://0.0.0.0:'+port).origin)throw Error('Wrong checkout origin');
 }
 return url;
}
