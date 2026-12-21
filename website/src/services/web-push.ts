import webpush from 'web-push'
import type {Env} from '../env'
import {sha256} from '../lib/crypto'
import {now} from '../lib/time'
import {CHAT_HISTORY_FLOOR} from './chat-access'
import {ANON_GROUP_IDS,ANON_HISTORY_SECONDS,seesAnonGroup} from './identity-mask'
import {mainStreamSql} from './chat-bot-space'
import {kindsSql, relevanceKinds, type RelevanceKind} from './chat-relevance'
import {RX_JOIN,rxPrefSql,rxUnseenCount,rxVisible} from './chat-rx'

export function pushConfigured(env:Env){return !!(env.PUSH_VAPID_PUBLIC_KEY&&env.PUSH_VAPID_PRIVATE_KEY)}
// 站长另外信任的推送中继（自建的 UnifiedPush / ntfy 之类）：PUSH_EXTRA_ENDPOINT_HOSTS 里逗号分隔的完整主机名，只做精确匹配。
// 不配置时只认下面四家浏览器推送平台。
const HOST_RE=/^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/
const extraPushHosts=(env:Env)=>(env.PUSH_EXTRA_ENDPOINT_HOSTS??'').toLowerCase().split(',').map(h=>h.trim()).filter(h=>HOST_RE.test(h))
const relayEndpoint=(env:Env,endpoint:string)=>{try{return extraPushHosts(env).includes(new URL(endpoint).hostname)}catch{return false}}
// Exact provider hosts only. Never follow a redirect supplied by a subscription.
export function validPushEndpoint(env:Env,value:unknown):value is string{
 if(typeof value!=='string'||value.length>2048)return false
 try{
  const u=new URL(value)
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&u.pathname.length>1&&
   (u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||u.hostname==='web.push.apple.com'||/^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)
    ||extraPushHosts(env).includes(u.hostname))
 }catch{return false}
}
export function validPushKey(value:unknown,bytes:number):value is string{
 if(typeof value!=='string'||!/^[A-Za-z0-9_-]+={0,2}$/.test(value))return false
 try{const raw=atob(value.replaceAll('-','+').replaceAll('_','/'));return raw.length===bytes&&(bytes!==65||raw.charCodeAt(0)===4)}catch{return false}
}

// ---------- 何时推 ----------
// 「和我有关」（@我、回复我）和私信：正在看那个会话的什么都不做；在站内其他页面的由页面弹应用内横幅；
// 没有正在使用的页面就立即推到设备，同一会话 10 秒内合并成一条。离开页面时补推还没看到、也没推过的。
// 普通群消息（通知等级为「所有消息」的群、设备选了「全部」）：首条立即推，之后每台设备 5 分钟最多一条。
// 回应（别人给我的群消息点表情、挂短语）：同「和我有关」，但等 10 秒再推，把连着点的合成一条。
// 推送内容不含消息正文和发送者；每分钟的定时任务只做兜底：进程重启丢掉的合并、离开后的补推、5 分钟冷却后的普通消息。
const RECENT=6*3600 // 补推范围
const SETTLE=15 // 实时路径来不及处理的，定时任务 15 秒后兜底
const GROUP_GAP=300
const MERGE_MS=10_000
const RETRY_DISABLED=6*3600 // 连续失败 3 次停用的设备，6 小时后重新启用
const RETRY_RELAY=300 // 站长信任的自建中继一时连不上（超时、限流、5xx）多半是在重启：停用后 5 分钟就再试

type Device={id:string;user_id:number;session_id:string;endpoint:string;p256dh:string;auth:string;failures:number;scope:number;pushed_at:number;pending_at:number|null;last_message_id:number;enabled:number;next_check_at:number}
export type PushPayload={kind:'relevant'|'dm'|'group';body:string;url:string;tag:string;badge:number}

const presenceOf=(env:Env,uid:number)=>env.CHAT_REALTIME?.presence?.of(uid)??null
// 有页面正在使用：不推到设备（看着那个会话的什么都不需要，其他页面由应用内横幅提醒）。
const inUse=(env:Env,uid:number)=>!!presenceOf(env,uid)?.active

const DEVICE_ROWS=`SELECT p.id,p.user_id,p.session_id,p.endpoint,p.p256dh,p.auth,p.failures,p.scope,p.pushed_at,p.pending_at,p.last_message_id,p.enabled,p.next_check_at
 FROM web_push_subscriptions p JOIN sessions s ON s.id=p.session_id AND s.user_id=p.user_id JOIN users u ON u.id=p.user_id
 WHERE s.expires_at>?2 AND u.disabled=0 AND u.kind='user'`
const DEVICES=`${DEVICE_ROWS} AND p.enabled=1`
// 用户的可用设备，以及有没有定时任务很快就会重新启用的设备：5 分钟内到点（多半是自建中继在重启）或者已经到点，端点主机也还在白名单里。
// 没有可用设备时，这种情况消息先不认领，恢复后由定时任务补推。浏览器推送平台停 6 小时的（只有最后 5 分钟算）、主机不在白名单的不等。
const devicesOf=async(env:Env,uid:number,t:number)=>{
 const rows=(await env.DB.prepare(`${DEVICE_ROWS} AND p.user_id=?1`).bind(uid,t).all<Device>()).results
 return {devices:rows.filter(d=>d.enabled),retrying:rows.some(d=>!d.enabled&&d.next_check_at<=t+RETRY_RELAY&&validPushEndpoint(env,d.endpoint))}
}

// 消息须在当前群成员可见的范围内，包括入群当天、封禁、撤回及 BOT 空间。
const visibleMessage=()=>`x.deleted=0 AND x.created_at>=cm.joined_at AND x.id>=${CHAT_HISTORY_FLOOR}
 AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=cm.group_id AND b.user_id=cm.user_id)
 AND ${mainStreamSql('x')}`
const ordinaryMessage=()=>`${visibleMessage()} AND cm.notify_level=0 AND x.id>cm.last_read AND x.user_id<>cm.user_id
 AND NOT EXISTS(SELECT 1 FROM chat_relevance r WHERE r.message_id=x.id AND r.user_id=cm.user_id)`

async function deliver(env:Env,device:Device,payload:PushPayload,t:number){
 const live=await env.DB.prepare(`${DEVICES} AND p.id=?1 AND p.user_id=?3 AND p.session_id=?4 AND (?5=0 OR p.scope=0)`)
  .bind(device.id,now(),device.user_id,device.session_id,payload.kind==='group'?1:0).first<Device>()
 if(!live||inUse(env,device.user_id))return false
 device=live
 // 重新绑定到其他会话的设备不受旧任务影响。
 const guard='id=?1 AND session_id=?2'
 // 端点主机不在白名单了（比如站长暂时没配 PUSH_EXTRA_ENDPOINT_HOSTS）：停用而不删除，主机重新被允许后由定时任务恢复。
 if(!validPushEndpoint(env,device.endpoint)){await env.DB.prepare(`UPDATE web_push_subscriptions SET enabled=0,next_check_at=?3 WHERE ${guard}`).bind(device.id,device.session_id,t).run();return false}
 let status=0
 try{
  const ordinary=payload.kind==='group'
  const details=webpush.generateRequestDetails({endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth}},
   JSON.stringify({...payload,binding:await sha256(device.session_id+device.id)}),
   {vapidDetails:{subject:'https://52dmeme.com',publicKey:env.PUSH_VAPID_PUBLIC_KEY!,privateKey:env.PUSH_VAPID_PRIVATE_KEY!},
    TTL:ordinary?GROUP_GAP:RECENT,urgency:ordinary?'normal':'high',contentEncoding:'aes128gcm'})
  const response=await fetch(details.endpoint,{method:details.method,headers:details.headers,body:details.body as BodyInit,redirect:'manual',signal:AbortSignal.timeout(5000)})
  status=response.status
  await response.body?.cancel()
 }catch{status=0} // No endpoint, keys, message or provider response in logs.
 if(status>=200&&status<300){
  if(device.failures)await env.DB.prepare(`UPDATE web_push_subscriptions SET failures=0 WHERE ${guard}`).bind(device.id,device.session_id).run()
  return true
 }
 // 用户关掉了通知权限、卸载了应用或订阅过期：推送平台返回 404 / 410，删除这台设备。
 if(status===404||status===410)await env.DB.prepare(`DELETE FROM web_push_subscriptions WHERE ${guard}`).bind(device.id,device.session_id).run()
 else{
  // 浏览器推送平台连续失败基本是订阅坏了，隔 6 小时再看；自建中继的临时故障很快会恢复，不该让设备半天收不到提醒。
  const soon=(status===0||status===408||status===429||status>=500)&&relayEndpoint(env,device.endpoint)
  await env.DB.prepare(`UPDATE web_push_subscriptions SET failures=failures+1,enabled=CASE WHEN failures+1>=3 THEN 0 ELSE enabled END,next_check_at=?3 WHERE ${guard}`)
   .bind(device.id,device.session_id,t+(soon?RETRY_RELAY:RETRY_DISABLED)).run()
 }
 return false
}
async function deliverAll(env:Env,devices:Device[],payload:PushPayload,t:number){
 let delivered=false
 await pool(devices,4,async d=>{if(await deliver(env,d,payload,t))delivered=true})
 return delivered
}

// 图标角标：没看过的「和我有关」和回应（完全静音的群除外）+ 没静音的私信未读数。页面在线时由页面自己设置。
export async function badgeCount(env:Env,uid:number,kinds:RelevanceKind[]){
 const row=await env.DB.prepare(`SELECT
  (SELECT COUNT(*) FROM chat_relevance r INDEXED BY idx_chat_relevance_unseen CROSS JOIN chat_messages x ON x.id=r.message_id
    JOIN chat_members cm ON cm.group_id=r.group_id AND cm.user_id=r.user_id
    WHERE r.user_id=?1 AND r.seen_at IS NULL AND ${kindsSql(kinds)} AND cm.notify_level<2 AND ${visibleMessage()}
    AND (cm.group_id NOT IN (${[...ANON_GROUP_IDS].join(',')}) OR x.created_at>=?2))
  +(SELECT COUNT(*) FROM dm_threads t JOIN dm_messages m INDEXED BY idx_dm_messages_thread ON m.thread_id=t.id AND m.id>t.read_low
    WHERE t.user_low=?1 AND t.mute_low=0 AND t.last_message_id>t.read_low AND m.sender_id<>?1)
  +(SELECT COUNT(*) FROM dm_threads t JOIN dm_messages m INDEXED BY idx_dm_messages_thread ON m.thread_id=t.id AND m.id>t.read_high
    WHERE t.user_high=?1 AND t.mute_high=0 AND t.last_message_id>t.read_high AND m.sender_id<>?1)
  +${rxUnseenCount('?1',` AND (cm.group_id NOT IN (${[...ANON_GROUP_IDS].join(',')}) OR x.created_at>=?2)`)} AS n`).bind(uid,seesAnonGroup(env,{id:uid})?0:now()-ANON_HISTORY_SECONDS).first<{n:number}>()
 return row?.n??0
}

// 同一账号同一会话 10 秒内只推一次，期间来的在窗口结束时合并推出（取那时的状态）。
const merging=new Map<string,{last:number;timer?:ReturnType<typeof setTimeout>}>()
function merged(key:string,run:()=>Promise<unknown>){
 const t=Date.now(),entry=merging.get(key)
 if(entry?.timer)return Promise.resolve()
 if(entry&&t-entry.last<MERGE_MS){
  entry.timer=setTimeout(()=>{entry.timer=undefined;entry.last=Date.now();run().catch(()=>console.error('web_push_merge_failed'))},entry.last+MERGE_MS-t)
  return Promise.resolve()
 }
 if(merging.size>2000)for(const [k,v] of merging)if(!v.timer&&t-v.last>=MERGE_MS)merging.delete(k)
 merging.set(key,{last:t})
 return run()
}

// 定时任务里逐个处理会被慢的推送平台拖住，限制并发。
async function pool<T>(items:T[],size:number,run:(item:T)=>Promise<unknown>){
 let next=0
 await Promise.all(Array.from({length:Math.min(size,items.length)},async()=>{while(next<items.length)await run(items[next++]).catch(()=>console.error('web_push_task_failed'))}))
}

const userKinds=async(db:D1Database,uid:number)=>relevanceKinds(await db.prepare('SELECT notif_prefs FROM users WHERE id=?').bind(uid).first<{notif_prefs:string|null}>()??{})

// 认领这个群里还没看过、也没推过的「和我有关」，符合条件的合并成一条推出去。认领即记为推过，没有设备的也不再重复检查；设备很快就会重试的先不认领。
async function pushRelevantGroup(env:Env,uid:number,gid:number){
 const t=now()
 if(inUse(env,uid))return
 const {devices,retrying}=await devicesOf(env,uid,t)
 if(!devices.length&&retrying)return
 const claimed=(await env.DB.prepare(`UPDATE chat_relevance SET pushed_at=?3
  WHERE user_id=?1 AND group_id=?2 AND seen_at IS NULL AND pushed_at IS NULL AND created_at>?4 RETURNING message_id,kind`)
  .bind(uid,gid,t,t-RECENT).all<{message_id:number;kind:RelevanceKind}>()).results
 if(!claimed.length||!devices.length)return
 const kinds=await userKinds(env.DB,uid)
 const level=(await env.DB.prepare('SELECT notify_level FROM chat_members WHERE group_id=? AND user_id=?').bind(gid,uid).first<{notify_level:number}>())?.notify_level
 if(level===undefined||level>=2)return
 const wanted=claimed.filter(r=>kinds.includes(r.kind))
 if(!wanted.length)return
 const visible=new Set((await env.DB.prepare(`SELECT x.id FROM chat_messages x JOIN chat_members cm ON cm.group_id=x.group_id AND cm.user_id=?2 WHERE x.id IN (SELECT value FROM json_each(?1)) AND x.group_id=?3 AND cm.notify_level<2 AND ${visibleMessage()}`)
  .bind(JSON.stringify(wanted.map(r=>r.message_id)),uid,gid).all<{id:number}>()).results.map(r=>r.id))
 const items=wanted.filter(r=>visible.has(r.message_id)).sort((a,b)=>a.message_id-b.message_id)
 if(!items.length)return
 const first=items[0]
 let delivered=false
 try{
  delivered=await deliverAll(env,devices,{kind:'relevant',tag:'jh-rel-g'+gid,url:`/chat/${gid}?m=${first.message_id}`,badge:await badgeCount(env,uid,kinds),
  body:items.length>1?`群聊里有 ${items.length} 条和你有关的新消息`:first.kind==='at'?'有人在群聊里 @了你':'有人回复了你的群消息'},t)
 }finally{
  if(!delivered)await env.DB.prepare(`UPDATE chat_relevance SET pushed_at=NULL WHERE user_id=?1 AND pushed_at=?2 AND seen_at IS NULL
   AND message_id IN (SELECT value FROM json_each(?3))`).bind(uid,t,JSON.stringify(items.map(r=>r.message_id))).run()
 }
}

type Thread={id:number;user_low:number;user_high:number;last_message_id:number;sender:number|null;push_low:number;push_high:number}
const side=(thread:Thread,uid:number)=>thread.user_low===uid?'low':'high'

// 私信：认领这个会话里还没推过的未读（推送位置记到最后一条），合并成一条。设备很快就会重试的先不推进推送位置。
async function pushDmThread(env:Env,uid:number,tid:number){
 const t=now()
 if(inUse(env,uid))return
 const thread=await env.DB.prepare('SELECT id,user_low,user_high,push_low,push_high FROM dm_threads WHERE id=? AND ? IN (user_low,user_high)').bind(tid,uid).first<Thread>()
 if(!thread)return
 const s=side(thread,uid),previous=thread[`push_${s}`]
 const unread=await env.DB.prepare(`SELECT COUNT(*) AS n,MAX(m.id) AS last FROM dm_threads d JOIN dm_messages m ON m.thread_id=d.id
  WHERE d.id=?1 AND d.mute_${s}=0 AND m.sender_id<>?2 AND m.id>MAX(d.read_${s},d.push_${s}) AND m.created_at>?3`)
  .bind(tid,uid,t-RECENT).first<{n:number;last:number}>()
 if(!unread?.n)return
 const {devices,retrying}=await devicesOf(env,uid,t)
 if(!devices.length&&retrying)return
 const claim=await env.DB.prepare(`UPDATE dm_threads SET push_${s}=?2 WHERE id=?1 AND push_${s}=?3 AND read_${s}<?2 AND mute_${s}=0 RETURNING id`)
  .bind(tid,unread.last,previous).first()
 if(!claim||!devices.length)return
 let delivered=false
 try{
  delivered=await deliverAll(env,devices,{kind:'dm',tag:'jh-dm-'+tid,url:'/dm/'+tid,badge:await badgeCount(env,uid,await userKinds(env.DB,uid)),
   body:unread.n>1?`你有 ${unread.n} 条新私信`:'你收到一条新私信'},t)
 }finally{
  if(!delivered)await env.DB.prepare(`UPDATE dm_threads SET push_${s}=?3 WHERE id=?1 AND push_${s}=?2`).bind(tid,unread.last,previous).run()
 }
}

// 回应（表情、短语）：认领还没推过、也没看过的，合成一条。和「和我有关」同走 relevant，已发的安卓安装包会照常弹出。
// 推送里不写谁回应、回应了什么。认领即记为推过；推出去（或不用推）后从 fresh 里减掉这次的数，没推出去的放回去，下次连同新的一起推。
const anonSince=(env:Env,uid:number)=>seesAnonGroup(env,{id:uid})?0:now()-ANON_HISTORY_SECONDS
async function pushRx(env:Env,uid:number){
 const t=now()
 if(inUse(env,uid))return
 const {devices,retrying}=await devicesOf(env,uid,t)
 if(!devices.length&&retrying)return
 const claimed=(await env.DB.prepare(`UPDATE chat_rx SET pushed_at=?2
  WHERE user_id=?1 AND pushed_at IS NULL AND at>seen_at AND at>?3 RETURNING message_id,group_id,fresh,at`)
  .bind(uid,t,t-RECENT).all<{message_id:number;group_id:number;fresh:number;at:number}>()).results
 // 认领之后又有人新加的会把 pushed_at 清掉，所以按这次认领的数减，不直接清零。
 const settle=(rows:typeof claimed)=>rows.length?env.DB.prepare(`UPDATE chat_rx
  SET fresh=MAX(0,fresh-COALESCE((SELECT json_extract(value,'$[1]') FROM json_each(?2) WHERE json_extract(value,'$[0]')=chat_rx.message_id),0))
  WHERE user_id=?1 AND message_id IN (SELECT json_extract(value,'$[0]') FROM json_each(?2))`).bind(uid,JSON.stringify(rows.map(r=>[r.message_id,r.fresh]))).run():null
 if(!claimed.length)return
 if(!devices.length){await settle(claimed);return}
 const visible=new Set((await env.DB.prepare(`SELECT q.message_id FROM chat_rx q ${RX_JOIN}
  WHERE q.message_id IN (SELECT value FROM json_each(?1)) AND q.user_id=?2 AND ${rxVisible()} AND ${rxPrefSql('?2')}
  AND (cm.group_id NOT IN (${[...ANON_GROUP_IDS].join(',')}) OR x.created_at>=?3)`)
  .bind(JSON.stringify(claimed.map(r=>r.message_id)),uid,anonSince(env,uid)).all<{message_id:number}>()).results.map(r=>r.message_id))
 const items=claimed.filter(r=>visible.has(r.message_id)).sort((a,b)=>b.at-a.at)
 await settle(claimed.filter(r=>!visible.has(r.message_id)))
 if(!items.length)return
 const n=items.reduce((a,r)=>a+Math.max(1,r.fresh),0),latest=items[0]
 let delivered=false
 try{
  delivered=await deliverAll(env,devices,{kind:'relevant',tag:'jh-rx',url:`/chat/${latest.group_id}?m=${latest.message_id}`,badge:await badgeCount(env,uid,await userKinds(env.DB,uid)),
   body:n>1?`你的群消息收到 ${n} 个新回应`:'有人回应了你的群消息'},t)
 }finally{
  if(delivered)await settle(items)
  else await env.DB.prepare(`UPDATE chat_rx SET pushed_at=NULL WHERE user_id=?1 AND pushed_at=?2 AND message_id IN (SELECT value FROM json_each(?3))`)
   .bind(uid,t,JSON.stringify(items.map(r=>r.message_id))).run()
 }
}
// 点了表情、挂了短语之后调用（不等待）：等 10 秒再推，同一个人连着点几下合成一条；进程重启丢掉的由定时任务兜底。
const rxTimers=new Map<number,ReturnType<typeof setTimeout>>()
export function pushRxSoon(env:Env,uid:number){
 if(!pushConfigured(env)||rxTimers.has(uid)||rxTimers.size>2000)return
 rxTimers.set(uid,setTimeout(()=>{rxTimers.delete(uid);pushRx(env,uid).catch(()=>console.error('web_push_rx_failed'))},MERGE_MS))
}

// 普通群消息：对设备选了「全部」、这个群是「所有消息」、自己不在线的成员。冷却中的记下 pending_at，冷却结束后由定时任务补一条。
async function pushOrdinary(env:Env,gid:number,mid:number,sender:number,t:number){
 const {results}=await env.DB.prepare(`${DEVICES} AND p.scope=0 AND p.user_id<>?3
  AND p.user_id IN (SELECT cm.user_id FROM chat_members cm JOIN chat_messages x ON x.id=?4 AND x.group_id=cm.group_id
   WHERE cm.group_id=?1 AND ${ordinaryMessage()})`).bind(gid,t,sender,mid).all<Device>()
 const badges=new Map<number,Promise<number>>()
 await pool(results.filter(d=>!inUse(env,d.user_id)),4,async device=>{
  const args=[device.id,device.user_id,device.session_id,mid,t] as const
  const guard='id=?1 AND user_id=?2 AND session_id=?3 AND scope=0 AND enabled=1'
  const claim=await env.DB.prepare(`UPDATE web_push_subscriptions SET pushed_at=?5,pending_at=NULL,last_message_id=?4
   WHERE ${guard} AND pushed_at<=?6 RETURNING id`).bind(...args,t-GROUP_GAP).first()
  if(!claim){
   await env.DB.prepare(`UPDATE web_push_subscriptions SET pending_at=COALESCE(pending_at,?5),last_message_id=?4
    WHERE ${guard} AND (pending_at IS NULL OR last_message_id<?4) AND (pushed_at<>?5 OR last_message_id<>?4)`).bind(...args).run()
   return
  }
  if(!badges.has(device.user_id))badges.set(device.user_id,userKinds(env.DB,device.user_id).then(k=>badgeCount(env,device.user_id,k)))
  const ok=await deliver(env,device,{kind:'group',tag:'jh-group-message',url:'/chat/'+gid,body:'群聊有新消息',badge:await badges.get(device.user_id)!},t)
  if(!ok)await env.DB.prepare(`UPDATE web_push_subscriptions SET pending_at=?5 WHERE ${guard} AND last_message_id=?4 AND pushed_at=?5`).bind(...args).run()
 })
}

// 发出一条群消息后调用（不等待）。
export async function pushChatMessage(env:Env,mid:number){
 if(!pushConfigured(env))return
 const t=now()
 const message=await env.DB.prepare(`SELECT x.id,x.group_id,x.user_id,${mainStreamSql('x')} AS main FROM chat_messages x WHERE x.id=? AND x.deleted=0`).bind(mid).first<{id:number;group_id:number;user_id:number;main:number}>()
 if(!message?.main)return
 const {results}=await env.DB.prepare('SELECT user_id FROM chat_relevance WHERE message_id=? AND seen_at IS NULL AND pushed_at IS NULL').bind(mid).all<{user_id:number}>()
 await Promise.all([
  ...results.filter(r=>!inUse(env,r.user_id)).map(r=>merged(`${r.user_id}:g${message.group_id}`,()=>pushRelevantGroup(env,r.user_id,message.group_id))),
  pushOrdinary(env,message.group_id,mid,message.user_id,t),
 ])
}

// 发出一条私信后调用（不等待）。
export async function pushDm(env:Env,tid:number,mid:number){
 if(!pushConfigured(env))return
 const thread=await env.DB.prepare('SELECT t.id,t.user_low,t.user_high,t.last_message_id,m.sender_id AS sender FROM dm_threads t JOIN dm_messages m ON m.id=?2 AND m.thread_id=t.id WHERE t.id=?1').bind(tid,mid).first<Thread>()
 if(!thread?.sender)return
 const to=thread.sender===thread.user_low?thread.user_high:thread.user_low
 if(inUse(env,to))return
 await merged(`${to}:dm${tid}`,()=>pushDmThread(env,to,tid))
}

// 账号最后一个页面不再使用时（实时连接报告离开或断开）调用：补推期间没看到、也没推过的。
export async function chatPushAway(env:Env,uid:number){
 if(!pushConfigured(env)||inUse(env,uid))return
 const t=now()
 const [groups,threads]=await Promise.all([
  env.DB.prepare(`SELECT DISTINCT group_id FROM chat_relevance INDEXED BY idx_chat_relevance_unseen
   WHERE user_id=?1 AND seen_at IS NULL AND pushed_at IS NULL AND created_at>?2`).bind(uid,t-RECENT).all<{group_id:number}>(),
  env.DB.prepare(`SELECT id FROM dm_threads WHERE last_at>?2 AND (
    (user_low=?1 AND mute_low=0 AND last_message_id>MAX(push_low,read_low) AND EXISTS(SELECT 1 FROM dm_messages m WHERE m.thread_id=dm_threads.id AND m.id>MAX(push_low,read_low) AND m.sender_id=user_high))
    OR (user_high=?1 AND mute_high=0 AND last_message_id>MAX(push_high,read_high) AND EXISTS(SELECT 1 FROM dm_messages m WHERE m.thread_id=dm_threads.id AND m.id>MAX(push_high,read_high) AND m.sender_id=user_low)))`).bind(uid,t-RECENT).all<{id:number}>(),
 ])
 const rx=await env.DB.prepare('SELECT 1 FROM chat_rx WHERE user_id=?1 AND pushed_at IS NULL AND at>seen_at AND at>?2 LIMIT 1').bind(uid,t-RECENT).first()
 await Promise.all([
  ...groups.results.map(g=>merged(`${uid}:g${g.group_id}`,()=>pushRelevantGroup(env,uid,g.group_id))),
  ...threads.results.map(x=>merged(`${uid}:dm${x.id}`,()=>pushDmThread(env,uid,x.id))),
  ...rx?[merged(`${uid}:rx`,()=>pushRx(env,uid))]:[],
 ])
}

// 每分钟的兜底。
export async function runWebPush(env:Env,t:number){
 if(!pushConfigured(env))return {relevant:0,dm:0,group:0,rx:0}
 const db=env.DB
 // 停用的设备到点后重新启用，失败次数从头计。端点主机仍不在白名单的不启用；因主机不在白名单而停用的随时到点，站长重新允许后下一分钟就恢复。
 const off=(await db.prepare('SELECT p.id,p.endpoint FROM web_push_subscriptions p JOIN sessions s ON s.id=p.session_id WHERE p.enabled=0 AND p.next_check_at<=?1 AND s.expires_at>?1').bind(t).all<{id:string;endpoint:string}>()).results.filter(d=>validPushEndpoint(env,d.endpoint))
 if(off.length)await db.prepare('UPDATE web_push_subscriptions SET enabled=1,failures=0 WHERE enabled=0 AND next_check_at<=?2 AND id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(off.map(d=>d.id)),t).run()
 const [relevant,threads,pending,rx]=await Promise.all([
  db.prepare(`SELECT DISTINCT user_id,group_id FROM chat_relevance INDEXED BY idx_chat_relevance_push
   WHERE seen_at IS NULL AND pushed_at IS NULL AND created_at>?1 AND created_at<=?2 ORDER BY created_at DESC LIMIT 500`).bind(t-RECENT,t-SETTLE).all<{user_id:number;group_id:number}>(),
  db.prepare(`SELECT t.id,t.user_low AS recipient FROM dm_threads t INDEXED BY idx_dm_threads_last_at
   WHERE t.last_at>?1 AND t.last_at<=?2 AND t.mute_low=0 AND t.last_message_id>MAX(t.read_low,t.push_low)
    AND EXISTS(SELECT 1 FROM dm_messages m WHERE m.thread_id=t.id AND m.id>MAX(t.read_low,t.push_low) AND m.sender_id=t.user_high AND m.created_at>?1)
   UNION ALL SELECT t.id,t.user_high FROM dm_threads t INDEXED BY idx_dm_threads_last_at
   WHERE t.last_at>?1 AND t.last_at<=?2 AND t.mute_high=0 AND t.last_message_id>MAX(t.read_high,t.push_high)
    AND EXISTS(SELECT 1 FROM dm_messages m WHERE m.thread_id=t.id AND m.id>MAX(t.read_high,t.push_high) AND m.sender_id=t.user_low AND m.created_at>?1)
   LIMIT 200`).bind(t-RECENT,t-SETTLE).all<{id:number;recipient:number}>(),
  db.prepare(`${DEVICES} AND p.pending_at IS NOT NULL AND p.scope=0 AND p.pushed_at<=?1 ORDER BY p.pending_at LIMIT 100`)
   .bind(t-GROUP_GAP,t).all<Device>(),
  db.prepare(`SELECT DISTINCT user_id FROM chat_rx INDEXED BY idx_chat_rx_notice_push WHERE pushed_at IS NULL AND at>?1 AND at<=?2 AND at>seen_at LIMIT 500`)
   .bind(t-RECENT,t-SETTLE).all<{user_id:number}>(),
 ])
 const away=(uid:number)=>!inUse(env,uid)
 // 正在使用的账号留到离开时再推（离开时由实时连接直接触发），这里跳过。
 await pool(relevant.results.filter(r=>away(r.user_id)),4,r=>merged(`${r.user_id}:g${r.group_id}`,()=>pushRelevantGroup(env,r.user_id,r.group_id)))
 await pool(threads.results.filter(x=>away(x.recipient)),4,x=>merged(`${x.recipient}:dm${x.id}`,()=>pushDmThread(env,x.recipient,x.id)))
 await pool(rx.results.filter(r=>away(r.user_id)),4,r=>merged(`${r.user_id}:rx`,()=>pushRx(env,r.user_id)))
 // 重查实际排队的消息，阅读、退群、撤回、切换账号或范围后不会再发。
 await pool(pending.results,4,async p=>{
  const group=away(p.user_id)?await db.prepare(`SELECT x.group_id FROM chat_messages x
   JOIN chat_members cm ON cm.group_id=x.group_id AND cm.user_id=?1
   WHERE x.id=?2 AND x.created_at>?3 AND ${ordinaryMessage()}`).bind(p.user_id,p.last_message_id,t-RECENT).first<{group_id:number}>():null
  const device=await db.prepare(`UPDATE web_push_subscriptions SET pending_at=NULL${group?',pushed_at=?6':''}
   WHERE id=?1 AND session_id=?2 AND user_id=?3 AND pending_at=?4 AND last_message_id=?5 AND enabled=1 AND scope=0 RETURNING *`)
   .bind(p.id,p.session_id,p.user_id,p.pending_at,p.last_message_id,...group?[t]:[]).first<Device>()
  if(group&&device){
   const ok=await deliver(env,device,{kind:'group',tag:'jh-group-message',url:'/chat/'+group.group_id,body:'群聊有新消息',badge:await badgeCount(env,p.user_id,await userKinds(db,p.user_id))},t)
   if(!ok)await db.prepare(`UPDATE web_push_subscriptions SET pending_at=?4 WHERE id=?1 AND user_id=?2 AND session_id=?3 AND last_message_id=?5 AND pushed_at=?6 AND pending_at IS NULL AND scope=0`)
    .bind(p.id,p.user_id,p.session_id,p.pending_at,p.last_message_id,t).run()
  }
 })
 return {relevant:relevant.results.length,dm:threads.results.length,group:pending.results.length,rx:rx.results.length}
}
