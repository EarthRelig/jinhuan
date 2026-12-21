// 测试用：拦下发往 PUSH_CAPTURE_HOST 的设备推送，原样记到 PUSH_CAPTURE_FILE（每行一个 JSON），回 201。
// 由测试以 node --import 加载到本地服务进程里，其余请求照常发出。
import { appendFileSync } from 'node:fs'

const host = process.env.PUSH_CAPTURE_HOST
const file = process.env.PUSH_CAPTURE_FILE
const real = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (!host || !file || url.hostname !== host) return real(input, init)
  const body = init.body ? Buffer.from(init.body) : Buffer.alloc(0)
  appendFileSync(file, JSON.stringify({ at: Date.now(), path: url.pathname, body: body.toString('base64') }) + '\n')
  return new Response(null, { status: 201 })
}
