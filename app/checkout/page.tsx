import Link from 'next/link';
import ExistingBookings from './ExistingBookings';
export const metadata={title:'Existing booking | Samson',robots:{index:false,follow:false}};
export default function Page(){return <main style={{maxWidth:850,margin:'auto',padding:'48px 24px',lineHeight:1.7}}><Link href="/">Samson home</Link><h1>Existing booking</h1><ExistingBookings/><p><Link href="/storefront-pricing">Choose storefront services and sign up</Link></p><p><Link href="/service-terms">Earlier residential service terms</Link> · <Link href="/storefront-terms">Storefront subscription terms</Link></p></main>}
