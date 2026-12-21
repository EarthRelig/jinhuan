import assert from 'node:assert/strict'
import { initializeChatRealtimeTestDb } from './chat-realtime-test-db.mjs'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { D1Database } from '../server/d1.mjs'
import { canDeleteOwnImageWork, canManageImageSpace, canReadImageWorkDetails, canReadImageWorkMedia, imageSpaceCapabilities, validateImageSpaceGroup } from '../src/services/image-space.ts'

function fixture(t) {
  const DB = new D1Database(':memory:')
  t.after(() => DB.close())
  initializeChatRealtimeTestDb(DB.sqlite)
  DB.sqlite.exec(`
    INSERT INTO users(id,username,created_at,updated_at) VALUES (601,'owner',1,1),(602,'admin',1,1),(603,'gadmin',1,1),(604,'member',1,1);
    UPDATE users SET is_admin=1 WHERE id=602;
    UPDATE users SET role='gadmin' WHERE id=603;
    INSERT INTO chat_groups(id,name,created_at) VALUES (101,'成员私图群',1),(102,'公开媒体群',1),(103,'内部群',1);
    INSERT INTO chat_group_policy(group_id,kind,updated_at) VALUES (103,'internal',1);
    INSERT INTO chat_members(group_id,user_id,joined_at) VALUES (101,604,10),(102,604,10);
  `)
  const BUCKET = { async head(){return null}, async get(){}, async put(){}, async delete(){} }
  const user = id => DB.sqlite.prepare('SELECT * FROM users WHERE id=?').get(id)
  const context = (id, ownerIds = '601') => ({ env: { IMAGE_SPACE_ENABLED: '1', DB, BUCKET, ADMIN_USER_IDS: ownerIds }, get: key => key === 'user' ? user(id) : undefined })
  return { DB, BUCKET, user, context }
}

test('按有效群 ID 独立开通，特殊群只允许成员查看，同一策略可用于多个群', async t => {
  const { DB } = fixture(t), db = DB.sqlite
  assert.equal(await validateImageSpaceGroup(DB, 101), true)
  assert.equal(await validateImageSpaceGroup(DB, 999), false)
  assert.equal(await validateImageSpaceGroup(DB, 103), true)
  assert.equal(await validateImageSpaceGroup(DB, 103, 'public_media'), false)
  db.exec(`INSERT INTO image_spaces(group_id,policy,updated_by,created_at,updated_at) VALUES
    (101,'members_only',601,1,1),(102,'public_media',601,1,1)`)
  const rows = db.prepare('SELECT group_id,policy,enabled FROM image_spaces ORDER BY group_id').all()
  assert.deepEqual(rows.map(row => row.enabled), [0, 0])
  db.exec("INSERT INTO image_spaces(group_id,policy,updated_by,created_at,updated_at) VALUES (103,'members_only',601,1,1)")
  assert.equal(db.prepare("SELECT COUNT(*) n FROM image_spaces WHERE policy='members_only'").get().n,2)
})

test('成员能力遵循启用状态；作品详情不能因管理身份或策略重配扩权', async t => {
  const { DB, context, user } = fixture(t), db = DB.sqlite
  db.exec(`INSERT INTO image_spaces(group_id,policy,enabled,updated_by,created_at,updated_at)
    VALUES (101,'members_only',1,601,1,1),(102,'public_media',1,601,1,1)`)
  const c = context(604)
  assert.deepEqual(await imageSpaceCapabilities(c, user(604), 101), {
    enabled: true, policy: 'members_only', can_create: true, can_reference: false, sizes: [], reference_sizes: [], can_read_details: true,
    anonymous: false, daily_reset: false, has_channel: false,
    can_read_prompt: true, can_read_media: true, media_public: false, can_manage: false,
  })
  const work = { groupId: 101, snapshot: 'members_only', publishedAt: 11 }
  const history = { joinedAt: 10 }
  assert.equal(await canReadImageWorkDetails(c, work, history), true)
  assert.equal(await canReadImageWorkMedia(c, work, history), true)
  assert.equal(await canReadImageWorkMedia(context(601), work), false)
  const mismatched = { ...work, snapshot: 'public_media' }
  assert.equal(await canReadImageWorkDetails(c, mismatched, history), false)
  assert.equal(await canReadImageWorkMedia(context(0), mismatched), false)
  db.prepare('UPDATE image_spaces SET enabled=0 WHERE group_id=101').run()
  assert.equal(await canReadImageWorkDetails(c, work, history), false)
  assert.equal(await canReadImageWorkMedia(c, work, history), false)
})

test('两种策略的详情都隐藏入群前及同秒作品；只有公开媒体不受入群历史限制', async t => {
  const { DB, context } = fixture(t)
  DB.sqlite.exec(`INSERT INTO image_spaces(group_id,policy,enabled,updated_by,created_at,updated_at)
    VALUES (101,'members_only',1,601,1,1),(102,'public_media',1,601,1,1)`)
  const c = context(604)
  const history = { joinedAt: 10 }
  const fullHistory = { ...history, fullHistoryRead: true }
  for (const publishedAt of [9, 10]) {
    const privateWork = { groupId: 101, snapshot: 'members_only', publishedAt }
    const publicWork = { groupId: 102, snapshot: 'public_media', publishedAt }
    assert.equal(await canReadImageWorkDetails(c, privateWork, history), false)
    assert.equal(await canReadImageWorkDetails(c, publicWork, history), false)
    assert.equal(await canReadImageWorkMedia(c, privateWork, history), false)
    assert.equal(await canReadImageWorkMedia(context(0), publicWork), true)
    assert.equal(await canReadImageWorkDetails(c, privateWork, fullHistory), true)
    assert.equal(await canReadImageWorkDetails(c, publicWork, fullHistory), true)
    assert.equal(await canReadImageWorkMedia(c, privateWork, fullHistory), true)
  }
})

test('天上人间只站长和 admin 管理；纯 gadmin 无权，作者自删不依赖群身份', async t => {
  const { context, user } = fixture(t)
  const c = context(601)
  assert.equal(await canManageImageSpace(c, user(601), 101, 'members_only'), true)
  assert.equal(await canManageImageSpace(context(602), user(602), 101, 'members_only'), true)
  assert.equal(await canManageImageSpace(context(603), user(603), 101, 'members_only'), false)
  assert.equal(await canManageImageSpace(context(603), user(603), 102, 'public_media'), true)
  assert.equal(canDeleteOwnImageWork(user(604), 604), true)
  assert.equal(canDeleteOwnImageWork(user(603), 604), false)
})
