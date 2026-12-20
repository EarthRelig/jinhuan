import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { C, Ctx } from '../types.ts'
import { boundedJson, fail } from '../lib/http.ts'
import { sha256 } from '../lib/crypto.ts'
import { requireImageProvidersReady } from '../services/image-space-providers.ts'
import { IMAGE_DIRECT_MAX_IMAGE_BYTES } from '../services/image-space-direct.ts'
import {
  authorizeImageBot, finishImageBot, heartbeatImageBot, receiveImageBotResult,
} from '../services/image-space-scheduler.ts'

const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}'
const botPaths = new RegExp(`^/api/chat-bots/${uuid}/image-jobs(?:/|$)`)
const botActions = new RegExp(`^/api/chat-bots/${uuid}/image-jobs/${uuid}/(?:heartbeat|result|fail)$`)
export const isImageBotPath = (path: string) => botPaths.test(path)
export const isImageBotProtocol = (method: string, path: string) => method === 'POST' && botActions.test(path)

async function reply(c: C) {
  const match = /^Bearer (jhb_[a-f0-9]{64})$/i.exec(c.req.header('authorization') ?? '')
  if (!match) return fail(401, '机器人凭证无效')
  const installationId = c.req.param('installationId') ?? ''
  const tokenHash = await sha256(match[1])
  await authorizeImageBot(c,installationId,tokenHash)
  const eventId = c.req.header('x-jinhuan-event') ?? ''
  if (!new RegExp(`^${uuid}$`).test(eventId)) fail(400, '缺少生图事件编号')
  return {installationId,tokenHash,eventId}
}
async function imageBytes(c: C) {
  if (!/^image\/(?:png|jpeg|webp)(?:;|$)/i.test(c.req.header('content-type') ?? '')) fail(415, '请上传 PNG、JPEG 或 WebP 图片')
  const declared = Number(c.req.header('content-length') ?? 0)
  if (declared > IMAGE_DIRECT_MAX_IMAGE_BYTES) fail(413, '图片过大')
  const reader = c.req.raw.body?.getReader()
  if (!reader) fail(400, '图片不能为空')
  const parts: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader!.read()
      if (done) break
      size += value.byteLength
      if (size > IMAGE_DIRECT_MAX_IMAGE_BYTES) { await reader!.cancel(); fail(413, '图片过大') }
      parts.push(value)
    }
  } finally { reader!.releaseLock() }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength }
  return bytes
}

export function createImageBotRoutes() {
  const routes = new Hono<Ctx>()
  routes.onError((error, c) => error instanceof HTTPException
    ? c.json({ error: error.message }, error.status)
    : c.json({ error: '生图服务暂不可用' }, 503))
  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    c.header('CDN-Cache-Control', 'no-store')
    if (!isImageBotProtocol(c.req.method, c.req.path)) return c.json({ error: '接口不存在' }, 404)
    await requireImageProvidersReady(c)
    await next()
  })
  const base = '/api/chat-bots/:installationId/image-jobs/:id'
  routes.post(base + '/heartbeat', async c => c.json(await heartbeatImageBot(c,c.req.param('id')!,await reply(c))))
  routes.post(base + '/result', async c => c.json(await receiveImageBotResult(c,c.req.param('id')!,await reply(c),() => imageBytes(c))))
  routes.post(base + '/fail', async c => {
    const auth = await reply(c), body = await boundedJson(c,1024)
    if (body.status !== 'refused' && body.status !== 'uncertain') return fail(400, '无效的生图失败状态')
    return c.json(await finishImageBot(c,c.req.param('id')!,auth,body.status === 'refused'
      ? {status:'refused',reason:'content_policy'} : {status:'uncertain',reason:'upstream_error'}))
  })
  return routes
}
