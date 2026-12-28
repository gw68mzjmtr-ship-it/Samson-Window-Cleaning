import {MessageCircle,Phone} from 'lucide-react';
import {samsonDisplayNumber,samsonTextNumber} from './text-message';
import './phone-contact.css';

export default function PhoneContact({className='',compact=false}:{className?:string;compact?:boolean}){
 return <span className={'samsonPhoneContact'+(compact?' samsonPhoneCompact':'')+(className?' '+className:'')}>
  <span className="samsonPhoneLabel">Call or text Samson</span>
  <span className="samsonPhoneActions">
   <a className="samsonPhoneCall" href={'tel:'+samsonTextNumber} aria-label={'Call Samson at '+samsonDisplayNumber}><Phone size={16} aria-hidden="true"/><span>{samsonDisplayNumber}</span></a>
   <a className="samsonPhoneText" href={'sms:'+samsonTextNumber} aria-label={'Text Samson at '+samsonDisplayNumber}><MessageCircle size={15} aria-hidden="true"/><span>Text</span></a>
  </span>
 </span>;
}
