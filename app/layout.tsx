import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Samson | Window Cleaning & Exterior Cleaning', description: 'Window cleaning, gutter cleaning, pressure washing and soft washing by Zach “Samson” Hulce, Charlotte’s residential exterior cleaning expert. Serving homes, businesses and HOA properties in Charlotte, Concord and Lake Norman.' };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}
