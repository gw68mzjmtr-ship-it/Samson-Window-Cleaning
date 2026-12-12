'use client';
import {useEffect,useState} from 'react';

type PreviousOrder={id:string;phase:string;amountCents:number;invoice?:{number:string;url:string};payment?:{receipt?:{phase:string}}};

export default function ExistingBookings(){
  const [orders,setOrders]=useState<PreviousOrder[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let canceled=false;
    async function loadSaved(){
      const found:PreviousOrder[]=[];
      for(const key of ['samson-live-checkout','samson-storefront-checkout-v1']){
        try{
          const saved=localStorage.getItem(key);
          if(!saved)continue;
          const {id,access}=JSON.parse(saved);
          if(typeof id!=='string'||typeof access!=='string')throw Error();
          const response=await fetch('/api/checkout/orders?id='+encodeURIComponent(id),{headers:{'X-Samson-Booking-Access':access},cache:'no-store'});
          if(!response.ok)throw Error();
          found.push(await response.json());
        }catch{
          if(!canceled)setError(true);
        }
      }
      if(!canceled){setOrders(found);setLoading(false);}
    }
    void loadSaved();
    return()=>{canceled=true;};
  },[]);
  return <>{loading?<p role="status">Checking for an existing booking…</p>:orders.map(order=><section key={order.id} style={{margin:'24px 0',padding:20,border:'1px solid #64748b',borderRadius:8}}><h2>{order.invoice?.number||'Your booking'}</h2><p>{order.phase.replaceAll('_',' ')} · {(order.amountCents/100).toLocaleString('en-US',{style:'currency',currency:'USD'})}</p>{order.invoice&&order.payment?.receipt?.phase==='verified'&&<p><a href={order.invoice.url} target="_blank" rel="noreferrer">View your paid invoice</a></p>}<p>Contact Samson for help with your service or an outstanding invoice.</p></section>)}{error&&<p role="alert">Your saved booking could not be opened. Contact Samson for help.</p>}<p>For an existing booking, contact <a href="mailto:zach@samsonwindowcleaning.com">zach@samsonwindowcleaning.com</a>.</p></>;
}
