import type {Metadata} from 'next';
import ExteriorServicePage from '../ExteriorServicePage';
import {parseServiceAudience} from '../service-directory';

export const metadata:Metadata={title:'Pressure Washing | Samson Professional Window Cleaning',description:'Ask Samson about pressure washing for your property. Start an estimate for your home or commercial property and share the surfaces you want cleaned.'};
export default async function PressureWashingPage({searchParams}:{searchParams:Promise<{property?:string|string[]}>}){return <ExteriorServicePage slug="pressure-washing" audience={parseServiceAudience((await searchParams).property)}/>;}
