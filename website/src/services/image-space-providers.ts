import type { C } from '../types.ts'
import { fail } from '../lib/http.ts'
import { hmacHex } from '../lib/crypto.ts'
import { now } from '../lib/time.ts'
import { seal, unseal } from '../ldc/core.ts'
import { botCallbackUrl } from './chat-bots.ts'
import { imageBotAvailable, imageBotIsActive, imageBotTransportReady } from './image-space-bot.ts'
import { directImageDecoderAvailable } from './image-space-image.ts'
import { needUser } from './auth.ts'
import { assertCurrentAccess } from './chat-access.ts'
import { isAnonGroup } from './anon-identity.ts'
import { currentImageMember } from './image-space-daily.ts'
import { checkImageSpaceReadiness } from './image-space-readiness.ts'
import { canManageImageSpace, findImageSpace, imageSpaceSetupIsComplete } from './image-space.ts'
import { generateDirectImage, normalizeImageEndpoint, validateImageDirectInput, type ImageDirectResult } from './image-space-direct.ts'

type Provider = {
  id: string; owner_id: number; kind: string; endpoint: string; model: string | null; credential_box: string | null
  sizes: string; max_concurrency: number; paused: number; version: number; deleted_at: number | null
  cooldown_until: number | null; bot_installation_id: string | null; supports_image_edits:number; bot_name?: string | null; bot_group_id?: number | null
}
type DirectTask = { jobId: string; prompt: string; size: string; references?: import('./image-space-references.ts').StoredImageReference[] }
type TransportOptions = NonNullable<Parameters<typeof generateDirectImage>[1]>
const columns = 'id,owner_id,kind,sizes,max_concurrency,version,endpoint,model,credential_box,bot_installation_id,supports_image_edits,paused,deleted_at,cooldown_until,probe_token,dispatch_day,dispatch_count,last_dispatched_at,created_at,updated_at'
const withBot = `${columns.split(',').map(name => `p.${name}`).join(',')},b.name AS bot_name,i.group_id AS bot_group_id`
const botJoin = `image_providers p LEFT JOIN chat_bot_installations i ON i.id=p.bot_installation_id AND i.created_by=p.owner_id
  LEFT JOIN users b ON b.id=i.bot_id`
const aad = (p: Pick<Provider, 'id' | 'owner_id' | 'endpoint'>) => JSON.stringify(['image-generation-credential', 1, p.id, p.owner_id, p.endpoint])
const validKey = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 512 && !/[^\x21-\x7e]/.test(v)
const validModel = (v: unknown): v is string | null | undefined => v === undefined || v === null || typeof v === 'string' && v.length <= 100 && !/[\x00-\x1f\x7f]/.test(v)
const storedModel = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : null

const epochTriggers = [
  `CREATE TRIGGER chat_realtime_member_insert AFTER INSERT ON chat_members BEGIN
    UPDATE chat_members SET realtime_epoch=lower(hex(randomblob(16))) WHERE group_id=NEW.group_id AND user_id=NEW.user_id; END`,
  `CREATE TRIGGER chat_realtime_member_update AFTER UPDATE OF group_id,user_id,joined_at ON chat_members
    WHEN OLD.group_id IS NOT NEW.group_id OR OLD.user_id IS NOT NEW.user_id OR OLD.joined_at IS NOT NEW.joined_at BEGIN
    UPDATE chat_members SET realtime_epoch=lower(hex(randomblob(16))) WHERE group_id=NEW.group_id AND user_id=NEW.user_id; END`,
  `CREATE TRIGGER chat_realtime_ban_insert AFTER INSERT ON chat_bans BEGIN
    UPDATE chat_members SET realtime_epoch=lower(hex(randomblob(16))) WHERE group_id=NEW.group_id AND user_id=NEW.user_id; END`,
  `CREATE TRIGGER chat_realtime_ban_update AFTER UPDATE OF group_id,user_id,kind,created_at ON chat_bans
    WHEN OLD.group_id IS NOT NEW.group_id OR OLD.user_id IS NOT NEW.user_id OR OLD.kind IS NOT NEW.kind OR OLD.created_at IS NOT NEW.created_at BEGIN
    UPDATE chat_members SET realtime_epoch=lower(hex(randomblob(16))) WHERE group_id=NEW.group_id AND user_id=NEW.user_id; END`,
]
const normalizedSql = (sql: string) => sql.replace(/\s+/g, ' ').trim().replace(/;$/, '')
async function requireMemberEpoch(c: C) {
  try {
    const columns = await c.env.DB.prepare('PRAGMA table_info(chat_members)').all<{ name: string; type: string }>()
    const triggers = await c.env.DB.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name IN ('chat_realtime_member_insert','chat_realtime_member_update','chat_realtime_ban_insert','chat_realtime_ban_update')").all<{ sql: string }>()
    const definitions = new Set(triggers.results.map(row => normalizedSql(row.sql)))
    if (columns.success && triggers.success && columns.results.some(row => row.name === 'realtime_epoch' && row.type === 'TEXT') &&
        epochTriggers.every(sql => definitions.has(normalizedSql(sql)))) return
  } catch { /* 缺前置结构时关闭提供者路径，禁止退回时间戳授权。 */ }
  return fail(503, '生图服务所需成员授权结构未就绪')
}
export async function requireImageProvidersReady(c: C) {
  const readiness = await checkImageSpaceReadiness(c.env)
  if (!readiness.ready || !await imageSpaceSetupIsComplete(c.env.DB)) fail(503, '生图空间暂不可用')
  await requireMemberEpoch(c)
}
function encryptionKey(c: C) {
  const key = c.env.LDC_ENCRYPTION_KEY
  try {
    if (typeof key !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(key) || atob(key).length !== 32) throw Error()
    return key
  } catch { return fail(503, '服务端加密配置未就绪，暂不能保存、测试或启用服务') }
}
async function directProvider(c: C, id: string) {
  const row = await c.env.DB.prepare(`SELECT ${columns} FROM image_providers WHERE id=? AND kind='direct' AND deleted_at IS NULL`).bind(id).first<Provider>()
  return row ?? fail(404, '生图服务不存在')
}
async function anyProvider(c: C, id: string) {
  const row = await c.env.DB.prepare(`SELECT ${withBot} FROM ${botJoin} WHERE p.id=? AND p.deleted_at IS NULL`).bind(id).first<Provider>()
  return row ?? fail(404, '生图服务不存在')
}
async function ownedProvider(c: C, id: string) {
  const u = needUser(c), row = await anyProvider(c, id)
  if (row.owner_id !== u.id) fail(404, '生图服务不存在')
  return row
}
function publicProvider(p: Provider) {
  const base = { id: p.id, kind: p.kind as 'direct' | 'bot', sizes: JSON.parse(p.sizes) as string[], max_concurrency: p.max_concurrency,
    paused: p.paused === 1, version: p.version }
  return p.kind === 'bot'
    ? { ...base, model: null, supports_image_edits: false, bot_name: p.bot_name ?? null, bot_group_id: p.bot_group_id ?? null }
    : { ...base, model: p.model, supports_image_edits: p.supports_image_edits === 1, credential_configured: !!p.credential_box }
}
function capabilities(body: Record<string, unknown>, previous?: Provider) {
  const sizes = body.sizes ?? (previous ? JSON.parse(previous.sizes) : undefined)
  const max = body.max_concurrency ?? previous?.max_concurrency ?? 1
  // 空数组表示不限尺寸：任务尺寸原样转给上游，不指定时由上游决定。
  if (!Array.isArray(sizes) || sizes.length > 32 ||
      sizes.some(size => typeof size !== 'string' || !size || !validateImageDirectInput('check', size)) || new Set(sizes).size !== sizes.length) fail(400, '请选择有效尺寸，最多32项')
  if (typeof max !== 'number' || !Number.isInteger(max) || max < 1 || max > 4) fail(400, '并发上限须为1–4的整数')
  const edits = body.supports_image_edits ?? (previous?.supports_image_edits === 1)
  if (typeof edits !== 'boolean') fail(400,'参考图能力须为布尔值')
  return { sizes: JSON.stringify(sizes), max, edits: Number(edits) }
}
function assertFields(body: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(body).some(key => !allowed.includes(key))) fail(400, '请求字段无效')
}
async function boxFor(c: C, p: Pick<Provider, 'id' | 'owner_id' | 'endpoint'>, key: unknown) {
  const master = encryptionKey(c)
  if (!validKey(key)) return fail(400, '请填写有效的服务密钥')
  try { return await seal(master, aad(p), key) }
  catch { return fail(503, '服务端加密配置无效，未保存密钥') }
}
async function credential(c: C, p: Provider) {
  const master = encryptionKey(c)
  try {
    if (!p.credential_box || normalizeImageEndpoint(p.endpoint) !== p.endpoint) throw Error()
    const key = await unseal(master, aad(p), p.credential_box)
    if (!validKey(key)) throw Error()
    return key
  } catch {
    // 保留密文供核对；只隔离发生解密失败的这一版资源。
    await c.env.DB.prepare('UPDATE image_providers SET paused=1,version=version+1,updated_at=? WHERE id=? AND version=? AND deleted_at IS NULL')
      .bind(now(), p.id, p.version).run()
    return fail(409, '该服务凭据不可用，已暂停，请重新填写密钥')
  }
}
function changed(result: D1Result) {
  if (!result.meta.changes) fail(409, '服务状态已变化，请刷新后重试')
}

export async function createDirectImageProvider(c: C, body: Record<string, unknown>) {
  const user = needUser(c)
  assertFields(body, ['endpoint', 'model', 'api_key', 'sizes', 'max_concurrency', 'supports_image_edits', 'acknowledgements'])
  const ack = body.acknowledgements as Record<string, unknown> | null
  if (!ack || ack.self_paid !== true || ack.account_risk !== true || ack.prompt_to_provider !== true) fail(400, '请确认费用自担、账号受限风险及提示词将交给自己的服务商')
  const endpoint = normalizeImageEndpoint(body.endpoint)
  if (!endpoint || !validModel(body.model)) return fail(400, '请检查服务地址和模型配置')
  const { sizes, max, edits } = capabilities(body), id = crypto.randomUUID(), timestamp = now()
  const box = await boxFor(c, { id, owner_id: user.id, endpoint }, body.api_key)
  await c.env.DB.prepare(`INSERT INTO image_providers(id,owner_id,kind,sizes,max_concurrency,endpoint,model,credential_box,supports_image_edits,created_at,updated_at)
    VALUES(?,?,'direct',?,?,?,?,?,?,?,?)`).bind(id, user.id, sizes, max, endpoint, storedModel(body.model), box, edits, timestamp, timestamp).run()
  return publicProvider(await ownedProvider(c, id))
}
export async function eligibleImageBots(c: C) {
  if (!imageBotTransportReady(c.env) || !await directImageDecoderAvailable()) return []
  const user = needUser(c)
  const groups = new Set((await eligibleImageProviderGroups(c)).map(g => g.group_id))
  const { results } = await c.env.DB.prepare(`SELECT i.id,i.group_id,i.callback_url,b.name FROM chat_bot_installations i
    JOIN users b ON b.id=i.bot_id JOIN image_spaces s ON s.group_id=i.group_id AND s.enabled=1
    WHERE i.created_by=? AND ${imageBotIsActive}
      AND NOT EXISTS(SELECT 1 FROM image_providers p WHERE p.bot_installation_id=i.id AND p.deleted_at IS NULL)
    ORDER BY i.group_id,b.name,i.id`).bind(user.id).all<{ id:string; group_id:number; name:string; callback_url:string }>()
  return results.filter(i => groups.has(i.group_id) && botCallbackUrl(c.env,i.callback_url)).map(({id,group_id,name}) => ({id,group_id,name}))
}

export async function createBotImageProvider(c: C, body: Record<string, unknown>) {
  const user = needUser(c)
  assertFields(body, ['kind', 'bot_installation_id', 'sizes', 'max_concurrency', 'acknowledgements'])
  const ack = body.acknowledgements as Record<string, unknown> | null
  if (!ack || ack.self_paid !== true || ack.prompt_to_provider !== true) fail(400, '请确认费用自担及提示词将交给自己的机器人')
  if (!imageBotTransportReady(c.env) || !await directImageDecoderAvailable()) fail(503, '机器人回调或站点图片解码器未就绪')
  const bot = (await eligibleImageBots(c)).find(i => i.id === body.bot_installation_id)
  if (!bot) return fail(403, '请选择你在已开通生图的群里登记并启用的回调（尚未添加为生图服务）')
  const { sizes, max } = capabilities(body), timestamp = now()
  const saved = await c.env.DB.prepare(`INSERT INTO image_providers(id,owner_id,kind,sizes,max_concurrency,bot_installation_id,created_at,updated_at)
    SELECT ?,i.created_by,'bot',?,?,i.id,?,? FROM chat_bot_installations i JOIN image_spaces s ON s.group_id=i.group_id AND s.enabled=1
    WHERE i.id=? AND i.created_by=? AND ${imageBotIsActive}
    ON CONFLICT(bot_installation_id) WHERE bot_installation_id IS NOT NULL DO UPDATE SET
      sizes=excluded.sizes,max_concurrency=excluded.max_concurrency,deleted_at=NULL,paused=1,version=image_providers.version+1,updated_at=excluded.updated_at
      WHERE image_providers.deleted_at IS NOT NULL AND image_providers.owner_id=excluded.owner_id RETURNING id`)
    .bind(crypto.randomUUID(),sizes,max,timestamp,timestamp,bot.id,user.id).first<{id:string}>()
  if (!saved) return fail(409, '该回调已添加或不可用，请刷新后重试')
  return publicProvider(await ownedProvider(c,saved.id))
}
export async function listDirectImageProviders(c: C) {
  const user = needUser(c)
  const rows = await c.env.DB.prepare(`SELECT ${withBot} FROM ${botJoin} WHERE p.owner_id=? AND p.deleted_at IS NULL ORDER BY p.created_at,p.id`).bind(user.id).all<Provider>()
  return (rows.results ?? []).map(publicProvider)
}
export async function getDirectImageProvider(c: C, id: string) {
  const p = await ownedProvider(c, id)
  const grants = await c.env.DB.prepare(`SELECT group_id,revoked_at,disabled_at FROM image_provider_groups WHERE provider_id=? ORDER BY group_id`).bind(id).all<{ group_id: number; revoked_at: number | null; disabled_at: number | null }>()
  const groups = []
  for (const row of grants.results ?? []) groups.push({ group_id: row.group_id, shared: row.revoked_at === null,
    disabled: row.disabled_at !== null, active: await imageProviderGrantIsActive(c, id, row.group_id) })
  const held = await c.env.DB.prepare(`SELECT id, sent_at FROM image_jobs WHERE provider_id=? AND holds_provider_slot=1 ORDER BY sent_at`).bind(id).all<{id:string;sent_at:number}>()
  return { ...publicProvider(p), groups, held:held.results }
}

export async function releaseImageSlot(c:C, id:string, jobId:string) {
  await ownedProvider(c,id)
  changed(await c.env.DB.prepare(`UPDATE image_jobs SET holds_provider_slot=0
    WHERE id=? AND provider_id=? AND status='failed' AND holds_provider_slot=1`).bind(jobId,id).run())
  return {ok:true}
}
export async function updateDirectImageProvider(c: C, id: string, body: Record<string, unknown>) {
  const p = await ownedProvider(c, id)
  if (p.kind === 'bot') {
    assertFields(body, ['sizes', 'max_concurrency', 'paused'])
    if (body.paused !== undefined && typeof body.paused !== 'boolean') fail(400, '请检查服务配置')
    if (body.paused === false && (!imageBotTransportReady(c.env) || !await directImageDecoderAvailable() || !await anyImageProviderGrantIsActive(c,id)))
      fail(409, '请确认群机器人回调已启用，并先共享到至少一个群')
    const { sizes, max } = capabilities(body, p)
    const paused = body.paused === undefined ? p.paused : body.paused ? 1 : 0
    changed(await c.env.DB.prepare(`UPDATE image_providers SET sizes=?,max_concurrency=?,paused=?,version=version+1,updated_at=?
      WHERE id=? AND version=? AND deleted_at IS NULL`).bind(sizes, max, paused, now(), id, p.version).run())
    return publicProvider(await ownedProvider(c, id))
  }
  assertFields(body, ['endpoint', 'model', 'api_key', 'sizes', 'max_concurrency', 'supports_image_edits', 'paused'])
  if (Object.keys(body).length === 1 && body.paused === true) {
    changed(await c.env.DB.prepare('UPDATE image_providers SET paused=1,version=version+1,updated_at=? WHERE id=? AND version=? AND deleted_at IS NULL').bind(now(), id, p.version).run())
    return publicProvider(await ownedProvider(c, id))
  }
  encryptionKey(c)
  const endpoint = body.endpoint === undefined ? p.endpoint : normalizeImageEndpoint(body.endpoint)
  const model = body.model === undefined ? p.model : body.model
  if (!endpoint || !validModel(model) || body.paused !== undefined && typeof body.paused !== 'boolean') return fail(400, '请检查服务配置')
  if (endpoint !== p.endpoint && !validKey(body.api_key)) fail(400, '修改服务地址时请重新输入密钥')
  const { sizes, max, edits } = capabilities(body, p)
  let box = p.credential_box
  if (body.api_key !== undefined) box = await boxFor(c, { ...p, endpoint }, body.api_key)
  else await credential(c, p)
  const paused = body.paused === undefined ? p.paused : body.paused ? 1 : 0
  changed(await c.env.DB.prepare(`UPDATE image_providers SET endpoint=?,model=?,credential_box=?,sizes=?,max_concurrency=?,supports_image_edits=?,paused=?,version=version+1,updated_at=?
    WHERE id=? AND version=? AND deleted_at IS NULL`).bind(endpoint, storedModel(model), box, sizes, max, edits, paused, now(), id, p.version).run())
  return publicProvider(await ownedProvider(c, id))
}
export async function deleteDirectImageProvider(c: C, id: string) {
  const p = await ownedProvider(c, id), timestamp = now()
  const results = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE image_providers SET credential_box=NULL,paused=1,deleted_at=?,updated_at=?,version=version+1
      WHERE id=? AND version=? AND deleted_at IS NULL`).bind(timestamp, timestamp, id, p.version),
    c.env.DB.prepare(`UPDATE image_provider_groups SET revoked_at=?,version=version+1 WHERE provider_id=? AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM image_providers WHERE id=? AND deleted_at IS NOT NULL)`).bind(timestamp, id, id),
  ])
  changed(results[0])
}

export async function eligibleImageProviderGroups(c: C) {
  const user = needUser(c)
  const rows = await c.env.DB.prepare(`SELECT s.group_id FROM image_spaces s WHERE s.enabled=1 ORDER BY s.group_id`).all<{ group_id: number }>()
  const groups = []
  for (const row of rows.results ?? []) {
    try { await assertCurrentAccess(c, user.id, row.group_id); groups.push({ group_id: row.group_id }) }
    catch (error) { if (!(error instanceof Error && 'status' in error && error.status === 403)) throw error }
  }
  return groups
}
export async function setImageProviderSharing(c: C, id: string, groupId: number, shared: boolean) {
  const p = await ownedProvider(c, id), timestamp = now()
  if (!shared) {
    await c.env.DB.prepare('UPDATE image_provider_groups SET revoked_at=?,version=version+1 WHERE provider_id=? AND group_id=? AND revoked_at IS NULL').bind(timestamp, id, groupId).run()
    return
  }
  await assertCurrentAccess(c, p.owner_id, groupId)
  const result = await c.env.DB.prepare(`INSERT INTO image_provider_groups(provider_id,group_id,consented_at,member_joined_at,member_epoch)
    SELECT p.id,s.group_id,?3,m.joined_at,m.realtime_epoch FROM image_providers p
    JOIN image_spaces s ON s.group_id=?2 AND s.enabled=1
    JOIN chat_members m ON m.group_id=s.group_id AND m.user_id=p.owner_id
    JOIN users u ON u.id=p.owner_id AND u.kind='user' AND u.disabled=0
    WHERE p.id=?1 AND p.owner_id=?4 AND p.deleted_at IS NULL
      AND ${currentImageMember('m')}
      AND (p.kind='direct' OR EXISTS(SELECT 1 FROM chat_bot_installations i WHERE i.id=p.bot_installation_id
        AND i.created_by=p.owner_id AND ${imageBotIsActive}))
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)
    ON CONFLICT(provider_id,group_id) DO UPDATE SET consented_at=excluded.consented_at,
      member_joined_at=excluded.member_joined_at,member_epoch=excluded.member_epoch,revoked_at=NULL,version=image_provider_groups.version+1`)
    .bind(id, groupId, timestamp, p.owner_id).run()
  if (!result.meta.changes) fail(403, '只能共享给本人当前所在且已开通的群')
}
/** 调度器仍须在原子领取及发送条件中复查同一授权版本和成员代际。 */
export async function imageProviderGrantIsActive(c: C, id: string, groupId: number): Promise<boolean> {
  await requireMemberEpoch(c)
  const row = await c.env.DB.prepare(`SELECT p.owner_id FROM image_provider_groups g
    JOIN image_providers p ON p.id=g.provider_id AND p.deleted_at IS NULL
    JOIN image_spaces s ON s.group_id=g.group_id AND s.enabled=1
    JOIN chat_members m ON m.group_id=g.group_id AND m.user_id=p.owner_id
      AND m.joined_at=g.member_joined_at AND m.realtime_epoch IS g.member_epoch
    WHERE g.provider_id=? AND g.group_id=? AND g.revoked_at IS NULL AND g.disabled_at IS NULL AND ${imageBotAvailable}`)
    .bind(id, groupId).first<{ owner_id: number }>()
  if (!row) return false
  try { await assertCurrentAccess(c, row.owner_id, groupId); return true }
  catch (error) { if (error instanceof Error && 'status' in error && error.status === 403) return false; throw error }
}
/** 至少一个群的共享仍然有效。机器人可共享到登记群以外的群，启用和测试只要求有一个可用的群。 */
async function anyImageProviderGrantIsActive(c: C, id: string) {
  const { results } = await c.env.DB.prepare('SELECT group_id FROM image_provider_groups WHERE provider_id=? AND revoked_at IS NULL AND disabled_at IS NULL ORDER BY group_id')
    .bind(id).all<{ group_id: number }>()
  for (const row of results ?? []) if (await imageProviderGrantIsActive(c, id, row.group_id)) return true
  return false
}
export async function validateQueuedImageProviderTest(c:C,id:string,body:Record<string,unknown>) {
  const p=await ownedProvider(c,id)
  assertFields(body,['confirm_cost','prompt','size'])
  if(body.confirm_cost!==true)fail(400,'测试会产生上游费用，请本人主动确认')
  if(!validateImageDirectInput(body.prompt,body.size)||!(body.size===''||!(JSON.parse(p.sizes) as unknown[]).length||(JSON.parse(p.sizes) as unknown[]).includes(body.size)))fail(400,'提示词或尺寸无效')
  if(p.kind==='direct') await credential(c,p)
  else if (!imageBotTransportReady(c.env) || !await directImageDecoderAvailable() || !await anyImageProviderGrantIsActive(c,id))
    fail(409, '机器人回调不可用')
  return p
}

export async function setImageProviderGroupDisabled(c: C, id: string, groupId: number, disabled: boolean) {
  await updateGroupImageChannel(c, id, groupId, { disabled })
}

// ---------- 群管理员的渠道面板 ----------
// 群管理员只能控制渠道在本群的开关、备注名和派单优先级；地址、密钥、并发、尺寸仍归渠道主人。
const STATS_WINDOW_SECONDS = 7 * 86400
// 授权变化等站内原因导致的放弃派发不算渠道故障；内容审核拒绝单独计数，通常是提示词问题。
const channelFault = `(outcome IN ('uncertain','lost') OR outcome='refused' AND reason<>'content_policy'
  OR outcome='not_sent' AND reason NOT IN ('before_send_declined','before_send_failed'))`
export const IMAGE_ATTEMPT_REASONS: Record<string, string> = {
  publish_failed: '出图后发布失败', bot_unsupported: '机器人不支持生图', lease_expired: '派出后失联', content_policy: '内容被拒绝', upstream_rejected: '上游拒绝请求',
  timeout: '超时', network_error: '网络中断', redirect: '上游重定向', upstream_error: '上游服务出错', response_too_large: '响应过大',
  image_too_large: '图片过大', invalid_response: '响应格式不对', url_response: '只返回了链接', not_image: '返回的不是图片',
  connection_refused: '连接被拒绝', dns_failed: '域名解析失败', dns_timeout: '域名解析超时', dns_private: '地址指向内网',
  transport_unavailable: '出站通道未就绪', before_send_declined: '派发前条件已变化', before_send_failed: '派发前检查失败',
  missing_credentials: '缺少凭据', invalid_endpoint: '地址无效', invalid_input: '请求无效',
}
async function managedSpace(c: C, groupId: number) {
  const user = needUser(c), space = await findImageSpace(c.env.DB, groupId)
  if (!space?.enabled || !await canManageImageSpace(c, user, groupId, space.policy)) fail(403, '无权管理该群生图服务')
  const policy = await c.env.DB.prepare('SELECT kind FROM chat_group_policy WHERE group_id=?').bind(groupId).first<{ kind: string }>()
  const anonymous = isAnonGroup(groupId)
  // 特殊群的管理员也必须在群。地狱过零点即失效，不依赖定时清场。
  if (anonymous || policy) await assertCurrentAccess(c, user.id, groupId)
  const dayStart = policy?.kind === 'abyss' ? Math.floor((now() + 28800) / 86400) * 86400 - 28800 : 0
  return { user, anonymous, dayStart }
}

// 同一渠道可以共享给多个群。匿名群只给管理面板本群代号，不外发可与别群对照的渠道 ID。
async function channelAlias(c: C, groupId: number, id: string) {
  const secret = c.env.CHAT_BOT_WEBHOOK_KEY || c.env.LDC_ENCRYPTION_KEY
  if (!secret) return fail(503, '匿名渠道配置未就绪')
  const token = await hmacHex(secret, `image-channel-v1:${groupId}:${id}`)
  return `${token.slice(0,8)}-${token.slice(8,12)}-${token.slice(12,16)}-${token.slice(16,20)}-${token.slice(20,32)}`
}
async function channelByAlias(c: C, groupId: number, alias: string) {
  const { results } = await c.env.DB.prepare('SELECT provider_id FROM image_provider_groups WHERE group_id=?')
    .bind(groupId).all<{ provider_id: string }>()
  for (const { provider_id } of results) if (await channelAlias(c, groupId, provider_id) === alias) return provider_id
  return fail(404, '渠道不存在')
}
type ChannelRow = {
  id: string; kind: string; model: string | null; paused: number; deleted_at: number | null; cooldown_until: number | null; max_concurrency: number
  owner_name: string; bot_name: string | null; label: string | null; priority: number; revoked_at: number | null; disabled_at: number | null
  disabled_name: string | null; ok: number | null; faults: number | null; refused: number | null; last_ok: number | null
  last_fault_at: number | null; last_fault_reason: string | null; last_fault_detail: string | null; running: number
}
export const imageChannelName = (row: { label: string | null; owner_name: string; kind: string; model: string | null; bot_name?: string | null }) =>
  row.label ?? `${row.owner_name} 的${row.kind === 'bot' ? `机器人${row.bot_name ? ' ' + row.bot_name : ''}` : row.model ? ' ' + row.model : ' API'}`

export async function listGroupImageChannels(c: C, groupId: number) {
  const { anonymous, dayStart } = await managedSpace(c, groupId)
  const since = Math.max(dayStart, now() - STATS_WINDOW_SECONDS)
  // 跨日才收到的回调也属于前一天的任务。
  const currentAttempt = `x.finished_at>=?3 AND (?3=0 OR EXISTS(
    SELECT 1 FROM image_jobs j WHERE j.id=x.job_id AND j.group_id=x.group_id AND j.created_at>=?3))`
  const { results } = await c.env.DB.prepare(`SELECT p.id,p.kind,p.model,p.paused,p.deleted_at,p.cooldown_until,p.max_concurrency,
      COALESCE(o.nick,o.name,o.username,'已注销') AS owner_name,b.name AS bot_name,
      g.label,g.priority,g.revoked_at,g.disabled_at,COALESCE(d.nick,d.name,d.username) AS disabled_name,
      a.ok,a.faults,a.refused,a.last_ok,
      (SELECT finished_at FROM image_job_attempts x WHERE x.provider_id=p.id AND x.group_id=g.group_id AND ${currentAttempt} AND ${channelFault} ORDER BY finished_at DESC,id DESC LIMIT 1) AS last_fault_at,
      (SELECT reason FROM image_job_attempts x WHERE x.provider_id=p.id AND x.group_id=g.group_id AND ${currentAttempt} AND ${channelFault} ORDER BY finished_at DESC,id DESC LIMIT 1) AS last_fault_reason,
      (SELECT detail FROM image_job_attempts x WHERE x.provider_id=p.id AND x.group_id=g.group_id AND ${currentAttempt} AND ${channelFault} ORDER BY finished_at DESC,id DESC LIMIT 1) AS last_fault_detail,
      (SELECT COUNT(*) FROM image_jobs j WHERE j.provider_id=p.id AND j.group_id=g.group_id AND j.created_at>=?3 AND j.status='running') AS running
    FROM image_provider_groups g JOIN image_providers p ON p.id=g.provider_id
    LEFT JOIN users o ON o.id=p.owner_id LEFT JOIN users d ON d.id=g.disabled_by
    LEFT JOIN chat_bot_installations i ON i.id=p.bot_installation_id LEFT JOIN users b ON b.id=i.bot_id
    LEFT JOIN (SELECT provider_id,SUM(outcome='succeeded') AS ok,SUM(${channelFault}) AS faults,
        SUM(outcome='refused' AND reason='content_policy') AS refused,MAX(CASE WHEN outcome='succeeded' THEN finished_at END) AS last_ok
      FROM image_job_attempts x WHERE group_id=?1 AND finished_at>=?2 AND ${currentAttempt} GROUP BY provider_id) a ON a.provider_id=p.id
    WHERE g.group_id=?1 AND g.member_joined_at>=?3 AND (p.deleted_at IS NULL AND g.revoked_at IS NULL OR g.disabled_at IS NOT NULL OR a.provider_id IS NOT NULL)
    ORDER BY p.deleted_at IS NOT NULL,g.revoked_at IS NOT NULL,g.priority DESC,p.created_at,p.id`)
    .bind(groupId, since, dayStart).all<ChannelRow>()
  const at = now()
  return Promise.all(results.map(async row => {
    if (anonymous) row = { ...row, id: await channelAlias(c, groupId, row.id), owner_name: '匿名成员',
      model: null, bot_name: null, disabled_name: row.disabled_at === null ? null : '管理员', last_fault_detail: null }
    return {
      id: row.id, name: anonymous ? row.label ?? '匿名渠道 ' + row.id.slice(0, 6) : imageChannelName(row),
      label: row.label, owner: row.owner_name, kind: row.kind as 'direct' | 'bot',
      model: row.kind === 'bot' ? null : row.model, bot_name: row.bot_name, priority: row.priority, max_concurrency: row.max_concurrency,
      // 状态优先级：主人已删除/撤销共享 > 群里停用 > 主人暂停 > 自动冷却 > 可用。
      state: row.deleted_at !== null ? 'deleted' : row.revoked_at !== null ? 'unshared' : row.disabled_at !== null ? 'disabled'
        : row.paused ? 'paused' : row.cooldown_until !== null && row.cooldown_until > at ? 'cooling' : 'active',
      disabled: row.disabled_at !== null, disabled_by: row.disabled_name, disabled_at: row.disabled_at,
      cooldown_until: row.cooldown_until !== null && row.cooldown_until > at ? row.cooldown_until : null, running: row.running,
      stats: { days: dayStart ? 1 : 7, succeeded: row.ok ?? 0, faults: row.faults ?? 0, content_refused: row.refused ?? 0, last_succeeded_at: row.last_ok,
        last_fault: row.last_fault_at === null ? null : { at: row.last_fault_at, reason: row.last_fault_reason,
          text: IMAGE_ATTEMPT_REASONS[row.last_fault_reason ?? ''] ?? '失败', detail: row.last_fault_detail } },
    }
  }))
}

export async function updateGroupImageChannel(c: C, id: string, groupId: number, body: Record<string, unknown>) {
  const { user, anonymous, dayStart } = await managedSpace(c, groupId)
  const providerId = anonymous ? await channelByAlias(c, groupId, id) : id
  assertFields(body, ['disabled', 'label', 'priority'])
  if (!Object.keys(body).length) fail(400, '没有要修改的内容')
  const sets: string[] = [], args: (string | number | null)[] = []
  if (body.disabled !== undefined) {
    if (typeof body.disabled !== 'boolean') fail(400, '开关格式无效')
    // 开关会升授权版本：已领取但尚未发出的任务不再派给这个渠道。
    sets.push('disabled_at=?', 'disabled_by=?', 'version=version+1')
    args.push(body.disabled ? now() : null, body.disabled ? user.id : null)
  }
  if (body.label !== undefined) {
    const label = typeof body.label === 'string' ? body.label.trim() : body.label
    if (label !== null && (typeof label !== 'string' || Array.from(label).length > 20 || /[\x00-\x1f\x7f]/.test(label))) return fail(400, '备注名最多 20 个字')
    sets.push('label=?'); args.push((label as string | null) || null)
  }
  if (body.priority !== undefined) {
    if (![0, 1, 2].includes(body.priority as number)) fail(400, '优先级无效')
    sets.push('priority=?'); args.push(body.priority as number)
  }
  sets.push('managed_by=?', 'managed_at=?'); args.push(user.id, now())
  changed(await c.env.DB.prepare(`UPDATE image_provider_groups SET ${sets.join(',')} WHERE provider_id=? AND group_id=? AND member_joined_at>=?`)
    .bind(...args, providerId, groupId, dayStart).run())
  return (await listGroupImageChannels(c, groupId)).find(row => row.id === id) ?? null
}

export async function listGroupImageAttempts(c: C, groupId: number, providerId: string | null, before: number | null) {
  const { anonymous, dayStart } = await managedSpace(c, groupId)
  if (anonymous && providerId) providerId = await channelByAlias(c, groupId, providerId)
  const { results } = await c.env.DB.prepare(`SELECT x.id,x.job_id,x.provider_id,x.provider_kind,x.model,x.purpose,x.sent_at,x.finished_at,x.outcome,x.reason,x.detail,
      j.work_id,j.size,CASE WHEN j.id IS NULL THEN NULL ELSE COALESCE(r.nick,r.name,r.username,'已注销') END AS requester
    FROM image_job_attempts x LEFT JOIN image_jobs j ON j.id=x.job_id AND j.group_id=x.group_id LEFT JOIN users r ON r.id=j.requester_id
    WHERE x.group_id=?1 AND (?2 IS NULL OR x.provider_id=?2) AND (?3 IS NULL OR x.id<?3)
      AND x.finished_at>=?4 AND (?4=0 OR j.created_at>=?4)
    ORDER BY x.id DESC LIMIT 51`).bind(groupId, providerId, before, dayStart).all<{ id: number; provider_id: string; reason: string | null } & Record<string, unknown>>()
  const page = await Promise.all(results.slice(0, 50).map(async row => ({
    ...row, reason_text: row.reason ? IMAGE_ATTEMPT_REASONS[row.reason] ?? '失败' : null,
    ...(anonymous ? { provider_id: await channelAlias(c, groupId, row.provider_id), job_id: null, work_id: null,
      requester: row.requester === null ? null : '匿名成员', model: null, detail: null } : {})
  })))
  return { attempts: page, next: results.length > 50 ? page.at(-1)!.id : null }
}

async function runProvider(c: C, p: Provider, task: DirectTask, options: TransportOptions, test: boolean): Promise<ImageDirectResult> {
  if (!test && p.paused || p.cooldown_until !== null && p.cooldown_until > now()) return { status: 'not_sent', reason: 'before_send_declined' }
  // 就绪检查和凭据解密先完成；最终 beforeSend 再检查资源版本，避免旧凭据越过耗时校验出站。
  try { await requireImageProvidersReady(c) } catch { return { status: 'not_sent', reason: 'before_send_failed' } }
  let key: string
  try { key = await credential(c, p) } catch { return { status: 'not_sent', reason: 'before_send_failed' } }
  return generateDirectImage({ endpoint: p.endpoint, model: p.model, key, ...task }, {
    ...options,
    controlledFetch: options.controlledFetch ?? c.env.PUBLIC_BOT_CALLBACK,
    beforeSend: async () => {
      if (!test && !options.beforeSend) return false
      try {
        if (options.beforeSend && (await options.beforeSend()) !== true) return false
        const current = await c.env.DB.prepare(`SELECT version,paused,deleted_at FROM image_providers WHERE id=?`).bind(p.id).first<{ version: number; paused: number; deleted_at: number | null }>()
        return !!current && current.version === p.version && current.deleted_at === null && (test || current.paused === 0)
      } catch { return false }
    },
  })
}
/** 第4阶段调用：先取得并发位/租约，beforeSend 中原子复查授权并写发送标记；本函数不领取、不重试。 */
export async function generateWithImageProvider(c: C, id: string, version: number, task: DirectTask, options: TransportOptions = {}): Promise<ImageDirectResult> {
  if (typeof options.beforeSend !== 'function') return { status: 'not_sent', reason: 'before_send_declined' }
  await requireImageProvidersReady(c)
  const p = await directProvider(c, id)
  if (p.version !== version) return { status: 'not_sent', reason: 'before_send_declined' }
  return runProvider(c, p, task, options, false)
}
/** 临时同步测试入口；第4阶段必须改为 purpose=test 的任务并占用同一提供者并发位。 */
export async function testDirectImageProvider(c: C, id: string, body: Record<string, unknown>, options: TransportOptions = {}): Promise<ImageDirectResult> {
  const p = await ownedProvider(c, id)
  if (p.kind !== 'direct') fail(400, '群机器人请通过排队测试')
  assertFields(body, ['confirm_cost', 'prompt', 'size'])
  if (body.confirm_cost !== true) fail(400, '测试会产生上游费用，请本人主动确认')
  if (!validateImageDirectInput(body.prompt, body.size) || !(body.size===''||!(JSON.parse(p.sizes) as unknown[]).length||(JSON.parse(p.sizes) as unknown[]).includes(body.size))) fail(400, '提示词或尺寸无效')
  // 在适配器吞掉配置异常前返回受控提示；失败不会发请求。
  await credential(c, p)
  return runProvider(c, p, { jobId: crypto.randomUUID(), prompt: body.prompt as string, size: body.size as string }, options, true)
}
