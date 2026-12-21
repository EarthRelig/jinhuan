import assert from 'node:assert/strict'
import test from 'node:test'
import { api, fixture, image } from './group-image-space-job-fixture.mjs'
import { cleanupAbyssImageSpace } from '../src/services/image-space-daily.ts'

async function setup(t) {
  const f=fixture(t), db=f.DB.sqlite
  const {start}=db.prepare('SELECT (unixepoch()+28800)/86400*86400-28800 AS start').get()
  db.prepare('UPDATE chat_members SET joined_at=? WHERE group_id=101').run(start)
  db.exec("INSERT INTO chat_group_policy(group_id,kind,open_apply,updated_at) VALUES(101,'abyss',1,1)")
  const created=await f.request('','POST',{endpoint:'https://images.example.com/v1',model:'test',api_key:'fixture-key',
    sizes:['1024x1024'],acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  assert.equal(created.status,201,await created.clone().text())
  const {provider}=await created.json()
  assert.equal((await f.request('/'+provider.id+'/groups/101','PUT',{shared:true})).status,200)
  assert.equal((await f.request('/'+provider.id,'PATCH',{paused:false})).status,200)
  let clock=start+86399
  db.function('unixepoch',()=>BigInt(clock))
  const midnight=()=>{clock=start+86400}
  return {...f,db,start,provider,midnight}
}

test('UTC+8 零点仅清理地狱旧作品、收藏、画像与提示词，文件删失败后可重试',async t=>{
  const f=await setup(t), {db,start}=f
  const key=()=> 'd/image-space/'+crypto.randomUUID()
  const [old,thumb,temp,avatar,updated,ordinary,fresh]=Array.from({length:7},key)
  const unsafe='d/image-space/../../another-file'
  for (const name of [old,thumb,temp,avatar,updated,ordinary,fresh,unsafe]) f.objects.set(name,{})
  const work=db.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,idempotency_key,
    request_hash,prompt,persona_context,size,space_version,policy_snapshot,status,created_at,expires_at,
    work_id,published_at,moderation_state,image_key,thumb_key)
    VALUES(?,?,604,?,?,'hash','私密提示词','私密画像','1024x1024',1,?,'succeeded',?,unixepoch()+600,?,?,'visible',?,?)`)
  for (const [id,group,at,pic,small] of [
    ['old',101,start-1,old,thumb],['shared',101,start-1,ordinary,unsafe],
    ['today',101,start,fresh,null],['other',102,start-1,ordinary,null],
  ]) {
    work.run(id,group,at,id,group===101?'members_only':'public_media',at,id,at,pic,small)
    db.prepare("INSERT INTO image_work_reactions VALUES(?,604,'favorite',?)").run(id,at)
    db.prepare("INSERT INTO image_job_attempts(job_id,group_id,provider_id,purpose,finished_at,outcome) VALUES(?,?,?,'creation',?,'succeeded')").run(id,group,f.provider.id,at)
  }
  db.prepare("INSERT INTO image_job_references VALUES('old',0,?,'image/png')").run(temp)
  const persona=db.prepare(`INSERT INTO image_member_personas(group_id,user_id,reference_key,reference_mime,created_at,updated_at)
    VALUES(101,?,?,'image/png',1,?)`)
  persona.run(604,avatar,start-1)
  persona.run(601,updated,start)
  const remove=f.env.BUCKET.delete
  f.env.BUCKET.delete=async k=>{if (k===old) throw new Error('storage down');return remove(k)}
  await cleanupAbyssImageSpace(f.env)
  assert.deepEqual(db.prepare('SELECT id FROM image_jobs ORDER BY id').all().map(r=>r.id),['other','today'])
  assert.deepEqual(db.prepare('SELECT work_id FROM image_work_reactions ORDER BY work_id').all().map(r=>r.work_id),['other','today'])
  assert.deepEqual(db.prepare('SELECT job_id FROM image_job_attempts ORDER BY job_id').all().map(r=>r.job_id),['other','today'])
  assert.equal(db.prepare('SELECT count(*) n FROM image_job_references').get().n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM image_provider_groups').get().n,1)
  assert.equal(db.prepare('SELECT count(*) n FROM image_providers').get().n,1)
  assert.deepEqual(db.prepare('SELECT user_id FROM image_member_personas').all().map(r=>r.user_id),[601])
  assert.deepEqual(db.prepare('SELECT object_key FROM image_abyss_cleanup').all().map(r=>r.object_key),[old])
  assert.deepEqual(new Set(f.objects.keys()),new Set([old,ordinary,updated,fresh,unsafe]))
  f.env.BUCKET.delete=remove
  await cleanupAbyssImageSpace(f.env)
  assert.equal(db.prepare('SELECT count(*) n FROM image_abyss_cleanup').get().n,0)
  assert.deepEqual(new Set(f.objects.keys()),new Set([ordinary,updated,fresh,unsafe]))
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
})

test('零点后定时清理前，旧任务不可查询或派单，昨日的服务分享不可再测试',async t=>{
  const f=await setup(t), {db}=f
  db.exec(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,
    size,space_version,policy_snapshot,status,created_at,expires_at)
    SELECT 'queued-1',101,user_id,joined_at,realtime_epoch,'queue-key','hash','private','1024x1024',1,'members_only','queued',
      unixepoch(),unixepoch()+600 FROM chat_members WHERE group_id=101 AND user_id=604`)
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async()=>{calls++;return image()}
  assert.equal((await f.visit(604,'/image-jobs/queued-1')).status,200)
  f.midnight()
  assert.equal((await f.visit(604,'/image-jobs/queued-1')).status,404)
  assert.deepEqual((await (await f.visit(604,'/image-jobs')).json()).jobs,[])
  assert.equal((await api.dispatchImageJobs(f.context)).processed,0)
  assert.equal(db.prepare('SELECT status FROM image_jobs').get().status,'cancelled')
  const res=await f.request('/'+f.provider.id+'/test','POST',{prompt:'test',size:'1024x1024',confirm_cost:true})
  assert.equal(res.status,409,await res.clone().text())
  assert.equal(calls,0)
  await cleanupAbyssImageSpace(f.env)
  assert.equal(db.prepare('SELECT count(*) n FROM image_jobs').get().n,0)
})

test('原图上传时跨零点，成品及缩略图不可发布，昨日任务不能恢复',async t=>{
  const f=await setup(t)
  let writes=0
  const put=f.env.BUCKET.put
  f.env.BUCKET.put=async (...args)=>{if (++writes===1) f.midnight();return put(...args)}
  f.env.PUBLIC_BOT_CALLBACK=async()=>image()
  const res=await f.visit(604,'/chat/groups/101/image-jobs','POST',{prompt:'private',size:'1024x1024',idempotency_key:crypto.randomUUID()})
  assert.equal(res.status,202,await res.clone().text())
  const {job}=await res.json()
  await Promise.all(f.tasks)
  assert.ok(writes>0)
  assert.equal(f.objects.size,0)
  assert.equal(f.db.prepare('SELECT work_id FROM image_jobs WHERE id=?').get(job.id).work_id,null)
  assert.equal((await f.visit(604,'/image-jobs/'+job.id)).status,404)
  await cleanupAbyssImageSpace(f.env)
  assert.equal(f.db.prepare('SELECT count(*) n FROM image_jobs').get().n,0)
})

test('请求校验后、写入前跨零点，不能用旧成员身份创建新任务',async t=>{
  const f=await setup(t)
  const prepare=f.DB.prepare.bind(f.DB)
  let crossed=false
  f.DB.prepare=sql=>{
    if (sql.startsWith('INSERT INTO image_jobs(')) {f.midnight();crossed=true}
    return prepare(sql)
  }
  const res=await f.visit(604,'/chat/groups/101/image-jobs','POST',{prompt:'private',size:'1024x1024',idempotency_key:crypto.randomUUID()})
  assert.ok(crossed)
  assert.ok(res.status>=400)
  assert.equal(f.db.prepare('SELECT count(*) n FROM image_jobs').get().n,0)
})

test('跨日发布失败且文件存储短暂故障，巡检仍能回收没有关联作品的文件',async t=>{
  const f=await setup(t)
  const {put,delete:remove}=f.env.BUCKET
  f.env.BUCKET.put=async (...args)=>{f.midnight();return put(...args)}
  f.env.BUCKET.delete=async ()=>{throw new Error('storage down')}
  f.env.PUBLIC_BOT_CALLBACK=async()=>image()
  const res=await f.visit(604,'/chat/groups/101/image-jobs','POST',{prompt:'private',size:'1024x1024',idempotency_key:crypto.randomUUID()})
  assert.equal(res.status,202,await res.clone().text())
  await Promise.all(f.tasks)
  assert.equal(f.objects.size,2)
  await cleanupAbyssImageSpace(f.env)
  assert.equal(f.db.prepare('SELECT count(*) n FROM image_jobs').get().n,0)
  assert.equal(f.db.prepare('SELECT count(*) n FROM image_abyss_cleanup').get().n,2)
  f.env.BUCKET.delete=remove
  await cleanupAbyssImageSpace(f.env)
  assert.equal(f.objects.size,0)
})
