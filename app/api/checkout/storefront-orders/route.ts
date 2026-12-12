import {privateHeaders} from '../../../checkout/security';
export async function POST(){return Response.json({error:'Please choose your services and sign up. Samson will contact you to confirm pricing and scheduling.'},{status:410,headers:privateHeaders})}
