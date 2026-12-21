import assert from 'node:assert/strict'
import test from 'node:test'
import { Hono } from 'hono'
import { api, fixture } from './group-image-space-job-fixture.mjs'

function setup(t, groupId) {
  const f = fixture(t), db = f.DB.sqlite
  db.exec(`
    INSERT OR IGNORE INTO chat_groups(id,name,created_at) VALUES(1,'匿名',1),(103,'临时',1);
    INSERT INTO image_spaces(group_id,policy,enabled,updated_by,created_at,updated_at)
      VALUES(1,'members_only',1,601,1,1),(103,'members_only',1,601,1,1);
    INSERT INTO chat_group_policy(group_id,kind,open_apply,updated_at) VALUES(103,'abyss',1,1);
    INSERT INTO chat_members(group_id,user_id,joined_at)
      VALUES(1,604,10),(1,601,10),(103,604,unixepoch()),(103,601,unixepoch());
    UPDATE users SET nick='私人昵称' WHERE id=604;
    UPDATE users SET nick='站长昵称' WHERE id=601;
  `)
  f.env.CHAT_BOT_WEBHOOK_KEY = 'offline-callback-key'
  f.env.PUBLIC_BOT_CALLBACK = async () => { throw new Error('管理渠道不应触发回调') }
  const app = new Hono()
  app.use('*', async (c, next) => {
    c.set('user', db.prepare('SELECT * FROM users WHERE id=?').get(Number(c.req.header('x-user'))))
    await next()
  })
  app.route('/', api.createImageProviderRoutes())
  const call = (suffix = '', body, user = 601) => app.request(
    'https://site.example/api/chat/groups/' + groupId + '/image-providers' + suffix, {
      method: body ? 'PATCH' : 'GET', body: body && JSON.stringify(body),
      headers: { origin: 'https://site.example', 'content-type': 'application/json', 'x-user': String(user) },
    }, f.env)
  const share = id => f.request('/' + id + '/groups/' + groupId, 'PUT', { shared: true })
  async function create(body = {
    endpoint: 'https://images.example.com/v1', model: 'private-model', api_key: 'fixture-only', sizes: [],
    acknowledgements: { self_paid: true, account_risk: true, prompt_to_provider: true },
  }) {
    const response = await f.request('', 'POST', body)
    assert.equal(response.status, 201, await response.clone().text())
    const { provider } = await response.json()
    assert.equal((await share(provider.id)).status, 200)
    return provider.id
  }
  return { f, db, call, create, share }
}

test('匿名群渠道与派单记录隐藏真实身份及跨群编号，管理员仍可按本群代号管理', async t => {
  const { db, call, create } = setup(t, 1), id = await create()
  db.exec(`
    INSERT INTO users(id,username,name,kind,created_at,updated_at) VALUES(615,'bot_615','私人机器人','bot',1,1);
    INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,
      prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
      SELECT 'private-job',1,604,10,realtime_epoch,'key-private','hash','私人提示词','','creation',
        1,'members_only','queued',unixepoch(),unixepoch()+600 FROM chat_members WHERE group_id=1 AND user_id=604;
  `)
  db.prepare(`INSERT INTO image_job_attempts(job_id,group_id,provider_id,provider_kind,model,purpose,finished_at,outcome,reason,detail)
    VALUES('private-job',1,?,'direct','private-model','creation',unixepoch(),'refused','upstream_rejected','私人错误详情')`).run(id)
  const installation = crypto.randomUUID()
  db.prepare(`INSERT INTO chat_bot_installations(id,group_id,bot_id,created_by,token_hash,key_version,callback_url,created_at)
    VALUES(?,1,615,604,?,?,?,1)`).run(installation, 'a'.repeat(64), crypto.randomUUID(), 'https://bot.example/inbox')
  const bot = await create({ kind: 'bot', bot_installation_id: installation, sizes: ['1024x1024'],
    acknowledgements: { self_paid: true, prompt_to_provider: true } })
  assert.equal((await call('', undefined, 604)).status, 403)
  const { channels } = await (await call()).json()
  assert.equal(channels.length, 2)
  assert.ok(channels.every(c => c.owner === '匿名成员' && c.model === null && c.bot_name === null))
  const alias = channels.find(c => c.kind === 'direct').id
  assert.equal((await call('/' + id, { disabled: true })).status, 404)
  assert.equal((await call('/attempts?provider=' + id)).status, 404)
  const { channel } = await (await call('/' + alias, { disabled: true })).json()
  assert.equal(channel.disabled_by, '管理员')
  const { attempts } = await (await call('/attempts?provider=' + alias)).json()
  assert.equal(attempts.length, 1)
  assert.equal(attempts[0].provider_id, alias)
  assert.equal(attempts[0].requester, '匿名成员')
  const serialized = JSON.stringify({ channels, channel, attempts })
  for (const hidden of [id, bot, installation, '私人', '站长昵称', 'private-']) assert.ok(!serialized.includes(hidden))
})

test('地狱群跨日后即使成员尚未被定时清场，也不能沿用旧授权或管理渠道', async t => {
  const { f, db, call, create, share } = setup(t, 103), id = await create()
  db.prepare(`INSERT INTO image_job_attempts(job_id,group_id,provider_id,purpose,finished_at,outcome)
    VALUES('old-job',103,?,'creation',unixepoch()-86400,'succeeded')`).run(id)
  const { channels } = await (await call()).json()
  assert.equal(channels[0].id, id)
  assert.equal(channels[0].stats.days, 1)
  assert.equal(channels[0].stats.succeeded, 0)
  assert.deepEqual((await (await call('/attempts')).json()).attempts, [])
  db.exec(`UPDATE chat_members SET joined_at=unixepoch()-86400 WHERE group_id=103 AND user_id=604;
    UPDATE image_provider_groups SET member_joined_at=unixepoch()-86400 WHERE group_id=103;`)
  assert.equal((await share(id)).status, 403)
  assert.ok(!(await (await f.request('/groups')).json()).groups.some(g => g.group_id === 103))
  assert.deepEqual((await (await call()).json()).channels, [])
  assert.equal((await call('/' + id, { disabled: true })).status, 409)
  db.exec('UPDATE chat_members SET joined_at=unixepoch()-86400 WHERE group_id=103 AND user_id=601')
  assert.equal((await call()).status, 403)
  assert.equal((await call('/attempts')).status, 403)
})
