import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {guardCheckout,checkoutOrigin} from '../../checkout/security';
import {enrollmentCheckoutReady} from '../../checkout/enrollment-service';
import {onsiteCheckoutReady,posCheckoutReady} from '../../checkout/enrollment-features';
import OnsiteCheckout from './OnsiteCheckout';
import './onsite.css';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const metadata={title:'Private Samson On-site Checkout',robots:{index:false,follow:false}};

export default async function Page(){
 try{await guardCheckout(new Request(checkoutOrigin()+'/storefront/onsite',{headers:new Headers(await headers())}),false,true)}catch{notFound()}
 const enabled=onsiteCheckoutReady()&&enrollmentCheckoutReady()&&process.env.SAMSON_SQUARE_CUSTOMER_SYNC==='1';
 return <OnsiteCheckout enabled={enabled} posReady={enabled&&posCheckoutReady()}/>;
}
