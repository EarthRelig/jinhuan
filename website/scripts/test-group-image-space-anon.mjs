import assert from 'node:assert/strict'
import test from 'node:test'
import { api, fixture, PNG } from './group-image-space-job-fixture.mjs'

async function setup(t, group) {
  const f = fixture(t), db = f.DB.sqlite
  const today = db.prepare('SELECT (unixepoch()+28800)/86400*86400-28800 AS start').get().start
  const joined = group === 1 ? today - 3 * 86400 : today
  db.prepare('INSERT OR IGNORE INTO chat_groups(id,name,created_at) VALUES(?,?,1)').run(group, '测试群')
  if (group !== 1) db.prepare("INSERT INTO chat_group_policy(group_id,kind,updated_at) VALUES(?,'abyss',1)").run(group)
  db.prepare("INSERT INTO image_spaces(group_id,policy,enabled,updated_by,created_at,updated_at) VALUES(?,'members_only',1,601,1,1)").run(group)
  for (const uid of [601,604]) db.prepare('INSERT INTO chat_members(group_id,user_id,joined_at,full_history_read) VALUES(?,?,?,1)').run(group,uid,joined)
  const provider = crypto.randomUUID(), work = crypto.randomUUID(), key = 'd/image-space/' + crypto.randomUUID()
  db.prepare("INSERT INTO image_providers(id,owner_id,kind,sizes,model,created_at,updated_at) VALUES(?,601,'direct','[]','hidden_model',1,1)").run(provider)
  db.prepare("INSERT INTO image_provider_groups(provider_id,group_id,consented_at,member_joined_at,label) VALUES(?,?,1,?,'hidden_label')").run(provider,group,joined)
  const at = Math.max(today+1, Math.floor(Date.now()/1000))
  db.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,idempotency_key,request_hash,prompt,size,space_version,
    policy_snapshot,status,provider_id,created_at,expires_at,work_id,published_at,image_key,moderation_state)
    VALUES(?,?,601,?,'once','test','绘画','1024x1024',1,'members_only','succeeded',?,?,?,?,?,?,'visible')`)
    .run(crypto.randomUUID(),group,joined,provider,at,at+600,work,at,key)
  await f.env.BUCKET.put(key,PNG,{httpMetadata:{contentType:'image/png'}})
  const base = '/chat/groups/' + group, detail = base + '/image-works/' + work, media = '/image-works/' + work + '/media'
  const ref = 'd/image-space/' + crypto.randomUUID()
  db.prepare(`INSERT INTO image_member_personas(group_id,user_id,aliases,look,memory,reference_key,reference_mime,created_at,updated_at)
    VALUES(?,601,'["旧外号"]','旧外观','旧记忆',?,'image/png',1,1)`).run(group,ref)
  await f.env.BUCKET.put(ref,PNG,{httpMetadata:{contentType:'image/png'}})
  assert.equal((await f.visit(604,detail+'/favorite','PUT')).status,200)
  const favorites = async () => (await (await f.visit(604,'/image-favorites')).json()).works
  const inaccessible = async () => {
    for (const path of [detail,detail+'/prompt',media,media+'?thumb=1']) assert.equal((await f.visit(604,path)).status,404,path)
    assert.equal((await f.visit(604,detail+'/like','PUT')).status,404)
    assert.deepEqual(await favorites(),[])
  }
  return { ...f, db, today, provider, detail, media, ref, personas:base+'/image-personas', favorites, inaccessible }
}

test('匿名群作品、渠道、收藏、下载和人物画像不暴露身份，完整历史授权不能延长匿名窗口',async t => {
  const f = await setup(t,1)
  const detail = await (await f.visit(601,f.detail)).json()
  assert.equal(detail.capabilities.anonymous,true)
  assert.equal(detail.capabilities.can_manage,true)
  for (const row of [detail.works[0],(await f.favorites())[0]]) {
    assert.equal(row.author,'鱼友')
    assert.equal(row.channel,'匿名渠道')
    assert.equal(row.provider,'匿名渠道')
    assert.equal('channel_detail' in row,false)
    assert.doesNotMatch(JSON.stringify(row),/owner|hidden_model|hidden_label/)
    assert.ok(!JSON.stringify(row).includes(f.provider))
  }
  const download = await f.visit(604,f.media+'?download=1')
  assert.equal(download.status,200)
  const name = decodeURIComponent(download.headers.get('Content-Disposition'))
  assert.match(name,/鱼友/)
  assert.doesNotMatch(name,/owner/)
  assert.deepEqual(await api.listPersonas(f.DB,1),[])
  assert.deepEqual(await (await f.visit(604,f.personas)).json(),{me:null,personas:[]})
  assert.deepEqual(await (await f.visit(604,f.personas+'/match','POST',{prompt:'旧外号和owner'})).json(),{matches:[]})
  assert.equal((await f.visit(601,f.personas+'/601','PUT',{look:'测试'})).status,404)
  assert.equal((await f.visit(604,f.personas+'/601/image')).status,404)
  f.db.exec('UPDATE image_jobs SET published_at=unixepoch()-86401')
  await f.inaccessible()
  assert.equal((await f.visit(601,f.detail)).status,200)
})

test('每日群按 UTC+8 限定成员、作品和画像，清理任务执行前也不继承旧内容',async t => {
  const f = await setup(t,733)
  const detail = await (await f.visit(604,f.detail)).json()
  assert.equal(detail.capabilities.daily_reset,true)
  assert.equal(detail.works[0].author,'owner')
  assert.equal((await f.favorites()).length,1)
  f.db.exec('UPDATE chat_members SET joined_at=joined_at-1 WHERE group_id=733 AND user_id=604')
  await f.inaccessible()
  assert.equal((await f.visit(604,f.personas)).status,404)
  assert.deepEqual((await api.listPersonas(f.DB,733)).map(row=>row.user_id),[601])
  f.db.exec('UPDATE chat_members SET joined_at=joined_at+1 WHERE group_id=733 AND user_id=604')
  f.db.prepare('UPDATE image_jobs SET created_at=?').run(f.today-1)
  await f.inaccessible()
  f.db.prepare('UPDATE image_jobs SET created_at=?,published_at=?').run(f.today+1,f.today-1)
  await f.inaccessible()
  assert.deepEqual(await api.listPersonas(f.DB,733,{defaults:false}),[])
  assert.equal((await f.visit(604,f.personas+'/601/image')).status,404)
  assert.equal((await f.visit(601,f.personas+'/601','PUT',{look:'新外观'})).status,200)
  const row = f.db.prepare('SELECT * FROM image_member_personas WHERE group_id=733 AND user_id=601').get()
  assert.deepEqual([row.aliases,row.look,row.memory,row.reference_key],['[]','新外观','',null])
  assert.ok(row.created_at>=f.today)
  assert.equal(f.objects.has(f.ref),false)
})
