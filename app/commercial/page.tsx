import type {Metadata} from 'next';
import {AudienceServicePage} from '../ServiceDirectory';

export const metadata:Metadata={
 title:'Commercial Exterior Cleaning | Samson',
 description:'Explore window cleaning, gutter cleaning, pressure washing and soft washing for commercial and HOA properties in Charlotte, Concord and Lake Norman. Request an estimate with Samson.',
};

export default function CommercialPage(){return <AudienceServicePage audience="commercial"/>;}
