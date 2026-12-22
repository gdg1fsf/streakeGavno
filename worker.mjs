const bytes=s=>new TextEncoder().encode(s)
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(s))),n=>n.toString(16).padStart(2,'0')).join('')
export default {async fetch(req,env){
 const headers={'Cache-Control':'no-store','Content-Type':'text/plain','X-Content-Type-Options':'nosniff'}
 const origin=req.headers.get('Origin'),url=new URL(req.url)
 const reply=(body,status=200)=>new Response(body,{headers,status})
 if(origin && origin!==url.origin){
  if(origin!==env.PAGES_ORIGIN)return reply('origin',403)
  Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST','Vary':'Origin'})
 }
 if(req.method==='OPTIONS')return reply('')
 if(req.method!=='POST'||!req.body||Number(req.headers.get('content-length'))>1024)return reply('invalid',400)
 const db=env.DB, path=url.pathname
 try{
  const reader=req.body.getReader(),buffer=new Uint8Array(1024)
  let size=0
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   if(size+value.length>1024){await reader.cancel();return reply('invalid',400)}
   buffer.set(value,size);size+=value.length
  }
  const raw=new TextDecoder().decode(buffer.subarray(0,size))
  if(path==='/api/admin'){
   if(!env.ADMIN_TOKEN||env.ADMIN_TOKEN.length<32||await hash(req.headers.get('Authorization')||'')!==await hash('Bearer '+env.ADMIN_TOKEN))return reply('auth',401)
   const {action,id,version}=JSON.parse(raw)
   if(action!=='list'){
    const changes=new Map([['reset','device=NULL,seen=NULL'],['block','blocked=1'],['enable','blocked=0']])
    if(!changes.has(action)||!Number.isInteger(id)||!Number.isInteger(version))return reply('bad',400)
    const r=await db.prepare('UPDATE licenses SET '+changes.get(action)+',revision=lower(hex(randomblob(16))),version=version+1 WHERE id=? AND version=?').bind(id,version).run()
    if(r.meta.changes!==1)return reply('refresh',409)
   }
   const rows=await db.prepare('SELECT id,substr(digest,1,12) AS code,substr(device,1,12) AS pc,blocked,seen,version FROM licenses ORDER BY id').all()
   return reply(JSON.stringify(rows.results))
  }
  const [key,pub,rev,nonce,sig,...extra]=raw.split(' ')
  if(!/^STRK(-[A-HJ-NP-Z2-9]{5}){5}$/.test(key))return reply('denied',403)
  const h=await hash(key)
  if(path==='/api/start'){
   const row=await db.prepare('SELECT revision FROM licenses WHERE digest=? AND blocked=0').bind(h).first()
   return row?reply(row.revision):reply('denied',403)
  }
  if(path!=='/api/check'||extra.length||!sig||!/^[a-f0-9]{32}$/.test(rev)||!/^[a-f0-9-]{36}$/.test(nonce))return reply('bad',400)
  try{
   const pk=await crypto.subtle.importKey('spki',decode(pub),'Ed25519',false,['verify'])
   if(!await crypto.subtle.verify('Ed25519',pk,decode(sig),bytes(h+'.'+rev+'.'+nonce)))return reply('denied',403)
  }catch{return reply('denied',403)}
  const pc=await hash(pub)
  const result=await db.prepare('UPDATE licenses SET revision=lower(hex(randomblob(16))),version=version+(device IS NULL),device=?,seen=unixepoch() WHERE digest=? AND blocked=0 AND revision=? AND (device IS NULL OR device=?)').bind(pc,h,rev,pc).run()
  return result.meta.changes===1?reply('ok '+nonce):reply('denied',403)
 }catch{return reply('error',500)}
}}
