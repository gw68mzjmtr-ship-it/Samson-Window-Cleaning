// Run separately from the website. Requires Node 24 and postgres from the parent project.
import http from 'node:http'
import fs from 'node:fs'
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
const env=process.env, local=env.LOCAL_PILOT==='1'&&!env.RENDER
const origin=local?'http://127.0.0.1:5298':env.HUB_ORIGIN
if(!local&&(!origin?.startsWith('https://')||new URL(origin).origin!==origin||!env.HUB_DATABASE_URL))throw Error('Set HTTPS HUB_ORIGIN and dedicated HUB_DATABASE_URL')
const ids=['ember','juniper','owner'],keys=ids.map(id=>env['HUB_'+id.toUpperCase()])
if(new Set(keys).size!==3||keys.some(x=>!x||!/^[a-f0-9]{64}$/.test(x)))throw Error('Provide three distinct SHA256 hashes of random access keys')
const hash=v=>createHash('sha256').update(v).digest('hex')
let query
if(local){
 const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(env.LOCAL_DB||':memory:')
 query=async(q,...args)=>db.prepare(q.replace(/\$\d+/g,'?')).all(...args)
}else{
 const sql=(await import('postgres')).default(env.HUB_DATABASE_URL,{max:3})
 query=(q,...args)=>sql.unsafe(q,args)
}
await query('CREATE TABLE IF NOT EXISTS pilot_sessions (digest text primary key, account text not null, expires bigint not null)')
await query('CREATE TABLE IF NOT EXISTS pilot_bookings (account text primary key, slot text unique not null, panes integer not null, amount integer not null)')
const slots=['2027-01-05','2027-01-11','2027-01-12']
const cookie=local?'pilot':'__Host-pilot'
const html=fs.readFileSync(new URL('index.html',import.meta.url),'utf8')
let failures=[]
http.createServer(async(req,res)=>{
 const nonce=randomBytes(18).toString('hex')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Robots-Tag','noindex')
 res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; img-src blob:; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
 function send(code,obj){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))}
 try{
 if(req.headers.host!==new URL(origin).host)return send(403,{})
 if(req.url==='/'&&req.method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html.replace('NONCE',nonce))}
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,{})
 let raw='';for await(const part of req){raw+=part;if(raw.length>1024)return send(413,{})}
 const {key,slot,panes}=JSON.parse(raw)
 const digest=hash((req.headers.cookie||'').split('; ').find(c=>c.startsWith(cookie+'='))?.split('=')[1]||'')
 const setCookie=(v,seconds)=>res.setHeader('Set-Cookie',cookie+'='+v+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(local?'':'; Secure'))
 if(req.url==='/login'){
 failures=failures.filter(t=>t>Date.now()-60000)
 if(failures.length>=20)return send(429,{})
 const given=Buffer.from(hash(String(key)),'hex')
 const id=ids[keys.findIndex(x=>timingSafeEqual(given,Buffer.from(x,'hex')))]
 if(!id){failures.push(Date.now());return send(401,{})}
 const token=randomBytes(32).toString('hex')
 await query('DELETE FROM pilot_sessions WHERE expires <= $1 OR digest=$2',Date.now(),digest)
 await query('INSERT INTO pilot_sessions VALUES ($1,$2,$3)',hash(token),id,Date.now()+3600000)
 setCookie(token,3600);return send(200,{})
 }
 if(req.url==='/logout'){await query('DELETE FROM pilot_sessions WHERE digest=$1',digest);setCookie('',0);return send(200,{})}
 const id=(await query('SELECT account FROM pilot_sessions WHERE digest=$1 AND expires>$2',digest,Date.now()))[0]?.account
 if(!ids.includes(id))return send(401,{})
 if(req.url==='/book'){
 if(id==='owner'||!Number.isInteger(panes)||panes<1||panes>24||!slots.includes(slot))return send(403,{})
 const amount=[39,49,59,69,89][[6,12,16,20,24].findIndex(n=>panes<=n)]
 const rows=await query('INSERT INTO pilot_bookings VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING slot',id,slot,panes,amount)
 if(!rows.length)return send(409,{})
 }else if(req.url!=='/me')return send(404,{})
 const bookings=id==='owner'?await query('SELECT * FROM pilot_bookings'):await query('SELECT * FROM pilot_bookings WHERE account=$1',id)
 const used=await query('SELECT slot FROM pilot_bookings')
 send(200,{id,bookings,slots:slots.filter(x=>!used.some(y=>y.slot===x))})
 }catch{send(500,{})}
}).listen(local?5298:Number(env.PORT||10000),local?'127.0.0.1':'0.0.0.0')
