import assert from 'node:assert/strict'
import test from 'node:test'
import { api, fixture, image } from './group-image-space-job-fixture.mjs'

test('调度器条件领取、同资源占位与测试任务终态',async t=>{
  const f=fixture(t)
  const created=await f.request('','POST',{endpoint:'https://images.example.com/v1',model:'test',api_key:'fixture-key',sizes:['1024x1024'],acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  assert.equal(created.status,201,await created.clone().text())
  const provider=(await created.json()).provider
  assert.equal((await f.request(`/${provider.id}/groups/101`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  const at=Math.floor(Date.now()/1000),epoch=f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get().realtime_epoch
  f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,requested_provider_id,space_version,policy_snapshot,status,created_at,expires_at)
    VALUES('test-job-1',101,604,10,?,'key-test-job-1','hash','line one\\nline two','1024x1024','test',?,1,'members_only','queued',?,?)`).bind(epoch,provider.id,at,at+600).run()
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async()=>{calls++;return image()}
  const result=await api.dispatchImageJobs(f.context)
  assert.equal(result.processed,1)
  assert.equal(calls,1)
  assert.equal(f.DB.sqlite.prepare('SELECT status FROM image_jobs WHERE id=?').get('test-job-1').status,'succeeded')
  assert.equal(f.DB.sqlite.prepare("SELECT COUNT(*) n FROM image_jobs WHERE provider_id=? AND (status='running' OR holds_provider_slot=1)").get(provider.id).n,0)
  assert.equal(f.DB.sqlite.prepare('SELECT dispatch_count FROM image_providers WHERE id=?').get(provider.id).dispatch_count,1)
})

test('条件领取在资源并发已满时拒绝第二个任务',async t=>{
  const f=fixture(t)
  f.DB.sqlite.exec("INSERT INTO users(id,username,created_at,updated_at) VALUES(605,'member-2',1,1); INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(101,605,11);")
  const created=await f.request('','POST',{endpoint:'https://images.example.com/v1',model:'test',api_key:'fixture-key',sizes:['1024x1024'],max_concurrency:1,acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  assert.equal(created.status,201,await created.clone().text())
  const provider=(await created.json()).provider
  assert.equal((await f.request(`/${provider.id}/groups/101`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  const at=Math.floor(Date.now()/1000)
  const ownerEpoch=f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get().realtime_epoch
  const memberEpoch=f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=605').get().realtime_epoch
  f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,requested_provider_id,space_version,policy_snapshot,status,provider_id,provider_version,grant_version,lease_token,lease_until,event_id,sent_at,created_at,expires_at)
    VALUES('running-job',101,604,10,?,'key-running','hash-running','running','1024x1024','test',?,1,'members_only','running',?,?,1,'lease-running',?, 'event-running',?,?,?)`)
    .bind(ownerEpoch,provider.id,provider.id,1,at+180,at,at,at+600).run()
  f.DB.sqlite.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,requested_provider_id,space_version,policy_snapshot,status,created_at,expires_at)
    VALUES('queued-job',101,605,11,?,'key-queued','hash-queued','queued','1024x1024','test',?,1,'members_only','queued',?,?)`).run(memberEpoch,provider.id,at,at+600)
  const job={id:'queued-job',group_id:101,requester_id:605,requester_joined_at:11,requester_epoch:memberEpoch,prompt:'queued',size:'1024x1024',purpose:'test',expires_at:at+600,status:'queued',requested_provider_id:provider.id}
  const p=f.DB.sqlite.prepare('SELECT id,owner_id,version,kind,sizes,max_concurrency,paused,cooldown_until,cooldown_seconds,consecutive_failures,probe_token,dispatch_day,dispatch_count,last_dispatched_at FROM image_providers WHERE id=?').get(provider.id)
  const token=await api.claimImageJob(f.DB,job,p,at)
  assert.equal(token,null)
  assert.equal(f.DB.sqlite.prepare('SELECT status FROM image_jobs WHERE id=?').get('queued-job').status,'queued')
  assert.equal(f.DB.sqlite.prepare('SELECT status FROM image_jobs WHERE id=?').get('running-job').status,'running')
})

test('派发前取消已退群或被封禁的排队任务',async t=>{
  const f=fixture(t), at=Math.floor(Date.now()/1000)
  const epoch=f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get().realtime_epoch
  f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
    VALUES('banned-job',101,604,10,?,'key-banned','hash-banned','prompt','1024x1024','creation',1,'members_only','queued',?,?)`).bind(epoch,at,at+600).run()
  f.DB.prepare("INSERT INTO chat_bans(group_id,user_id,created_at,kind) VALUES(101,604,?, 'kick')").bind(at).run()
  await api.dispatchImageJobs(f.context)
  const job=f.DB.sqlite.prepare('SELECT status,finished_at,failure_code FROM image_jobs WHERE id=?').get('banned-job')
  assert.equal(job.status,'cancelled')
  assert.ok(job.finished_at)
  assert.equal(job.failure_code,'cancelled')
})

test('确定未发送时请求者已有新排队任务不会触发唯一索引冲突',async t=>{
  const f=fixture(t), at=Math.floor(Date.now()/1000)
  const created=await f.request('','POST',{endpoint:'https://images.example.com/v1',model:'test',api_key:'fixture-key',sizes:['1024x1024'],acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  assert.equal(created.status,201,await created.clone().text())
  const provider=(await created.json()).provider
  assert.equal((await f.request(`/${provider.id}/groups/101`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  const epoch=f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get().realtime_epoch
  f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
    VALUES('unsent-retry',101,604,10,?,'key-unsent-retry','hash-unsent-retry','first','1024x1024','creation',1,'members_only','queued',?,?)`).bind(epoch,at,at+600).run()
  let inserted=false
  f.env.PUBLIC_BOT_CALLBACK=async()=>{
    if(!inserted){
      inserted=true
      f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
        VALUES('later-queued',101,604,10,?,'key-later-queued','hash-later-queued','second','1024x1024','creation',1,'members_only','queued',?,?)`).bind(epoch,at,at+600).run()
    }
    throw Object.assign(new Error('connection refused before dispatch'),{code:'ECONNREFUSED'})
  }
  await assert.doesNotReject(()=>api.dispatchImageJobs(f.context,1))
  const first=f.DB.sqlite.prepare('SELECT status,holds_provider_slot,sent_at FROM image_jobs WHERE id=?').get('unsent-retry')
  assert.equal(first.status,'failed')
  assert.equal(first.holds_provider_slot,0)
  assert.equal(first.sent_at,null)
  assert.equal(f.DB.sqlite.prepare('SELECT status FROM image_jobs WHERE id=?').get('later-queued').status,'queued')
})

test('确定未发送后改派到不同提供者，不会立即重试原提供者',async t=>{
  const f=fixture(t), at=Math.floor(Date.now()/1000)
  const providers=[]
  for(const endpoint of ['https://first.images.example.com/v1','https://second.images.example.com/v1']){
    const created=await f.request('','POST',{endpoint,model:'test',api_key:'fixture-key',sizes:['1024x1024'],acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
    assert.equal(created.status,201,await created.clone().text())
    const {provider}=await created.json()
    providers.push(provider)
    assert.equal((await f.request(`/${provider.id}/groups/101`,'PUT',{shared:true})).status,200)
    assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  }
  const day=new Date((at+8*3600)*1000).toISOString().slice(0,10)
  f.DB.sqlite.prepare('UPDATE image_providers SET dispatch_day=?,dispatch_count=5 WHERE id=?').run(day,providers[1].id)
  const epoch=f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get().realtime_epoch
  f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
    VALUES('provider-failover',101,604,10,?,'key-provider-failover','hash-provider-failover','prompt','1024x1024','creation',1,'members_only','queued',?,?)`).bind(epoch,at,at+600).run()
  const endpoints=[]
  f.env.PUBLIC_BOT_CALLBACK=async url=>{
    endpoints.push(new URL(url).host)
    if(endpoints.length===1)throw Object.assign(new Error('connection refused before dispatch'),{code:'ECONNREFUSED'})
    return image()
  }
  await api.dispatchImageJobs(f.context,2)
  assert.equal(endpoints.length,2)
  assert.notEqual(endpoints[0],endpoints[1],'a confirmed-unsent attempt must be reassigned to another provider')
  const job=f.DB.sqlite.prepare('SELECT * FROM image_jobs WHERE id=?').get('provider-failover')
  assert.equal(job.status,'succeeded')
  assert.equal(job.reassign_count,1)
  assert.equal(job.expires_at,at+600)
  assert.equal(job.provider_id,providers[1].id)
  assert.ok(f.objects.has(job.image_key))
  assert.deepEqual(providers.map(p=>f.DB.sqlite.prepare('SELECT dispatch_count FROM image_providers WHERE id=?').get(p.id).dispatch_count),[0,6])
})

test('租约回收与同一请求者已有排队位冲突时不破坏队列',async t=>{
  const f=fixture(t), at=Math.floor(Date.now()/1000)
  const created=await f.request('','POST',{endpoint:'https://images.example.com/v1',model:'test',api_key:'fixture-key',sizes:['1024x1024'],acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  assert.equal(created.status,201,await created.clone().text())
  const provider=(await created.json()).provider
  assert.equal((await f.request(`/${provider.id}/groups/101`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:true})).status,200)
  const epoch=f.DB.sqlite.prepare('SELECT realtime_epoch FROM chat_members WHERE group_id=101 AND user_id=604').get().realtime_epoch
  f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,requested_provider_id,space_version,policy_snapshot,status,provider_id,provider_version,grant_version,lease_token,lease_until,event_id,created_at,expires_at)
    VALUES('stale-running',101,604,10,?,'key-stale-running','hash-stale-running','stale','1024x1024','test',?,1,'members_only','running',?,?,1,'lease-stale',?,'event-stale',?,?)`)
    .bind(epoch,provider.id,provider.id,2,at-1,at,at+600).run()
  f.DB.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
    VALUES('waiting-job',101,604,10,?,'key-waiting','hash-waiting','waiting','1024x1024','test',1,'members_only','queued',?,?)`).bind(epoch,at,at+600).run()
  await assert.doesNotReject(() => api.dispatchImageJobs(f.context))
  const stale=f.DB.sqlite.prepare('SELECT status,failure_code,lease_token,provider_id FROM image_jobs WHERE id=?').get('stale-running')
  assert.equal(stale.status,'cancelled')
  assert.equal(stale.failure_code,'cancelled')
  assert.equal(stale.lease_token,null)
  assert.equal(stale.provider_id,null)
  assert.equal(f.DB.sqlite.prepare('SELECT status FROM image_jobs WHERE id=?').get('waiting-job').status,'queued')
})

async function register(f,groups=[101],host='images') {
  const created=await f.request('','POST',{endpoint:`https://${host}.example.com/v1`,model:'test',api_key:'fixture-key-only',sizes:['1024x1024'],acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  assert.equal(created.status,201,await created.clone().text())
  const {provider}=await created.json()
  for(const group of groups) assert.equal((await f.request(`/${provider.id}/groups/${group}`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  return provider.id
}
const wall=group=>`/chat/groups/${group}/image-works`
const longPrompt='第一行\n<b>第二行</b>\n'.padEnd(2000,'x')
async function publish(f,group) {
  f.env.PUBLIC_BOT_CALLBACK=async()=>image()
  const res=await f.visit(604,`/chat/groups/${group}/image-jobs`,'POST',{prompt:longPrompt,size:'1024x1024',idempotency_key:crypto.randomUUID()})
  assert.equal(res.status,202,await res.clone().text())
  const {job}=await res.json()
  await Promise.all(f.tasks)
  const row=f.DB.sqlite.prepare('SELECT * FROM image_jobs WHERE id=?').get(job.id)
  assert.equal(row.status,'succeeded')
  return {...row,path:`${wall(group)}/${row.work_id}`,media:`/image-works/${row.work_id}/media`}
}

test('作品墙和详情只下发自己的提示词，展开他人作品时按当前成员身份和历史重新授权',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  db.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(101,601,10),(102,601,10)')
  await register(f)
  const work=await publish(f,101), prompt=work.path+'/prompt'
  for(const path of [wall(101),work.path]) {
    const author=await f.visit(604,path)
    assert.equal(author.status,200)
    assert.match(author.headers.get('Cache-Control'),/no-store/)
    const own=(await author.json()).works[0]
    assert.equal(own.mine,true)
    assert.equal(own.prompt,longPrompt)
    const other=await f.visit(601,path)
    assert.match(other.headers.get('Cache-Control'),/no-store/)
    const data=await other.json()
    assert.equal(data.works[0].mine,false)
    // 列表不下发他人提示词；详情按阅读权给完整提示词（详情页直接展示）。
    if (path===work.path) assert.equal(data.works[0].prompt,longPrompt)
    else assert.ok(!JSON.stringify(data).includes('第一行'))
    assert.ok(!JSON.stringify(data).includes(work.image_key))
    assert.ok(!JSON.stringify(data).includes(work.thumb_key))
  }
  const read=await f.visit(601,prompt)
  assert.match(read.headers.get('Cache-Control'),/no-store/)
  assert.deepEqual(await read.json(),{prompt:longPrompt})
  assert.equal((await f.visit(601,`${wall(102)}/${work.work_id}/prompt`)).status,404)
  const thumb=await f.visit(601,work.media+'?thumb=1')
  assert.notEqual(work.thumb_key,work.image_key)
  assert.equal(thumb.headers.get('Content-Type'),'image/webp')
  assert.match(thumb.headers.get('Cache-Control'),/no-store/)
  assert.equal(Buffer.from(await thumb.arrayBuffer()).toString('ascii',8,12),'WEBP')
  const photo=await f.visit(601,work.media)
  assert.equal(photo.headers.get('Content-Type'),'image/png')
  assert.match(photo.headers.get('Cache-Control'),/no-store/)
  const original=Buffer.from(await photo.arrayBuffer())
  assert.ok(original.byteLength>0)
  assert.equal(photo.headers.get('Content-Disposition'),null)
  // 上游没按 1024x1024 出图：作品按成品实际像素记录，详情一并下发。
  assert.deepEqual([work.image_width,work.image_height],[3,2])
  const listed=(await (await f.visit(601,work.path)).json()).works[0]
  assert.deepEqual([listed.size,listed.image_width,listed.image_height],['1024x1024',3,2])
  // 下载给原图（即使带了 thumb=1），附 UTF-8 文件名，权限与看图相同。
  const saved=await f.visit(601,work.media+'?download=1&thumb=1')
  assert.equal(saved.status,200)
  assert.equal(saved.headers.get('Content-Type'),'image/png')
  assert.match(saved.headers.get('Cache-Control'),/no-store/)
  const disposition=saved.headers.get('Content-Disposition')
  assert.match(disposition,/^attachment; filename="jinhuan-\d+\.png"; filename\*=UTF-8''/)
  const name=decodeURIComponent(disposition.split("UTF-8''")[1])
  assert.match(name,/^尽欢-.+-1x1-1K-\d{4}-\d{2}-\d{2}\.png$/)
  assert.ok(!/[\\/:*?"<>|\r\n]/.test(name))
  assert.ok(Buffer.from(await saved.arrayBuffer()).equals(original))
  db.prepare('UPDATE chat_members SET joined_at=? WHERE group_id=101 AND user_id=601').run(work.published_at)
  for(const path of [work.path,prompt,work.media,work.media+'?thumb=1',work.media+'?download=1']) assert.equal((await f.visit(601,path)).status,404)
  // 测试库按迁移补齐时已有该列；旧快照起库时才需要补上。
  if (!db.prepare("SELECT 1 FROM pragma_table_info('chat_members') WHERE name='full_history_read'").get())
    db.exec('ALTER TABLE chat_members ADD COLUMN full_history_read INTEGER NOT NULL DEFAULT 0')
  db.exec('UPDATE chat_members SET full_history_read=1 WHERE user_id=601')
  assert.equal((await f.visit(601,prompt)).status,200)
  db.exec('INSERT INTO chat_bans(group_id,user_id,created_at) VALUES(101,601,20)')
  assert.equal((await f.visit(601,prompt)).status,404)
  db.exec('DELETE FROM chat_bans; DELETE FROM chat_members WHERE user_id=601')
  for(const path of [wall(101),work.path,prompt,work.media,work.media+'?thumb=1']) assert.equal((await f.visit(601,path)).status,404)
  assert.equal((await f.visit(604,work.path,'DELETE')).status,200)
  assert.equal((await f.visit(604,prompt)).status,404)
  assert.equal(f.objects.size,0)
})

test('公开媒体仅放行读图，匿名访客不能读取提示词；不提供举报，下架后访问范围正确',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  db.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10),(102,601,10)')
  await register(f,[101,102])
  const work=await publish(f,102),secret=await publish(f,101)
  assert.equal((await f.visit(null,work.media)).status,200)
  assert.equal((await f.visit(null,work.media,'HEAD')).status,200)
  assert.equal((await f.visit(null,secret.media)).status,404)
  for(const path of [wall(102),work.path,work.path+'/prompt',work.media+'/prompt','/image-works/bad/media']) assert.equal((await f.visit(null,path)).status,503)
  assert.equal((await f.visit(null,work.media,'POST')).status,503)
  // 举报入口已移除：请求不再生效，作品保持可见，也不写入举报记录。
  assert.equal((await f.visit(601,work.path+'/report','POST',{reason:'举报测试'})).status,404)
  const state=async()=>(await (await f.visit(601,work.path)).json()).works[0].moderation_state
  assert.equal(await state(),'visible')
  assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='image_reports'").get().n,0)
  assert.equal((await f.visit(601,work.path+'/moderation','PUT',{action:'restore'})).status,400)
  db.exec('DELETE FROM chat_members WHERE user_id=601')
  assert.equal((await f.visit(601,work.path+'/prompt')).status,404)
  assert.equal((await f.visit(601,work.media)).status,200)
  assert.equal((await f.visit(601,work.path+'/moderation','PUT',{action:'remove'})).status,200)
  assert.equal((await f.visit(null,work.media)).status,404)
  assert.equal((await f.visit(604,work.path+'/prompt')).status,404)
})

function queue(f,uid,group=101,size='1024x1024') {
  const db=f.DB.sqlite,id=`queued-${uid}`
  db.prepare('INSERT OR IGNORE INTO users(id,username,created_at,updated_at) VALUES(?,?,1,1)').run(uid,`member${uid}`)
  db.prepare('INSERT OR IGNORE INTO chat_members(group_id,user_id,joined_at) VALUES(?,?,10)').run(group,uid)
  db.prepare(`INSERT INTO image_jobs(id,group_id,requester_id,requester_joined_at,requester_epoch,idempotency_key,request_hash,prompt,size,purpose,space_version,policy_snapshot,status,created_at,expires_at)
    SELECT ?,m.group_id,m.user_id,m.joined_at,m.realtime_epoch,?,?,'test',?,'creation',s.version,s.policy,'queued',unixepoch(),unixepoch()+600
    FROM chat_members m JOIN image_spaces s ON s.group_id=m.group_id WHERE m.group_id=? AND m.user_id=?`).run(id,id,id,size,group,uid)
  return id
}

test('跨群共享一个并发位，竞争时不重复发送，跳过队首 41 个不匹配任务',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  db.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10)')
  await register(f,[101,102])
  for(let i=700;i<741;i++) queue(f,i,101,'512x512')
  queue(f,741);queue(f,742,102)
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async()=>{
    calls++
    assert.equal((await api.dispatchImageJobs(f.context,1)).processed,0)
    return image()
  }
  await Promise.all([api.dispatchImageJobs(f.context,1),api.dispatchImageJobs(f.context,1)])
  assert.equal(calls,1)
  assert.equal(db.prepare("SELECT count(*) AS n FROM image_jobs WHERE status='queued'").get().n,42)
  assert.equal(f.objects.size,2)
})

test('多端相同幂等键只建一单，跨群最多运行一单、等待一单，禁言后不能提交',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  db.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10)')
  await register(f,[101,102])
  const submit=(key,group=101,prompt='test')=>f.visit(604,`/chat/groups/${group}/image-jobs`,'POST',{prompt,size:'1024x1024',idempotency_key:key})
  db.exec('UPDATE users SET silenced=1 WHERE id=604')
  assert.equal((await submit('silenced-key')).status,403)
  db.exec('UPDATE users SET silenced=0 WHERE id=604')
  const replies=[]
  f.env.PUBLIC_BOT_CALLBACK=async()=>{
    if (replies.length) return image()
    for(const res of await Promise.all([submit('two-keys',102),submit('third-key')])) replies.push(res.status)
    return image()
  }
  const pair=await Promise.all([submit('first-key'),submit('first-key')])
  const jobs=await Promise.all(pair.map(r=>r.json()))
  await Promise.all(f.tasks)
  assert.equal(jobs[0].job.id,jobs[1].job.id)
  assert.deepEqual(replies.sort(),[202,409])
  assert.equal((await submit('first-key',101,'changed')).status,409)

})

test('群并发 4、全站 8，资源仍有空位也不能超额领取',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  db.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10)')
  for(const host of ['one','two','three'])await register(f,[101,102],host)
  db.exec('UPDATE image_providers SET max_concurrency=4')
  const providers=db.prepare('SELECT * FROM image_providers ORDER BY id').all()
  const claim=async (uid,group,p)=>api.claimImageJob(f.DB,{id:queue(f,uid,group)},providers[p],Math.floor(Date.now()/1000))
  for(let i=0;i<4;i++) assert.ok(await claim(700+i,101,0))
  assert.equal(await claim(704,101,2),null)
  for(let i=0;i<4;i++) assert.ok(await claim(710+i,102,1))
  assert.equal(await claim(714,102,2),null)
  assert.equal(db.prepare("SELECT count(*) AS n FROM image_jobs WHERE status='running'").get().n,8)
})

test('按今日派发次数在 A、B、A、B 之间分摊，只有 B 完成时才派第四单',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  for(const host of ['first','second'])await register(f,[101],host)
  const [a,b]=db.prepare('SELECT * FROM image_providers ORDER BY id').all()
  db.prepare('UPDATE image_providers SET max_concurrency=2 WHERE id=?').run(a.id)
  for(let i=0;i<4;i++)queue(f,700+i)
  const first=Promise.withResolvers(),second=Promise.withResolvers(),calls=[]
  f.env.PUBLIC_BOT_CALLBACK=async url=>{
    const label=url.startsWith(a.endpoint+'/')?'A':'B'
    calls.push(label)
    if(calls.length===3)second.resolve()
    if(calls.length===4)first.resolve()
    await (label==='A'?first.promise:second.promise)
    return image()
  }
  await api.dispatchImageJobs(f.context,4)
  assert.deepEqual(calls,['A','B','A','B'])
  for(const p of [a,b])assert.equal(db.prepare('SELECT dispatch_count FROM image_providers WHERE id=?').get(p.id).dispatch_count,2)
})

test('无效结果不改派，三次技术故障暂停五分钟，单次试探失败翻倍再成功恢复',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  await register(f)
  for(let i=0;i<6;i++)queue(f,700+i)
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async()=>{calls++;return calls>=5?image():Response.json({data:[]})}
  const state=()=>db.prepare('SELECT * FROM image_providers').get()
  await api.dispatchImageJobs(f.context)
  assert.equal(calls,3)
  assert.equal(state().cooldown_seconds,300)
  for(const delay of [600,0]) {
    db.exec('UPDATE image_providers SET cooldown_until=unixepoch()-1')
    await Promise.all([api.dispatchImageJobs(f.context,1),api.dispatchImageJobs(f.context,1)])
    assert.equal(state().cooldown_seconds,delay)
  }
  assert.equal(calls,5)
  assert.equal(state().cooldown_until,null)
  assert.equal(f.objects.size,2)
})

test('尺寸可不指定：不带 size 的任务派给任何服务且出站不发 size；未配置尺寸的服务接收任意尺寸',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  await register(f)
  const bodies=[]
  f.env.PUBLIC_BOT_CALLBACK=async(url,options)=>{bodies.push(JSON.parse(options.body));return image()}
  // 不带 size 字段提交。
  const res=await f.visit(604,'/chat/groups/101/image-jobs','POST',{prompt:'随便画',idempotency_key:crypto.randomUUID()})
  assert.equal(res.status,202,await res.clone().text())
  await Promise.all(f.tasks.splice(0))
  const job=db.prepare("SELECT size,status FROM image_jobs WHERE prompt='随便画'").get()
  assert.deepEqual([job.size,job.status],['','succeeded'])
  assert.equal('size' in bodies[0],false)
  // 服务改为不限尺寸后，3:4 · 4K 也能派过去，并原样带上 size。
  const id=db.prepare('SELECT id FROM image_providers').get().id
  assert.equal((await f.request(`/${id}`,'PATCH',{sizes:[]})).status,200)
  assert.equal(db.prepare('SELECT sizes FROM image_providers').get().sizes,'[]')
  queue(f,710,101,'3072x4096')
  await api.dispatchImageJobs(f.context)
  assert.equal(db.prepare("SELECT status FROM image_jobs WHERE id='queued-710'").get().status,'succeeded')
  assert.equal(bodies.at(-1).size,'3072x4096')
  // 有不限尺寸的服务时，能力接口返回 null：界面不禁用任何组合。
  const caps=await (await f.visit(604,'/chat/groups/101/image-space')).json()
  assert.equal(caps.sizes,null)
})

test('上游 4xx 明确拒绝：任务失败但立即释放并发位，排队的下一单马上开始；5xx 仍占位',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  const id=await register(f)
  queue(f,701);queue(f,702)
  const statuses=[400,200]
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async()=>{
    const status=statuses[calls++]
    return status===200 ? image() : Response.json({error:{message:'upstream says no',type:'invalid_request_error'}},{status})
  }
  await api.dispatchImageJobs(f.context)
  const first=db.prepare("SELECT status,holds_provider_slot FROM image_jobs WHERE id='queued-701'").get()
  assert.equal(first.status,'failed')
  assert.equal(first.holds_provider_slot,0)
  assert.equal(calls,2)
  assert.equal(db.prepare("SELECT status FROM image_jobs WHERE id='queued-702'").get().status,'succeeded')
  // 拒绝不计入连续故障，不会把服务送进冷却。
  assert.equal(db.prepare('SELECT consecutive_failures,cooldown_until FROM image_providers WHERE id=?').get(id).consecutive_failures,0)
  queue(f,703);queue(f,704)
  statuses.push(503,200)
  await api.dispatchImageJobs(f.context)
  assert.equal(db.prepare("SELECT holds_provider_slot FROM image_jobs WHERE id='queued-703'").get().holds_provider_slot,1)
  assert.equal(db.prepare("SELECT status FROM image_jobs WHERE id='queued-704'").get().status,'queued')
  assert.equal(calls,3)
})

test('发送后租约失效，迟到结果不发布，重复补偿不会自动重发',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  await register(f)
  queue(f,700)
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async()=>{
    calls++
    db.exec('UPDATE image_jobs SET lease_until=unixepoch()-1')
    await api.dispatchImageJobs(f.context)
    return image()
  }
  await api.dispatchImageJobs(f.context)
  await api.dispatchImageJobs(f.context)
  const job=db.prepare('SELECT * FROM image_jobs').get()
  assert.equal(calls,1)
  assert.equal(job.status,'failed')
  assert.equal(job.holds_provider_slot,1)
  assert.equal(f.objects.size,0)
})

test('显式双并发：同人跨群同时两单，第三单等待，空位释放后自动接续；活动列表仅本人可见',async t=>{
  const f=fixture(t),db=f.DB.sqlite
  f.env.IMAGE_SPACE_USER_CONCURRENCY='2'
  db.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10)')
  await register(f,[101,102])
  db.exec('UPDATE image_providers SET max_concurrency=4')
  const submit=group=>f.visit(604,`/chat/groups/${group}/image-jobs`,'POST',{prompt:'private prompt',size:'1024x1024',idempotency_key:crypto.randomUUID()})
  let calls=0, peak=0
  const gates=[]
  f.env.PUBLIC_BOT_CALLBACK=async()=>{
    calls++
    peak=Math.max(peak,db.prepare("SELECT count(*) n FROM image_jobs WHERE status='running'").get().n)
    if(calls<3) await new Promise(resolve=>gates.push(resolve))
    return image()
  }
  for(const group of [101,102]) {
    assert.equal((await submit(group)).status,202)
    for(let i=0;i<100 && gates.length<group-100;i++)await new Promise(r=>setTimeout(r,5))
    assert.equal(gates.length,group-100)
  }
  assert.equal((await submit(101)).status,202)
  assert.equal((await submit(102)).status,409)
  const state=await (await f.visit(604,'/image-jobs')).json()
  assert.equal(state.max_running,2)
  assert.deepEqual(state.jobs.map(j=>j.status).sort(),['queued','running','running'])
  assert.ok(!JSON.stringify(state).includes('private prompt'))
  assert.deepEqual((await (await f.visit(601,'/image-jobs')).json()).jobs,[])
  gates[0]()
  await f.tasks[0]
  gates[1]()
  await Promise.all(f.tasks)
  assert.equal(peak,2)
  assert.equal(calls,3)
  assert.equal(db.prepare("SELECT count(*) n FROM image_jobs WHERE status='succeeded'").get().n,3)
})

test('缩略图写入失败时回收两个对象，不发布残缺作品',async t=>{
  const f=fixture(t)
  await register(f)
  queue(f,700)
  const put=f.env.BUCKET.put
  f.env.BUCKET.put=async(...args)=>{const item=await put(...args);if(f.objects.size===2)throw Error('storage');return item}
  f.env.PUBLIC_BOT_CALLBACK=async()=>image()
  await api.dispatchImageJobs(f.context)
  assert.equal(f.DB.sqlite.prepare('SELECT status FROM image_jobs').get().status,'failed')
  assert.equal(f.objects.size,0)
})
