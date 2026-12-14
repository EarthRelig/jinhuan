// npm run build:server && node scripts/test-gallery-unread.mjs
import assert from 'node:assert/strict'
import {createHash, randomUUID} from 'node:crypto'
import {D1Database} from '../server/d1.mjs'
import {initializeChatRealtimeTestDb} from './chat-realtime-test-db.mjs'
import worker from '../server/dist/app.mjs'

const db = new D1Database(':memory:')
const env = {DB:db, MAIN_ACTIVATION:'off', RATE_LIMIT:'off'}
const pending = []
const context = {waitUntil(p){pending.push(p)}, passThroughOnException(){}}
const now = Math.floor(Date.now()/1000)
const run = (sql,...params) => db.sqlite.prepare(sql).run(...params)
const viewers = [201,202]
const sessions = new Map()
async function list(path, uid = 201, method = 'GET') {
  const origin = 'https://fixture.example'
  const result = await worker.fetch(new Request(origin+'/api/'+path, {
    method, headers: {cookie:'sid='+sessions.get(uid), origin, 'content-type':'application/json'},
    body:method === 'POST' ? '{}' : undefined
  }), env, context)
  assert.equal(result.status, 200, path)
  return result.json()
}
const ids = result => result.items.map(item => item.id)
try {
  initializeChatRealtimeTestDb(db.sqlite)
  for (const uid of viewers) {
    const sid = randomUUID()
    sessions.set(uid,sid)
    run("INSERT INTO users(id,username,kind,created_at,updated_at,main_activated_at) VALUES(?,?,'user',?,?,?)",uid,'gallery'+uid,now-35*86400,now,now)
    run('INSERT INTO sessions(id,user_id,expires_at,created_at,seen_at) VALUES(?,?,?,?,?)',createHash('sha256').update(sid).digest('hex'),uid,now+600,now,now)
  }
  for (const [id,age,title] of [[1,60,'cat'],[2,120,'dog'],[3,180,'cat'],[4,240,'dog'],[5,15*86400,'cat']]) {
    run('INSERT INTO memes(id,title,author_id,author_name,created_at) VALUES(?,?,202,?,?)',id,title,'gallery202',now-age)
  }
  run('INSERT INTO meme_feed_reads(user_id,meme_id,at) VALUES(201,3,?)',now-30)
  run('INSERT INTO meme_feed_hides(user_id,meme_id,at) VALUES(201,4,?)',now-30)
  const all = await list('memes')
  assert.deepEqual(ids(all),[1,2,3,4,5])
  assert.deepEqual(all.items.map(m=>m.feed_read),[false,false,true,false,false])
  const unread = await list('memes?unread=1')
  assert.deepEqual(ids(unread),[1,2])
  assert.deepEqual(ids(await list('browse/memes?unread=1&q=cat',201,'POST')),[1])
  assert.deepEqual(ids(await list('memes?unread=1',202)),[1,2,3,4])
  assert.equal((await list('days?unread=1')).days.reduce((n,d)=>n+d.n,0),2)
  run('INSERT INTO meme_feed_reads(user_id,meme_id,at) VALUES(201,1,?)',unread.anchor)
  assert.deepEqual(ids(await list('memes?unread=1&limit=1&offset=1&before='+unread.anchor)),[2])
  run('UPDATE meme_feed_reads SET at=? WHERE user_id=201 AND meme_id=1',now)
  assert.deepEqual(ids(await list('memes?unread=1')),[2])
  assert.equal(unread.total,2,'Unread total must match the filter')
  assert.deepEqual(ids(await list('memes?unread=0')),ids(all))
  console.log('Passed gallery read status, 14-day filter, hidden posts, account isolation, search, totals, days and anchored pagination.')
} finally {
  await Promise.allSettled(pending)
  db.sqlite.close()
}
