import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Samson | Window Cleaning & Exterior Cleaning', description: 'Window cleaning, gutter cleaning, pressure washing and soft washing in Charlotte, Concord and Lake Norman. Request a free estimate for your property or choose a storefront window-cleaning subscription.' };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}
