import assert from 'node:assert/strict'
import test from 'node:test'
import { fixture, image } from './group-image-space-job-fixture.mjs'

// 604 是作者；601 是同群另一成员。两个群各发布作品，用来验证跨群收藏室和按群复核。
async function setup(t) {
  const f=fixture(t), db=f.DB.sqlite
  db.exec(`INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(102,604,10),(101,601,10),(102,601,10);
    INSERT INTO users(id,username,created_at,updated_at) VALUES(605,'third',1,1);
    INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(101,605,10)`)
  const created=await f.request('','POST',{endpoint:'https://images.example.com/v1',model:'m',api_key:'{{SECRET_8jokgd7m}}',sizes:['1024x1024'],acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  const {provider}=await created.json()
  for (const g of [101,102]) assert.equal((await f.request(`/${provider.id}/groups/${g}`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  f.env.PUBLIC_BOT_CALLBACK=async()=>image()
  const publish=async(group,prompt)=>{
    const res=await f.visit(604,`/chat/groups/${group}/image-jobs`,'POST',{prompt,size:'1024x1024',idempotency_key:crypto.randomUUID()})
    assert.equal(res.status,202,await res.clone().text())
    await Promise.all(f.tasks.splice(0))
    const {job}=await res.json()
    const row=db.prepare('SELECT work_id,published_at FROM image_jobs WHERE id=?').get(job.id)
    // 让发布时间可区分，排序断言才稳定。
    db.prepare('UPDATE image_jobs SET published_at=? WHERE work_id=?').run(1000+db.prepare("SELECT COUNT(*) n FROM image_jobs WHERE work_id IS NOT NULL").get().n,row.work_id)
    return row.work_id
  }
  const a=await publish(101,'作品A 原文'), b=await publish(101,'作品B 原文'), c=await publish(102,'作品C 原文')
  const wall=(uid,qs='')=>f.visit(uid,`/chat/groups/101/image-works${qs}`).then(r=>r.json())
  const tap=(uid,group,work,kind,on=true)=>f.visit(uid,`/chat/groups/${group}/image-works/${work}/${kind}`,on?'PUT':'DELETE')
  return {f,db,a,b,c,wall,tap}
}

test('爱心与收藏：计数准确、重复点击幂等、取消后回退；不能给自己点爱心',async t=>{
  const {a,b,wall,tap}=await setup(t)
  assert.equal((await tap(604,101,a,'like')).status,400)
  for (let i=0;i<2;i++) assert.equal((await tap(601,101,a,'like')).status,200)
  const liked=await (await tap(605,101,a,'like')).json()
  assert.deepEqual(liked,{favorite_count:0,like_count:2,favorited:false,liked:true})
  assert.equal((await tap(601,101,b,'favorite')).status,200)
  // 作者可以收藏自己的作品。
  assert.equal((await tap(604,101,b,'favorite')).status,200)
  const view=(await wall(601)).works
  const byId=Object.fromEntries(view.map(w=>[w.work_id,w]))
  assert.equal(byId[a].like_count,2); assert.equal(byId[a].liked,true); assert.equal(byId[a].favorited,false)
  assert.equal(byId[b].favorite_count,2); assert.equal(byId[b].favorited,true)
  const undone=await (await tap(601,101,a,'like',false)).json()
  assert.equal(undone.like_count,1)
  assert.equal((await (await tap(601,101,a,'like',false)).json()).like_count,1)
})

test('作品墙排序：最新、收藏最多、爱心最多，计数相同按发布时间，翻页游标包含排序键',async t=>{
  const {f,db,a,b,wall,tap}=await setup(t)
  assert.deepEqual((await wall(601)).works.map(w=>w.work_id),[b,a])
  await tap(601,101,a,'like'); await tap(605,101,a,'like')
  await tap(601,101,b,'favorite')
  assert.deepEqual((await wall(601,'?sort=likes')).works.map(w=>w.work_id),[a,b])
  assert.deepEqual((await wall(601,'?sort=favorites')).works.map(w=>w.work_id),[b,a])
  for (const qs of ['?sort=bogus','?sort=likes&before=1.2'])
    assert.equal((await f.visit(601,`/chat/groups/101/image-works${qs}`)).status,400)
  // 按爱心翻页：第一页 1 条时游标带上计数，第二页接着给出剩下的作品。
  db.exec(`UPDATE image_jobs SET like_count=like_count WHERE 1`)
  const all=(await wall(601,'?sort=likes')).works
  const cursor=`${all[0].like_count}.${all[0].published_at}.${all[0].work_id}`
  assert.deepEqual((await wall(601,`?sort=likes&before=${cursor}`)).works.map(w=>w.work_id),[b])
})

test('「我的创作」只列本人作品；列表只附本人提示词，详情给有阅读权的人完整提示词',async t=>{
  const {a,b,wall,f}=await setup(t)
  const mine=(await wall(604,'?mine=1')).works
  assert.deepEqual(mine.map(w=>w.work_id).sort(),[a,b].sort())
  assert.ok(mine.every(w=>w.mine&&w.prompt))
  assert.deepEqual((await wall(601,'?mine=1')).works,[])
  const list=(await wall(601)).works
  assert.ok(list.every(w=>w.prompt===null))
  const detail=(await (await f.visit(601,`/chat/groups/101/image-works/${a}`)).json()).works[0]
  assert.equal(detail.prompt,'作品A 原文')
})

test('收藏室跨群合并，按收藏时间倒序；退群、作品下架后自动隐藏，不泄露原文',async t=>{
  const {db,a,c,tap,f}=await setup(t)
  await tap(601,101,a,'favorite')
  db.exec('UPDATE image_work_reactions SET created_at=created_at-5')
  await tap(601,102,c,'favorite')
  const room=await (await f.visit(601,'/image-favorites')).json()
  assert.deepEqual(room.works.map(w=>[w.work_id,w.group_id]),[[c,102],[a,101]])
  assert.ok(room.works.every(w=>w.favorited&&w.prompt===null&&w.group_name))
  assert.equal((await (await f.visit(604,'/image-favorites')).json()).works.length,0)
  db.exec('DELETE FROM chat_members WHERE group_id=102 AND user_id=601')
  assert.deepEqual((await (await f.visit(601,'/image-favorites')).json()).works.map(w=>w.work_id),[a])
  db.prepare("UPDATE image_jobs SET moderation_state='removed' WHERE work_id=?").run(a)
  assert.deepEqual((await (await f.visit(601,'/image-favorites')).json()).works,[])
  // 无阅读权时不能点爱心或收藏。
  assert.equal((await tap(601,102,c,'like')).status,404)
})
