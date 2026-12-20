import assert from 'node:assert/strict'
import test from 'node:test'
import { fixture, image, PNG } from './group-image-space-job-fixture.mjs'

// 604 发起生图；601、605 是同群成员，被画进画面。
async function setup(t, {edits=true}={}) {
  const f=fixture(t), db=f.DB.sqlite
  db.exec(`UPDATE users SET nick='小满' WHERE id=601;
    INSERT INTO users(id,username,nick,created_at,updated_at) VALUES(605,'wind','晚风',1,1),(606,'outsider','路人',1,1);
    INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(101,601,10),(101,605,10),(102,606,10)`)
  // 给 601 一个站内头像。
  const avatarKey='a/2026/12/'+'ab'.repeat(12)+'.png'
  await f.env.BUCKET.put(avatarKey,PNG,{httpMetadata:{contentType:'image/png'}})
  db.prepare('UPDATE users SET avatar=? WHERE id=601').run('/img/'+avatarKey)
  const created=await f.request('','POST',{endpoint:'https://images.example.com/v1',model:'m',api_key:'{{SECRET_8jokgd7m}}',sizes:[],supports_image_edits:edits,acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  const {provider}=await created.json()
  assert.equal((await f.request(`/${provider.id}/groups/101`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  const calls=[]
  f.env.PUBLIC_BOT_CALLBACK=async(url,options)=>{calls.push({url,body:options.body,type:options.headers['content-type']});return image()}
  const base='/chat/groups/101/image-personas'
  const put=(uid,target,body)=>f.visit(uid,`${base}/${target}`,'PUT',body)
  const submit=async(prompt,extra={})=>{
    const res=await f.visit(604,'/chat/groups/101/image-jobs','POST',{prompt,idempotency_key:crypto.randomUUID(),...extra})
    assert.equal(res.status,202,await res.clone().text())
    await Promise.all(f.tasks.splice(0))
    return (await res.json()).job.id
  }
  return {f,db,base,put,submit,calls}
}

test('只能本人编辑自己的画像；他人和管理员不能代改；外号去重并与他人冲突时拒绝',async t=>{
  const {f,db,base,put}=await setup(t)
  assert.equal((await put(601,601,{aliases:['满满','  满满 '],look:'圆脸，黑框眼镜',memory:'爱喝奶茶'})).status,200)
  // 别人改别人的画像一律拒绝。
  assert.equal((await put(604,601,{memory:'熬夜冠军'})).status,403)
  assert.equal((await put(605,601,{look:'x'})).status,403)
  const list=(await (await f.visit(604,base)).json()).personas
  const mine=list.find(p=>p.user_id===601)
  assert.deepEqual([mine.is_default,mine.name,mine.aliases,mine.look,mine.memory,mine.mine],[false,'小满',['满满'],'圆脸，黑框眼镜','爱喝奶茶',false])
  assert.equal(mine.usable_image,true)
  const self=(await (await f.visit(601,base)).json()).personas.find(p=>p.user_id===601)
  assert.equal(self.mine,true)
  // 外号与他人昵称/外号冲突、过短都拒绝。
  assert.equal((await put(605,605,{aliases:['满满']})).status,409)
  assert.equal((await put(605,605,{aliases:['小']})).status,400)
  db.exec('INSERT INTO chat_bans(group_id,user_id,created_at) VALUES(101,601,20)')
  assert.ok(!(await (await f.visit(604,base)).json()).personas.some(p=>p.user_id===601))
  assert.equal((await f.visit(606,base)).status,404)
})

test('提示词写名字或外号即识别：长名字优先、同人只算一次、可手动排除；附长相记忆与头像参考图走 images/edits',async t=>{
  const {f,put,submit,calls}=await setup(t)
  assert.equal((await put(601,601,{aliases:['满满'],look:'圆脸，黑框眼镜',memory:'爱喝奶茶'})).status,200)
  assert.equal((await put(605,605,{look:'高个子，短发'})).status,200)
  const preview=await (await f.visit(604,'/chat/groups/101/image-personas/match','POST',{prompt:'满满和晚风在窗边，小满在笑'})).json()
  assert.deepEqual(preview.matches.map(m=>[m.name,m.matched]),[['小满','满满'],['晚风','晚风']])
  await submit('满满和晚风在窗边喝奶茶')
  const call=calls.at(-1)
  assert.ok(call.url.endsWith('/images/edits'))
  const body=Buffer.from(call.body).toString('utf8')
  assert.ok(body.includes('【画面中的人物】') && body.includes('圆脸，黑框眼镜') && body.includes('高个子，短发') && body.includes('爱喝奶茶'))
  // 601 有头像，605 没有：只带 1 张人物参考图。
  assert.equal((body.match(/filename="reference-/g)||[]).length,1)
  // 作品墙上保存的是原提示词，不混入人物说明。
  const saved=f.DB.sqlite.prepare("SELECT prompt FROM image_jobs WHERE status='succeeded' ORDER BY created_at DESC LIMIT 1").get().prompt
  assert.equal(saved,'满满和晚风在窗边喝奶茶')
  // 手动排除后不再附带。
  await submit('满满一个人在看书',{exclude_personas:[601]})
  assert.ok(!Buffer.from(calls.at(-1).body).toString('utf8').includes('【画面中的人物】'))
})

test('专用形象图替换头像；不支持图片编辑的服务只收到文字说明',async t=>{
  const {f,db,base,put,submit,calls}=await setup(t,{edits:false})
  await put(601,601,{look:'圆脸'})
  const form=()=>{const x=new FormData();x.append('image',new File([PNG],'me.png',{type:'image/png'}));return x}
  assert.equal((await f.visitForm(605,`${base}/601/image`,form())).status,403)
  assert.equal((await f.visitForm(601,`${base}/601/image`,form())).status,200)
  const key=db.prepare('SELECT reference_key FROM image_member_personas WHERE user_id=601').get().reference_key
  assert.ok(f.objects.has(key))
  assert.equal((await f.visit(604,`${base}/601/image`)).status,200)
  assert.equal((await f.visit(606,`${base}/601/image`)).status,404)
  db.exec('UPDATE users SET disabled=1 WHERE id=601')
  assert.equal((await f.visit(604,`${base}/601/image`)).status,404)
  db.exec('UPDATE users SET disabled=0 WHERE id=601')
  await submit('小满在跑步')
  const call=calls.at(-1)
  assert.ok(call.url.endsWith('/images/generations'))
  assert.ok(JSON.parse(call.body).prompt.includes('长相：圆脸'))
  assert.ok(!JSON.parse(call.body).prompt.includes('参考图'))
  assert.equal((await f.visit(604,`${base}/601/image`,'DELETE')).status,403)
  assert.equal((await f.visit(601,`${base}/601/image`,'DELETE')).status,200)
  assert.equal(f.objects.has(key),false)
  assert.equal((await f.visit(604,`${base}/601`,'DELETE')).status,403)
  assert.equal((await f.visit(601,`${base}/601`,'DELETE')).status,200)
  // 删除编辑后的画像，成员回到默认画像。
  const back=(await (await f.visit(604,base)).json()).personas.find(p=>p.user_id===601)
  assert.deepEqual([back.is_default,back.look],[true,''])
})

test('非群员提交前被拦截，不会请求成员头像或派单',async t=>{
  const {f,db,calls}=await setup(t)
  db.prepare("UPDATE users SET avatar='https://cdn.linux.do/avatar.png' WHERE id=605").run()
  let pulls=0
  f.env.PUBLIC_LINK_FETCH=async()=>{pulls++;return new Response(PNG,{headers:{'content-type':'image/png'}})}
  const r=await f.visit(606,'/chat/groups/101/image-jobs','POST',{prompt:'晚风',idempotency_key:crypto.randomUUID()})
  assert.equal(r.status,404)
  assert.equal(pulls,0)
  assert.equal(calls.length,0)
})

test('默认画像：没人编辑的成员也能用名字和头像识别；外链头像经受控抓取作为参考图；匿名群不提供默认画像',async t=>{
  const {f,db,base,submit,calls}=await setup(t)
  // 605 用外链头像，601 用站内头像；都没有编辑过画像。
  db.prepare("UPDATE users SET avatar='https://cdn.linux.do/user_avatar/wind/144/1.png' WHERE id=605").run()
  const fetched=[]
  f.env.PUBLIC_LINK_FETCH=async(href)=>{fetched.push(href);return new Response(PNG,{status:200,headers:{'content-type':'image/png'}})}
  const list=(await (await f.visit(604,base)).json()).personas
  const byId=Object.fromEntries(list.map(p=>[p.user_id,p]))
  assert.deepEqual([byId[601].is_default,byId[601].name,byId[601].usable_image],[true,'小满',true])
  assert.deepEqual([byId[605].is_default,byId[605].name,byId[605].usable_image],[true,'晚风',true])
  assert.ok(!byId[606])
  await submit('小满和晚风在海边')
  const call=calls.at(-1), body=Buffer.from(call.body).toString('utf8')
  assert.ok(call.url.endsWith('/images/edits'))
  assert.equal((body.match(/filename="reference-/g)||[]).length,2)
  assert.ok(body.includes('「小满」') && body.includes('「晚风」') && body.includes('外貌参照第 2 张参考图'))
  assert.deepEqual(fetched,['https://cdn.linux.do/user_avatar/wind/144/1.png'])
  // 外链抓取失败时退回只用文字，不影响出图。
  f.env.PUBLIC_LINK_FETCH=async()=>{throw new Error('offline')}
  await submit('晚风在散步')
  const later=Buffer.from(calls.at(-1).body).toString('utf8')
  assert.ok(later.includes('「晚风」') && !later.includes('参照第'))
  // 默认画像的昵称占位：别人的外号不能用它。
  assert.equal((await f.visit(605,`${base}/605`,'PUT',{aliases:['小满']})).status,409)
})

test('匿名群不提供默认画像，避免把真实昵称和头像带进生图',async t=>{
  const {f}=await setup(t)
  // 普通群照常有默认画像。
  assert.ok((await (await f.visit(604,'/chat/groups/101/image-personas')).json()).personas.some(p=>p.is_default))
  // 匿名群（1 号群）：识别接口对真实昵称不返回任何人。listPersonas 对 1 号群直接跳过默认画像。
  const { api }=await import('./group-image-space-job-fixture.mjs')
  assert.equal(typeof api.listPersonas,'function','fixture 需导出 listPersonas')
  assert.deepEqual(await api.listPersonas(f.DB,1),[])
  assert.ok((await api.listPersonas(f.DB,101)).length>0)
})
