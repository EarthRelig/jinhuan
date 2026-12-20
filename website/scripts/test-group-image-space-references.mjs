import assert from 'node:assert/strict'
import test from 'node:test'
import { api, fixture, image, PNG } from './group-image-space-job-fixture.mjs'

const resultRow=(f,id)=>f.DB.sqlite.prepare('SELECT * FROM image_jobs WHERE id=?').get(id)
async function setup(t) {
  const f=fixture(t)
  const created=await f.request('','POST',{endpoint:'https://api.example.com/v1',model:'img-1',api_key:'sk-secret',sizes:['1024x1024'],supports_image_edits:true,acknowledgements:{self_paid:true,account_risk:true,prompt_to_provider:true}})
  assert.equal(created.status,201,await created.clone().text())
  const provider=(await created.json()).provider
  assert.equal((await f.request(`/${provider.id}/groups/101`,'PUT',{shared:true})).status,200)
  assert.equal((await f.request(`/${provider.id}`,'PATCH',{paused:false})).status,200)
  const calls=[]
  f.env.PUBLIC_BOT_CALLBACK=async(url,options)=>{
    calls.push({url,options})
    assert.ok(url.endsWith('/images/edits'))
    assert.ok(options.headers['content-type'].startsWith('multipart/form-data; boundary='))
    const body=Buffer.from(options.body).toString('latin1')
    assert.ok(body.includes('Content-Disposition: form-data; name="image"; filename="reference-0.png"'))
    assert.ok(body.includes('Content-Type: image/png'))
    assert.ok(body.includes('name="prompt"'))
    return image()
  }
  return {f,provider,calls}
}

test('上传参考图后走 images/edits，发布成功后清理临时对象',async t=>{
  const {f,calls}=await setup(t),form=new FormData()
  form.set('prompt','用参考图重绘')
  form.set('size','1024x1024')
  form.set('idempotency_key',crypto.randomUUID())
  form.append('references',new File([PNG],'ref.png',{type:'image/png'}))
  const response=await f.visitForm(604,'/chat/groups/101/image-jobs',form)
  assert.equal(response.status,202,await response.clone().text())
  const id=(await response.json()).job.id
  const refs=f.DB.sqlite.prepare('SELECT * FROM image_job_references WHERE job_id=?').all(id)
  assert.equal(refs.length,1)
  assert.ok(f.objects.has(refs[0].object_key))
  await Promise.all(f.tasks)
  assert.equal(calls.length,1,JSON.stringify({job:resultRow(f,id),provider:f.DB.sqlite.prepare('SELECT * FROM image_providers').all(),grants:f.DB.sqlite.prepare('SELECT * FROM image_provider_groups').all()}))
  assert.equal(resultRow(f,id).status,'succeeded')
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM image_job_references WHERE job_id=?').get(id).n,0)
  assert.equal(f.objects.has(refs[0].object_key),false)
  assert.ok(f.objects.has(resultRow(f,id).image_key))
})

test('参考图对象写完前即使定时调度也不能抢先领取任务',async t=>{
  const {f,calls}=await setup(t)
  let startedResolve,releaseResolve
  const started=new Promise(resolve=>{startedResolve=resolve}),release=new Promise(resolve=>{releaseResolve=resolve})
  const put=f.env.BUCKET.put.bind(f.env.BUCKET)
  f.env.BUCKET.put=async(key,...args)=>{
    if(key.startsWith('d/image-space/')&&!key.endsWith('-thumb')){startedResolve();await release}
    return put(key,...args)
  }
  const form=new FormData();form.set('prompt','参考');form.set('size','1024x1024');form.set('idempotency_key',crypto.randomUUID())
  form.append('references',new File([PNG],'ref.png',{type:'image/png'}))
  const pending=f.visitForm(604,'/chat/groups/101/image-jobs',form)
  await started
  const waiting=f.DB.sqlite.prepare("SELECT id,references_ready FROM image_jobs WHERE status='queued'").get()
  assert.equal(waiting.references_ready,0)
  await api.dispatchImageJobs(f.context)
  assert.equal(calls.length,0)
  assert.equal(resultRow(f,waiting.id).status,'queued')
  releaseResolve()
  assert.equal((await pending).status,202)
  await Promise.all(f.tasks)
  assert.equal(calls.length,1)
  assert.equal(resultRow(f,waiting.id).status,'succeeded')
})

test('拒绝超量、错误 MIME 和伪装图片',async t=>{
  const {f,calls}=await setup(t)
  const base=()=>{const form=new FormData();form.set('prompt','参考');form.set('size','1024x1024');form.set('idempotency_key',crypto.randomUUID());return form}
  const tooMany=base();for(let i=0;i<5;i++)tooMany.append('references',new File([PNG],`ref-${i}.png`,{type:'image/png'}))
  assert.equal((await f.visitForm(604,'/chat/groups/101/image-jobs',tooMany)).status,400)
  const wrongMime=base();wrongMime.append('references',new File([PNG],'ref.gif',{type:'image/gif'}))
  assert.equal((await f.visitForm(604,'/chat/groups/101/image-jobs',wrongMime)).status,400)
  const fake=base();fake.append('references',new File([new Uint8Array([1,2,3])],'fake.png',{type:'image/png'}))
  assert.equal((await f.visitForm(604,'/chat/groups/101/image-jobs',fake)).status,400)
  assert.equal(calls.length,0)
})
