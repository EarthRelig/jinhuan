import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import { initializeChatRealtimeTestDb } from './chat-realtime-test-db.mjs'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { build } from 'esbuild'
import { Hono } from 'hono'
import { D1Database } from '../server/d1.mjs'
import { PNG as png } from './group-image-space-image-fixtures.mjs'
import sharp from 'sharp'

// 保留真实权限、D1和加密代码；隔离 legacy 整站入口，测试不会启动旧站或后台任务。
const compiled = await build({
  stdin: { contents: `export * from './src/routes/image-providers.ts'; export * from './src/services/image-space-providers.ts'; export {dispatchImageJobs} from './src/services/image-space-scheduler.ts'; export {seal,unseal} from './src/ldc/core.ts'`, resolveDir: fileURLToPath(new URL('../',import.meta.url)) },
  bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent',
  plugins: [{ name: 'legacy-boundary', setup(b) {
    b.onLoad({ filter: /image-space-image\.ts$/ }, args => ({
      contents: readFileSync(args.path, 'utf8').replace("const SHARP_MODULE_NAME = 'sharp'", `const SHARP_MODULE_NAME = ${JSON.stringify(import.meta.resolve('sharp'))}`),
      loader: 'ts',
    }))
    // data: 测试模块没有包解析基准，使用当前测试文件解析到的真实解码器。
    b.onResolve({ filter: /^sharp$/ }, () => ({ path: import.meta.resolve('sharp'), external: true }))
    b.onLoad({ filter: /[\\/]legacy[\\/]live-app\.js$/ }, () => ({ contents: `export async function b33Internal(db,id){return !!await db.prepare('SELECT 1 FROM chat_group_policy WHERE group_id=?').bind(id).first()}`, loader: 'js' }))
  } }],
})
const api = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'))
const master = Buffer.alloc(32, 9).toString('base64')
const secret = 'fixture-provider-secret'
const endpoint = 'https://images.example.com/v1'
const successful = () => Response.json({ data: [{ b64_json: Buffer.from(png).toString('base64') }] })

function fixture(t, transport = {}) {
  const DB = new D1Database(':memory:')
  t.after(() => DB.close())
  initializeChatRealtimeTestDb(DB.sqlite)
  DB.sqlite.exec(`
    INSERT INTO users(id,username,created_at,updated_at) VALUES (601,'owner',1,1),(602,'admin',1,1),(603,'gadmin',1,1),(604,'member',1,1),(605,'other',1,1);
    UPDATE users SET is_admin=1 WHERE id=602;
    UPDATE users SET role='gadmin' WHERE id=603;
    INSERT INTO chat_groups(id,name,created_at) VALUES (101,'private',1),(102,'public',1),(103,'closed',1);
    INSERT INTO image_spaces(group_id,policy,enabled,updated_by,created_at,updated_at) VALUES (101,'members_only',1,601,1,1),(102,'public_media',1,601,1,1);
    INSERT INTO chat_members(group_id,user_id,joined_at) VALUES (101,604,10),(102,604,10),(101,605,10);
    CREATE TABLE IF NOT EXISTS abyss_roulette_matches(id TEXT,status TEXT,invited_user INTEGER,expires_at INTEGER,version INTEGER,group_id INTEGER,turn_deadline INTEGER,board TEXT,invite_state TEXT);
    CREATE TABLE IF NOT EXISTS abyss_roulette_live(id TEXT);
    CREATE TABLE IF NOT EXISTS abyss_roulette_entries(group_id INTEGER,user_id INTEGER);
    CREATE TABLE IF NOT EXISTS abyss_chat(group_id INTEGER);
    CREATE TABLE IF NOT EXISTS abyss_roulette_rooms(group_id INTEGER);
    CREATE TABLE IF NOT EXISTS abyss_roulette_probation(match_id TEXT,group_id INTEGER,user_id INTEGER,deadline INTEGER,penalty_seconds INTEGER,attempts INTEGER,active_match TEXT);
    CREATE TABLE IF NOT EXISTS abyss_roulette_probation_due(match_id TEXT,group_id INTEGER,user_id INTEGER,label TEXT,penalty_seconds INTEGER,due_at INTEGER);
    CREATE TABLE IF NOT EXISTS chat_exile_mutes(group_id INTEGER,user_id INTEGER,until_at INTEGER,PRIMARY KEY(group_id,user_id));
  `)
  const env = { IMAGE_SPACE_ENABLED: '1', DB, BUCKET: { async head(){return null},async get(){},async put(){},async delete(){} }, ADMIN_USER_IDS: '601', LDC_ENCRYPTION_KEY: master }
  const sent = []
  const options = { lookup: async () => [{ address: '93.184.216.34' }], fetch: async (url, options) => { sent.push({ url, options }); return successful() }, ...transport }
  const app = new Hono()
  app.use('*', async (c, next) => { c.set('user', DB.sqlite.prepare('SELECT * FROM users WHERE id=?').get(Number(c.req.header('x-test-user') ?? 604)) ?? null); return next() })
  app.route('/', api.createImageProviderRoutes(options))
  const request = (path = '', method = 'GET', body, user = 604, origin = 'https://site.example') => app.request('https://site.example/api/image-providers' + path,
    { method, headers: { origin, 'content-type': 'application/json', 'x-test-user': String(user) }, body: body === undefined ? undefined : JSON.stringify(body) }, env)
  const register = (overrides = {}, user = 604) => request('', 'POST', { endpoint, model: 'image-model', api_key: secret, sizes: ['1024x1024'], acknowledgements: { self_paid: true, account_risk: true, prompt_to_provider: true }, ...overrides }, user)
  const create = async (overrides = {}, user = 604) => { const res = await register(overrides, user); assert.equal(res.status, 201, await res.clone().text()); return (await res.json()).provider }
  const context = (user = 604) => ({ env, req: { url: 'https://site.example/api/image-providers', header(){}, method:'POST' }, get: () => DB.sqlite.prepare('SELECT * FROM users WHERE id=?').get(user) })
  const disabled = (id, groupId, value, user) => app.request(`https://site.example/api/chat/groups/${groupId}/image-providers/${id}/disabled`,
    { method: 'PUT', headers: { origin: 'https://site.example', 'content-type': 'application/json', 'x-test-user': String(user) }, body: JSON.stringify({ disabled: value }) }, env)
  return { DB, env, sent, request, register, create, context, disabled }
}
const testBody = { confirm_cost: true, prompt: '第一行\n第二行', size: '1024x1024' }
const noSecrets = text => {
  for (const forbidden of [secret, endpoint, 'credential_box', 'v1.']) assert.ok(!text.includes(forbidden), `接口泄露了 ${forbidden}`)
}

test('登记须完整告知，默认暂停、不共享，并发默认1；所有查询隐藏地址和凭据', async t => {
  const f = fixture(t)
  assert.equal((await f.register({ acknowledgements: {} })).status, 400)
  for (const max_concurrency of [0,5,1.5,'2']) assert.equal((await f.register({ max_concurrency })).status, 400)
  const p = await f.create()
  assert.equal(p.paused, true)
  assert.equal(p.max_concurrency, 1)
  assert.equal(p.credential_configured, true)
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) n FROM image_provider_groups').get().n, 0)
  for (const path of ['', `/${p.id}`]) { const res = await f.request(path); assert.equal(res.status, 200); noSecrets(await res.text()); assert.match(res.headers.get('cache-control'), /no-store/) }
  assert.deepEqual((await (await f.request('/groups')).json()).groups, [{ group_id: 101 }, { group_id: 102 }])
  const stored = f.DB.sqlite.prepare('SELECT * FROM image_providers WHERE id=?').get(p.id)
  assert.ok(!stored.credential_box.includes(secret))
  assert.equal(await api.unseal(master, JSON.stringify(['image-generation-credential',1,p.id,604,endpoint]), stored.credential_box), secret)
})

test('只有本人可修改/查看/授权/测试/删除；越源和未知客户端身份字段被拒绝', async t => {
  const f = fixture(t), p = await f.create()
  for (const [method,path,body] of [['GET',`/${p.id}`],['PATCH',`/${p.id}`,{ paused:false }],['PUT',`/${p.id}/groups/101`,{shared:true}],['POST',`/${p.id}/test`,testBody],['DELETE',`/${p.id}`]]) assert.equal((await f.request(path,method,body,605)).status,404)
  assert.equal((await f.request(`/${p.id}/groups/101`,'PUT',{shared:true},604,'https://elsewhere.example')).status,403)
  assert.equal((await f.register({ owner_id:605 })).status,400)
  assert.equal((await f.request(`/${p.id}/groups/101`,'PUT',{shared:true,member_joined_at:10,member_epoch:'forged'})).status,400)
  assert.equal(f.sent.length,0)
})

test('共享只取服务器成员批次；退群、同秒重入、封禁后解封不会恢复旧授权', async t => {
  const f = fixture(t), p = await f.create(), active = () => api.imageProviderGrantIsActive(f.context(),p.id,101)
  const share = () => f.request(`/${p.id}/groups/101`,'PUT',{shared:true})
  assert.equal((await f.request(`/${p.id}/groups/103`,'PUT',{shared:true})).status,403)
  assert.equal((await share()).status,200)
  const membership = f.DB.sqlite.prepare('SELECT joined_at,realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get()
  const grant = f.DB.sqlite.prepare('SELECT member_joined_at,member_epoch FROM image_provider_groups WHERE provider_id=?').get(p.id)
  assert.equal(grant.member_joined_at,membership.joined_at)
  assert.equal(grant.member_epoch,membership.realtime_epoch)
  assert.equal(await active(),true)
  f.DB.sqlite.exec('DELETE FROM chat_members WHERE group_id=101 AND user_id=604')
  assert.equal(await active(),false)
  assert.equal((await share()).status,403)
  f.DB.sqlite.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(101,604,10)')
  assert.equal(await active(),false)
  assert.equal((await share()).status,200)
  assert.equal(await active(),true)
  f.DB.sqlite.exec("INSERT INTO chat_bans(group_id,user_id,created_at,kind) VALUES(101,604,20,'kick')")
  assert.equal(await active(),false)
  assert.equal((await share()).status,403)
  f.DB.sqlite.exec('DELETE FROM chat_bans WHERE group_id=101 AND user_id=604')
  assert.equal(await active(),false)
  await share()
  f.DB.sqlite.exec('UPDATE users SET disabled=1 WHERE id=604')
  assert.equal(await active(),false)
})

test('群管理停用与本人共享相互独立，members_only 禁止纯gadmin', async t => {
  const f = fixture(t), p = await f.create()
  await f.request(`/${p.id}/groups/101`,'PUT',{shared:true})
  await f.request(`/${p.id}/groups/102`,'PUT',{shared:true})
  assert.equal((await f.disabled(p.id,101,true,603)).status,403)
  assert.equal((await f.disabled(p.id,101,true,602)).status,200)
  assert.equal((await f.disabled(p.id,102,true,603)).status,200)
  await f.request(`/${p.id}/groups/101`,'PUT',{shared:false})
  await f.request(`/${p.id}/groups/101`,'PUT',{shared:true})
  assert.equal(await api.imageProviderGrantIsActive(f.context(),p.id,101),false)
  assert.equal((await f.disabled(p.id,101,false,604)).status,403)
  assert.equal((await f.disabled(p.id,101,false,602)).status,200)
  assert.equal(await api.imageProviderGrantIsActive(f.context(),p.id,101),true)
  await f.request(`/${p.id}/groups/101`,'PUT',{shared:false})
  await f.disabled(p.id,101,true,602)
  await f.disabled(p.id,101,false,602)
  assert.equal(await api.imageProviderGrantIsActive(f.context(),p.id,101),false)
})

test('主密钥未配置或格式/长度错误时禁止保存、测试、启用；暂停和删除仍可用', async t => {
  const f = fixture(t), p = await f.create()
  for (const bad of [undefined,'invalid',Buffer.alloc(16).toString('base64')]) {
    f.env.LDC_ENCRYPTION_KEY = bad
    assert.equal((await f.register()).status,503)
    assert.equal((await f.request(`/${p.id}/test`,'POST',testBody)).status,503)
    assert.equal((await f.request(`/${p.id}`,'PATCH',{paused:false})).status,503)
    assert.equal((await f.request(`/${p.id}`,'PATCH',{model:'changed'})).status,503)
    assert.equal((await f.request(`/${p.id}`,'PATCH',{paused:true})).status,200)
  }
  assert.equal((await f.request(`/${p.id}`,'DELETE')).status,200)
  const deleted = f.DB.sqlite.prepare('SELECT credential_box,deleted_at FROM image_providers WHERE id=?').get(p.id)
  assert.equal(deleted.credential_box,null)
  assert.ok(deleted.deleted_at)
  assert.equal(f.sent.length,0)
})

test('AAD阻断跨资源、跨所有者及地址错配；解密失败只隔离对应资源并保留密文', async t => {
  const f = fixture(t), source = await f.create()
  const box = f.DB.sqlite.prepare('SELECT credential_box FROM image_providers WHERE id=?').get(source.id).credential_box
  for (const change of ['box','owner','endpoint']) {
    const p = await f.create()
    f.DB.sqlite.prepare('UPDATE image_providers SET paused=0 WHERE id=?').run(p.id)
    if(change==='box') f.DB.sqlite.prepare('UPDATE image_providers SET credential_box=? WHERE id=?').run(box,p.id)
    if(change==='owner') f.DB.sqlite.prepare('UPDATE image_providers SET owner_id=605 WHERE id=?').run(p.id)
    if(change==='endpoint') f.DB.sqlite.prepare('UPDATE image_providers SET endpoint=? WHERE id=?').run('https://changed.example/v1',p.id)
    const owner=change==='owner'?605:604
    const before = f.DB.sqlite.prepare('SELECT credential_box FROM image_providers WHERE id=?').get(p.id).credential_box
    assert.equal((await f.request(`/${p.id}/test`,'POST',testBody,owner)).status,409)
    const after = f.DB.sqlite.prepare('SELECT paused,credential_box FROM image_providers WHERE id=?').get(p.id)
    assert.equal(after.paused,1)
    assert.equal(after.credential_box,before)
  }
  assert.equal(f.sent.length,0)
  assert.equal((await f.request(`/${source.id}/test`,'POST',testBody)).status,409)
  assert.equal(f.sent.length,0)
})

test('测试入口创建 purpose=test 队列任务，不同步回传媒体或上墙', async t => {
  const f = fixture(t), p = await f.create()
  assert.equal((await f.request(`/${p.id}`,'PATCH',{endpoint:'https://other.example/v1'})).status,400)
  assert.equal((await f.request(`/${p.id}`,'PATCH',{endpoint:'https://other.example/v1',api_key:''})).status,400)
  assert.equal((await f.request(`/${p.id}/test`,'POST',{...testBody,confirm_cost:false})).status,400)
  assert.equal(f.sent.length,0)
  assert.equal((await f.request(`/${p.id}`,'PATCH',{endpoint:'https://IMAGES.EXAMPLE.COM/v1/'})).status,200)
  await f.request(`/${p.id}/groups/101`,'PUT',{shared:true})
  await f.request(`/${p.id}`,'PATCH',{paused:false})
  const res = await f.request(`/${p.id}/test`,'POST',testBody)
  assert.equal(res.status,202,await res.clone().text())
  const body = await res.json()
  assert.equal(body.job.purpose,'test')
  assert.equal(body.job.status,'queued')
  assert.equal(f.DB.sqlite.prepare("SELECT COUNT(*) n FROM image_jobs WHERE purpose='test'").get().n,1)
  assert.equal(f.DB.sqlite.prepare("SELECT COUNT(*) n FROM image_jobs WHERE work_id IS NOT NULL").get().n,0)
  assert.equal(f.sent.length,0)
  assert.equal((await f.request(`/${p.id}`,'PATCH',{endpoint:'https://other.example/v1',api_key:'new-fixture-key'})).status,200)
})

test('删除清空密文且撤销所有群授权，其他提供者不受影响', async t => {
  const f = fixture(t), p = await f.create(), other = await f.create()
  await f.request(`/${p.id}/groups/101`,'PUT',{shared:true})
  await f.request(`/${p.id}/groups/102`,'PUT',{shared:true})
  assert.equal((await f.request(`/${p.id}`,'DELETE')).status,200)
  assert.equal((await f.request(`/${p.id}/test`,'POST',testBody)).status,404)
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) n FROM image_provider_groups WHERE provider_id=? AND revoked_at IS NULL').get(p.id).n,0)
  assert.ok(f.DB.sqlite.prepare('SELECT credential_box FROM image_providers WHERE id=?').get(other.id).credential_box)
  assert.equal(f.sent.length,0)
})

test('正式生成必须提供 beforeSend 和受控传输；缺任一条件均不出站', async t => {
  const f = fixture(t), p = await f.create()
  const version = (await (await f.request(`/${p.id}`,'PATCH',{paused:false})).json()).provider.version
  const task = { jobId:'production-no-channel', prompt:'test', size:'1024x1024' }
  const noBeforeSend = await api.generateWithImageProvider(f.context(),p.id,version,task,{ controlledFetch: async () => { assert.fail('缺少 beforeSend 不得触发传输') } })
  assert.deepEqual(noBeforeSend,{status:'not_sent',reason:'before_send_declined'})
  const noControlledChannel = await api.generateWithImageProvider(f.context(),p.id,version,task,{ beforeSend: async()=>true })
  assert.deepEqual(noControlledChannel,{status:'not_sent',reason:'transport_unavailable'})
  assert.equal(f.sent.length,0)
})

test('测试生成在最终 beforeSend 校验时版本变化不出站', async t => {
  const f = fixture(t), p = await f.create()
  let calls = 0
  const result = await api.testDirectImageProvider(f.context(),p.id,testBody,{
    lookup: async () => [{address:'93.184.216.34'}],
    fetch: async () => { calls++; return successful() },
    beforeSend: async () => {
      f.DB.sqlite.prepare('UPDATE image_providers SET version=version+1 WHERE id=?').run(p.id)
      return true
    },
  })
  assert.deepEqual(result,{status:'not_sent',reason:'before_send_declined'})
  assert.equal(calls,0)
  assert.equal(f.sent.length,0)
})

test('未就绪、发送前版本变化均不出站；上游原文和数据库异常不进入响应或日志', async t => {
  const f = fixture(t), p = await f.create()
  const confirm = await f.request(`/${p.id}`,'PATCH',{paused:false})
  const version = (await confirm.json()).provider.version
  let calls=0
  const result = await api.generateWithImageProvider(f.context(),p.id,version,{jobId:'test-slot',prompt:'test',size:'1024x1024'}, {
    lookup: async () => { f.DB.sqlite.prepare('UPDATE image_providers SET version=version+1 WHERE id=?').run(p.id); return [{address:'93.184.216.34'}] },
    fetch: async () => { calls++; return successful() }, beforeSend: async()=>true,
  })
  assert.equal(result.status,'not_sent')
  assert.equal(calls,0)
  const logs=[], original=console.error
  console.error=(...args)=>logs.push(args)
  try {
    f.DB.sqlite.exec('DROP INDEX image_spaces_policy')
    const res=await f.request(`/${p.id}/test`,'POST',testBody)
    assert.equal(res.status,503)
    noSecrets(await res.text())
    f.DB.prepare=()=>{throw Error(secret+endpoint)}
    const failure=await f.request()
    assert.equal(failure.status,503)
    noSecrets(await failure.text())
    assert.deepEqual(logs,[])
  } finally { console.error=original }
  assert.equal(f.sent.length,0)
})
