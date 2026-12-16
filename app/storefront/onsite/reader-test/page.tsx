import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {guardCheckout,checkoutOrigin} from '../../../checkout/security';
import ReaderProbeClient from './ReaderProbeClient';
import '../onsite.css';
import './reader-probe.css';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const metadata={title:'Private Samson $1 Reader Diagnostic',robots:{index:false,follow:false}};

export default async function Page(){
 try{await guardCheckout(new Request(checkoutOrigin()+'/storefront/onsite/reader-test',{headers:new Headers(await headers())}),false,true)}catch{notFound()}
 return <ReaderProbeClient/>;
}
