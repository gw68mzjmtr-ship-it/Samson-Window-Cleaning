import {spawn} from 'node:child_process'
import {randomBytes,createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const keys=['EMBER','JUNIPER','OWNER'].map(id=>{const key=randomBytes(24).toString('hex');process.env['HUB_'+id]=createHash('sha256').update(key).digest('hex');return key})
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,LOCAL_PILOT:'1',LOCAL_DB:':memory:'},stdio:'inherit'})
const origin='http://127.0.0.1:5298'
async function call(path,cookie='',body={},expected=200){
const r=await fetch(origin+'/'+path,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)})
assert.equal(r.status,expected,path)
return path==='login'&&r.ok?r.headers.get('set-cookie').split(';')[0]:r.json()
}
try{
await new Promise(r=>setTimeout(r,500))
await call('login','',{key:'wrong'},401)
let [a,b,o]=await Promise.all(keys.map(key=>call('login','',{key})))
let first=await call('book',a,{panes:6,slot:'2027-01-05',amount:1})
assert.equal(first.bookings[0].amount,39)
assert.equal((await call('me',b)).bookings.length,0)
await call('book',b,{panes:14,slot:'2027-01-05'},409)
await call('book',b,{panes:14,slot:'2027-01-11'})
assert.equal((await call('me',o)).bookings.length,2)
await call('logout',a);await call('me',a,{},401)
console.log('PASS access, pricing, date conflict, isolation, owner and logout')
}finally{server.kill()}