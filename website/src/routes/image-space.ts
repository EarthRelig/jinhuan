import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { C, Ctx, User } from '../types.ts'
import { boundedJson, fail, sameOrigin } from '../lib/http.ts'
import { now } from '../lib/time.ts'
import { isOwner, needUser } from '../services/auth.ts'
import { requireGroupSpeaking } from '../services/chat-exile.ts'
import { imageReader, imageWorkRoutes } from './image-works.ts'
import { imagePersonaRoutes } from './image-personas.ts'
import { listPersonas, matchPersonas, personaContext, personaImages } from '../services/image-space-personas.ts'
import { checkImageSpaceReadiness } from '../services/image-space-readiness.ts'
import { findImageSpace, imageSpaceCapabilities, imageSpaceSetupIsComplete, validateImageSpaceGroup, type ImageSpacePolicy } from '../services/image-space.ts'
import { validateImageDirectInput } from '../services/image-space-direct.ts'
import { cleanImageReferences, IMAGE_REFERENCE_MAX_BYTES, IMAGE_REFERENCE_MAX_COUNT, type CleanImageReference } from '../services/image-space-references.ts'
import { createImageJob, getMyImageJob, imageUserLimit } from '../services/image-space-scheduler.ts'

export const imageSpaceRoutes = new Hono<Ctx>()
imageSpaceRoutes.route('/', imageWorkRoutes)
imageSpaceRoutes.route('/', imagePersonaRoutes)
const policies = new Set<ImageSpacePolicy>(['members_only', 'public_media'])

function groupId(c: C) {
  const raw = c.req.param('id') ?? ''
  const id = Number(raw)
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(id)) fail(400, '群编号无效')
  return id
}
function owner(c: C): User {
  const user = needUser(c)
  if (!isOwner(c, user)) fail(403, '只有站长可以管理生图空间')
  return user
}

async function boundedImageForm(c:C,maxBytes:number) {
  const reader=c.req.raw.body?.getReader()
  if(!reader) fail(400,'请求内容不能为空')
  const stream=reader!,chunks:Uint8Array[]=[];let total=0
  try {
    while(true) {
      const {done,value}=await stream.read();if(done)break
      total+=value.byteLength
      if(total>maxBytes){await stream.cancel();fail(413,'参考图片总大小不能超过 80 MiB')}
      chunks.push(value)
    }
  } finally { stream.releaseLock() }
  const bytes=new Uint8Array(total);let offset=0
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  return new Request(c.req.url,{method:'POST',headers:{'content-type':c.req.header('content-type')??''},body:bytes}).formData()
}

imageSpaceRoutes.get('/api/admin/image-spaces', async c => {
  c.header('Cache-Control', 'private, no-store')
  owner(c)
  const readiness = await checkImageSpaceReadiness(c.env)
  if (!readiness.ready) return c.json({ ready: false, reason: readiness.reason, spaces: [] })
  const { results } = await c.env.DB.prepare(`SELECT s.group_id,s.policy,s.enabled,s.version,s.updated_by,s.updated_at,g.name
    FROM image_spaces s LEFT JOIN chat_groups g ON g.id=s.group_id ORDER BY s.policy`).all()
  return c.json({ ready: true, complete: await imageSpaceSetupIsComplete(c.env.DB), spaces: results ?? [] })
})

imageSpaceRoutes.put('/api/admin/image-spaces/:id', async c => {
  sameOrigin(c)
  const user = owner(c), id = groupId(c)
  const readiness = await checkImageSpaceReadiness(c.env)
  if (!readiness.ready) return c.json({ ok: false, reason: readiness.reason }, 503)
  const body = await boundedJson(c, 4096)
  const policy = body.policy
  const enabled = body.enabled
  if (typeof policy !== 'string' || !policies.has(policy as ImageSpacePolicy) || typeof enabled !== 'boolean') fail(400, '群策略或开关无效')
  if (!(await validateImageSpaceGroup(c.env.DB, id))) fail(400, '群不存在或不允许开通生图空间')
  const existing = await findImageSpace(c.env.DB, id)
  const conflict = await c.env.DB.prepare('SELECT group_id FROM image_spaces WHERE policy=? AND group_id<>?').bind(policy, id).first<{ group_id: number }>()
  if (conflict) fail(409, '该策略已绑定其他群')
  if (existing && existing.policy !== policy) {
    const history = await c.env.DB.prepare('SELECT 1 FROM image_jobs WHERE group_id=? AND work_id IS NOT NULL LIMIT 1').bind(id).first()
    if (history) fail(409, '已有作品的群不能更换策略')
  }
  if (enabled) {
    const configs = (await c.env.DB.prepare('SELECT group_id,policy FROM image_spaces WHERE group_id<>?').bind(id).all<{ group_id: number; policy: ImageSpacePolicy }>()).results ?? []
    const proposed = [...configs.filter(row => row.policy !== policy), { group_id: id, policy: policy as ImageSpacePolicy }]
    if (proposed.length !== 2 || proposed[0].group_id === proposed[1].group_id ||
        new Set(proposed.map(row => row.policy)).size !== 2) fail(409, '须先按两种不同策略绑定两个有效群')
    for (const row of proposed) if (!(await validateImageSpaceGroup(c.env.DB, row.group_id))) fail(409, '群绑定不完整或已失效')
  }
  const timestamp = now()
  await c.env.DB.prepare(`INSERT INTO image_spaces(group_id,policy,enabled,version,updated_by,created_at,updated_at)
    VALUES(?,?,?,1,?,?,?) ON CONFLICT(group_id) DO UPDATE SET policy=excluded.policy,enabled=excluded.enabled,
    version=image_spaces.version+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(id, policy, enabled ? 1 : 0, user.id, timestamp, timestamp).run()
  return c.json({ ok: true, space: await c.env.DB.prepare('SELECT group_id,policy,enabled,version,updated_by,updated_at FROM image_spaces WHERE group_id=?').bind(id).first() })
})

imageSpaceRoutes.get('/api/chat/groups/:id/image-space', async c => {
  c.header('Cache-Control', 'private, no-store')
  const id = groupId(c)
  const { user: u } = await imageReader(c, id)
  const capabilities = await imageSpaceCapabilities(c, u, id)
  return c.json(capabilities)
})

imageSpaceRoutes.post('/api/chat/groups/:id/image-jobs', async c => {
  sameOrigin(c)
  const id = groupId(c)
  // 在解析参考图或请求外部头像前拦截无权提交的请求，派单时再复核。
  const { user } = await imageReader(c, id)
  if (user.silenced) fail(403, '禁言期间无法提交生图')
  const caps = await imageSpaceCapabilities(c,user,id)
  if (!caps.can_create) fail(403, '该群暂未开放生图')
  await requireGroupSpeaking(c,id,user.id)
  const contentType=c.req.header('content-type')??''
  let body:Record<string,unknown>, references:CleanImageReference[]=[], referenceFiles:File[]=[]
  if(/^multipart\/form-data(?:;|$)/i.test(contentType)) {
    const length=Number(c.req.header('content-length')??0)
    const maxBytes=IMAGE_REFERENCE_MAX_BYTES*IMAGE_REFERENCE_MAX_COUNT+256*1024
    if(length>maxBytes) fail(413,'参考图片总大小不能超过 80 MiB')
    const form=await boundedImageForm(c,maxBytes), files=form.getAll('references')
    if([...form.keys()].some(key=>!['prompt','size','idempotency_key','references','exclude_personas'].includes(key)) ||
      form.getAll('prompt').length!==1 || form.getAll('size').length>1 || form.getAll('idempotency_key').length!==1) fail(400,'生图请求字段无效')
    if(files.some(file=>!(file instanceof File))) fail(400,'参考图格式无效')
    if(files.length>IMAGE_REFERENCE_MAX_COUNT) fail(400,'最多添加 4 张参考图')
    body={prompt:form.get('prompt'),size:form.get('size') ?? '',idempotency_key:form.get('idempotency_key'),
      ...(form.has('exclude_personas')?{exclude_personas:form.getAll('exclude_personas').map(Number)}:{})}
    referenceFiles=files as File[]
  } else body=await boundedJson(c,16384)
  if (body.size===undefined || body.size===null) body.size=''
  const exclude=body.exclude_personas ?? []
  if (!Array.isArray(exclude) || exclude.length>32 || exclude.some(x=>!Number.isSafeInteger(x))) fail(400,'排除的人物无效')
  delete body.exclude_personas
  if (Object.keys(body).some(key => !['prompt','size','idempotency_key'].includes(key)) ||
      !validateImageDirectInput(body.prompt, body.size) || Array.from(body.prompt as string).length > 2000 ||
      typeof body.idempotency_key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(body.idempotency_key)) fail(400, '提示词、尺寸或幂等键无效')
  if(referenceFiles.length) references=await cleanImageReferences(referenceFiles)
  // 人物画像：服务端重新识别，不信任前端结果。人物参考图只在本群有支持图片编辑的服务时附带，
  // 且与手动参考图合计不超过上限；手动参考图优先占位。
  const matches=matchPersonas(await listPersonas(c.env.DB,id),body.prompt as string,new Set(exclude as number[]))
  const editors=matches.length > 0 && caps.can_reference
  const persona=editors ? await personaImages(c,matches,IMAGE_REFERENCE_MAX_COUNT-references.length,references.length) : {images:[],imageAt:new Map<number,number>()}
  references=[...references,...persona.images]
  const personaContextText=personaContext(matches,persona.imageAt)
  try { return c.json({ job: await createImageJob(c, { groupId:id, prompt:body.prompt as string, size:body.size as string, idempotencyKey:body.idempotency_key as string, references, personaContext:personaContextText }) }, 202) }
  catch (error) {
    if(error instanceof HTTPException) throw error
    if(error instanceof Error && (error.message==='幂等键已用于不同请求' || error.message==='你已有排队或生成中的任务，请完成后再提交')) return c.json({error:error.message},409)
    return c.json({error:'生图服务暂不可用'},503)
  }
})

imageSpaceRoutes.get('/api/image-jobs', async c => {
  const user = needUser(c)
  c.header('Cache-Control', 'private, no-store')
  if (!(await checkImageSpaceReadiness(c.env)).ready) fail(503, '生图空间暂不可用')
  const { results } = await c.env.DB.prepare(`SELECT id,group_id,status,size,purpose,created_at FROM image_jobs
    WHERE requester_id=? AND status IN ('queued','running') ORDER BY created_at,id LIMIT 3`).bind(user.id).all()
  return c.json({ jobs: results, max_running: imageUserLimit(c.env) })
})

imageSpaceRoutes.get('/api/image-jobs/:jobId', async c => {
  c.header('Cache-Control', 'private, no-store')
  needUser(c)
  const row = await getMyImageJob(c,c.req.param('jobId'))
  if(!row) fail(404,'任务不存在')
  return c.json({job:row})
})
