import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { C, Ctx } from '../types.ts'
import { boundedJson, fail, sameOrigin } from '../lib/http.ts'
import { needUser } from '../services/auth.ts'
import {
  createBotImageProvider, createDirectImageProvider, deleteDirectImageProvider, eligibleImageBots, eligibleImageProviderGroups, getDirectImageProvider,
  listDirectImageProviders, listGroupImageAttempts, listGroupImageChannels, releaseImageSlot, requireImageProvidersReady, setImageProviderGroupDisabled,
  setImageProviderSharing, updateDirectImageProvider, updateGroupImageChannel, validateQueuedImageProviderTest,
} from '../services/image-space-providers.ts'
import { imageSpaceEnabled } from '../services/image-space.ts'
import { createProviderTestJob, kickImageDispatch } from '../services/image-space-scheduler.ts'
import type { generateDirectImage } from '../services/image-space-direct.ts'

export const isImageProviderPath = (path: string) => /^\/api\/image-providers(?:\/|$)/.test(path) ||
  /^\/api\/chat\/groups\/[^/]+\/image-providers(?:\/|$)/.test(path)

function groupId(c: C) {
  const value = c.req.param('groupId') ?? '', id = Number(value)
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(id)) fail(400, '群编号无效')
  return id
}
function booleanField(body: Record<string, unknown>, field: string) {
  if (Object.keys(body).length !== 1 || typeof body[field] !== 'boolean') fail(400, '开关格式无效')
  return body[field] as boolean
}

export function createImageProviderRoutes(transport: Parameters<typeof generateDirectImage>[1] = {}) {
  const routes = new Hono<Ctx>()
  routes.onError((error, c) => error instanceof HTTPException
    ? c.json({ error: error.message }, error.status)
    : c.json({ error: '生图服务暂不可用' }, 503))
  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    c.header('CDN-Cache-Control', 'no-store')
    c.header('Vary', 'Cookie')
    c.header('Cross-Origin-Resource-Policy', 'same-origin')
    needUser(c)
    if (!['GET', 'HEAD'].includes(c.req.method)) sameOrigin(c)
    if (!imageSpaceEnabled(c.env)) fail(503, '生图空间已暂停开放')
    await requireImageProvidersReady(c)
    await next()
  })
  routes.get('/api/image-providers', async c => c.json({ providers: await listDirectImageProviders(c) }))
  routes.get('/api/image-providers/groups', async c => c.json({ groups: await eligibleImageProviderGroups(c) }))
  routes.get('/api/image-providers/bot-installations', async c => c.json({ bots: await eligibleImageBots(c) }))
  routes.post('/api/image-providers', async c => {
    const body = await boundedJson(c)
    if (body.kind === 'bot') return c.json({ provider: await createBotImageProvider(c, body) }, 201)
    return c.json({ provider: await createDirectImageProvider(c, body) }, 201)
  })
  routes.post('/api/image-providers/:providerId/jobs/:jobId/release', async c => {
    if (!booleanField(await boundedJson(c,1024),'confirmed_stopped')) fail(400,'请确认生成已停止')
    const released = await releaseImageSlot(c,c.req.param('providerId'),c.req.param('jobId'))
    kickImageDispatch(c)
    return c.json(released)
  })
  routes.get('/api/image-providers/:providerId', async c => c.json({ provider: await getDirectImageProvider(c, c.req.param('providerId')) }))
  routes.patch('/api/image-providers/:providerId', async c => c.json({ provider: await updateDirectImageProvider(c, c.req.param('providerId'), await boundedJson(c)) }))
  routes.delete('/api/image-providers/:providerId', async c => {
    await deleteDirectImageProvider(c, c.req.param('providerId'))
    return c.json({ ok: true })
  })
  routes.put('/api/image-providers/:providerId/groups/:groupId', async c => {
    await setImageProviderSharing(c, c.req.param('providerId'), groupId(c), booleanField(await boundedJson(c, 1024), 'shared'))
    return c.json({ ok: true })
  })
  // 群管理员的渠道面板：本群所有共享渠道的状态、近 7 天统计和最近一次失败原因。
  routes.get('/api/chat/groups/:groupId/image-providers', async c => c.json({ channels: await listGroupImageChannels(c, groupId(c)) }))
  routes.get('/api/chat/groups/:groupId/image-providers/attempts', async c => {
    const provider = c.req.query('provider') ?? null, before = c.req.query('before')
    if (provider !== null && !/^[0-9a-f-]{36}$/.test(provider)) fail(400, '渠道编号无效')
    if (before !== undefined && !/^[1-9]\d{0,15}$/.test(before)) fail(400, '分页参数无效')
    return c.json(await listGroupImageAttempts(c, groupId(c), provider, before === undefined ? null : Number(before)))
  })
  routes.patch('/api/chat/groups/:groupId/image-providers/:providerId', async c =>
    c.json({ channel: await updateGroupImageChannel(c, c.req.param('providerId'), groupId(c), await boundedJson(c, 1024)) }))
  routes.put('/api/chat/groups/:groupId/image-providers/:providerId/disabled', async c => {
    await setImageProviderGroupDisabled(c, c.req.param('providerId'), groupId(c), booleanField(await boundedJson(c, 1024), 'disabled'))
    return c.json({ ok: true })
  })
  routes.post('/api/image-providers/:providerId/test', async c => {
    const body = await boundedJson(c, 8192)
    try {
      const p=await validateQueuedImageProviderTest(c,c.req.param('providerId'),body)
      if(Array.from(body.prompt as string).length>2000)fail(400,'提示词无效')
      const job = await createProviderTestJob(c,p.id,{prompt:body.prompt as string,size:body.size as string,idempotencyKey:crypto.randomUUID()})
      return c.json({job},202)
    } catch(error) {
      if(error instanceof HTTPException) throw error
      if(error instanceof Error && error.message==='需先启用并共享该服务，才能测试') return c.json({error:error.message},409)
      return c.json({error:'生图服务暂不可用'},503)
    }
  })
  return routes
}
