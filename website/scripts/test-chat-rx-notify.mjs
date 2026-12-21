// 群聊回应提醒的端到端检查：别人给我的群消息点表情、挂短语后，铃铛（一条消息一行）、群列表的回应数、
// 单条已读 / 进群看过 / 全部已读、撤掉不变回未读、提醒开关、完全静音、撤回，以及设备推送（等 10 秒合成一条、
// 不写谁回应了什么、角标算上回应）。先执行 npm run build:server。使用独立的本地 SQLite，推送请求在本进程里拦下。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createECDH, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import webPush from 'web-push'
import { initializeChatRealtimeTestDb } from './chat-realtime-test-db.mjs'

const ece = createRequire(import.meta.url)('http_ece')
const website = fileURLToPath(new URL('../', import.meta.url))
const root = mkdtempSync(join(tmpdir(), 'chat-rx-'))
const key = 'chat-rx-local-fixture'
const GID = 8
const RELAY = 'push.example.org'
const captured = join(root, 'pushes.jsonl')
const vapid = webPush.generateVAPIDKeys()
mkdirSync(join(root, 'data/db'), { recursive: true })
mkdirSync(join(root, 'config'))
writeFileSync(join(root, 'config/.env'), `DEV_LOGIN_KEY=${key}\nRATE_LIMIT=off\nMAIN_ACTIVATION=off\nPUSH_VAPID_PUBLIC_KEY=${vapid.publicKey}\nPUSH_VAPID_PRIVATE_KEY=${vapid.privateKey}\nPUSH_EXTRA_ENDPOINT_HOSTS=${RELAY}\n`, { mode: 0o600 })
const db = new DatabaseSync(join(root, 'data/db/meme-hall.sqlite'))
const freePort = async () => {
  const listener = createServer().listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise(resolve => listener.close(resolve))
  return port
}
const port = await freePort()
const origin = `http://127.0.0.1:${port}`
let child, logs = ''

async function login(username) {
  const result = await fetch(origin + '/auth/dev', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ key, username, admin: '0', tl: '2' }) })
  assert.equal(result.status, 302)
  const id = db.prepare('SELECT id FROM users WHERE username=?').get(username).id
  db.prepare('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(?,?,unixepoch()-60)').run(GID, id)
  return { id, username, cookie: result.headers.getSetCookie().find(cookie => cookie.startsWith('sid=')).split(';')[0] }
}
async function api(path, expected, { who, method = 'GET', body } = {}) {
  const headers = { origin }
  if (who) headers.cookie = who.cookie
  if (body) { headers['content-type'] = 'application/json'; body = JSON.stringify(body) }
  const result = await fetch(origin + '/api' + path, { method, headers, body })
  const data = await result.json()
  assert.equal(result.status, expected, `${method} ${path}: ${data.error || 'unexpected status ' + result.status}`)
  return data
}
const row = async who => (await api('/chat/groups', 200, { who })).groups.find(g => g.id === GID)
const send = (who, body) => api(`/chat/groups/${GID}/messages`, 200, { who, method: 'POST', body: { body } }).then(d => d.message)
const react = (who, mid, emoji) => api(`/chat/messages/${mid}/reactions`, 200, { who, method: 'POST', body: { emoji } })
const boost = (who, mid, text) => api(`/chat/messages/${mid}/boosts`, 200, { who, method: 'POST', body: { text } })
const rxItems = async who => (await api('/notifs', 200, { who })).items.filter(n => n.kind === 'chat_rx')
const unreadRx = async who => (await rxItems(who)).filter(n => n.unread).map(n => n.meme_id)
// 推送：本进程拦下的请求按设备密钥解开
const receiver = createECDH('prime256v1')
receiver.generateKeys()
const authSecret = randomBytes(16)
const pushes = () => existsSync(captured) ? readFileSync(captured, 'utf8').trim().split('\n').filter(Boolean).map(line => {
  const { body } = JSON.parse(line)
  return JSON.parse(ece.decrypt(Buffer.from(body, 'base64'), { version: 'aes128gcm', privateKey: receiver, authSecret }).toString('utf8'))
}) : []
async function waitPushes(n, ms = 16000) {
  for (let t = 0; t < ms; t += 250) { if (pushes().length >= n) return pushes(); await delay(250) }
  return pushes()
}

try {
  initializeChatRealtimeTestDb(db)
  db.exec(`INSERT INTO chat_groups(id,name,created_at) VALUES (${GID},'回应测试',unixepoch()-60)`)
  child = spawn(process.execPath, ['--import', new URL('./push-capture-preload.mjs', import.meta.url).href, 'server/main.mjs'], { cwd: website, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), MEME_ROOT: root, ENV_FILE: join(root, 'config/.env'), CLIENT_DIR: join(website, 'public'), DISABLE_CRON: '1',
      PUSH_CAPTURE_HOST: RELAY, PUSH_CAPTURE_FILE: captured } })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-12000) })
  let ready = false
  for (let i = 0; i < 150 && child.exitCode === null; i++) {
    if (await fetch(origin + '/api/me').then(result => result.ok).catch(() => false)) { ready = true; break }
    await delay(50)
  }
  assert.ok(ready, 'local server did not start')

  const alice = await login('rx-alice')
  const bob = await login('rx-bob')
  const carol = await login('rx-carol')
  // 匿名群：旧回应被重新选为代表人时，使用他实际回应那一刻的身份。
  db.exec("INSERT OR IGNORE INTO chat_groups(id,name,created_at) VALUES (1,'匿名测试',1)")
  for (const member of [alice,bob,carol]) {
    db.prepare("INSERT OR IGNORE INTO chat_members(group_id,user_id,joined_at) VALUES(1,?,unixepoch()-604800)").run(member.id)
    db.prepare('UPDATE chat_members SET joined_at=unixepoch()-604800 WHERE group_id=1 AND user_id=?').run(member.id)
  }
  db.prepare('INSERT INTO anon_member_log(group_id,user_id,anon,at) VALUES(1,?,1,unixepoch()-300),(1,?,0,unixepoch()-100)').run(bob.id,bob.id)
  const anonMid = Number(db.prepare("INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at) VALUES(1,?,'测试匿名回应',unixepoch()-500,unixepoch()-500)").run(alice.id).lastInsertRowid)
  db.prepare("INSERT INTO chat_reactions(message_id,user_id,emoji,created_at) VALUES(?,?,'😂',unixepoch()-200)").run(anonMid,bob.id)
  await react(carol,anonMid,'👍')
  await react(carol,anonMid,'👍')
  const anonNotice = (await rxItems(alice)).find(n=>n.meme_id===anonMid)
  assert.ok(anonNotice && anonNotice.user_id!==bob.id && anonNotice.username!==bob.username, '撤掉最新回应后，之前的匿名回应仍应匿名')
  db.prepare('UPDATE chat_messages SET created_at=unixepoch()-86500 WHERE id=?').run(anonMid)
  assert(!(await rxItems(alice)).some(n=>n.meme_id===anonMid),'超过匿名群历史范围的消息不应出现在铃铛')
  db.prepare('DELETE FROM chat_messages WHERE id=?').run(anonMid)
  const mine = await send(alice, '今天吃什么')

  // 1. 两个人点表情、一个人挂短语：铃铛里只有一行，带人数、表情、短语和那条消息的开头；群列表回应数 1
  await react(bob, mine.id, '😂')
  await react(carol, mine.id, '😂')
  await react(carol, mine.id, '👍')
  await boost(bob, mine.id, '甚好')
  let items = await rxItems(alice)
  assert.equal(items.length, 1)
  assert.equal(items[0].meme_id, mine.id)
  assert.equal(items[0].gid, GID)
  assert.equal(items[0].unread, true)
  assert.equal(db.prepare('SELECT actor_id FROM chat_rx WHERE message_id=?').get(mine.id).actor_id, bob.id, '最近一个回应的人')
  assert.deepEqual(items[0].rx, { emojis: ['😂', '👍'], boosts: ['甚好'], people: 2 })
  assert.equal(items[0].val, '今天吃什么')
  assert.equal((await row(alice)).rx_me, 1)
  // 回应别人的人自己不收到；自己给自己点的不算
  assert.deepEqual(await rxItems(bob), [])
  const own = await send(alice, '自己点自己')
  await react(alice, own.id, '😂')
  assert.deepEqual(await unreadRx(alice), [mine.id])

  // 2. 在铃铛里点开记为看过；有人新加又变回未读；撤掉不会让看过的变回未读
  await api('/notifs/read', 200, { who: alice, method: 'POST', body: { item: { kind: 'chat_rx', meme_id: mine.id, user_id: items[0].user_id, at: items[0].at, gid: GID } } })
  assert.deepEqual(await unreadRx(alice), [])
  assert.equal((await row(alice)).rx_me, 0)
  await delay(1100)
  await react(bob, mine.id, '👍')
  assert.deepEqual(await unreadRx(alice), [mine.id])
  assert.equal((await row(alice)).rx_me, 1)
  items = await rxItems(alice)
  await api('/notifs/read', 200, { who: alice, method: 'POST', body: { item: { kind: 'chat_rx', meme_id: mine.id, user_id: items[0].user_id, at: items[0].at, gid: GID } } })
  await react(bob, mine.id, '👍') // 再点一次是撤掉
  assert.deepEqual(await unreadRx(alice), [])
  assert.equal((await rxItems(alice))[0].rx.people, 2)

  // 3. 进群看过（页面在看这个群）：这个群里的回应一起清掉
  const second = await send(alice, '第二条')
  await delay(1100)
  await boost(carol, second.id, '666')
  await react(bob, mine.id, '😂') // 撤掉 bob 的 😂
  await react(bob, mine.id, '😂') // 再加回来，算新加
  assert.deepEqual((await unreadRx(alice)).sort(), [mine.id, second.id].sort())
  assert.equal((await row(alice)).rx_me, 2)
  assert.equal((await api(`/chat/groups/${GID}/seen`, 200, { who: alice, method: 'POST', body: { ids: [], rx: true } })).rx, 2)
  assert.equal((await row(alice)).rx_me, 0)
  assert.deepEqual(await unreadRx(alice), [])

  // 4. 全都撤掉后这一行消失
  await boost(carol, second.id, '')
  assert.equal((await rxItems(alice)).some(n => n.meme_id === second.id), false)

  // 5. 提醒开关关掉后铃铛和群列表都不算；完全静音的群铃铛不出现、群列表照样给数（显示成灰色）；撤回的消息不算
  await api('/notifs/prefs', 200, { who: alice, method: 'PUT', body: { chat_rx: false } })
  await delay(1100)
  await react(carol, second.id, '😂')
  assert.deepEqual(await rxItems(alice), [])
  assert.equal((await row(alice)).rx_me, 0)
  assert.equal((await api('/notifs', 200, { who: alice })).prefs.chat_rx, false)
  await api('/notifs/prefs', 200, { who: alice, method: 'PUT', body: { chat_rx: true } })
  assert.deepEqual(await unreadRx(alice), [second.id])
  await api(`/chat/groups/${GID}/notify`, 200, { who: alice, method: 'PUT', body: { level: 2 } })
  assert.deepEqual(await rxItems(alice), [])
  assert.equal((await row(alice)).rx_me, 1)
  await api(`/chat/groups/${GID}/notify`, 200, { who: alice, method: 'PUT', body: { level: 0 } })
  await api(`/chat/messages/${second.id}`, 200, { who: alice, method: 'DELETE' })
  assert.deepEqual(await unreadRx(alice), [])
  assert.equal((await row(alice)).rx_me, 0)

  // 6. 铃铛全部已读
  const third = await send(alice, '第三条')
  await delay(1100)
  await react(bob, third.id, '👍')
  assert.deepEqual(await unreadRx(alice), [third.id])
  await api('/notifs/read', 200, { who: alice, method: 'POST', body: {} })
  assert.deepEqual(await unreadRx(alice), [])
  assert.equal((await row(alice)).rx_me, 0)

  // 7. 设备推送：等 10 秒，连着点的合成一条；不写谁、回应了什么；点开跳到最近被回应的那条；角标算上回应
  const keys = { p256dh: receiver.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') }
  await api('/push/subscription', 200, { who: alice, method: 'POST', body: { endpoint: `https://${RELAY}/upRxFixture01`, keys, scope: 1 } })
  const fourth = await send(alice, '第四条')
  await react(bob, fourth.id, '😂')
  await react(carol, fourth.id, '👍')
  await boost(carol, fourth.id, '魔了')
  await delay(3000)
  assert.equal(pushes().length, 0, '10 秒内先不推')
  let got = await waitPushes(1)
  assert.equal(got.length, 1, '连着点的合成一条')
  assert.equal(got[0].kind, 'relevant')
  assert.equal(got[0].tag, 'jh-rx')
  assert.equal(got[0].url, `/chat/${GID}?m=${fourth.id}`)
  assert.equal(got[0].body, '你的群消息收到 3 个新回应')
  assert.equal(got[0].badge, 1)
  for (const text of [bob.username, carol.username, '😂', '魔了']) assert.equal(got[0].body.includes(text), false)
  // 推过的不再推；撤掉不推；看过的不推
  await react(bob, fourth.id, '😂')
  await delay(11500)
  assert.equal(pushes().length, 1)
  await react(bob, fourth.id, '😂')
  await api(`/chat/groups/${GID}/seen`, 200, { who: alice, method: 'POST', body: { ids: [], rx: true } })
  await delay(11500)
  assert.equal(pushes().length, 1, '推送前已经看过的不推')
  // 单独一个回应
  await delay(1100)
  await boost(bob, mine.id, '善')
  got = await waitPushes(2)
  assert.equal(got.length, 2)
  assert.equal(got[1].body, '有人回应了你的群消息')
  assert.equal(got[1].url, `/chat/${GID}?m=${mine.id}`)
  // 完全静音的群不推
  await api('/notifs/read', 200, { who: alice, method: 'POST', body: {} })
  await api(`/chat/groups/${GID}/notify`, 200, { who: alice, method: 'PUT', body: { level: 2 } })
  await delay(1100)
  await react(carol, mine.id, '🎉')
  await delay(11500)
  assert.equal(pushes().length, 2, '完全静音的群不推')

  console.log('群聊回应提醒：铃铛一条消息一行、群列表回应数、单条已读 / 进群看过 / 全部已读、撤掉不变回未读、提醒开关、完全静音、撤回、设备推送合并与内容均通过')
} catch (error) {
  console.error(logs)
  throw error
} finally {
  child?.kill()
  if (child && child.exitCode === null) await once(child, 'exit').catch(() => {})
  db.close()
  rmSync(root, { recursive: true, force: true })
}
