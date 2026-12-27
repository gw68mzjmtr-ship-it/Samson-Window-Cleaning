import type {Metadata} from 'next';
import ExteriorServicePage from '../ExteriorServicePage';
import {parseServiceAudience} from '../service-directory';

export const metadata:Metadata={title:'Gutter Cleaning | Samson Professional Window Cleaning',description:'Request a gutter cleaning estimate for your home or commercial property. Share your property details and Samson will review the scope and access with you.'};
export default async function GutterCleaningPage({searchParams}:{searchParams:Promise<{property?:string|string[]}>}){return <ExteriorServicePage slug="gutter-cleaning" audience={parseServiceAudience((await searchParams).property)}/>;}
