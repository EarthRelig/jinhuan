import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { D1Database } from '../server/d1.mjs'
import { R2Bucket } from '../server/r2.mjs'
import { checkImageSpaceReadiness } from '../src/services/image-space-readiness.ts'
import { applyChatRealtimeTestMigrations, initializeChatRealtimeTestDb } from './chat-realtime-test-db.mjs'

const migrationName = '0277_group_image_space.sql'
const groupMigrationName = '0278_image_spaces_per_group.sql'
const migration = readFileSync(new URL(`../migrations/${migrationName}`, import.meta.url), 'utf8')
const number = Number(migrationName.slice(0, 4))

// 与 main 上其他测试相同：从 schema.sql 起库，再按序补齐迁移。
// fresh 补到最新；legacy 停在生图空间之前，模拟尚未升级的线上库。
function database(t, fresh = false) {
  const DB = new D1Database(':memory:')
  t.after(() => DB.close())
  initializeChatRealtimeTestDb(DB.sqlite, fresh ? Infinity : number - 1)
  return DB
}
const upgrade = db => {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(migration)
    db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(migrationName)
    db.exec(readFileSync(new URL(`../migrations/${groupMigrationName}`, import.meta.url), 'utf8'))
    db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(groupMigrationName)
    db.exec('COMMIT')
  } catch (error) { db.exec('ROLLBACK'); throw error }
}

const seedLegacy = db => db.exec(`
  INSERT INTO users(id,username,created_at,updated_at) VALUES (601,'tester',1,1),(602,'reader',1,1);
  INSERT INTO chat_groups(id,name,created_at) VALUES (101,'旧群一',1),(102,'旧群二',1);
  INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at) VALUES (101,601,'旧消息',2,2);
`)

function fakeBucket() {
  return {
    async head() { return null },
    get() { assert.fail('就绪检查不读取对象正文') },
    put() { assert.fail('就绪检查不写对象') },
    delete() { assert.fail('就绪检查不删除对象') },
  }
}

test('V1：旧库、残缺结构、查询或存储异常均关闭，恢复后重新检查', async t => {
  const DB = database(t)
  const db = DB.sqlite
  seedLegacy(db)
  const BUCKET = fakeBucket()
  const check = () => checkImageSpaceReadiness({ DB, BUCKET })
  const incomplete = { ready: false, reason: 'schema_incomplete' }
  assert.deepEqual(await check(), incomplete)
  assert.equal(db.prepare('SELECT body FROM chat_messages WHERE group_id=101').get().body, '旧消息')
  upgrade(db)
  assert.deepEqual(await check(), { ready: true })

  db.exec('DROP TABLE image_member_personas')
  assert.deepEqual(await check(), incomplete)
  db.exec(migration.slice(migration.indexOf('CREATE TABLE image_member_personas')))
  assert.deepEqual(await check(), { ready: true })
  db.exec('ALTER TABLE image_jobs DROP COLUMN request_hash')
  assert.deepEqual(await check(), incomplete)
  db.exec("ALTER TABLE image_jobs ADD COLUMN request_hash TEXT NOT NULL DEFAULT ''")
  assert.deepEqual(await check(), { ready: true })

  db.exec('DROP INDEX image_jobs_requester_running')
  assert.deepEqual(await check(), incomplete)
  db.exec("CREATE UNIQUE INDEX image_jobs_requester_running ON image_jobs(requester_id) WHERE status='queued'")
  assert.deepEqual(await check(), incomplete)
  db.exec("DROP INDEX image_jobs_requester_running; CREATE UNIQUE INDEX image_jobs_requester_running ON image_jobs(requester_id,running_slot) WHERE status='running'")
  const brokenDB = { prepare() { throw Error('mock query error') } }
  assert.deepEqual(await checkImageSpaceReadiness({ DB: brokenDB, BUCKET }), { ready: false, reason: 'database_unavailable' })
  assert.deepEqual(await checkImageSpaceReadiness({ DB }), { ready: false, reason: 'storage_unavailable' })
  const head = BUCKET.head
  BUCKET.head = async () => { throw Error('mock storage error') }
  assert.deepEqual(await check(), { ready: false, reason: 'storage_unavailable' })
  BUCKET.head = head
  assert.deepEqual(await check(), { ready: true })
})

function localBucket(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'image-space-readiness-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return new R2Bucket(path.join(directory, 'storage'))
}

test('自托管实际适配层：空存储可用，根目录或生图目录故障时拒绝，恢复后重检', async t => {
  const DB = database(t, true)
  const BUCKET = localBucket(t)
  const check = () => checkImageSpaceReadiness({ DB, BUCKET })
  const unavailable = { ready: false, reason: 'storage_unavailable' }
  assert.equal(await BUCKET.head('d/image-space/.readiness'), null)
  assert.deepEqual(await check(), { ready: true })
  assert.deepEqual(readdirSync(BUCKET.root), [])
  assert.deepEqual(readdirSync(BUCKET.metaRoot), [])

  for (const root of [BUCKET.root, BUCKET.metaRoot]) {
    const media = path.join(root, 'd', 'image-space')
    mkdirSync(media, { recursive: true })
    for (const directory of [root, media]) {
      const saved = directory + '-saved'
      renameSync(directory, saved)
      try {
        if (directory === root) assert.deepEqual(await check(), unavailable)
        writeFileSync(directory, 'directory replaced by a file')
        assert.equal(await BUCKET.head('d/image-space/.readiness'), null)
        assert.deepEqual(await check(), unavailable)
      } finally {
        rmSync(directory, { force: true })
        renameSync(saved, directory)
      }
      assert.deepEqual(await check(), { ready: true })
    }
    assert.deepEqual(readdirSync(media), [])
  }
})

test('自托管实际适配层：底层 EACCES、EIO 不被当作对象不存在', async t => {
  const DB = database(t, true)
  const BUCKET = localBucket(t)
  const opendir = fsp.opendir
  for (const code of ['EACCES', 'EIO']) {
    for (const root of [BUCKET.root, BUCKET.metaRoot]) {
      const fault = t.mock.method(fsp, 'opendir', async function (directory, ...args) {
        if (directory === root) throw Object.assign(new Error('simulated filesystem failure'), { code })
        return opendir.call(this, directory, ...args)
      })
      try {
        assert.deepEqual(await checkImageSpaceReadiness({ DB, BUCKET }), { ready: false, reason: 'storage_unavailable' })
      } finally {
        fault.mock.restore()
      }
      assert.deepEqual(await checkImageSpaceReadiness({ DB, BUCKET }), { ready: true })
    }
  }
})

test('V2：快照与本地旧库升级的结构一致，无预开通数据，已登记迁移不重跑', async t => {
  const fresh = database(t, true)
  const upgraded = database(t)
  const db = upgraded.sqlite
  seedLegacy(db)
  const objects = 'SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name'
  const recorded = name => !!db.prepare('SELECT 1 FROM d1_migrations WHERE name=?').get(name)
  assert.equal(recorded(migrationName), false)
  const oldObjects = db.prepare(objects).all()
  const oldRows = () => ['users', 'chat_groups', 'chat_messages'].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all())
  const before = oldRows()
  // 按迁移工具的行为：未登记就执行并登记，已登记就跳过；之后的迁移继续补齐。
  assert.deepEqual(applyChatRealtimeTestMigrations(db, number), [migrationName])
  assert.deepEqual(applyChatRealtimeTestMigrations(db, number), [])
  assert.deepEqual(await checkImageSpaceReadiness({ DB: upgraded, BUCKET: fakeBucket() }), {ready:false, reason:'schema_incomplete'})
  assert.deepEqual(applyChatRealtimeTestMigrations(db, number+1), [groupMigrationName])
  assert.deepEqual(applyChatRealtimeTestMigrations(db, number+1), [])
  applyChatRealtimeTestMigrations(db)
  assert.equal(recorded(migrationName), true)
  const upgradedObjects = db.prepare(objects).all()
  assert.deepEqual(upgradedObjects, fresh.sqlite.prepare(objects).all())
  // 生图空间只新增表和索引，不改动已有对象。
  assert.deepEqual(upgradedObjects.filter(row => !row.tbl_name.startsWith('image_')), oldObjects.filter(row => !row.tbl_name.startsWith('image_')))
  assert.deepEqual(oldRows(), before)
  for (const DB of [fresh, upgraded]) {
    const tables = DB.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'image_*' ORDER BY name").all()
    assert.deepEqual(tables.map(row => row.name), ['image_abyss_cleanup', 'image_job_attempts', 'image_job_references', 'image_jobs', 'image_member_personas', 'image_provider_groups', 'image_providers', 'image_spaces', 'image_work_reactions'])
    for (const { name } of tables) assert.equal(DB.sqlite.prepare(`SELECT count(*) AS n FROM ${name}`).get().n, 0)
    assert.deepEqual(DB.sqlite.prepare('PRAGMA foreign_key_check').all(), [])
    assert.deepEqual(await checkImageSpaceReadiness({ DB, BUCKET: fakeBucket() }), { ready: true })
  }
})

test('关键约束：按策略绑定、逐群授权、跨群运行位唯一、仅 1 排、幂等、事件、收藏爱心、人物画像与参考图', t => {
  const db = database(t, true).sqlite
  seedLegacy(db)
  db.exec(`
    INSERT INTO image_spaces(group_id,policy,updated_by,created_at,updated_at)
      VALUES (101,'members_only',601,1,1),(102,'public_media',601,1,1);
    INSERT INTO image_providers(id,owner_id,kind,sizes,created_at,updated_at) VALUES ('direct-1',601,'direct','[]',1,1);
    INSERT INTO image_providers(id,owner_id,kind,sizes,created_at,updated_at,bot_installation_id)
      VALUES ('bot-1',601,'bot','[]',1,1,'install-1');
  `)
  const unique = /UNIQUE constraint failed/
  assert.equal(db.prepare('SELECT enabled FROM image_spaces WHERE group_id=101').get().enabled, 0)
  db.exec("INSERT INTO image_spaces VALUES (103,'members_only',0,1,601,1,1)")
  assert.throws(() => db.exec("INSERT INTO image_spaces VALUES (103,'public_media',0,1,601,1,1)"), unique)
  assert.throws(() => db.exec(`INSERT INTO image_providers(id,owner_id,kind,sizes,created_at,updated_at,bot_installation_id)
    VALUES ('bot-2',601,'bot','[]',1,1,'install-1')`), unique)
  const grant = db.prepare("INSERT INTO image_provider_groups(provider_id,group_id,consented_at,member_joined_at) VALUES ('direct-1',?,2,1)")
  grant.run(101)
  assert.throws(() => grant.run(101), unique)
  assert.throws(() => grant.run(104), /FOREIGN KEY constraint failed/)
  grant.run(102)
  db.exec("UPDATE image_provider_groups SET disabled_by=602,disabled_at=2 WHERE group_id=101; UPDATE image_provider_groups SET consented_at=3,revoked_at=NULL WHERE provider_id='direct-1'")
  assert.deepEqual(db.prepare('SELECT disabled_at FROM image_provider_groups ORDER BY group_id').all().map(row => row.disabled_at), [2, null])
  // 渠道备注与优先级：默认普通；只允许 0/1/2；备注长度受限。
  assert.deepEqual({ ...db.prepare('SELECT priority,label FROM image_provider_groups WHERE group_id=101').get() }, { priority: 1, label: null })
  assert.throws(() => db.exec("UPDATE image_provider_groups SET priority=3 WHERE group_id=101"), /CHECK constraint failed/)
  assert.throws(() => db.exec("UPDATE image_provider_groups SET label='' WHERE group_id=101"), /CHECK constraint failed/)
  // 渠道尝试记录：结果分类受限。
  const attempt = db.prepare(`INSERT INTO image_job_attempts(job_id,group_id,provider_id,purpose,finished_at,outcome) VALUES ('job1',101,'direct-1','creation',5,?)`)
  attempt.run('lost')
  assert.throws(() => attempt.run('exploded'), /CHECK constraint failed/)

  const addJob = db.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,idempotency_key,request_hash,prompt,size,space_version,policy_snapshot,created_at,expires_at)
    SELECT ?,group_id,?,1,?,'hash','prompt','size',version,policy,3,603 FROM image_spaces WHERE group_id=?`)
  const run = db.prepare("UPDATE image_jobs SET status='running',provider_id='direct-1',provider_version=1,lease_token=?,lease_until=30,event_id=? WHERE id=?")
  addJob.run('job1', 601, 'once', 101)
  assert.throws(() => addJob.run('job2', 601, 'once', 102), /UNIQUE constraint failed: image_jobs.requester_id$/)
  run.run('lease1', 'event1', 'job1')
  assert.throws(() => addJob.run('retry', 601, 'once', 101), /UNIQUE constraint failed: image_jobs.requester_id, image_jobs.group_id, image_jobs.idempotency_key/)
  addJob.run('job2', 601, 'once', 102)
  assert.throws(() => run.run('lease2', 'event2', 'job2'), /UNIQUE constraint failed: image_jobs.requester_id, image_jobs.running_slot$/)
  assert.throws(() => db.exec("UPDATE image_jobs SET running_slot=3 WHERE id='job2'"), /CHECK constraint failed/)
  db.exec("UPDATE image_jobs SET status='succeeded',work_id='work1',published_at=4,image_key='d/image-space/test.png',moderation_state='visible' WHERE id='job1'")
  assert.throws(() => run.run('lease2', 'event1', 'job2'), /UNIQUE constraint failed: image_jobs.event_id/)
  assert.throws(() => run.run('lease1', 'event2', 'job2'), /UNIQUE constraint failed: image_jobs.lease_token/)
  run.run('lease2', 'event2', 'job2')
  assert.throws(() => db.exec("UPDATE image_jobs SET status='succeeded' WHERE id='job2'"), /CHECK constraint failed/)

  // 已删除举报：没有模糊状态。
  assert.throws(() => db.exec("UPDATE image_jobs SET moderation_state='blurred' WHERE id='job1'"), /CHECK constraint failed/)
  // 收藏与爱心：每人每作品每种一次；类型受限；计数不能为负。
  const react = db.prepare("INSERT INTO image_work_reactions(work_id,user_id,kind,created_at) VALUES ('work1',602,?,5)")
  react.run('favorite'); react.run('like')
  assert.throws(() => react.run('like'), unique)
  assert.throws(() => react.run('poop'), /CHECK constraint failed/)
  assert.throws(() => db.exec("UPDATE image_jobs SET like_count=-1 WHERE id='job1'"), /CHECK constraint failed/)
  // 人物画像：每群每人一条；形象图键与类型必须成对出现；长度受限。
  const persona = db.prepare("INSERT INTO image_member_personas(group_id,user_id,reference_key,reference_mime,created_at,updated_at) VALUES (101,601,?,?,1,1)")
  assert.throws(() => persona.run('d/image-space/x', null), /CHECK constraint failed/)
  persona.run(null, null)
  assert.throws(() => persona.run(null, null), unique)
  assert.throws(() => db.exec(`UPDATE image_member_personas SET look='${'长'.repeat(501)}'`), /CHECK constraint failed/)
  // 参考图：最多 4 张，键须在生图前缀下，随任务级联删除。
  const ref = db.prepare("INSERT INTO image_job_references(job_id,position,object_key,mime_type) VALUES ('job2',?,?,'image/png')")
  ref.run(0, 'd/image-space/ref0')
  assert.throws(() => ref.run(4, 'd/image-space/ref4'), /CHECK constraint failed/)
  assert.throws(() => ref.run(1, 'other/ref1'), /CHECK constraint failed/)
  db.exec('PRAGMA foreign_keys=ON')
  db.exec("DELETE FROM image_jobs WHERE id='job2'")
  assert.equal(db.prepare('SELECT COUNT(*) n FROM image_job_references').get().n, 0)
})
