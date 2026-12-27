export const samsonTextNumber='+19802497738';
export const samsonDisplayNumber='980-249-7738';
export const maxTextMessageLength=1500;

// RFC 5724: this opens a draft on devices with an SMS handler. It never sends it.
// Some apps ignore the body field; the widget keeps a copyable draft visible.
export function textMessageLink(message:string){
 const value=message.trim().slice(0,maxTextMessageLength);
 const normalized=new TextDecoder().decode(new TextEncoder().encode(value));
 return 'sms:'+samsonTextNumber+(normalized?'?body='+encodeURIComponent(normalized):'');
}
