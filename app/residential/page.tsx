import type {Metadata} from 'next';
import {AudienceServicePage} from '../ServiceDirectory';

export const metadata:Metadata={
 title:'Residential Exterior Cleaning | Samson',
 description:'Window cleaning, gutter cleaning, pressure washing and soft washing for homes in Charlotte, Concord and Lake Norman. Explore Samson services and request a free estimate.',
};

export default function ResidentialPage(){return <AudienceServicePage audience="residential"/>;}
