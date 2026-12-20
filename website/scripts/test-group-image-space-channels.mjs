import assert from 'node:assert/strict'
import test from 'node:test'
import { api, fixture, image } from './group-image-space-job-fixture.mjs'

// 群渠道管理：派单记录、优先级、本群停用、管理权限和作品上的渠道名。
const KEY = 'fixture-key'
async function channel(f, model, user = 604) {
  const created = await f.request('', 'POST', { endpoint: 'https://images.example.com/v1', model, api_key: KEY, sizes: [],
    acknowledgements: { self_paid: true, account_risk: true, prompt_to_provider: true } })
  assert.equal(created.status, 201, await created.clone().text())
  const { provider } = await created.json()
  assert.equal((await f.request(`/${provider.id}/groups/101`, 'PUT', { shared: true })).status, 200)
  assert.equal((await f.request(`/${provider.id}`, 'PATCH', { paused: false })).status, 200)
  return provider
}
function queue(f, id, user = 604, purpose = 'creation') {
  const at = Math.floor(Date.now() / 1000)
  const epoch = f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=?').get(user).realtime_epoch
  f.DB.sqlite.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
    VALUES(?,101,?,10,?,?,'hash','一只猫','',?,1,'members_only','queued',?,?)`).run(id, user, epoch, 'key-' + id, purpose, at, at + 600)
}
const attempts = f => f.DB.sqlite.prepare('SELECT job_id,provider_id,provider_kind,model,outcome,reason,detail FROM image_job_attempts ORDER BY id').all().map(row => ({ ...row }))
// 管理员 601（站长）与普通成员 604 都在群里。
const admin = f => f.DB.sqlite.exec('INSERT OR IGNORE INTO chat_members(group_id,user_id,joined_at) VALUES(101,601,10)')

test('每次派单都记一条：成功记模型，失败记安全的状态码和错误码，不记提示词', async t => {
  const f = fixture(t), p = await channel(f, 'model-a')
  let reply = () => image()
  f.env.PUBLIC_BOT_CALLBACK = async () => reply()
  queue(f, 'ok-job')
  await api.dispatchImageJobs(f.context)
  reply = () => Response.json({ error: { code: 'invalid_request', message: '一只猫 上游原文' } }, { status: 400 })
  queue(f, 'bad-job')
  await api.dispatchImageJobs(f.context)
  assert.deepEqual(attempts(f), [
    { job_id: 'ok-job', provider_id: p.id, provider_kind: 'direct', model: 'model-a', outcome: 'succeeded', reason: null, detail: null },
    { job_id: 'bad-job', provider_id: p.id, provider_kind: 'direct', model: 'model-a', outcome: 'refused', reason: 'upstream_rejected', detail: 'HTTP 400 · invalid_request' },
  ])
  assert.ok(!JSON.stringify(f.DB.sqlite.prepare('SELECT * FROM image_job_attempts').all()).includes('猫'))
})

test('只有能管理本群的人能看渠道面板、改备注、优先级和开关；渠道主人的配置不受影响', async t => {
  const f = fixture(t), p = await channel(f, 'model-a')
  admin(f)
  const path = '/chat/groups/101/image-providers'
  const routes = (await import('hono')).Hono
  const app = new routes()
  app.use('*', async (c, next) => { c.set('user', f.DB.sqlite.prepare('SELECT * FROM users WHERE id=?').get(Number(c.req.header('x-user')))); await next() })
  app.route('/', api.createImageProviderRoutes())
  const call = (user, suffix = '', method = 'GET', body) => app.request('https://site.example/api' + path + suffix,
    { method, headers: { origin: 'https://site.example', 'content-type': 'application/json', 'x-user': String(user) }, body: body && JSON.stringify(body) }, f.env)
  assert.equal((await call(604)).status, 403)
  assert.equal((await call(604, '/' + p.id, 'PATCH', { disabled: true })).status, 403)
  assert.equal((await call(604, '/attempts')).status, 403)
  const listed = await (await call(601)).json()
  assert.equal(listed.channels.length, 1)
  assert.equal(listed.channels[0].state, 'active')
  assert.equal(listed.channels[0].name, 'member 的 model-a')
  assert.ok(!JSON.stringify(listed).includes('images.example.com') && !JSON.stringify(listed).includes(KEY))
  assert.equal((await call(601, '/' + p.id, 'PATCH', { label: '鱼鱼', priority: 2 })).status, 200)
  assert.equal((await call(601, '/' + p.id, 'PATCH', { priority: 5 })).status, 400)
  assert.equal((await call(601, '/' + p.id, 'PATCH', { endpoint: 'https://evil.example' })).status, 400)
  assert.equal((await call(601, '/' + p.id, 'PATCH', { label: '超'.repeat(21) })).status, 400)
  let after = (await (await call(601)).json()).channels[0]
  assert.equal(after.name, '鱼鱼')
  assert.equal(after.priority, 2)
  // 停用后不派单，原因写明是谁停的；启用后恢复。
  assert.equal((await call(601, '/' + p.id, 'PATCH', { disabled: true })).status, 200)
  after = (await (await call(601)).json()).channels[0]
  assert.equal(after.state, 'disabled')
  assert.equal(after.disabled_by, 'owner')
  let calls = 0
  f.env.PUBLIC_BOT_CALLBACK = async () => { calls++; return image() }
  queue(f, 'blocked')
  await api.dispatchImageJobs(f.context)
  assert.equal(calls, 0)
  assert.equal(f.DB.sqlite.prepare("SELECT status FROM image_jobs WHERE id='blocked'").get().status, 'queued')
  assert.equal((await call(601, '/' + p.id, 'PATCH', { disabled: false })).status, 200)
  await api.dispatchImageJobs(f.context)
  assert.equal(calls, 1)
  // 主人的地址、密钥、暂停状态没被改动。
  const own = f.DB.sqlite.prepare('SELECT endpoint,paused,model FROM image_providers WHERE id=?').get(p.id)
  assert.deepEqual({ ...own }, { endpoint: 'https://images.example.com/v1', paused: 0, model: 'model-a' })
  // 统计与派单记录
  after = (await (await call(601)).json()).channels[0]
  assert.equal(after.stats.succeeded, 1)
  const log = await (await call(601, '/attempts?provider=' + p.id)).json()
  assert.equal(log.attempts.length, 1)
  assert.equal(log.attempts[0].outcome, 'succeeded')
  assert.equal(log.attempts[0].requester, 'member')
  // 成员在作品详情只看到渠道简称；管理员额外看到渠道编号和模型。
  const work = f.DB.sqlite.prepare("SELECT work_id FROM image_jobs WHERE id='blocked'").get().work_id
  const member = (await (await f.visit(604, `/chat/groups/101/image-works/${work}`)).json()).works[0]
  assert.equal(member.channel, '鱼鱼')
  assert.equal(member.channel_detail, undefined)
  const manager = (await (await f.visit(601, `/chat/groups/101/image-works/${work}`)).json()).works[0]
  assert.equal(manager.channel, '鱼鱼')
  assert.deepEqual(manager.channel_detail, { id: p.id, kind: 'direct', model: 'model-a', bot_name: null })
})

test('优先渠道先派单，备用渠道最后才用', async t => {
  const f = fixture(t)
  admin(f)
  const first = await channel(f, 'normal'), backup = await channel(f, 'backup'), preferred = await channel(f, 'preferred')
  f.DB.sqlite.prepare('UPDATE image_provider_groups SET priority=0 WHERE provider_id=?').run(backup.id)
  f.DB.sqlite.prepare('UPDATE image_provider_groups SET priority=2 WHERE provider_id=?').run(preferred.id)
  f.env.PUBLIC_BOT_CALLBACK = async () => image()
  queue(f, 'one')
  await api.dispatchImageJobs(f.context)
  assert.equal(f.DB.sqlite.prepare("SELECT provider_id FROM image_jobs WHERE id='one'").get().provider_id, preferred.id)
  // 优先渠道在本群停用后，回到普通渠道，而不是备用。
  f.DB.sqlite.prepare('UPDATE image_provider_groups SET disabled_at=1,disabled_by=601 WHERE provider_id=?').run(preferred.id)
  queue(f, 'two')
  await api.dispatchImageJobs(f.context)
  assert.equal(f.DB.sqlite.prepare("SELECT provider_id FROM image_jobs WHERE id='two'").get().provider_id, first.id)
})

test('派出后失联记为 lost；失败记录 90 天后清理，已发布作品的成功记录保留', async t => {
  const f = fixture(t), p = await channel(f, 'model-a')
  const at = Math.floor(Date.now() / 1000)
  const epoch = f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get().realtime_epoch
  f.DB.sqlite.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,provider_id,provider_version,grant_version,lease_token,lease_until,event_id,sent_at,created_at,expires_at)
    VALUES('lost-job',101,604,10,?,'key-lost','hash','p','','creation',1,'members_only','running',?,?,1,'lease-lost',?,'event-lost',?,?,?)`)
    .run(epoch, p.id, f.DB.sqlite.prepare('SELECT version FROM image_providers WHERE id=?').get(p.id).version, at - 1, at - 100, at - 200, at + 600)
  await api.dispatchImageJobs(f.context)
  assert.deepEqual(attempts(f).map(a => [a.job_id, a.outcome, a.reason]), [['lost-job', 'lost', 'lease_expired']])
  const old = at - 91 * 86400
  f.DB.sqlite.prepare(`INSERT INTO image_job_attempts(job_id,group_id,provider_id,purpose,finished_at,outcome,reason) VALUES
    ('old-fail',101,?,'creation',?,'uncertain','timeout'),('old-ok',101,?,'creation',?,'succeeded',NULL),('old-test',101,?,'test',?,'succeeded',NULL)`)
    .run(p.id, old, p.id, old, p.id, old)
  await api.dispatchImageJobs(f.context)
  assert.deepEqual(attempts(f).map(a => a.job_id).sort(), ['lost-job', 'old-ok'])
})
