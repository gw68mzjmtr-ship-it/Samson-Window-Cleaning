import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Samson | Window Cleaning Subscriptions', description: 'Storefront window cleaning subscriptions and commercial property cleaning in Charlotte, Concord and Lake Norman. Choose your services, sign up and arrange your schedule directly with Samson.' };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}
