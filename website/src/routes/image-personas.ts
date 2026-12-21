import { Hono } from 'hono'
import type { C, Ctx } from '../types.ts'
import { boundedJson, fail, sameOrigin } from '../lib/http.ts'
import { checkImageSpaceReadiness } from '../services/image-space-readiness.ts'
import { imageSpaceCapabilities, imageSpaceEnabled } from '../services/image-space.ts'
import { imageReader } from './image-works.ts'
import { isAnonGroup } from '../services/anon-identity.ts'
import { deletePersona, listPersonas, matchPersonas, personaReference, publicPersona, savePersona, setPersonaImage } from '../services/image-space-personas.ts'

const base = '/api/chat/groups/:id/image-personas'
export const imagePersonaRoutes = new Hono<Ctx>()
imagePersonaRoutes.use(base, guard)
imagePersonaRoutes.use(base + '/*', guard)
async function guard(c: C, next: () => Promise<void>) {
  c.header('Cache-Control', 'private, no-store')
  c.header('CDN-Cache-Control', 'no-store')
  c.header('Vary', 'Cookie')
  c.header('X-Content-Type-Options', 'nosniff')
  if (!['GET', 'HEAD'].includes(c.req.method)) sameOrigin(c)
  if (!imageSpaceEnabled(c.env) || !(await checkImageSpaceReadiness(c.env)).ready) return fail(404, '人物画像暂不可用')
  await next()
}

// 只有本群当前成员、且生图空间开启时可用。
async function member(c: C, readList = false) {
  const id = Number(c.req.param('id'))
  if (!Number.isSafeInteger(id) || id <= 0 || (!readList && isAnonGroup(id))) return fail(404, '人物画像暂不可用')
  const { user } = await imageReader(c, id)
  if (!(await imageSpaceCapabilities(c, user, id)).enabled) return fail(404, '人物画像暂不可用')
  return { id, uid: user.id }
}
function target(c: C) {
  const value = Number(c.req.param('user'))
  if (!Number.isSafeInteger(value) || value === 0) fail(400, '成员编号无效')
  return value
}
// 只有本人能改自己的画像，群管理员也不能代改。
function self(c: C, uid: number) {
  const value = target(c)
  if (value !== uid) fail(403, '只能编辑自己的人物画像')
  return value
}

imagePersonaRoutes.get(base, async c => {
  const { id, uid } = await member(c, true)
  if (isAnonGroup(id)) return c.json({ me: null, personas: [] })
  return c.json({ me: uid, personas: (await listPersonas(c.env.DB, id)).map(row => publicPersona(row, uid)) })
})

// 生成前预览识别结果，和提交时服务端使用的规则一致。
imagePersonaRoutes.post(base + '/match', async c => {
  const { id, uid } = await member(c, true)
  const { prompt } = await boundedJson(c, 16384)
  if (typeof prompt !== 'string' || Array.from(prompt).length > 2000) fail(400, '提示词无效')
  const matches = matchPersonas(await listPersonas(c.env.DB, id), prompt as string)
  return c.json({ matches: matches.map(({ row, name }) => ({ ...publicPersona(row, uid), matched: name })) })
})

imagePersonaRoutes.put(base + '/:user', async c => {
  const { id, uid } = await member(c)
  await savePersona(c, id, self(c, uid), await boundedJson(c, 8192))
  return c.json({ ok: true })
})
imagePersonaRoutes.delete(base + '/:user', async c => {
  const { id, uid } = await member(c)
  await deletePersona(c, id, self(c, uid))
  return c.json({ ok: true })
})

// 形象图：读取限本群成员；上传 multipart 的 image 字段；DELETE 清除后回退头像。
imagePersonaRoutes.get(base + '/:user/image', async c => {
  const { id } = await member(c)
  const row = await personaReference(c.env.DB, id, target(c))
  if (!row?.reference_key || !/^d\/image-space\/[a-f0-9-]{36}$/.test(row.reference_key)) return fail(404, '没有专用形象图')
  const object = await c.env.BUCKET.get(row.reference_key)
  if (!object || !row.reference_mime) return fail(404, '没有专用形象图')
  c.header('Content-Type', row.reference_mime)
  return c.body(object.body)
})
imagePersonaRoutes.post(base + '/:user/image', async c => {
  const { id, uid } = await member(c)
  const owner = self(c, uid)
  if (Number(c.req.header('content-length') ?? 0) > 21 * 1024 * 1024) fail(413, '形象图不超过 20 MiB')
  const form = await c.req.formData(), file = form.get('image')
  if (!(file instanceof File)) return fail(400, '请选择形象图')
  await setPersonaImage(c, id, owner, file)
  return c.json({ ok: true })
})
imagePersonaRoutes.delete(base + '/:user/image', async c => {
  const { id, uid } = await member(c)
  await setPersonaImage(c, id, self(c, uid), null)
  return c.json({ ok: true })
})
