import {guardCheckout,validBookingAccess,privateHeaders} from '../../../checkout/security';
import {readLiveBooking,publicLiveOrder} from '../../../checkout/engine';
export const runtime='nodejs';
export async function GET(req:Request){try{await guardCheckout(req);const id=new URL(req.url).searchParams.get('id')||'';if(!validBookingAccess(id,req.headers.get('x-samson-booking-access')))throw Error();return Response.json(await publicLiveOrder(await readLiveBooking(id)),{headers:privateHeaders})}catch{return Response.json({error:'This order could not be opened. Use the same browser or contact Samson.'},{status:404,headers:privateHeaders})}}
export async function POST(){return Response.json({error:'Residential online booking is no longer available.'},{status:410,headers:privateHeaders})}
