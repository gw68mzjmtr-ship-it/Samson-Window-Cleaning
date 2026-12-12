import {notFound} from 'next/navigation';
import EnrollmentClient from './EnrollmentClient';
import './enrollment.css';
export const dynamic='force-dynamic';
export const metadata={title:'Review Your Samson Plan and Payment Authorization',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{id?:string}>}){const {id}=await searchParams;if(!id||!/^[a-f0-9]{48}$/.test(id))notFound();return <EnrollmentClient enrollmentId={id}/>}
