import Link from 'next/link';
import {ArrowRight,Phone} from 'lucide-react';
import {serviceEstimateHref,type CoreServiceSlug,type ServiceAudience} from './service-directory';
import './exterior-services.css';

export default function ServicePageHeader({slug,audience}:{slug:CoreServiceSlug;audience?:ServiceAudience}){
 const estimate=audience?serviceEstimateHref(slug,audience):'/get-started?service='+slug;
 return <header className="esHeader esServiceHeader"><div className="esHeaderInner"><Link className="esBrand" href="/" aria-label="Samson home"><img src="/samson-approved-logo.png" alt="Samson Professional Window Cleaning" width={1280} height={1280}/></Link><nav aria-label="Service page navigation"><Link className="esHeaderAll" href={audience?'/'+audience:'/#services'}>All {audience||'our'} services</Link><a className="esHeaderPhone" href="tel:+19802497738"><Phone size={16} aria-hidden="true"/>980-249-7738</a><Link className="esHeaderEstimate" href={estimate}>Get a Free Estimate <ArrowRight size={16} aria-hidden="true"/></Link></nav></div></header>;
}
