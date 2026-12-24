export const callbackConsentVersion='callback-contact-2026-12-24-v1';
export const callbackConsentText='By requesting a call, I agree that Samson may call or email me about this request. This does not sign me up for text messages or marketing.';
export const maxCallbackJsonBytes=8192;
export type CallbackSource='footer'|'popup';
export type CallbackDetails={requestKey:string;name:string;email:string;phone:string;message:string;source:CallbackSource;consentVersion:typeof callbackConsentVersion;consentText:typeof callbackConsentText};
export type CallbackRequest=CallbackDetails&{id:string;fingerprint:string;createdAt:string;status:'new'};
const allowedKeys=['requestKey','name','email','phone','message','source','website','consentVersion'];
const control=/[\x00-\x1f\x7f-\x9f]/;

export function callbackEnvelope(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Complete the callback request.');
 const input=value as Record<string,unknown>;
 if(Object.keys(input).some(key=>!allowedKeys.includes(key))||Object.keys(input).length!==allowedKeys.length||allowedKeys.some(key=>!Object.prototype.hasOwnProperty.call(input,key)))throw Error('Refresh the callback form.');
 if(typeof input.website!=='string'||input.website.length>200)throw Error('Invalid callback request.');
 return input;
}

export function prepareCallbackRequest(value:unknown):CallbackDetails{
 const input=callbackEnvelope(value);
 if(input.website!==''||input.consentVersion!==callbackConsentVersion)throw Error('Review the callback contact permission.');
 if(typeof input.requestKey!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestKey))throw Error('Refresh the callback form.');
 if(typeof input.name!=='string'||input.name.length>100||control.test(input.name)||!input.name.trim())throw Error('Enter your name.');
 if(typeof input.email!=='string'||input.email.length>200||control.test(input.email)||!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(input.email.trim()))throw Error('Enter a valid email address.');
 if(typeof input.phone!=='string'||input.phone.length>50||control.test(input.phone)||!/^\+?[\d(). -]+$/.test(input.phone.trim()))throw Error('Enter a U.S. phone number with its area code.');
 const digits=input.phone.replace(/\D/g,''),national=digits.length===11&&digits.startsWith('1')?digits.slice(1):digits;
 if(!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)||(input.phone.trim().startsWith('+')&&!/^1\d{10}$/.test(digits)))throw Error('Enter a U.S. phone number with its area code.');
 if(typeof input.message!=='string'||input.message.length>2000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(input.message))throw Error('Use up to 2,000 characters for your message.');
 if(input.source!=='footer'&&input.source!=='popup')throw Error('Invalid callback source.');
 return {requestKey:input.requestKey.toLowerCase(),name:input.name.trim(),email:input.email.trim().toLowerCase(),phone:'+1'+national,message:input.message.replace(/\r\n?/g,'\n').trim(),source:input.source,consentVersion:callbackConsentVersion,consentText:callbackConsentText};
}

export async function boundedCallbackJson(req:Request):Promise<unknown>{
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Error('JSON required.');
 const length=req.headers.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>maxCallbackJsonBytes))throw Error('Callback request too large.');
 const reader=req.body?.getReader();if(!reader)throw Error('Callback details required.');
 const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>maxCallbackJsonBytes){await reader.cancel();throw Error('Callback request too large.')}chunks.push(part.value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
