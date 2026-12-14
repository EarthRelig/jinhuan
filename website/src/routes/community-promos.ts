import { Hono } from 'hono'
import type { C, Ctx, User } from '../types'
import { boundedJson, fail, sameOrigin } from '../lib/http'
import { now } from '../lib/time'
import { needUser, isOwner } from '../services/auth'
import { canAutoPublish } from '../services/promo-eligibility'
import { scrubMedia } from '../services/media-meta'

const base='/api/community-promos'
const missing=()=>fail(404,'未找到这项宣传')
const stale=()=>fail(409,'内容或审核状态已变化，请重新打开')
const mod=(c:C,u:User)=>isOwner(c,u)||u.is_admin===1||u.role==='admin'
const bypass=(c:C,u:User)=>isOwner(c,u)||canAutoPublish(c.env.DB,u.id)
type Row={
  id:string;owner_id:number;owner:string;kind:'friend'|'oauth';app_id:string|null
  title:string;url:string;description:string;theme:string;poster:string|null;uploaded:number
  status:string;app_status:string|null;note:string;revision:string;clicks:number
}
const query=`SELECT p.id,p.kind,p.owner_id,p.app_id,p.theme,p.poster,p.status,p.note,p.revision,p.clicks,
  COALESCE(NULLIF(u.nick,''),NULLIF(u.name,''),u.username) AS owner,
  COALESCE(a.name,p.title) AS title,COALESCE(a.homepage,p.url) AS url,
  COALESCE(NULLIF(p.description,''),a.description,'') AS description,
  a.status AS app_status,
  EXISTS (SELECT 1 FROM community_promo_images i WHERE i.promo_id=p.id) AS uploaded
  FROM community_promos p JOIN users u ON u.id=p.owner_id
  LEFT JOIN oauth_clients a ON a.client_id=p.app_id AND a.owner_id=p.owner_id
  WHERE u.kind='user' AND u.disabled=0 AND NOT EXISTS (SELECT 1 FROM account_retirements t WHERE t.source_id=p.owner_id)`
const get=async(c:C,id:unknown)=>{
  if(typeof id!=='string'||!/^[0-9a-f]{32}$/.test(id))return missing()
  return await c.env.DB.prepare(query+' AND p.id=?').bind(id).first<Row>()??missing()
}
function urlOf(raw:unknown){
  if(typeof raw!=='string'||raw.length>300||!/^https:\/\//i.test(raw)||/[\s\\\x00-\x1f\x7f]/u.test(raw))return null
  try{
    const u=new URL(raw)
    const domain=u.hostname.toLowerCase().replace(/\.$/,'')
    if(u.username||u.password||u.port||u.protocol!=='https:'||!domain.includes('.')||
      !/^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/.test(domain)||/\.(?:local|internal|localhost|lan|home)$/.test(domain))return null
    return u
  }catch{return null}
}
// Optional site-specific poster assets must match the application's registered host.
const artwork:Partial<Record<string,string>>={}
function poster(r:Row){
  return r.poster&&artwork[r.poster]===urlOf(r.url)?.hostname?'/community-promos/poster-'+r.poster+'.webp':null
}
function publicInfo(r:Row){
  const art=poster(r)
  return {id:r.id,kind:r.kind,title:r.title,url:r.url,description:r.description,clicks:r.clicks,revision:r.revision,
    image:r.uploaded?base+'/image/'+r.id+'?v='+r.revision:null,theme:r.theme==='custom'&&!art?'cloud':r.theme,poster:art}
}
function privateInfo(r:Row){
  return {...publicInfo(r),appId:r.app_id,status:r.status,owner:r.owner,note:r.note}
}
// Ads are visible to all members. OAuth authorization still checks the application's rules.
function visible(r:Row){
  return r.status==='active' && !!urlOf(r.url) && (r.kind==='friend'||r.app_status==='active')
}
const text=(value:unknown,limit:number,label:string)=>{
  if(typeof value!=='string'||[...value.trim()].length>limit||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value))
    return fail(400,label+'格式不正确或超过 '+limit+' 字')
  return value.trim()
}

const invalid=()=>fail(400,'宣传图无法读取，请重新选择图片')
const dimensions=(w:number,h:number)=>w>0&&h>0&&w<=1200&&h<=1000

// Some browsers cannot encode WebP via canvas. Accept their static JPEG output
// after scrubbing metadata and checking the frame size and scan boundaries.
function jpeg(bytes:Uint8Array){
  let clean:Uint8Array
  try{clean=scrubMedia(bytes,'image/jpeg')}catch{return invalid()}
  const view=new DataView(clean.buffer,clean.byteOffset,clean.byteLength)
  let pos=2,frame=false,scan=false
  while(pos+1<clean.length){
    if(clean[pos++]!==255)return invalid()
    const tag=clean[pos++]
    if(tag===217)return frame&&scan&&pos===clean.length?clean.slice().buffer:invalid()
    if(pos+2>clean.length)return invalid()
    const size=view.getUint16(pos)
    if(size<2||pos+size>clean.length)return invalid()
    if(tag===192||tag===194){
      if(frame||size<11||!dimensions(view.getUint16(pos+5),view.getUint16(pos+3)))return invalid()
      frame=true
    }else if(tag===218){
      if(!frame||size<8)return invalid()
      scan=true
      pos+=size
      const start=pos
      while(pos+1<clean.length){
        if(clean[pos]!==255){pos++;continue}
        const next=clean[pos+1]
        if(next!==0&&(next<208||next>215))break
        pos+=2
      }
      if(pos===start)return invalid()
      continue
    }else if(![196,219,221,224,225,226,238].includes(tag))return invalid()
    pos+=size
  }
  return invalid()
}

function promoImage(value:unknown){
  if(typeof value!=='string'||!/^data:image\/(webp|jpeg);base64,/.test(value))return invalid()
  let raw:string
  try{raw=atob(value.slice(23))}catch{return invalid()}
  if(raw.length>512000)fail(413,'宣传图不能超过 500 KB')
  const bytes=Uint8Array.from(raw,x=>x.charCodeAt(0))
  if(value.startsWith('data:image/jpeg;'))return jpeg(bytes)
  const view=new DataView(bytes.buffer)
  const read=(i:number)=>view.getUint32(i,true)
  if(raw.length<26||raw.slice(0,4)!=='RIFF'||read(4)+8!==raw.length||raw.slice(8,12)!=='WEBP')return invalid()
  let pos=12,frames=0,profile=false,flags=0
  while(pos+8<=raw.length){
    const type=raw.slice(pos,pos+4),n=read(pos+4),p=pos+8
    if(!n||p+n>raw.length)return invalid()
    let w=0,h=0
    if(type==='VP8 '&&n>=10&&raw.slice(p+3,p+6)==='\x9d\x01\x2a'){
      w=view.getUint16(p+6,true)&16383;h=view.getUint16(p+8,true)&16383;frames++
    }else if(type==='VP8L'&&n>=5&&bytes[p]===47){
      const wh=read(p+1);w=(wh&16383)+1;h=((wh>>>14)&16383)+1;frames++
    }else if(type==='VP8X'&&n===10&&pos===12&&!(bytes[p]&2)){
      w=(read(p+4)&0xffffff)+1;h=(read(p+6)>>>8)+1
      flags=bytes[p]
    }else if(type==='ICCP'){
      // Chrome canvas adds an ICC color profile even for opaque sRGB images.
      if(pos!==30||!(flags&32)||profile||n<128||n>65536||view.getUint32(p)!==n||raw.slice(p+36,p+40)!=='acsp')return invalid()
      profile=true
    }else if(type!=='ALPH')return invalid()
    if(type!=='ALPH'&&type!=='ICCP'&&!dimensions(w,h))return invalid()
    pos=p+n+(n%2)
  }
  if(pos!==raw.length||frames!==1||profile!==!!(flags&32))return invalid()
  return bytes.buffer
}
export const communityPromos=new Hono<Ctx>()
communityPromos.use('*',async(c,next)=>{
  needUser(c)
  if(!['GET','HEAD'].includes(c.req.method))sameOrigin(c)
  c.header('cache-control','private, no-store')
  c.header('x-content-type-options','nosniff')
  await next()
})
communityPromos.get('/feed',async c=>{
  const user=needUser(c)
  const rows=await c.env.DB.prepare(query+" AND p.status='active' ORDER BY p.updated_at DESC,p.id").all<Row>()
  const items=rows.results.filter(visible).map(publicInfo)
  return c.json({items,moderator:mod(c,user)})
})
communityPromos.get('/manage',async c=>{
  const user=needUser(c),moderator=mod(c,user)
  const rows=await c.env.DB.prepare(query+" AND (?1 OR p.owner_id=?2) ORDER BY p.status='pending' DESC,p.updated_at DESC,p.id")
    .bind(Number(moderator),user.id).all<Row>()
  const mine=rows.results.filter(r=>r.owner_id===user.id)
  const apps=await c.env.DB.prepare('SELECT client_id AS id,name,homepage,description,status FROM oauth_clients WHERE owner_id=? ORDER BY created_at DESC')
    .bind(user.id).all<{id:string;name:string;homepage:string;description:string;status:string}>()
  const artworkByApp=new Map(mine.map(r=>[r.app_id,poster(r)]))
  return c.json({auto:await bypass(c,user),moderator,mine:mine.map(privateInfo),
    apps:apps.results.map(a=>({...a,poster:artworkByApp.get(a.id)??null})),
    review:moderator?rows.results.map(privateInfo):[]})
})
communityPromos.get('/image/:id',async c=>{
  const user=needUser(c),r=await get(c,c.req.param('id'))
  if(!r.uploaded||r.revision!==c.req.query('v'))return missing()
  if(r.owner_id!==user.id&&!mod(c,user)&&!visible(r))return missing()
  const bytes=await c.env.DB.prepare('SELECT i.image FROM community_promo_images i JOIN community_promos p ON i.promo_id=p.id WHERE p.id=? AND p.revision=?')
    .bind(r.id,r.revision).first<ArrayBuffer>('image')??missing()
  const data=new Uint8Array(bytes)
  return c.body(data,200,{'content-type':data[0]===255?'image/jpeg':'image/webp','cross-origin-resource-policy':'same-origin'})
})
communityPromos.post('/save',async c=>{
  const user=needUser(c),db=c.env.DB
  const b=await boundedJson(c,715000)
  if(user.silenced)fail(403,'禁言期间不能发布宣传')
  const old=b.id===undefined?null:await get(c,b.id)
  if(old&&old.owner_id!==user.id)return missing()
  if(old&&old.revision!==b.revision)return stale()
  if(old?.status==='disabled')return fail(403,'这项宣传已被停用，请联系管理员')
  if(!['friend','oauth'].includes(String(b.kind))||(old&&old.kind!==b.kind))return fail(400,'请选择正确的宣传类型')
  if(b.kind==='oauth'&&(!old||old.app_id!==b.appId||old.app_status!=='active'))return fail(403,'仅可配置本人的已启用应用')
  const friend=b.kind==='friend'
  const title=friend?text(b.title,40,'名称'):''
  const url=friend?text(b.url,300,'网址'):''
  if(friend&&(!title||!urlOf(url)))return fail(400,'请填写名称和有效的公网 HTTPS 网址')
  const description=text(b.description??'',100,'宣传语')
  const theme=b.theme??(friend?'friend':'cloud')
  if(typeof theme!=='string'||!(['friend','cloud','video','locker'].includes(theme)||(theme==='custom'&&old&&poster(old))))
    return fail(400,'请选择有效的宣传图模板')
  const picture=b.image==null?null:promoImage(b.image)
  const id=old?.id??crypto.randomUUID().replaceAll('-',''),revision=crypto.randomUUID().replaceAll('-','')
  const status=await bypass(c,user)?'active':'pending'
  const write=old?db.prepare(`UPDATE community_promos SET title=?,url=?,description=?,theme=?,status=?,note='',revision=?,updated_at=?
    WHERE id=? AND owner_id=? AND revision=? AND status<>'disabled'`)
    .bind(title,url,description,theme,status,revision,now(),id,user.id,old.revision):
    db.prepare(`INSERT INTO community_promos(id,owner_id,kind,title,url,description,theme,status,revision,updated_at)
    SELECT ?1,?2,'friend',?3,?4,?5,?6,?7,?8,?9 WHERE (SELECT count(*) FROM community_promos WHERE kind='friend' AND owner_id=?2)<3`)
    .bind(id,user.id,title,url,description,theme,status,revision,now())
  const batch=[write]
  if(picture){
    batch.push(db.prepare(`INSERT INTO community_promo_images(promo_id,image)
      SELECT id,? FROM community_promos WHERE id=? AND revision=? ON CONFLICT(promo_id) DO UPDATE SET image=excluded.image`)
      .bind(picture,id,revision))
  }else if(b.image===null){
    batch.push(db.prepare('DELETE FROM community_promo_images WHERE promo_id=?1 AND EXISTS(SELECT 1 FROM community_promos WHERE id=?1 AND revision=?2)').bind(id,revision))
  }
  const [saved]=await db.batch(batch)
  if(!saved.meta.changes)return old?stale():fail(409,'每人最多添加 3 个友链')
  return c.json({ok:true,status})
})
communityPromos.post('/control',async c=>{
  const user=needUser(c),db=c.env.DB,b=await boundedJson(c,2048)
  const r=await get(c,b.id)
  const self=b.action==='hide'||b.action==='delete'
  if(self?r.owner_id!==user.id:!mod(c,user))return fail(403,'无操作权限')
  if(r.revision!==b.revision)return stale()
  if(b.action==='delete'){
    if(r.kind!=='friend')return fail(400,'OAuth 应用仅支持下架宣传')
    const result=await db.prepare('DELETE FROM community_promos WHERE id=? AND revision=?').bind(r.id,r.revision).run()
    if(!result.meta.changes)return stale()
  }else{
    const next=b.action==='hide'&&['active','pending'].includes(r.status)?'hidden':
      b.action==='approve'&&r.status==='pending'?'active':
      b.action==='reject'&&r.status==='pending'?'rejected':
      b.action==='disable'&&r.status==='active'?'disabled':
      b.action==='enable'&&r.status==='disabled'?'active':null
    if(!next)return fail(409,'当前状态无法进行此操作')
    const result=await db.prepare(`UPDATE community_promos SET status=?,note=?,revision=lower(hex(randomblob(16))),updated_at=? WHERE id=? AND revision=?`)
      .bind(next,self?'':text(b.note??'',100,'审核说明'),now(),r.id,r.revision).run()
    if(!result.meta.changes)return stale()
  }
  return c.json({ok:true})
})
communityPromos.post('/click',async c=>{
  const user=needUser(c),db=c.env.DB,b=await boundedJson(c,512)
  const r=await get(c,b.id)
  if(r.revision!==b.revision||!visible(r))return missing()
  const t=now()
  const results=await db.batch([
    db.prepare('DELETE FROM community_promo_hits WHERE hit_at<=?').bind(t-30),
    db.prepare(`INSERT INTO community_promo_hits(promo_id,uid,hit_at)
      SELECT id,?,? FROM community_promos WHERE id=? AND revision=? AND status='active'
      ON CONFLICT(promo_id,uid) DO NOTHING`).bind(user.id,t,r.id,r.revision),
    db.prepare("SELECT clicks FROM community_promos WHERE id=? AND revision=? AND status='active'").bind(r.id,r.revision)
  ])
  const row=results[2].results[0] as {clicks:number}|undefined
  if(!row)return missing()
  return c.json({ok:true,clicks:row.clicks})
})
