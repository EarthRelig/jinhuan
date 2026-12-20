// 线上入口：保留既有 Worker；新增提供者路径独立挂载，不改 T28/T29 的已验收文件。
import { Hono } from 'hono'
import type { Ctx } from './types.ts'
import legacy, { farewellRelease } from './legacy/live-app.js'
import { siteAccess } from './services/site-access.ts'
import { createImageProviderRoutes, isImageProviderPath } from './routes/image-providers.ts'
import { createImageBotRoutes, isImageBotPath } from './routes/image-bots.ts'
export type { Env } from './env'

function guarded(routes: Hono<Ctx>) {
  const app = new Hono<Ctx>()
  app.onError((_error, c) => c.json({ error: '生图服务暂不可用' }, 503, { 'Cache-Control': 'private, no-store' }))
  app.use('*', siteAccess)
  app.use('*', async (c, next) => {
    const country = String((c.req.raw as Request & { cf?: { country?: string } }).cf?.country ?? '').toUpperCase()
    if (country && (c.env.BLOCK_COUNTRIES ?? '').toUpperCase().split(',').map(s => s.trim()).includes(country)) return c.json({ error: '本站暂不向当前地区提供服务' }, 451)
    return next()
  })
  app.use('*', farewellRelease.mainAccessGate)
  app.route('/', routes)
  return app
}
const providers = guarded(createImageProviderRoutes())
const imageBots = guarded(createImageBotRoutes())

export default {
  ...legacy,
  fetch(request: Parameters<NonNullable<typeof legacy.fetch>>[0], env: Ctx['Bindings'], ctx: ExecutionContext) {
    const path = new URL(request.url).pathname
    if (isImageBotPath(path)) return imageBots.fetch(request, env, ctx)
    return isImageProviderPath(path)
      ? providers.fetch(request, env, ctx)
      : legacy.fetch!(request, env, ctx)
  },
}
