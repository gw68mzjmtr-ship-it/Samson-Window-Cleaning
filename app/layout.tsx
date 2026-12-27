import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Samson | Window Cleaning & Exterior Cleaning', description: 'Owner-operated window cleaning, gutter cleaning, pressure washing and soft washing in Charlotte, Concord and Lake Norman. Work directly with Zach for a free estimate or choose a storefront window-cleaning subscription.' };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}
