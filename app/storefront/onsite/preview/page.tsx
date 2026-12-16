import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {guardCheckout,checkoutOrigin} from '../../../checkout/security';
import OnsitePreview from './OnsitePreview';
import '../onsite.css';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const metadata={title:'Private Samson On-site Simulation',robots:{index:false,follow:false}};

export default async function Page(){
 try{await guardCheckout(new Request(checkoutOrigin()+'/storefront/onsite/preview',{headers:new Headers(await headers())}),false,true)}catch{notFound()}
 return <OnsitePreview/>;
}
