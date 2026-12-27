import type {Metadata} from 'next';
import ExteriorServicePage from '../ExteriorServicePage';
import {parseServiceAudience} from '../service-directory';

export const metadata:Metadata={title:'Soft Washing | Samson Professional Window Cleaning',description:'Request a soft washing estimate with Samson. Share your exterior surfaces, property details and optional photos so we can review your project.'};
export default async function SoftWashingPage({searchParams}:{searchParams:Promise<{property?:string|string[]}>}){return <ExteriorServicePage slug="soft-washing" audience={parseServiceAudience((await searchParams).property)}/>;}
