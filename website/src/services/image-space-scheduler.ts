import type { C } from '../types.ts'
import { now } from '../lib/time.ts'
import { fail } from '../lib/http.ts'
import { checkImageSpaceReadiness } from './image-space-readiness.ts'
import { imageSpaceEnabled, imageSpaceSetupIsComplete } from './image-space.ts'
import { cleanupAbyssImageSpace, currentImageDay, currentImageMember } from './image-space-daily.ts'
import { imageProviderGrantIsActive, generateWithImageProvider } from './image-space-providers.ts'
import { requireGroupSpeaking } from './chat-exile.ts'
import { assertCurrentAccess } from './chat-access.ts'
import { imageDimensions, imageThumbnail, sanitizeDirectImage, directImageDecoderAvailable } from './image-space-image.ts'
import { cleanupFinishedImageReferences, deleteImageReferences, readImageReferences, storeImageReferences, type CleanImageReference } from './image-space-references.ts'
import type { ImageDirectResult } from './image-space-direct.ts'
import { dispatchImageBot, imageBotAvailable, imageBotIsActive, imageBotIsBound, imageBotTransportReady, type ImageBotReceiver } from './image-space-bot.ts'

// 发给上游的提示词：原文 + 人物说明（人物说明只存在任务上，作品墙只显示原文）。
const outboundPrompt = (job: Pick<Job,'prompt'|'persona_context'>) => job.prompt + (job.persona_context ?? '')
const FIXED_FAILURE = '这次没有生成成功，请调整提示词后再试。'
const BATCH_SIZE = 8
export const imageUserLimit = (env: C['env']) => env.IMAGE_SPACE_USER_CONCURRENCY === '2' ? 2 : 1
const LEASE_SECONDS = 180
const MAX_REASSIGNS = 2
const changeCount = (result: D1Result) => Number(result.meta.changes ?? 0)
const ATTEMPT_RETENTION_SECONDS = 90 * 86400

/**
 * 记一条渠道尝试。须放在同一批次里、清掉租约之前，guard 与任务终态写入相同，保证只有当前租约持有者记账。
 * 渠道类型和模型取派单时的快照，之后主人改配置也能看出当时用的是什么。
 */
function recordAttempt(db:D1Database, outcome:'succeeded'|'refused'|'uncertain'|'not_sent'|'lost', reason:string|null, detail:string|null,
  at:number, guard:string, args:(string|number)[]) {
  return db.prepare(`INSERT INTO image_job_attempts(job_id,group_id,provider_id,provider_version,provider_kind,model,purpose,sent_at,finished_at,outcome,reason,detail)
    SELECT id,group_id,provider_id,provider_version,
      (SELECT kind FROM image_providers WHERE image_providers.id=image_jobs.provider_id),
      (SELECT model FROM image_providers WHERE image_providers.id=image_jobs.provider_id),
      purpose,sent_at,?,?,?,? FROM image_jobs WHERE ${guard}`)
    .bind(at,outcome,reason?.slice(0,40) ?? null,detail?.slice(0,120) ?? null,...args)
}
const dayInShanghai = (at: number) => new Date((at + 8 * 3600) * 1000).toISOString().slice(0, 10)
const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('')
const digestBytes = async (value:Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',value)),b=>b.toString(16).padStart(2,'0')).join('')

type Job = { id: string; group_id: number; requester_id: number; requester_joined_at: number; requester_epoch: string | null; prompt: string; persona_context?: string; size: string; purpose: 'creation'|'test'; expires_at: number; status: string; requested_provider_id?: string|null }
type Provider = { id: string; version: number; probe_token: string|null; kind?:string }

export async function createImageJob(c: C, input: { groupId: number; prompt: string; size: string; idempotencyKey: string; purpose?: 'creation'|'test'; requestedProviderId?: string; references?:CleanImageReference[]; personaContext?: string }) {
  const user = c.get('user')
  if (!user || user.kind === 'bot' || user.disabled) throw new Error('请先登录')
  if (user.silenced) fail(403, '禁言期间无法提交生图')
  if (!imageSpaceEnabled(c.env)) fail(503, '生图空间已暂停开放')
  const ready = await checkImageSpaceReadiness(c.env)
  if (!ready.ready || !await imageSpaceSetupIsComplete(c.env.DB)) throw new Error('生图空间暂不可用')
  const space = await c.env.DB.prepare('SELECT group_id,policy,enabled,version FROM image_spaces WHERE group_id=?').bind(input.groupId).first<{group_id:number;policy:string;enabled:number;version:number}>()
  if (!space || space.enabled !== 1) throw new Error('该群暂未开放生图')
  await assertCurrentAccess(c, user.id, input.groupId)
  await requireGroupSpeaking(c, input.groupId, user.id)
  const member = await c.env.DB.prepare(`SELECT m.joined_at,m.realtime_epoch FROM chat_members m JOIN users u ON u.id=m.user_id
    WHERE m.group_id=? AND m.user_id=? AND u.kind='user' AND u.disabled=0
    AND ${currentImageMember('m')}
    AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)`).bind(input.groupId,user.id).first<{joined_at:number;realtime_epoch:string|null}>()
  if (!member) throw new Error('你不在这个群里')
  const key = input.idempotencyKey, purpose = input.purpose ?? 'creation'
  const referenceDigests=await Promise.all((input.references??[]).map(file=>digestBytes(file.bytes)))
  const requestHash = await digest(JSON.stringify([input.prompt,input.size,purpose,input.requestedProviderId ?? null,referenceDigests,input.personaContext ?? '']))
  // 午夜后的第一单可能早于定时清理，先释放本人已过期的排队和运行位。
  await c.env.DB.prepare(`UPDATE image_jobs SET status='expired',failure_code='expired',finished_at=unixepoch(),lease_token=NULL,lease_until=NULL
    WHERE requester_id=? AND status IN ('queued','running') AND NOT ${currentImageDay('image_jobs')}`).bind(user.id).run()
  const replayJob = () => c.env.DB.prepare(`SELECT id,request_hash,status,purpose FROM image_jobs
    WHERE requester_id=? AND group_id=? AND idempotency_key=? AND ${currentImageDay('image_jobs')}`)
    .bind(user.id,input.groupId,key).first<{id:string;request_hash:string;status:string;purpose:'creation'|'test'}>()
  const existing = await replayJob()
  if (existing) {
    if (existing.request_hash !== requestHash) throw new Error('幂等键已用于不同请求')
    return { id: existing.id, status: existing.status, purpose: existing.purpose }
  }
  const id=crypto.randomUUID(),timestamp=now()
  const referencesReady=input.references?.length ? 0 : 1
  try {
    const queued=await c.env.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,persona_context,size,purpose,requested_provider_id,space_version,policy_snapshot,status,created_at,expires_at,references_ready)
      SELECT ?,m.group_id,m.user_id,m.joined_at,m.realtime_epoch,?,?,?,?,?,?,?,?,?,'queued',?,?,?
      FROM chat_members m WHERE m.group_id=? AND m.user_id=? AND m.joined_at=? AND m.realtime_epoch IS ?
        AND ${currentImageMember('m')}`)
      .bind(id,key,requestHash,input.prompt,input.personaContext ?? '',input.size,purpose,input.requestedProviderId ?? null,
        space.version,space.policy,timestamp,timestamp+600,referencesReady,input.groupId,user.id,member.joined_at,member.realtime_epoch).run()
    if (!changeCount(queued)) throw new Error('群成员信息已变化，请重新入群')
  } catch (error) {
    const replay = await replayJob()
    if (replay) {
      if (replay.request_hash !== requestHash) throw new Error('幂等键已用于不同请求')
      return { id: replay.id, status: replay.status }
    }
    const busy = await c.env.DB.prepare("SELECT 1 FROM image_jobs WHERE requester_id=? AND status IN ('queued','running')").bind(user.id).first()
    if (busy) throw new Error('你已有排队或生成中的任务，请完成后再提交')
    throw error
  }
  if(input.references?.length) {
    try {
      await storeImageReferences(c,id,input.references)
      const ready=await c.env.DB.prepare("UPDATE image_jobs SET references_ready=1 WHERE id=? AND status='queued' AND references_ready=0").bind(id).run()
      if(!changeCount(ready)) throw new Error('参考图任务状态已变化')
    }
    catch {
      await deleteImageReferences(c.env.DB,c.env.BUCKET,id)
      await c.env.DB.prepare("UPDATE image_jobs SET status='failed',failure_code='reference_storage_failed',finished_at=?,references_ready=1 WHERE id=? AND status='queued'").bind(now(),id).run()
      throw new Error('参考图保存失败，请重新提交')
    }
  }
  kickImageDispatch(c)
  return { id, status: 'queued', purpose }
}

/**
 * 立即派一轮单，不等每分钟的定时调度。新任务入队和释放并发位之后调用；
 * 否则排队任务要等下一次定时调度，界面会一直显示「排队中」。
 */
export function kickImageDispatch(c: C) {
  const task = dispatchImageJobs(c, 2).catch(error => console.warn('image_space_dispatch_failed',error instanceof Error?error.message:'unknown'))
  // Hono 的本地测试上下文没有 executionCtx，Node 仍会运行已启动的 Promise。
  try { c.executionCtx.waitUntil(task) } catch { void task }
}

export async function getMyImageJob(c: C, id: string) {
  const user = c.get('user')
  if (!user) throw new Error('请先登录')
  return c.env.DB.prepare(`SELECT id,group_id,status,size,purpose,failure_code,created_at,finished_at FROM image_jobs
    WHERE id=? AND requester_id=? AND ${currentImageDay('image_jobs')}`).bind(id,user.id).first()
}

export async function createProviderTestJob(c:C, providerId:string, input:{prompt:string;size:string;idempotencyKey:string}) {
  const user=c.get('user')
  if(!user)throw new Error('请先登录')
  const group=await c.env.DB.prepare(`SELECT g.group_id FROM image_provider_groups g JOIN image_providers p ON p.id=g.provider_id
    JOIN image_spaces s ON s.group_id=g.group_id AND s.enabled=1
    JOIN chat_members m ON m.group_id=g.group_id AND m.user_id=p.owner_id
      AND m.joined_at=g.member_joined_at AND m.realtime_epoch IS g.member_epoch
    WHERE p.id=? AND p.owner_id=? AND p.paused=0 AND p.deleted_at IS NULL
      AND ${currentImageMember('m')}
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)
      AND g.revoked_at IS NULL AND g.disabled_at IS NULL ORDER BY g.group_id LIMIT 1`).bind(providerId,user.id).first<{group_id:number}>()
  if(!group)throw new Error('需先启用并共享该服务，才能测试')
  return createImageJob(c,{groupId:group.group_id,prompt:input.prompt,size:input.size,idempotencyKey:input.idempotencyKey,purpose:'test',requestedProviderId:providerId})
}

// 在取队首之前过滤不可派发的任务，避免前面一批无匹配尺寸的任务挡住整条队列。
const providerEligible = `p.deleted_at IS NULL AND p.paused=0
  AND g.revoked_at IS NULL AND g.disabled_at IS NULL
  AND (p.cooldown_until IS NULL OR (p.cooldown_until<=? AND p.probe_token IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM image_jobs x WHERE x.provider_id=p.id AND x.status='running')))
  AND EXISTS(SELECT 1 FROM chat_members m JOIN users u ON u.id=m.user_id
    WHERE m.group_id=g.group_id AND m.user_id=p.owner_id AND u.kind='user' AND u.disabled=0
      AND ${currentImageMember('m')}
      AND m.joined_at=g.member_joined_at AND m.realtime_epoch IS g.member_epoch
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))
  AND (SELECT COUNT(*) FROM image_jobs x WHERE x.provider_id=p.id AND (x.status='running' OR x.holds_provider_slot=1)) < p.max_concurrency`

async function nextJob(db: D1Database, at: number, userLimit: number, callbacksReady: boolean) {
  return db.prepare(`SELECT j.*,p.id AS candidate,p.version AS candidate_version,p.probe_token,p.kind AS candidate_kind
    FROM image_jobs j JOIN image_provider_groups g ON g.group_id=j.group_id
    JOIN image_providers p ON p.id=g.provider_id
    WHERE (p.kind='direct' OR (? AND ${imageBotAvailable})) AND j.status='queued' AND j.references_ready=1 AND j.expires_at>? AND j.provider_id IS NOT p.id
      AND ${currentImageDay('j')}
      AND (j.requested_provider_id IS NULL OR j.requested_provider_id=p.id)
      AND (p.kind='direct' AND (NOT EXISTS(SELECT 1 FROM image_job_references r WHERE r.job_id=j.id) OR p.supports_image_edits=1)
        OR p.kind='bot' AND NOT EXISTS(SELECT 1 FROM image_job_references r WHERE r.job_id=j.id))
      AND (j.size='' OR json_array_length(p.sizes)=0 OR EXISTS(SELECT 1 FROM json_each(p.sizes) WHERE value=j.size))
      AND (SELECT COUNT(*) FROM image_jobs x WHERE x.requester_id=j.requester_id AND x.status='running')<?
      AND (SELECT COUNT(*) FROM image_jobs x WHERE x.group_id=j.group_id AND x.status='running')<4
      AND (SELECT COUNT(*) FROM image_jobs WHERE status='running')<8
      AND ${providerEligible}
    ORDER BY j.created_at,j.id,g.priority DESC,CASE WHEN p.dispatch_day=? THEN p.dispatch_count ELSE 0 END,
      COALESCE(p.last_dispatched_at,0),p.id LIMIT 1`).bind(Number(callbacksReady),at,userLimit,at,dayInShanghai(at))
    .first<Job & {candidate:string;candidate_version:number;probe_token:string|null;candidate_kind:string}>()
}

export async function claimImageJob(db: D1Database, job: Job, p: Provider, at: number, userLimit = 1) {
  const token = crypto.randomUUID()
  const result = await db.prepare(`UPDATE image_jobs SET status='running',provider_id=?,
      running_slot=CASE WHEN EXISTS(SELECT 1 FROM image_jobs x WHERE x.requester_id=image_jobs.requester_id
        AND x.status='running' AND x.running_slot=1) THEN 2 ELSE 1 END,provider_version=?,
      grant_version=(SELECT version FROM image_provider_groups WHERE provider_id=? AND group_id=image_jobs.group_id),
      lease_token=?,lease_until=?,event_id=?,holds_provider_slot=0
    WHERE id=? AND status='queued' AND references_ready=1 AND expires_at>? AND provider_id IS NOT ?
    AND ${currentImageDay('image_jobs')}
    AND (requested_provider_id IS NULL OR requested_provider_id=?)
    AND (${p.kind==='bot'
      ? 'NOT EXISTS(SELECT 1 FROM image_job_references r WHERE r.job_id=image_jobs.id)'
      : '(NOT EXISTS(SELECT 1 FROM image_job_references r WHERE r.job_id=image_jobs.id) OR EXISTS(SELECT 1 FROM image_providers capability WHERE capability.id=? AND capability.version=? AND capability.supports_image_edits=1))'})
    AND EXISTS(SELECT 1 FROM image_spaces s WHERE s.group_id=image_jobs.group_id AND s.enabled=1 AND s.version=image_jobs.space_version)
    AND EXISTS(SELECT 1 FROM chat_members m JOIN users u ON u.id=m.user_id
      WHERE m.group_id=image_jobs.group_id AND m.user_id=image_jobs.requester_id AND m.joined_at=image_jobs.requester_joined_at
      AND m.realtime_epoch IS image_jobs.requester_epoch AND u.kind='user' AND u.disabled=0 AND u.silenced=0
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))
    AND EXISTS(SELECT 1 FROM image_provider_groups g JOIN image_providers p ON p.id=g.provider_id
      WHERE g.provider_id=? AND g.group_id=image_jobs.group_id AND p.version=? AND p.probe_token IS ?
      AND (image_jobs.size='' OR json_array_length(p.sizes)=0 OR EXISTS(SELECT 1 FROM json_each(p.sizes) WHERE value=image_jobs.size))
      AND (NOT EXISTS(SELECT 1 FROM image_job_references r WHERE r.job_id=image_jobs.id) OR p.kind='direct' AND p.supports_image_edits=1)
      AND ${imageBotAvailable} AND ${providerEligible})
    AND (SELECT COUNT(*) FROM image_jobs x WHERE x.status='running' AND x.group_id=image_jobs.group_id)<4
    AND (SELECT COUNT(*) FROM image_jobs WHERE status='running')<8
    AND (SELECT COUNT(*) FROM image_jobs x WHERE x.requester_id=image_jobs.requester_id AND x.status='running')<?`)
    .bind(p.id,p.version,p.id,token,at+LEASE_SECONDS,crypto.randomUUID(),job.id,at,p.id,p.id,...(p.kind==='bot'?[]:[p.id,p.version]),p.id,p.version,p.probe_token,at,userLimit).run()
  return changeCount(result) === 1 ? token : null
}

async function markDispatched(c:C,job:Job,p:Provider,token:string,receiver:ImageBotReceiver|null) {
  if(!(await imageProviderGrantIsActive(c,p.id,job.group_id)))return false
  await assertCurrentAccess(c,job.requester_id,job.group_id)
  await requireGroupSpeaking(c,job.group_id,job.requester_id)
  const current=await c.env.DB.prepare(`SELECT 1 FROM image_jobs j JOIN image_spaces s ON s.group_id=j.group_id AND s.enabled=1 AND s.version=?
    JOIN chat_members m ON m.group_id=j.group_id AND m.user_id=j.requester_id AND m.joined_at=j.requester_joined_at AND m.realtime_epoch IS j.requester_epoch
    WHERE j.id=? AND j.status='running' AND j.lease_token=? AND j.lease_until>? AND j.sent_at IS NULL
    AND ${currentImageDay('j')}
    AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=j.group_id AND b.user_id=j.requester_id)`).bind((await c.env.DB.prepare('SELECT space_version FROM image_jobs WHERE id=?').bind(job.id).first<{space_version:number}>())?.space_version,job.id,token,now()).first()
  if(!current)return false
  const day = dayInShanghai(now())
  const probe = p.probe_token
  const timestamp=now()
  const results=await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE image_jobs SET sent_at=? WHERE id=? AND status='running' AND lease_token=? AND lease_until>? AND sent_at IS NULL
      AND ${currentImageDay('image_jobs')}
      AND EXISTS(SELECT 1 FROM image_spaces s WHERE s.group_id=image_jobs.group_id AND s.enabled=1 AND s.version=image_jobs.space_version)
      AND EXISTS(SELECT 1 FROM chat_members m JOIN users u ON u.id=m.user_id WHERE m.group_id=image_jobs.group_id AND m.user_id=image_jobs.requester_id AND m.joined_at=image_jobs.requester_joined_at AND m.realtime_epoch IS image_jobs.requester_epoch AND u.kind='user' AND u.disabled=0 AND u.silenced=0 AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))
      AND EXISTS(SELECT 1 FROM image_provider_groups g JOIN image_providers p ON p.id=g.provider_id JOIN chat_members m ON m.group_id=g.group_id AND m.user_id=p.owner_id
        WHERE g.provider_id=image_jobs.provider_id AND g.group_id=image_jobs.group_id AND g.version=image_jobs.grant_version AND g.revoked_at IS NULL AND g.disabled_at IS NULL
          AND ${currentImageMember('m')}
          AND m.joined_at=g.member_joined_at AND m.realtime_epoch IS g.member_epoch AND p.version=image_jobs.provider_version AND p.paused=0 AND p.deleted_at IS NULL
          AND (p.cooldown_until IS NULL OR (p.cooldown_until<=? AND p.probe_token IS NOT NULL)) AND p.probe_token IS ?
          AND ((p.kind='direct' AND ? IS NULL) OR (p.kind='bot' AND EXISTS(
            SELECT 1 FROM chat_bot_installations i WHERE ${imageBotIsBound}
              AND i.id=? AND i.key_version=? AND i.token_hash=? AND i.callback_url=?)))
          AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))`).bind(timestamp,job.id,token,timestamp,timestamp,probe,receiver?.id ?? null,receiver?.id ?? null,receiver?.key_version ?? null,receiver?.token_hash ?? null,receiver?.callback_url ?? null),
    c.env.DB.prepare(`UPDATE image_providers SET dispatch_count=CASE WHEN dispatch_day=? THEN dispatch_count+1 ELSE 1 END,dispatch_day=?,last_dispatched_at=?,probe_token=NULL WHERE id=? AND version=? AND paused=0 AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM image_jobs WHERE id=? AND status='running' AND lease_token=? AND sent_at=?)`).bind(day,day,timestamp,p.id,p.version,job.id,token,timestamp),
  ])
  const sentAt=changeCount(results[0])===1 && changeCount(results[1])===1
  if(!sentAt) await c.env.DB.prepare('UPDATE image_jobs SET sent_at=NULL WHERE id=? AND lease_token=? AND sent_at=?').bind(job.id,token,timestamp).run()
  return sentAt
}

async function sendClaim(c: C, job: Job, p: Provider, token: string, started: () => void): Promise<ImageDirectResult> {
  let sentAt = false
  const result = await generateWithImageProvider(c,p.id,p.version,{jobId:job.id,prompt:outboundPrompt(job),size:job.size,references:await readImageReferences(c.env.DB,c.env.BUCKET,job.id)},{beforeSend:async()=>{
    sentAt=await markDispatched(c,job,p,token,null)
    if (sentAt) started()
    return sentAt
  }})
  return result
}

async function sendBotClaim(c:C, job:Job, p:Provider, token:string, started:()=>void): Promise<ImageDirectResult|null> {
  const receiver = await c.env.DB.prepare(`SELECT i.id,i.key_version,i.callback_url,i.token_hash,j.event_id FROM image_jobs j
    JOIN image_providers p ON p.id=j.provider_id JOIN image_provider_groups g ON g.provider_id=p.id AND g.group_id=j.group_id
    JOIN chat_bot_installations i ON ${imageBotIsBound}
    WHERE j.id=? AND j.lease_token=? AND j.status='running' AND p.kind='bot'`).bind(job.id,token)
    .first<ImageBotReceiver & {event_id:string}>()
  if (!receiver) return {status:'not_sent',reason:'before_send_declined'}
  const result = await dispatchImageBot(c.env,receiver,{event_id:receiver.event_id,job_id:job.id,prompt:outboundPrompt(job),size:job.size},async()=>{
    const sent = await markDispatched(c,job,p,token,receiver)
    if (sent) started()
    return sent
  })
  if (result === 'accepted') return null
  if (result === 'not_sent') return {status:'not_sent',reason:'before_send_declined'}
  if (result === 'unsupported') return {status:'refused',reason:'bot_unsupported',detail:'回调未返回 202'}
  return {status:'uncertain',reason:'network_error'}
}

type BotReply = { installationId:string; tokenHash:string; eventId:string }
// 在接收、心跳和最终写入时验证同一安装、当前凭证、签名事件和群授权。
const botReplyGuard = ` AND event_id=? AND sent_at IS NOT NULL
  AND ${currentImageDay('image_jobs')}
  AND EXISTS(SELECT 1 FROM image_providers p JOIN image_provider_groups g ON g.provider_id=p.id AND g.group_id=image_jobs.group_id
    JOIN chat_bot_installations i ON ${imageBotIsBound}
    JOIN chat_members m ON m.group_id=g.group_id AND m.user_id=p.owner_id AND m.joined_at=g.member_joined_at AND m.realtime_epoch IS g.member_epoch
    WHERE p.id=image_jobs.provider_id AND p.kind='bot' AND p.deleted_at IS NULL AND g.version=image_jobs.grant_version
      AND ${currentImageMember('m')}
      AND g.revoked_at IS NULL AND g.disabled_at IS NULL AND i.id=? AND i.token_hash=?)
  AND EXISTS(SELECT 1 FROM image_spaces s WHERE s.group_id=image_jobs.group_id AND s.enabled=1 AND s.version=image_jobs.space_version)`
const botReplyArgs = (reply?:BotReply) => reply ? [reply.eventId,reply.installationId,reply.tokenHash] : []

// 统计和任务终态共用同一批次。仅持有当前租约的尝试可改变故障计数或撤回派发统计。
async function finish(c: C, job: Job, p: Provider, token: string, result: ImageDirectResult, reply?: BotReply) {
  const db = c.env.DB
  if (result.status === 'succeeded' && job.purpose === 'creation') {
    if (await receiveImageResult(c, job.id, token, result, reply)) return
  }
  const at = now()
  const live = `id=? AND status='running' AND lease_token=? AND lease_until>? AND ${currentImageDay('image_jobs')}` + (reply ? botReplyGuard : '')
  const args = [job.id,token,at,...botReplyArgs(reply)]
  const batch: D1PreparedStatement[] = []
  const unsent = result.status === 'not_sent'
  if (unsent) {
    batch.push(db.prepare(`UPDATE image_providers SET dispatch_count=MAX(0,dispatch_count-1)
      WHERE id=? AND EXISTS(SELECT 1 FROM image_jobs WHERE ${live} AND sent_at IS NOT NULL
        AND date(sent_at+28800,'unixepoch')=image_providers.dispatch_day)`).bind(p.id,...args))
  }
  // 创作任务出图了但没能发布（存储失败、授权已变），按不确定记。
  const outcome = result.status==='succeeded' ? (job.purpose==='test' ? 'succeeded' : 'uncertain') : result.status
  const reason = result.status==='succeeded' ? (job.purpose==='test' ? null : 'publish_failed') : result.reason
  batch.push(recordAttempt(db,outcome,reason,result.status==='succeeded' ? null : result.detail ?? null,at,live,args))
  const fault = result.status==='uncertain' || (unsent && (!!p.probe_token || ['connection_refused','dns_failed','dns_timeout'].includes(result.reason)))
  if (fault) {
    batch.push(recordFault(db,p.id,p.version,at,live,args,!!p.probe_token))
  } else if (!unsent) {
    batch.push(resetFailures(db,p.id,p.version,live,args))
  }
  if (unsent && job.purpose==='creation') {
    // 队列中的 provider_id 只记上一次失败的资源，不占并发位。
    batch.push(db.prepare(`UPDATE image_jobs SET status='queued',provider_version=NULL,grant_version=NULL,
      lease_token=NULL,lease_until=NULL,event_id=NULL,sent_at=NULL,holds_provider_slot=0,reassign_count=reassign_count+1
      WHERE ${live} AND expires_at>? AND reassign_count<?
      AND NOT EXISTS(SELECT 1 FROM image_jobs q WHERE q.requester_id=image_jobs.requester_id AND q.status='queued')`)
      .bind(...args,at,MAX_REASSIGNS))
  }
  const success = result.status==='succeeded' && job.purpose==='test'
  const isolate = result.status==='uncertain' && ['timeout','network_error','upstream_error'].includes(result.reason)
  batch.push(db.prepare(`UPDATE image_jobs SET status=?,failure_code=?,finished_at=?,lease_token=NULL,lease_until=NULL,
    holds_provider_slot=CASE WHEN sent_at IS NOT NULL THEN ? ELSE 0 END, sent_at=CASE WHEN ? THEN NULL ELSE sent_at END
    WHERE ${live}`).bind(success?'succeeded':'failed',success?null:FIXED_FAILURE,at,Number(isolate),Number(unsent),...args))
  await db.batch(batch)
  await deleteImageReferences(db,c.env.BUCKET,job.id)
}

function recordFault(db:D1Database,id:string,version:number,at:number,guard:string,args:(string|number)[],probe:boolean) {
  const cooldown = 'MIN(3600,MAX(300,cooldown_seconds*2))'
  const trip = '(consecutive_failures>=2 OR cooldown_until IS NOT NULL)'
  return db.prepare(`UPDATE image_providers SET
    consecutive_failures=CASE WHEN ${trip} THEN 0 ELSE consecutive_failures+1 END,
    cooldown_until=CASE WHEN ${trip} THEN ?+${cooldown} END,
    cooldown_seconds=CASE WHEN ${trip} THEN ${cooldown} ELSE 0 END,
    probe_token=CASE WHEN ${trip} THEN ? END
    WHERE id=? AND version=? AND (cooldown_until IS NULL OR ?=1)
      AND EXISTS(SELECT 1 FROM image_jobs WHERE ${guard})`)
    .bind(at,crypto.randomUUID(),id,version,Number(probe),...args)
}

function resetFailures(db:D1Database,id:string,version:number,guard:string,args:(string|number)[]) {
  return db.prepare(`UPDATE image_providers SET consecutive_failures=0,cooldown_until=NULL,cooldown_seconds=0,probe_token=NULL
    WHERE id=? AND version=? AND probe_token IS NULL AND EXISTS(SELECT 1 FROM image_jobs WHERE ${guard} AND sent_at IS NOT NULL)`)
    .bind(id,version,...args)
}

async function receiveImageResult(c:C,jobId:string,token:string,result:Extract<ImageDirectResult,{status:'succeeded'}>,reply?:BotReply) {
  const {DB:db,BUCKET:bucket} = c.env
  const work = crypto.randomUUID(), key = `d/image-space/${crypto.randomUUID()}`
  const thumb = `d/image-space/${crypto.randomUUID()}`
  const guard = `id=? AND status='running' AND lease_token=? AND lease_until>? AND sent_at IS NOT NULL AND purpose='creation'
    AND ${currentImageDay('image_jobs')}
    AND EXISTS(SELECT 1 FROM image_spaces s WHERE s.group_id=image_jobs.group_id AND s.enabled=1
      AND s.version=image_jobs.space_version AND s.policy=image_jobs.policy_snapshot)
    AND EXISTS(SELECT 1 FROM image_providers p JOIN image_provider_groups g ON p.id=g.provider_id
      JOIN chat_members m ON m.user_id=p.owner_id AND m.group_id=g.group_id JOIN users u ON u.id=m.user_id
      WHERE p.id=image_jobs.provider_id AND p.deleted_at IS NULL AND g.group_id=image_jobs.group_id
        AND ${currentImageMember('m')}
        AND g.version=image_jobs.grant_version AND g.revoked_at IS NULL AND g.disabled_at IS NULL
        AND m.joined_at=g.member_joined_at AND m.realtime_epoch IS g.member_epoch AND u.disabled=0 AND u.kind='user'
        AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))
    AND EXISTS(SELECT 1 FROM chat_members m JOIN users u ON u.id=m.user_id WHERE m.group_id=image_jobs.group_id
      AND m.user_id=image_jobs.requester_id AND m.joined_at=image_jobs.requester_joined_at AND m.realtime_epoch IS image_jobs.requester_epoch
      AND u.disabled=0 AND u.kind='user' AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))` + (reply ? botReplyGuard : '')
  const current = await db.prepare(`SELECT provider_id,provider_version,
    EXISTS(SELECT 1 FROM chat_group_policy d WHERE d.group_id=image_jobs.group_id AND d.kind='abyss') AS abyss
    FROM image_jobs WHERE ${guard}`)
    .bind(jobId,token,now(),...botReplyArgs(reply)).first<{provider_id:string;provider_version:number;abyss:number}>()
  if (!current || !await imageSpaceSetupIsComplete(db)) return false
  try {
    const small = await imageThumbnail(result.bytes)
    const actual = await imageDimensions(result.bytes)
    if (!await bucket.put(key,result.bytes,{httpMetadata:{contentType:result.mime,cacheControl:'private, no-store'}}) ||
        !await bucket.put(thumb,small,{httpMetadata:{contentType:'image/webp',cacheControl:'private, no-store'}})) {
      throw new Error('图片存储失败')
    }
    const at = now(), args = [jobId,token,at,...botReplyArgs(reply)]
    const [,,published] = await db.batch([
      recordAttempt(db,'succeeded',null,null,at,guard,args),
      resetFailures(db,current.provider_id,current.provider_version,guard,args),
      db.prepare(`UPDATE image_jobs SET status='succeeded',finished_at=?,lease_token=NULL,lease_until=NULL,
        work_id=?,published_at=?,image_key=?,thumb_key=?,image_width=?,image_height=?,moderation_state='visible' WHERE ${guard}`)
        .bind(at,work,at,key,thumb,actual?.width ?? null,actual?.height ?? null,...args),
    ])
    if (changeCount(published)) { await deleteImageReferences(db,bucket,jobId); return true }
  } catch {
    // 写入回执丢失时先核实，绝不删除可能已经发布的对象。
    if (await db.prepare('SELECT 1 FROM image_jobs WHERE image_key=? AND work_id=?').bind(key,work).first()) return true
  }
  await Promise.all([key,thumb].map(async objectKey=>{
    try { await bucket.delete(objectKey) } catch {
      if (current.abyss) await db.prepare('INSERT OR IGNORE INTO image_abyss_cleanup(object_key) VALUES(?)').bind(objectKey).run()
      else console.warn('image_space_cleanup_pending')
    }
  }))
  return false
}

export async function dispatchImageJobs(c:C, limit=BATCH_SIZE) {
  const ready=await checkImageSpaceReadiness(c.env)
  const enabled = imageSpaceEnabled(c.env)
  if (!ready.ready || (enabled && !await imageSpaceSetupIsComplete(c.env.DB))) return {skipped:true,processed:0}
  const at=now()
  if (!enabled) {
    // 未发送的任务不留到恢复时补派；已发送的保留原租约，照常接受结果或判定失联。
    await c.env.DB.prepare(`UPDATE image_jobs SET status='cancelled',failure_code='cancelled',finished_at=?,
      lease_token=NULL,lease_until=NULL,event_id=NULL,holds_provider_slot=0
      WHERE status='queued' OR (status='running' AND sent_at IS NULL)`).bind(at).run()
  }
  await c.env.DB.prepare(`UPDATE image_jobs SET status='cancelled',failure_code='cancelled',finished_at=?
    WHERE status='queued' AND (
      NOT ${currentImageDay('image_jobs')}
      OR NOT EXISTS(SELECT 1 FROM image_spaces s WHERE s.group_id=image_jobs.group_id AND s.enabled=1 AND s.version=image_jobs.space_version)
      OR NOT EXISTS(SELECT 1 FROM chat_members m JOIN users u ON u.id=m.user_id
        WHERE m.group_id=image_jobs.group_id AND m.user_id=image_jobs.requester_id
          AND m.joined_at=image_jobs.requester_joined_at AND m.realtime_epoch IS image_jobs.requester_epoch
          AND u.kind='user' AND u.disabled=0
          AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))
    )`).bind(at).run()
  await c.env.DB.prepare("UPDATE image_jobs SET status='expired',failure_code='expired',finished_at=? WHERE status='queued' AND expires_at<=? AND id IN (SELECT id FROM image_jobs WHERE status='queued' AND expires_at<=? ORDER BY expires_at,id LIMIT 40)").bind(at,at,at).run()
  await cleanupFinishedImageReferences(c.env.DB,c.env.BUCKET)
  // 失败与测试记录保留 90 天；已发布作品的成功记录一直保留，用于回看作品来自哪个渠道。
  await c.env.DB.prepare(`DELETE FROM image_job_attempts WHERE id IN (SELECT id FROM image_job_attempts
    WHERE finished_at<? AND NOT (outcome='succeeded' AND purpose='creation') ORDER BY id LIMIT 200)`).bind(at-ATTEMPT_RETENTION_SECONDS).run()
  const leases=await c.env.DB.prepare("SELECT id,provider_id,provider_version,lease_token,sent_at FROM image_jobs WHERE status='running' AND lease_until<=? ORDER BY lease_until,id LIMIT 40").bind(at).all<{id:string;provider_id:string;provider_version:number;lease_token:string;sent_at:number|null}>()
  for(const row of leases.results??[]) if(row.sent_at===null) {
    const recovered=await c.env.DB.prepare("UPDATE image_jobs SET status='queued',provider_id=NULL,provider_version=NULL,grant_version=NULL,lease_token=NULL,lease_until=NULL,event_id=NULL,holds_provider_slot=0 WHERE id=? AND status='running' AND lease_token=? AND lease_until<=? AND sent_at IS NULL AND NOT EXISTS(SELECT 1 FROM image_jobs queued WHERE queued.requester_id=image_jobs.requester_id AND queued.status='queued' AND queued.id<>image_jobs.id)").bind(row.id,row.lease_token,at).run()
    if(!changeCount(recovered)) await c.env.DB.prepare("UPDATE image_jobs SET status='cancelled',failure_code='cancelled',finished_at=?,provider_id=NULL,provider_version=NULL,grant_version=NULL,lease_token=NULL,lease_until=NULL,event_id=NULL,sent_at=NULL,holds_provider_slot=0 WHERE id=? AND status='running' AND lease_token=? AND lease_until<=? AND sent_at IS NULL AND EXISTS(SELECT 1 FROM image_jobs queued WHERE queued.requester_id=image_jobs.requester_id AND queued.status='queued' AND queued.id<>image_jobs.id)").bind(at,row.id,row.lease_token,at).run()
  } else {
    const guard = `id=? AND status='running' AND lease_token=? AND lease_until<=? AND sent_at IS NOT NULL`
    const args = [row.id,row.lease_token,at]
    await c.env.DB.batch([
      recordAttempt(c.env.DB,'lost','lease_expired',null,at,guard,args),
      recordFault(c.env.DB,row.provider_id,row.provider_version,at,guard,args,true),
      c.env.DB.prepare(`UPDATE image_jobs SET status='failed',failure_code=?,finished_at=?,lease_token=NULL,lease_until=NULL,holds_provider_slot=1 WHERE ${guard}`)
        .bind(FIXED_FAILURE,at,...args),
    ])
  }
  await c.env.DB.prepare("UPDATE image_jobs SET status='expired',failure_code='expired',finished_at=? WHERE status='queued' AND expires_at<=? AND id IN (SELECT id FROM image_jobs WHERE status='queued' AND expires_at<=? ORDER BY expires_at,id LIMIT 40)").bind(at,at,at).run()
  if (!enabled) return {skipped:true,processed:0}
  const callbacksReady = imageBotTransportReady(c.env) && await directImageDecoderAvailable()
  let processed=0
  const pending = new Set<Promise<void>>()
  const errors: unknown[] = []
  try {
    for(let attempts=0; attempts<BATCH_SIZE*2 && processed<Math.min(BATCH_SIZE,limit); attempts++) {
      const job = await nextJob(c.env.DB,now(),imageUserLimit(c.env),callbacksReady)
      if (!job) {
        if (!pending.size) break
        await Promise.race(pending)
        continue
      }
      const provider = {id:job.candidate,version:job.candidate_version,probe_token:job.probe_token,kind:job.candidate_kind}
      const token = await claimImageJob(c.env.DB,job,provider,now(),imageUserLimit(c.env))
      if (!token) continue
      processed++
      // 发送标记及计数落库后即可分配下一单，不等待上游出图。
      let started!: () => void
      const marked = new Promise<void>(resolve => { started=resolve })
      const send = job.candidate_kind === 'bot' ? sendBotClaim : sendClaim
      const task = send(c,job,provider,token,started)
        .catch(():ImageDirectResult => ({status:'uncertain',reason:'network_error'}))
        .then(async result=>{ if (result) await finish(c,job,provider,token,result) })
        .catch(error=>{errors.push(error)})
        .finally(()=>{pending.delete(task); started()})
      pending.add(task)
      await marked
    }
  } finally {
    await Promise.all(pending)
  }
  if (errors.length) throw errors[0]
  return {skipped:false,processed}
}

export async function runImageSpaceCron(env:C['env']) {
  // 即使所有群都暂停生图或存储暂不可用，也要照常清理已过期的地狱数据。
  if (env.DB) await cleanupAbyssImageSpace(env)
  const context={env,req:{url:'',method:'GET',header:()=>null},get:()=>undefined} as unknown as C
  return dispatchImageJobs(context,BATCH_SIZE)
}


export async function authorizeImageBot(c:C, installationId:string, tokenHash:string) {
  const bot = await c.env.DB.prepare(`SELECT 1 FROM chat_bot_installations i WHERE i.id=? AND i.token_hash=? AND ${imageBotIsActive}`)
    .bind(installationId,tokenHash).first()
  if (!bot) fail(401,'机器人凭证无效或机器人已停用')
}

export async function heartbeatImageBot(c:C, id:string, reply:BotReply) {
  const at=now()
  const result=await c.env.DB.prepare(`UPDATE image_jobs SET lease_until=? WHERE id=? AND status='running' AND lease_until>?${botReplyGuard}`)
    .bind(at+LEASE_SECONDS,id,at,...botReplyArgs(reply)).run()
  if (changeCount(result)!==1) fail(409,'生图事件已失效')
  return {lease_until:at+LEASE_SECONDS}
}

async function imageBotJob(c:C,id:string,reply:BotReply) {
  const job=await c.env.DB.prepare(`SELECT *, (SELECT probe_token FROM image_providers p WHERE p.id=image_jobs.provider_id) AS probe_token
    FROM image_jobs WHERE id=? AND status='running' AND lease_until>?${botReplyGuard}`)
    .bind(id,now(),...botReplyArgs(reply)).first<Job & {provider_id:string;provider_version:number;probe_token:string|null;lease_token:string}>()
  return job ?? fail(409,'生图事件已失效')
}

export async function finishImageBot(c:C,id:string,reply:BotReply,result:ImageDirectResult) {
  const job=await imageBotJob(c,id,reply)
  await finish(c,job,{id:job.provider_id,version:job.provider_version,probe_token:job.probe_token},job.lease_token,result,reply)
  const final=await c.env.DB.prepare('SELECT status FROM image_jobs WHERE id=?').bind(id).first<{status:string}>()
  if (!final || final.status === 'running') return fail(409,'生图事件已失效')
  return {status:final.status}
}

export async function receiveImageBotResult(c:C,id:string,reply:BotReply,read:()=>Promise<Uint8Array>) {
  await imageBotJob(c,id,reply)
  const cleaned=await sanitizeDirectImage(await read())
  return finishImageBot(c,id,reply,cleaned ? {status:'succeeded',bytes:cleaned.bytes,mime:cleaned.mime} : {status:'uncertain',reason:'not_image'})
}
