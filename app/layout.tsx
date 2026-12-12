import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Samson | Window Cleaning Subscriptions', description: 'One-time residential window cleaning, storefront subscriptions and commercial property cleaning in Charlotte, Concord and Lake Norman. Request a free estimate for your home or choose services for your business.' };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}
