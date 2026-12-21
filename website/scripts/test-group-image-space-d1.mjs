import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { checkImageSpaceReadiness } from '../src/services/image-space-readiness.ts'

// 本地 SQLite 不会重现 D1 对复合 SELECT 项数的限制。用锁文件中 Wrangler 的模拟器跑实际查询。
test('D1 生图就绪检查能区分空库、完成升级、缺索引和恢复', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    host: '127.0.0.1',
    workers: [{
      name: 'readiness-test', modules: true, compatibilityDate: '2025-09-01',
      script: `export default { fetch() { return new Response(null) } }`,
      d1Databases: ['DB'], r2Buckets: ['BUCKET'],
    }],
  }))
  t.after(() => mf.dispose())
  const DB = await mf.getD1Database('DB')
  const BUCKET = await mf.getR2Bucket('BUCKET')
  const check = () => checkImageSpaceReadiness({ DB, BUCKET })
  const incomplete = { ready: false, reason: 'schema_incomplete' }
  assert.deepEqual(await check(), incomplete)

  const migration = readFileSync(new URL('../migrations/0277_group_image_space.sql', import.meta.url), 'utf8')
  const statements = migration.replace(/--[^\n]*/g, '').split(';').map(sql => sql.trim()).filter(Boolean)
  // 只执行前一半时结构不完整，仍应关闭。
  await DB.batch(statements.slice(0, 4).map(sql => DB.prepare(sql)))
  assert.deepEqual(await check(), incomplete)
  await DB.batch(statements.slice(4).map(sql => DB.prepare(sql)))
  assert.deepEqual(await check(), incomplete)
  const change=readFileSync(new URL('../migrations/0278_image_spaces_per_group.sql', import.meta.url),'utf8')
  await DB.batch(change.replace(/--[^\n]*/g, '').split(';').map(s=>s.trim()).filter(Boolean).map(sql=>DB.prepare(sql)))
  assert.deepEqual(await check(), { ready: true })
  const index = await DB.prepare("SELECT sql FROM sqlite_master WHERE name='image_spaces_policy'").first('sql')
  await DB.prepare('DROP INDEX image_spaces_policy').run()
  assert.deepEqual(await check(), incomplete)
  await DB.prepare(index).run()
  assert.deepEqual(await check(), { ready: true })
  assert.deepEqual(await checkImageSpaceReadiness({ DB }), { ready: false, reason: 'storage_unavailable' })
})
