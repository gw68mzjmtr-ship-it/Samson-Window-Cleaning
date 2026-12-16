const invalidPhoneMessage='Enter a phone number with 10 to 15 digits, including the area code. Leave off any extension.';
export const reviewPhoneMessage='You can still submit this request. Samson will review this number before linking your details to Square.';

// Keep the original number for follow-up and stable request fingerprints.
// Only a US-format number can be used as the directory identity.
export function intakePhone(value:unknown):{error?:string;review?:boolean}{
 if(typeof value!=='string'||/[\x00-\x1f\x7f-\x9f]/.test(value))return {error:invalidPhoneMessage};
 const number=value.trim();
 if(number.length>40||!/^\+?[\d().\s-]+$/.test(number))return {error:invalidPhoneMessage};
 const digits=number.replace(/\D/g,'');
 if(digits.length<10||digits.length>15)return {error:invalidPhoneMessage};
 // The directory would silently reinterpret a 10-digit international number as +1.
 if(digits.length===10&&number.startsWith('+'))return {error:'For a U.S. phone number, enter 10 digits or +1 followed by 10 digits. If your international number has 10 digits including the country code, please contact Samson directly.'};
 return {review:digits.length!==10&&!/^1\d{10}$/.test(digits)};
}

export function validateIntakePhone(value:unknown){
 const {error}=intakePhone(value);
 if(error)throw Error(error);
}
