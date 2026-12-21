import { Hono } from 'hono'
import type { C, Ctx } from '../types.ts'
import { boundedJson, fail, sameOrigin } from '../lib/http.ts'
import { now } from '../lib/time.ts'
import { needUser } from '../services/auth.ts'
import { checkImageSpaceReadiness } from '../services/image-space-readiness.ts'
import { canManageImageSpace, canReadImageWorkMedia, findImageSpace, imageSpaceCapabilities, imageSpaceEnabled, imageSpaceSetupIsComplete, type ImageSpacePolicy } from '../services/image-space.ts'
import { describeImageSize } from '../services/image-space-sizes.ts'
import { imageChannelName } from '../services/image-space-providers.ts'
import { isAnonGroup } from '../services/anon-identity.ts'
import { ANON_GROUP_IDS, ANON_HISTORY_SECONDS, OLD_ALIAS, seesAnonGroup } from '../services/identity-mask.ts'

const works = '/api/chat/groups/:id/image-works'
const media = '/api/image-works/:work/media'
const favorites = '/api/image-favorites'
const unavailable = () => fail(404, '作品不可用')
// 与群聊日界一致。清理任务运行前也不能读到昨天的作品，跨日完成的旧任务同样不公开。
const today = (field:string) => `(${field}+28800)/86400=(unixepoch()+28800)/86400`
const visible = `j.status='succeeded' AND j.work_id IS NOT NULL AND j.deleted_at IS NULL AND j.moderation_state<>'removed'
  AND NOT EXISTS(SELECT 1 FROM chat_group_policy gp WHERE gp.group_id=j.group_id AND gp.kind='abyss'
    AND NOT (${today('j.created_at')} AND ${today('j.published_at')}))`
const fields = `j.work_id,j.published_at,j.size,j.image_width,j.image_height,j.moderation_state,
  COALESCE(a.nick,a.name,a.username,'已注销') AS author,COALESCE(o.nick,o.name,o.username,'已注销') AS provider,
  pg.label AS channel_label,p.kind AS channel_kind,
  COALESCE((SELECT x.model FROM image_job_attempts x WHERE x.job_id=j.id AND x.outcome='succeeded' ORDER BY x.id DESC LIMIT 1),p.model) AS channel_model,
  bu.name AS channel_bot,j.provider_id AS channel_id`
// 渠道：成员看到群管理员起的备注名，没有备注时为「主人 + 模型/机器人」。模型取生成当时的记录。
const authors = `LEFT JOIN users a ON a.id=j.requester_id LEFT JOIN image_providers p ON p.id=j.provider_id
  LEFT JOIN users o ON o.id=p.owner_id LEFT JOIN image_provider_groups pg ON pg.provider_id=j.provider_id AND pg.group_id=j.group_id
  LEFT JOIN chat_bot_installations bi ON bi.id=p.bot_installation_id LEFT JOIN users bu ON bu.id=bi.bot_id`

// 主列表、原图、提示词、收藏室共用同一历史边界。匿名与每日群不继承普通群的完整历史授权。
const currentDayMember = `(policy.kind IS NOT 'abyss' OR ${today('m.joined_at')})`
function historyFloor(hasHistory:boolean,owner:boolean) {
  const anon = [...ANON_GROUP_IDS].join(',') || '0'
  return `CASE
    WHEN m.group_id IN (${anon}) THEN ${owner?'m.joined_at':`max(m.joined_at,unixepoch()-${ANON_HISTORY_SECONDS})`}
    WHEN policy.kind='abyss' THEN m.joined_at
    WHEN ${hasHistory?'m.full_history_read=1':'0'} THEN -1
    ELSE m.joined_at END`
}

export async function imageReader(c:C, groupId:number) {
  const user = needUser(c), db = c.env.DB
  const history = await db.prepare(`SELECT 1 FROM pragma_table_info('chat_members') WHERE name='full_history_read'`).first()
  const member = await db.prepare(`SELECT m.joined_at,${historyFloor(!!history,seesAnonGroup(c.env,user))} AS since
    FROM chat_members m JOIN users u ON u.id=m.user_id JOIN chat_groups g ON g.id=m.group_id
    LEFT JOIN chat_group_policy policy ON policy.group_id=m.group_id
    WHERE m.group_id=? AND m.user_id=? AND ${currentDayMember}
    AND u.disabled=0 AND u.kind='user' AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)`)
    .bind(groupId,user.id).first<{joined_at:number;since:number}>()
  if (!member) return unavailable()
  return {user,joinedAt:Math.max(member.joined_at,member.since),fullHistoryRead:member.since===-1}
}

export const imageWorkRoutes = new Hono<Ctx>()
for (const path of [works,works+'/*',media,favorites]) {
  imageWorkRoutes.use(path,async (c,next)=>{
    c.header('Cache-Control','private, no-store')
    c.header('CDN-Cache-Control','no-store')
    c.header('Vary','Cookie')
    c.header('Cross-Origin-Resource-Policy','same-origin')
    c.header('X-Content-Type-Options','nosniff')
    if (!['GET','HEAD'].includes(c.req.method)) sameOrigin(c)
    if (!imageSpaceEnabled(c.env) || !(await checkImageSpaceReadiness(c.env)).ready) return unavailable()
    await next()
  })
}

async function reader(c:C) {
  const id = Number(c.req.param('id'))
  if (!Number.isSafeInteger(id) || id<=0) return unavailable()
  const member = await imageReader(c,id)
  const caps = await imageSpaceCapabilities(c,member.user,id)
  if (!caps.can_read_details || !caps.policy) return unavailable()
  return {id, caps, uid:member.user.id, policy:caps.policy, since:member.fullHistoryRead?-1:member.joinedAt}
}

// 排序键：最新按发布时间；收藏/爱心先按计数，同分按发布时间。游标编码完整排序键，翻页不重不漏。
const sorts = { latest: null, favorites: 'favorite_count', likes: 'like_count' } as const
type Sort = keyof typeof sorts
const reacted = (kind:'favorite'|'like') =>
  `EXISTS(SELECT 1 FROM image_work_reactions r WHERE r.work_id=j.work_id AND r.user_id=? AND r.kind='${kind}')`
type WorkRow = { work_id:string; published_at:number; mine:number; favorited:number; liked:number; favorite_count:number; like_count:number }
type ChannelFields = { provider:string; channel_label:string|null; channel_kind:string|null; channel_model:string|null; channel_bot:string|null; channel_id:string|null }
/** 成员只看到渠道简称；能管理本群的人在详情里另外看到渠道编号和当时的模型。 */
function shape(row:WorkRow & ChannelFields, groupId:number, manager=false) {
  const {channel_label,channel_kind,channel_model,channel_bot,channel_id,...rest}=row
  // 作品没有匿名身份快照，不能从当前角色反推作者。渠道 ID 也可能被跨群关联。
  if (isAnonGroup(groupId)) return {...rest,author:OLD_ALIAS.name,provider:'匿名渠道',channel:'匿名渠道',
    mine:row.mine===1,favorited:row.favorited===1,liked:row.liked===1}
  const channel=channel_kind ? imageChannelName({label:channel_label,owner_name:row.provider,kind:channel_kind,model:channel_model,bot_name:channel_bot}) : row.provider
  return {...rest, mine:row.mine===1, favorited:row.favorited===1, liked:row.liked===1, channel,
    ...(manager && channel_id ? {channel_detail:{id:channel_id,kind:channel_kind,model:channel_kind==='bot'?null:channel_model,bot_name:channel_bot}} : {})}
}

// 列表只附带本人提示词；详情附带完整提示词（仍需阅读权）。mine=1 只看自己的作品（「我的创作」）。
async function readWorks(c:C, work?:string) {
  const {id,caps,uid,policy,since}=await reader(c)
  const sort=(c.req.query('sort') ?? 'latest') as Sort
  if (!(sort in sorts)) fail(400,'排序方式无效')
  const column=sorts[sort]
  const cursor=c.req.query('before')
  const match=cursor?.match(column ? /^(\d{1,9})\.(\d{1,12})\.([a-f0-9-]{36})$/ : /^(\d{1,12})\.([a-f0-9-]{36})$/)
  if (cursor && !match) fail(400,'分页参数无效')
  const own=c.req.query('mine')==='1'
  let filter='', args:(string|number)[]=[]
  if (work) { filter='AND j.work_id=?'; args=[work] }
  else if (match && column) { filter=`AND (j.${column},j.published_at,j.work_id)<(?,?,?)`; args=[Number(match[1]),Number(match[2]),match[3]] }
  else if (match) { filter='AND (j.published_at,j.work_id)<(?,?)'; args=[Number(match[1]),match[2]] }
  if (own) filter+=' AND j.requester_id=?'
  const order=column ? `j.${column} DESC,j.published_at DESC,j.work_id DESC` : 'j.published_at DESC,j.work_id DESC'
  const rows=await c.env.DB.prepare(`SELECT ${fields},j.favorite_count,j.like_count,j.requester_id=? AS mine,
      ${reacted('favorite')} AS favorited,${reacted('like')} AS liked,
      CASE WHEN ? AND (j.requester_id=? OR ?) THEN j.prompt END AS prompt
    FROM image_jobs j ${authors} WHERE j.group_id=? AND j.policy_snapshot=? AND ${visible}
      AND j.published_at>? ${filter} ORDER BY ${order} LIMIT 21`)
    .bind(uid,uid,uid,Number(caps.can_read_prompt),uid,Number(!!work),id,policy,since,...args,...(own?[uid]:[])).all<WorkRow & ChannelFields>()
  const page=rows.results.slice(0,20).map(row=>shape(row,id,!!work && caps.can_manage))
  if (work && !page.length) return unavailable()
  const last=page.at(-1)
  const next=rows.results.length>20 && last
    ? (column ? `${last[column]}.${last.published_at}.${last.work_id}` : `${last.published_at}.${last.work_id}`) : null
  return c.json({works:page,can_read_prompt:caps.can_read_prompt,can_manage:caps.can_manage,capabilities:caps,next})
}

// 收藏与爱心：每人每作品每种一条，计数与记录同一批次提交。不能给自己的作品点爱心；收藏不限。
async function react(c:C, kind:'favorite'|'like', on:boolean) {
  const {id,uid,policy,since}=await reader(c)
  const work=c.req.param('work'), db=c.env.DB, column=kind==='favorite'?'favorite_count':'like_count'
  const row=await db.prepare(`SELECT j.requester_id FROM image_jobs j WHERE j.group_id=? AND j.policy_snapshot=?
    AND j.work_id=? AND j.published_at>? AND ${visible}`).bind(id,policy,work,since).first<{requester_id:number}>()
  if (!row) return unavailable()
  if (kind==='like' && row.requester_id===uid) fail(400,'不能给自己的作品点爱心')
  const statements = on ? [
    db.prepare(`INSERT INTO image_work_reactions(work_id,user_id,kind,created_at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING`).bind(work,uid,kind,now()),
    db.prepare(`UPDATE image_jobs SET ${column}=${column}+1 WHERE work_id=? AND changes()=1`).bind(work),
  ] : [
    db.prepare(`DELETE FROM image_work_reactions WHERE work_id=? AND user_id=? AND kind=?`).bind(work,uid,kind),
    db.prepare(`UPDATE image_jobs SET ${column}=MAX(0,${column}-1) WHERE work_id=? AND changes()=1`).bind(work),
  ]
  await db.batch(statements)
  const counts=await db.prepare(`SELECT favorite_count,like_count,${reacted('favorite')} AS favorited,${reacted('like')} AS liked
    FROM image_jobs j WHERE j.work_id=?`).bind(uid,uid,work).first<{favorite_count:number;like_count:number;favorited:number;liked:number}>()
  return c.json({favorite_count:counts?.favorite_count??0,like_count:counts?.like_count??0,
    favorited:counts?.favorited===1,liked:counts?.liked===1})
}
imageWorkRoutes.get(works,c=>readWorks(c))
imageWorkRoutes.get(works+'/:work',c=>readWorks(c,c.req.param('work')))
for (const kind of ['favorite','like'] as const) {
  imageWorkRoutes.put(works+`/:work/${kind}`,c=>react(c,kind,true))
  imageWorkRoutes.delete(works+`/:work/${kind}`,c=>react(c,kind,false))
}

// 个人收藏室：跨群合并本人收藏，按收藏时间倒序。每件按所属群当前的阅读规则复核，
// 退群、被封、入群前发布、作品下架或群空间关闭后自动不出现。
imageWorkRoutes.get(favorites,async c=>{
  const user=needUser(c), db=c.env.DB
  if (!await imageSpaceSetupIsComplete(db)) return unavailable()
  const cursor=c.req.query('before')
  const match=cursor?.match(/^(\d{1,12})\.([a-f0-9-]{36})$/)
  if (cursor && !match) fail(400,'分页参数无效')
  const history=await db.prepare(`SELECT 1 FROM pragma_table_info('chat_members') WHERE name='full_history_read'`).first()
  const rows=await db.prepare(`SELECT ${fields},j.group_id,j.favorite_count,j.like_count,j.requester_id=?1 AS mine,
      1 AS favorited,${reacted('like').replace('r.user_id=?','r.user_id=?1')} AS liked,r.created_at AS favorited_at,
      CASE WHEN j.requester_id=?1 THEN j.prompt END AS prompt,g.name AS group_name
    FROM image_work_reactions r JOIN image_jobs j ON j.work_id=r.work_id ${authors}
    JOIN image_spaces s ON s.group_id=j.group_id AND s.enabled=1 AND s.policy=j.policy_snapshot
    JOIN chat_members m ON m.group_id=j.group_id AND m.user_id=?1
    JOIN users me ON me.id=m.user_id AND me.disabled=0 AND me.kind='user'
    JOIN chat_groups g ON g.id=j.group_id
    LEFT JOIN chat_group_policy policy ON policy.group_id=m.group_id
    WHERE r.user_id=?1 AND r.kind='favorite' AND ${visible}
      AND ${currentDayMember} AND j.published_at>${historyFloor(!!history,seesAnonGroup(c.env,user))}
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=j.group_id AND b.user_id=?1)
      ${match?'AND (r.created_at,r.work_id)<(?2,?3)':''}
    ORDER BY r.created_at DESC,r.work_id DESC LIMIT 21`)
    .bind(user.id,...(match?[Number(match[1]),match[2]]:[])).all<WorkRow & ChannelFields & {favorited_at:number;group_id:number}>()
  const page=rows.results.slice(0,20).map(row=>shape(row,row.group_id))
  const last=rows.results.length>20 ? rows.results[19] : null
  return c.json({works:page,next:last?`${last.favorited_at}.${last.work_id}`:null})
})
imageWorkRoutes.get(works+'/:work/prompt',async c=>{
  const {id,caps,policy,since}=await reader(c)
  if (!caps.can_read_prompt) return unavailable()
  const row=await c.env.DB.prepare(`SELECT prompt FROM image_jobs j WHERE j.group_id=? AND j.policy_snapshot=?
    AND j.work_id=? AND j.published_at>? AND ${visible}`).bind(id,policy,c.req.param('work'),since).first()
  if (!row) return unavailable()
  return c.json(row)
})

const MEDIA_EXT: Record<string,string> = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}
// 文件名只用作者名、比例、清晰度与日期；去掉会破坏路径或响应头的字符。
const safeName = (text:string) => text.normalize('NFKC').replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]+/gu,'').replace(/\s+/g,' ').trim().slice(0,40) || '作品'
function downloadName(author:string,size:string,publishedAt:number,mime:string) {
  const found=describeImageSize(size)
  const shape=found ? `${found.ratio.replace(':','x')}-${found.tier.toUpperCase()}` : size
  const day=new Date((publishedAt+8*3600)*1000).toISOString().slice(0,10)
  return `尽欢-${safeName(author)}-${shape}-${day}.${MEDIA_EXT[mime]}`
}

imageWorkRoutes.get(media,async c=>{
  const row=await c.env.DB.prepare(`SELECT j.group_id,j.policy_snapshot,j.published_at,j.image_key,j.thumb_key,j.size,
    COALESCE(a.nick,a.name,a.username,'作品') AS author FROM image_jobs j LEFT JOIN users a ON a.id=j.requester_id
    WHERE j.work_id=? AND ${visible}`).bind(c.req.param('work')).first<{
    group_id:number;policy_snapshot:ImageSpacePolicy;published_at:number;image_key:string;thumb_key:string|null;size:string;author:string
  }>()
  if (!row || !/^d\/image-space\/[a-f0-9-]{36}$/.test(row.image_key)) return unavailable()
  const work={groupId:row.group_id,snapshot:row.policy_snapshot,publishedAt:row.published_at}
  const history=work.snapshot==='members_only' ? await imageReader(c,work.groupId).catch(()=>null) : undefined
  if (!await canReadImageWorkMedia(c,work,history ?? undefined)) return unavailable()
  // 下载总是给原图，不给缩略图。
  const download=c.req.query('download')==='1'
  const key=!download && c.req.query('thumb')==='1' && row.thumb_key ? row.thumb_key : row.image_key
  if (!/^d\/image-space\/[a-f0-9-]{36}$/.test(key)) return unavailable()
  const obj=await c.env.BUCKET.get(key)
  const mime=obj?.httpMetadata?.contentType
  if (!obj || !mime || !['image/png','image/jpeg','image/webp'].includes(mime)) return unavailable()
  c.header('Content-Type',mime)
  if (download) {
    const name=downloadName(isAnonGroup(row.group_id)?OLD_ALIAS.name:row.author,row.size,row.published_at,mime)
    const ascii=`jinhuan-${row.published_at}.${MEDIA_EXT[mime]}`
    c.header('Content-Disposition',`attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`)
  }
  return c.body(obj.body)
})

// 生图空间不提供举报。管理员仍可直接下架作品；下架后作品、原图和收藏室条目一并不可见。
imageWorkRoutes.put(works+'/:work/moderation',async c=>{
  const id=Number(c.req.param('id')),work=c.req.param('work'),user=needUser(c),db=c.env.DB
  const space=await findImageSpace(db,id)
  if (!space || !await canManageImageSpace(c,user,id,space.policy)) return fail(403,'无管理权限')
  const {action}=await boundedJson(c,512)
  if (action!=='remove') return fail(400,'操作无效')
  const updated=await db.prepare(`UPDATE image_jobs SET moderation_state='removed',moderated_by=?,moderated_at=? WHERE group_id=? AND work_id=?
      AND deleted_at IS NULL AND moderation_state<>'removed'`).bind(user.id,now(),id,work).run()
  if (!updated.meta.changes) return unavailable()
  return c.json({ok:true})
})

imageWorkRoutes.delete(works+'/:work',async c=>{
  const user=needUser(c),id=Number(c.req.param('id')),work=c.req.param('work'),db=c.env.DB
  const row=await db.prepare(`SELECT image_key,thumb_key FROM image_jobs WHERE group_id=? AND work_id=? AND requester_id=? AND deleted_at IS NULL`)
    .bind(id,work,user.id).first<{image_key:string;thumb_key:string|null}>()
  if (!row) return unavailable()
  const deleted=await db.prepare(`UPDATE image_jobs SET deleted_at=?,image_key=NULL,thumb_key=NULL WHERE group_id=? AND work_id=?
    AND requester_id=? AND image_key=? AND deleted_at IS NULL`).bind(now(),id,work,user.id,row.image_key).run()
  if (!deleted.meta.changes) return unavailable()
  // 作者删除后，他人的收藏与爱心一并移除，收藏室不再保留空条目。
  await db.prepare('DELETE FROM image_work_reactions WHERE work_id=?').bind(work).run()
  const keys = row.thumb_key ? [row.image_key,row.thumb_key] : [row.image_key]
  const references=await db.prepare('SELECT object_key FROM image_job_references WHERE job_id=(SELECT id FROM image_jobs WHERE group_id=? AND work_id=?)').bind(id,work).all<{object_key:string}>()
  if(references.results?.length) await db.prepare('DELETE FROM image_job_references WHERE job_id=(SELECT id FROM image_jobs WHERE group_id=? AND work_id=?)').bind(id,work).run()
  await Promise.all([...keys,...(references.results??[]).map(row=>row.object_key)].map(key=>c.env.BUCKET.delete(key))).catch(()=>console.warn('image_space_cleanup_pending'))
  return c.json({ok:true})
})
