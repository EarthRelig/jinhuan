import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash, createHmac } from 'node:crypto'
import { api, fixture, PNG } from './group-image-space-job-fixture.mjs'

const hash = token => createHash('sha256').update(token).digest('hex')
const hmac = (key,body) => createHmac('sha256',key).update(body).digest('hex')
const job = (f,id) => f.DB.sqlite.prepare('SELECT * FROM image_jobs WHERE id=?').get(id)
function register(f, {owner=604, group=101, botId=615}={}) {
  const id=crypto.randomUUID(), token='jhb_'+botId.toString(16).padStart(64,'0'), keyVersion=crypto.randomUUID()
  f.DB.sqlite.prepare(`INSERT INTO users(id,username,name,kind,created_at,updated_at) VALUES(?,?,?,'bot',1,1)`).run(botId,'bot_'+botId,'画师 '+botId)
  f.DB.sqlite.prepare(`INSERT OR IGNORE INTO chat_members(group_id,user_id,joined_at) VALUES(?,?,10)`).run(group,owner)
  f.DB.sqlite.prepare(`INSERT INTO chat_bot_installations(id,group_id,bot_id,created_by,token_hash,key_version,callback_url,created_at)
    VALUES(?,?,?,?,?,?,?,1)`).run(id,group,botId,owner,hash(token),keyVersion,'https://bot.example/inbox')
  return {id,token,keyVersion}
}
function setup(t) {
  const f=fixture(t), install=register(f), events=[]
  f.env.CHAT_BOT_WEBHOOK_KEY='offline-callback-key'
  f.env.PUBLIC_BOT_CALLBACK=async (url,opts)=>{
    assert.equal(url,'https://bot.example/inbox')
    const event=JSON.parse(opts.body)
    const secret=hmac(f.env.CHAT_BOT_WEBHOOK_KEY,'jinhuan-chat-bot:'+install.id+':'+install.keyVersion)
    assert.equal(opts.headers['x-jinhuan-event'],event.event_id)
    assert.equal(opts.headers['x-jinhuan-signature'],'sha256='+hmac(secret,opts.headers['x-jinhuan-timestamp']+'.'+opts.body))
    events.push(event)
    return new Response(null,{status:202})
  }
  const createBody={kind:'bot',bot_installation_id:install.id,sizes:['1024x1024'],acknowledgements:{self_paid:true,prompt_to_provider:true}}
  return {f,install,events,createBody}
}
async function botProvider(f,body){
  const created=await f.request('','POST',body)
  assert.equal(created.status,201,await created.clone().text())
  const data=await created.json()
  assert.deepEqual(Object.keys(data),['provider'])
  assert.equal(data.provider.kind,'bot')
  const {id}=data.provider
  assert.equal((await f.request(`/${id}/groups/101`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${id}`,'PATCH',{paused:false})).status,200)
  return data.provider
}
async function queue(f,provider){
  const input={prompt:'line one\nline two',size:'1024x1024'}
  const res=provider ? await f.request(`/${provider.id}/test`,'POST',{...input,confirm_cost:true})
    : await f.visit(604,'/chat/groups/101/image-jobs','POST',{...input,idempotency_key:crypto.randomUUID()})
  assert.equal(res.status,202,await res.clone().text())
  await Promise.all(f.tasks)
  return (await res.json()).job.id
}
const png={body:PNG,type:'image/png'}

test('仅可绑定本人已启用的回调，凭证不返回；只能共享到本人所在且已开通的群',async t=>{
  const {f,install,createBody}=setup(t)
  const foreign=register(f,{owner:601,botId:616})
  f.DB.sqlite.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10)')
  assert.deepEqual(await (await f.request('/bot-installations')).json(),{bots:[{id:install.id,group_id:101,name:'画师 615'}]})
  assert.equal((await f.request('','POST',{...createBody,bot_installation_id:foreign.id})).status,403)
  const provider=await botProvider(f,createBody)
  // 主人在 102 群：可以把登记在 101 群的机器人共享过去。
  assert.equal((await f.request(`/${provider.id}/groups/102`,'PUT',{shared:true})).status,200)
  assert.equal(await api.imageProviderGrantIsActive(f.context,provider.id,102),true)
  // 主人不在的群、未开通的群不行。
  f.DB.sqlite.exec("INSERT INTO chat_groups(id,name,created_at) VALUES(103,'other',1)")
  assert.equal((await f.request(`/${provider.id}/groups/103`,'PUT',{shared:true})).status,403)
  assert.equal((await f.request('','POST',createBody)).status,403)
  assert.equal((await f.request(`/${provider.id}`,'DELETE')).status,200)
  assert.equal(f.DB.sqlite.prepare('SELECT token_hash FROM chat_bot_installations WHERE id=?').get(install.id).token_hash,hash(install.token))
  f.DB.sqlite.prepare('UPDATE chat_bot_installations SET enabled=0 WHERE id=?').run(install.id)
  assert.deepEqual(await (await f.request('/bot-installations')).json(),{bots:[]})
})

test('回调沿用签名、不泄露用户身份，回图经过安装及事件鉴权',async t=>{
  const {f,install,events,createBody}=setup(t)
  const other=register(f,{botId:616}), provider=await botProvider(f,createBody)
  const id=await queue(f)
  assert.equal(events.length,1)
  const ev=events[0], event=ev.event_id
  assert.deepEqual(ev,{type:'image.generate',event_id:job(f,id).event_id,job_id:id,prompt:'line one\nline two',size:'1024x1024'})
  assert.equal(job(f,id).provider_id,provider.id)
  assert.ok(job(f,id).sent_at)
  assert.equal((await f.botReply(install.id,other.token,id,'result',{event,...png})).status,401)
  assert.equal((await f.botReply(other.id,other.token,id,'result',{event,...png})).status,409)
  assert.equal((await f.botReply(install.id,install.token,id,'heartbeat')).status,400)
  assert.equal((await f.botReply(install.id,install.token,id,'heartbeat',{event:crypto.randomUUID()})).status,409)
  assert.equal((await f.botReply(install.id,install.token,id,'heartbeat',{event})).status,200)
  assert.equal((await f.botReply(install.id,install.token,id,'result',{event,type:'text/plain',body:'x'})).status,415)
  const done=await f.botReply(install.id,install.token,id,'result',{event,...png})
  assert.equal(done.status,200,await done.clone().text())
  assert.equal((await done.json()).status,'succeeded')
  assert.ok(job(f,id).work_id)
  assert.ok(f.objects.has(job(f,id).thumb_key))
  assert.equal((await f.botReply(install.id,install.token,id,'result',{event,...png})).status,409)
  assert.equal(f.objects.size,2)
})

test('登记在 101 群的机器人共享到 102 群后，102 群成员生图由它出图并发布到 102 群；主人退出登记群后停用',async t=>{
  const {f,install,events,createBody}=setup(t)
  f.DB.sqlite.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10)')
  const provider=await botProvider(f,createBody)
  assert.equal((await f.request(`/${provider.id}/groups/102`,'PUT',{shared:true})).status,200)
  const res=await f.visit(604,'/chat/groups/102/image-jobs','POST',{prompt:'跨群',size:'1024x1024',idempotency_key:crypto.randomUUID()})
  assert.equal(res.status,202,await res.clone().text())
  await Promise.all(f.tasks)
  const id=(await res.json()).job.id
  assert.equal(events.length,1)
  assert.equal(job(f,id).group_id,102)
  assert.equal(job(f,id).provider_id,provider.id)
  const done=await f.botReply(install.id,install.token,id,'result',{event:events[0].event_id,...png})
  assert.equal(done.status,200,await done.clone().text())
  assert.ok(job(f,id).work_id)
  // 主人退出登记群：安装失效，102 群也不再派单。
  f.DB.sqlite.exec('DELETE FROM chat_members WHERE group_id=101 AND user_id=604')
  assert.equal(await api.imageProviderGrantIsActive(f.context,provider.id,102),false)
  const again=await f.visit(604,'/chat/groups/102/image-jobs','POST',{prompt:'跨群2',size:'1024x1024',idempotency_key:crypto.randomUUID()})
  assert.equal(again.status,202)
  await Promise.all(f.tasks)
  assert.equal(events.length,1)
  assert.equal(job(f,(await again.json()).job.id).status,'queued')
})

test('凭证轮换、撤回授权、无效图片及测试不上墙',async t=>{
  const {f,install,events,createBody}=setup(t)
  const provider=await botProvider(f,createBody)
  const invalid=await queue(f)
  const event=events.at(-1).event_id
  const garbage=await f.botReply(install.id,install.token,invalid,'result',{event,type:'image/png',body:new Uint8Array([1,2,3])})
  assert.equal((await garbage.json()).status,'failed')
  const testId=await queue(f,provider)
  const event2=events.at(-1).event_id, nextToken='jhb_'+'a'.repeat(64)
  f.DB.sqlite.prepare('UPDATE chat_bot_installations SET token_hash=?,key_version=? WHERE id=?').run(hash(nextToken),crypto.randomUUID(),install.id)
  assert.equal((await f.botReply(install.id,install.token,testId,'result',{event:event2,...png})).status,401)
  assert.equal((await f.botReply(install.id,nextToken,testId,'result',{event:event2,...png})).status,200)
  assert.equal(job(f,testId).status,'succeeded')
  assert.equal(job(f,testId).work_id,null)
  assert.equal(f.objects.size,0)
  // 重新读取签名版本后，新任务继续正常发到同一回调。
  install.keyVersion=f.DB.sqlite.prepare('SELECT key_version FROM chat_bot_installations WHERE id=?').get(install.id).key_version
  const id=await queue(f)
  const event3=events.at(-1).event_id
  const put=f.env.BUCKET.put
  f.env.BUCKET.put=async (...args)=>{
    f.DB.sqlite.prepare('UPDATE chat_bot_installations SET enabled=0 WHERE id=?').run(install.id)
    return put(...args)
  }
  assert.equal((await f.botReply(install.id,nextToken,id,'result',{event:event3,...png})).status,409)
  assert.equal(job(f,id).work_id,null)
  assert.equal(f.objects.size,0)
})

test('回调只回 200 的旧版机器人：立即失败、释放并发位，记为不支持生图',async t=>{
  const {f,createBody}=setup(t)
  const provider=await botProvider(f,createBody)
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async ()=>{calls++; return Response.json({ok:true})}
  const first=await queue(f)
  assert.equal(calls,1)
  assert.equal(job(f,first).status,'failed')
  assert.equal(job(f,first).holds_provider_slot,0)
  const attempt=f.DB.sqlite.prepare('SELECT outcome,reason,detail FROM image_job_attempts WHERE job_id=?').get(first)
  assert.deepEqual({...attempt},{outcome:'refused',reason:'bot_unsupported',detail:'回调未返回 202'})
  // 并发位已释放：下一单能马上派出。
  const second=await queue(f)
  assert.equal(calls,2)
  assert.equal(job(f,second).status,'failed')
  assert.equal(f.DB.sqlite.prepare("SELECT COUNT(*) n FROM image_jobs WHERE provider_id=? AND (status='running' OR holds_provider_slot=1)").get(provider.id).n,0)
})

test('回调失败不重发，失联占用并发位直到维护者确认停止',async t=>{
  const {f,install,createBody}=setup(t)
  const provider=await botProvider(f,createBody)
  let calls=0
  f.env.PUBLIC_BOT_CALLBACK=async ()=>{calls++; return new Response(null,{status:500})}
  const failed=await queue(f)
  assert.equal(job(f,failed).status,'failed')
  assert.equal(job(f,failed).holds_provider_slot,1)
  const next=await queue(f)
  assert.equal(calls,1)
  assert.equal(job(f,next).status,'queued')
  assert.equal((await f.request(`/${provider.id}/jobs/${failed}/release`,'POST',{confirmed_stopped:false})).status,400)
  f.env.PUBLIC_BOT_CALLBACK=async ()=>{calls++; return new Response(null,{status:202})}
  // 释放后立即派单，不等每分钟的定时调度。
  const before=f.tasks.length
  assert.equal((await f.request(`/${provider.id}/jobs/${failed}/release`,'POST',{confirmed_stopped:true})).status,200)
  assert.ok(f.tasks.length>before || calls===2, '释放后应当触发一次派单')
  await Promise.all(f.tasks)
  await new Promise(resolve=>setTimeout(resolve,50))
  assert.equal(calls,2)
  assert.equal(job(f,next).status,'running')
  await Promise.all([api.dispatchImageJobs(f.context),api.dispatchImageJobs(f.context)])
  assert.equal(calls,2)
  f.DB.sqlite.prepare('UPDATE image_jobs SET lease_until=unixepoch()-1 WHERE id=?').run(next)
  await api.dispatchImageJobs(f.context)
  assert.equal(job(f,next).holds_provider_slot,1)
  assert.equal((await f.botReply(install.id,install.token,next,'result',{event:job(f,next).event_id,...png})).status,409)
  assert.equal(calls,2)
})

test('生图总开关默认关闭，旧页面、渠道测试和作品入口都不可用',async t=>{
  const {f,events,createBody}=setup(t)
  const provider=await botProvider(f,createBody)
  const base='/chat/groups/101'
  const caps=async()=> (await f.visit(604,base+'/image-space')).json()
  assert.equal((await caps()).enabled,true)
  delete f.env.IMAGE_SPACE_ENABLED
  const disabled=await caps()
  assert.equal(disabled.enabled,false)
  assert.equal(disabled.can_create,false)
  assert.equal(disabled.can_read_details,false)
  assert.equal((await f.visit(604,base+'/image-jobs','POST',{prompt:'test',idempotency_key:crypto.randomUUID()})).status,503)
  assert.equal((await f.request(`/${provider.id}/test`,'POST',{prompt:'test',confirm_cost:true})).status,503)
  assert.equal((await f.request('')).status,503)
  assert.equal((await f.visit(601,'/admin/image-spaces/101','PUT',{policy:'members_only',enabled:false})).status,503)
  for(const path of [base+'/image-works',base+'/image-personas','/image-favorites']) {
    assert.equal((await f.visit(604,path)).status,404,path)
  }
  assert.equal(f.DB.sqlite.prepare('SELECT count(*) n FROM image_jobs').get().n,0)
  assert.equal(events.length,0)
  f.env.IMAGE_SPACE_ENABLED='true'
  assert.equal((await caps()).enabled,false)
  f.env.IMAGE_SPACE_ENABLED='1'
  assert.equal((await caps()).enabled,true)
})

test('下架后只收尾已发出的机器人任务，取消排队任务，原图恢复开放后才可读',async t=>{
  const {f,install,events,createBody}=setup(t)
  const provider=await botProvider(f,createBody)
  f.DB.sqlite.exec('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10)')
  assert.equal((await f.request(`/${provider.id}/groups/102`,'PUT',{shared:true})).status,200)
  const res=await f.visit(604,'/chat/groups/102/image-jobs','POST',{prompt:'public',size:'1024x1024',idempotency_key:crypto.randomUUID()})
  assert.equal(res.status,202)
  await Promise.all(f.tasks)
  const id=(await res.json()).job.id, event=events[0].event_id
  const pending=await queue(f,provider)
  assert.equal(job(f,pending).status,'queued')
  f.env.IMAGE_SPACE_ENABLED='0'
  assert.equal((await f.botReply(install.id,install.token,id,'heartbeat',{event})).status,200)
  assert.equal((await f.botReply(install.id,install.token,id,'result',{event,...png})).status,200)
  assert.equal(job(f,id).status,'succeeded')
  const media='/image-works/'+job(f,id).work_id+'/media'
  assert.equal((await f.visit(null,media)).status,404)
  assert.equal((await api.dispatchImageJobs(f.context)).processed,0)
  assert.equal(job(f,pending).status,'cancelled')
  f.env.IMAGE_SPACE_ENABLED='1'
  assert.equal((await f.visit(null,media)).status,200)
  assert.equal((await api.dispatchImageJobs(f.context)).processed,0)
  assert.equal(events.length,1)
})

test('关闭期间定时调度取消已领未发的任务，已发送后失联的任务仍保护并发位',async t=>{
  const {f,createBody,events}=setup(t)
  const provider=await botProvider(f,createBody)
  const unsent=await queue(f)
  // 模拟领取成功、尚未写入发送标记的瞬间。
  f.DB.sqlite.prepare('UPDATE image_jobs SET sent_at=NULL WHERE id=?').run(unsent)
  f.env.IMAGE_SPACE_ENABLED='0'
  await api.runImageSpaceCron(f.env)
  assert.equal(job(f,unsent).status,'cancelled')
  assert.equal(job(f,unsent).lease_token,null)
  assert.equal(job(f,unsent).holds_provider_slot,0)
  f.env.IMAGE_SPACE_ENABLED='1'
  const sent=await queue(f,provider)
  f.env.IMAGE_SPACE_ENABLED='0'
  await api.runImageSpaceCron(f.env)
  assert.equal(job(f,sent).status,'running')
  f.DB.sqlite.prepare('UPDATE image_jobs SET lease_until=unixepoch()-1 WHERE id=?').run(sent)
  await api.runImageSpaceCron(f.env)
  assert.equal(job(f,sent).status,'failed')
  assert.equal(job(f,sent).holds_provider_slot,1)
  assert.equal(events.length,2)
})
