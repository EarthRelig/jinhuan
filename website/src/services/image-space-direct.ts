import { sanitizeDirectImage, directImageDecoderAvailable } from './image-space-image.ts'
import type { StoredImageReference } from './image-space-references.ts'

// 独立直连适配器；无受控传输或完整解码能力时关闭通道。
// 不记录、不回传 prompt / key / 上游原文。
const MB = 1024 * 1024
export const IMAGE_DIRECT_MAX_RESPONSE_BYTES = 28 * MB
export const IMAGE_DIRECT_MAX_IMAGE_BYTES = 20 * MB
const MAX_ERROR_BYTES = 64 * 1024
const DEFAULT_TIMEOUT_MS = 120_000
const MAX_TIMEOUT_MS = 600_000

export const IMAGE_DIRECT_REASONS = [
  // not_sent
  'invalid_input', 'missing_credentials', 'invalid_endpoint', 'dns_private', 'dns_failed', 'dns_timeout',
  'before_send_declined', 'before_send_failed', 'connection_refused', 'transport_unavailable',
  // refused：上游明确拒绝，已确定不会出图
  'content_policy', 'upstream_rejected', 'bot_unsupported',
  // uncertain
  'timeout', 'network_error', 'redirect', 'upstream_error', 'response_too_large', 'image_too_large',
  'invalid_response', 'url_response', 'not_image',
] as const
export type ImageDirectReason = (typeof IMAGE_DIRECT_REASONS)[number]
export type ImageDirectMime = 'image/png' | 'image/jpeg' | 'image/webp'
export type ImageDirectResult =
  | { status: 'succeeded'; bytes: Uint8Array; mime: ImageDirectMime }
  // detail 只含 HTTP 状态和符合安全格式的错误码，用于渠道排障；不含上游原文。
  | { status: 'refused' | 'not_sent' | 'uncertain'; reason: ImageDirectReason; detail?: string }
export type ImageDirectInput = { endpoint: string; model?: string | null; key: string; jobId: string; prompt: string; size: string; references?: StoredImageReference[] }
export type ImageDirectOptions = {
  fetch?: typeof fetch
  lookup?: (host: string) => Promise<{ address: string }[]>
  timeoutMs?: number
  beforeSend?: () => Promise<boolean>
  /** 生产环境唯一允许的实际出站通道；由服务端固定公网解析和 HTTPS 连接。 */
  controlledFetch?: (url: string, opts: { method: string; signal: AbortSignal; headers: Record<string, string>; body: string | Uint8Array }) => Promise<Response>
}

// ---------- 输入校验 ----------
const LOCAL_SUFFIX = /(^|\.)localhost$|\.(local|internal|lan|localdomain|intranet)$|\.home\.arpa$/
export function normalizeImageEndpoint(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 2048) return null
  if (/[\s\u0000-\u001f\u007f\\?#]/.test(value)) return null
  const authority = /^https:\/\/([^/]*)/i.exec(value)?.[1]
  // authority 里出现 ':' 即有端口（含 :443）、凭据分隔或 IPv6 字面量，一律拒绝
  if (authority === undefined || authority.includes(':') || authority.includes('@')) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) return null
    const host = url.hostname.toLowerCase().replace(/\.$/, '')
    if (!host || !host.includes('.') || host.includes(':') || LOCAL_SUFFIX.test(host) || /(^|\.)\d+$/.test(host)) return null
    const path = url.pathname.replace(/\/+$/, '')
    return `https://${host}${path}`
  } catch { return null }
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
export function validateImageDirectInput(prompt: unknown, size: unknown): boolean {
  if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > 4000) return false
  if (!prompt.trim() || LONE_SURROGATE.test(prompt) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(prompt)) return false
  if (Array.from(prompt).length > 2000) return false
  // 空串表示不指定尺寸，由服务端/上游自行决定。
  if (size === '') return true
  if (typeof size !== 'string') return false
  const m = /^([1-9]\d{0,3})x([1-9]\d{0,3})$/.exec(size)
  return !!m && Number(m[1]) <= 4096 && Number(m[2]) <= 4096
}

// ---------- 地址判断（失败即视为私有） ----------
function parseIPv4(s: string): number[] | null {
  const m = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.exec(s)
  if (!m) return null
  const o = m.slice(1).map(Number)
  return o.every((n) => n <= 255) ? o : null
}
function privateV4(o: number[]): boolean {
  const [a, b, c] = o
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99) || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113)
}
function parseIPv6(raw: string): number[] | null {
  let s = raw.toLowerCase()
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1)
  if (!s.includes(':') || s.includes('%')) return null
  const tail = s.slice(s.lastIndexOf(':') + 1)
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail)
    if (!v4) return null
    s = s.slice(0, s.lastIndexOf(':') + 1) + ((v4[0] << 8) | v4[1]).toString(16) + ':' + ((v4[2] << 8) | v4[3]).toString(16)
  }
  const halves = s.split('::')
  if (halves.length > 2) return null
  const part = (t: string) => (t ? t.split(':') : [])
  const head = part(halves[0]), rest = halves.length === 2 ? part(halves[1]) : []
  const fill = 8 - head.length - rest.length
  if (halves.length === 2 ? fill < 1 : fill !== 0) return null
  const groups = [...head, ...(halves.length === 2 ? Array(fill).fill('0') : []), ...rest]
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null
  return groups.map((g) => parseInt(g, 16))
}
function privateV6(g: number[]): boolean {
  const zeros = (from: number, to: number) => g.slice(from, to).every((x) => x === 0)
  const embedded = (hi: number, lo: number) => privateV4([g[hi] >> 8, g[hi] & 255, g[lo] >> 8, g[lo] & 255])
  if (zeros(0, 5) && g[5] === 0xffff) return embedded(6, 7) // ::ffff:a.b.c.d
  if (zeros(0, 6)) return true // ::、::1、IPv4 兼容地址
  if (g[0] === 0x64 && g[1] === 0xff9b) return zeros(2, 6) ? embedded(6, 7) : true // NAT64
  if ((g[0] & 0xe000) !== 0x2000) return true // 只放行全球单播 2000::/3
  if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8)) return true // Teredo、文档地址
  if (g[0] === 0x2002) return embedded(1, 2) // 6to4
  return false
}
function privateAddress(address: unknown): boolean {
  if (typeof address !== 'string') return true
  const v4 = parseIPv4(address)
  if (v4) return privateV4(v4)
  const v6 = parseIPv6(address)
  return !v6 || privateV6(v6)
}

// ---------- 超时守卫 ----------
class Expired extends Error {}
function createGuard(ms: number) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let done = false
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { done = true; controller.abort(); reject(new Expired()) }, ms)
  })
  expired.catch(() => {})
  return {
    signal: controller.signal,
    expired: () => done,
    clear: () => { if (timer !== undefined) clearTimeout(timer) },
    race<T>(p: PromiseLike<T> | T): Promise<T> {
      const q = Promise.resolve(p)
      q.catch(() => {})
      return Promise.race([q, expired])
    },
  }
}
type Guard = ReturnType<typeof createGuard>

// ---------- 响应处理 ----------
const NOT_SENT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'])
function errorCodes(e: unknown, depth = 0): string[] {
  if (depth > 3) return ['__truncated__']
  if (!e || typeof e !== 'object') return ['__missing__']
  const x = e as { code?: unknown; cause?: unknown; errors?: unknown }
  const out: string[] = []
  if (x.code !== undefined) out.push(typeof x.code === 'string' ? x.code : '__missing__')
  if (x.cause !== undefined) out.push(...errorCodes(x.cause, depth + 1))
  if (Array.isArray(x.errors)) {
    if (!x.errors.length) out.push('__missing__')
    for (const sub of x.errors) out.push(...errorCodes(sub, depth + 1))
  }
  if (!out.length) out.push('__missing__')
  return out
}

function cancelBody(res: Response) {
  try { void res.body?.cancel().catch(() => {}) } catch { /* ignore */ }
}
// 返回 null 表示超过上限；超时抛 Expired
async function readLimited(res: Response, limit: number, guard: Guard): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) { cancelBody(res); return null }
  if (!res.body) return new Uint8Array(0)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await guard.race(reader.read())
      if (done) break
      if (!(value instanceof Uint8Array)) throw new TypeError('chunk')
      total += value.byteLength
      if (total > limit) { void reader.cancel().catch(() => {}); return null }
      chunks.push(value)
    }
  } catch (e) {
    void reader.cancel().catch(() => {})
    throw e
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.byteLength }
  return out
}

function parseJson(bytes: Uint8Array): unknown {
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)) } catch { return undefined }
}
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function decodeBase64(s: string): Uint8Array {
  const B = (globalThis as { Buffer?: { from(s: string, enc: string): Uint8Array } }).Buffer
  if (B) return new Uint8Array(B.from(s, 'base64'))
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
function imageMime(b: Uint8Array): ImageDirectMime | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png'
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp'
  return null
}

async function successResult(body: unknown): Promise<ImageDirectResult> {
  const fail = (reason: ImageDirectReason): ImageDirectResult => ({ status: 'uncertain', reason })
  if (!isObject(body) || !Array.isArray(body.data) || body.data.length !== 1) return fail('invalid_response')
  const item = body.data[0]
  if (!isObject(item)) return fail('invalid_response')
  if ('url' in item && item.url != null) return fail('url_response')
  const b64 = item.b64_json
  if (typeof b64 !== 'string' || !b64 || b64.length % 4 !== 0) return fail('invalid_response')
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  if ((b64.length / 4) * 3 - pad > IMAGE_DIRECT_MAX_IMAGE_BYTES) return fail('image_too_large')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return fail('invalid_response')
  let bytes: Uint8Array
  try { bytes = decodeBase64(b64) } catch { return fail('invalid_response') }
  const mime = imageMime(bytes)
  if (!mime) return fail('not_image')
  const cleaned = await sanitizeDirectImage(bytes, mime)
  return cleaned ? { status: 'succeeded', bytes: cleaned, mime } : fail('not_image')
}

// 只有明确的内容审核类错误码才算 refused；其余一律不确定，且不转发上游原文
const REFUSAL_CODES = new Set(['content_policy_violation', 'moderation_blocked', 'content_filter'])
// 4xx 表示上游已明确拒绝这次请求、不会在后台继续生成，所以按 refused 处理：不改派、不占并发位。
// 只有内容审核类错误码算 content_policy；其余（参数、鉴权、额度等）统一为 upstream_rejected。
const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/
function refusalResult(status: number, body: unknown): ImageDirectResult {
  const err = isObject(body) ? body.error : undefined
  const raw = isObject(err) ? (err.code ?? err.type) : isObject(body) ? body.code : undefined
  const code = typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : null
  // 只记状态码和错误码，不记上游原文、提示词或密钥。
  console.warn('image_direct_upstream_rejected', status, code ?? '-')
  const detail = `HTTP ${status}${code ? ' · ' + code : ''}`
  if (code && REFUSAL_CODES.has(code)) return { status: 'refused', reason: 'content_policy', detail }
  return { status: 'refused', reason: 'upstream_rejected', detail }
}

// ---------- 主流程 ----------
const notSent = (reason: ImageDirectReason): ImageDirectResult => ({ status: 'not_sent', reason })
const uncertain = (reason: ImageDirectReason): ImageDirectResult => ({ status: 'uncertain', reason })

async function defaultLookup(host: string): Promise<{ address: string }[]> {
  let dns: { lookup(h: string, o: { all: true }): Promise<{ address: string }[]> }
  try { dns = await import('node:dns/promises' as string) } catch { return [] } // 无 DNS 能力时禁止放行
  return dns.lookup(host, { all: true })
}

function multipartImageBody(fields:Record<string,string|number>,files:StoredImageReference[],boundary:string) {
  const encoder=new TextEncoder(), parts:Uint8Array[]=[]
  const text=(value:string)=>parts.push(encoder.encode(value))
  for(const [name,value] of Object.entries(fields))
    text(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${String(value)}\r\n`)
  for(const file of files) {
    const ext=file.mime==='image/png'?'png':file.mime==='image/jpeg'?'jpg':'webp'
    const name=files.length===1?'image':'image[]'
    text(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="reference-${file.position}.${ext}"\r\nContent-Type: ${file.mime}\r\n\r\n`)
    parts.push(file.bytes);text('\r\n')
  }
  text(`--${boundary}--\r\n`)
  const size=parts.reduce((total,part)=>total+part.byteLength,0), result=new Uint8Array(size)
  let offset=0;for(const part of parts){result.set(part,offset);offset+=part.byteLength}
  return result
}
function buildImageRequest(input:ImageDirectInput,model:string|undefined) {
  const fields={...(model?{model}:{}),prompt:input.prompt,...(input.size?{size:input.size}:{}),n:1,response_format:'b64_json'}
  if(!input.references?.length) return {url:`${input.endpoint}/images/generations`,headers:{'content-type':'application/json'},body:JSON.stringify(fields)}
  const boundary=`----JinhuanImage${crypto.randomUUID().replace(/-/g,'')}`
  return {url:`${input.endpoint}/images/edits`,headers:{'content-type':`multipart/form-data; boundary=${boundary}`},body:multipartImageBody(fields,input.references,boundary)}
}

export async function generateDirectImage(input: ImageDirectInput, options: ImageDirectOptions = {}): Promise<ImageDirectResult> {
  const i = (input ?? {}) as Partial<Record<keyof ImageDirectInput, unknown>>
  if (typeof i.key !== 'string' || !i.key) return notSent('missing_credentials')
  if (
    i.key.length > 512 || /[^\x21-\x7e]/.test(i.key) ||
    i.model !== undefined && i.model !== null && (typeof i.model !== 'string' || i.model.length > 100 || /[\u0000-\u001f\u007f]/.test(i.model)) ||
    typeof i.jobId !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(i.jobId) ||
    !validateImageDirectInput(i.prompt, i.size)
  ) return notSent('invalid_input')
  const refs=i.references
  if(refs!==undefined && (!Array.isArray(refs) || refs.length>4 || refs.some(file=>!file||!(file.bytes instanceof Uint8Array)||!['image/png','image/jpeg','image/webp'].includes(file.mime)))) return notSent('invalid_input')
  const endpoint = normalizeImageEndpoint(i.endpoint)
  if (!endpoint) return notSent('invalid_endpoint')
  const { key, model, jobId, prompt, size } = i as ImageDirectInput
  const selectedModel = typeof model === 'string' && model.trim() ? model.trim() : undefined
  const host = new URL(endpoint).hostname
  const requested = options.timeoutMs
  const timeoutMs = typeof requested === 'number' && Number.isFinite(requested) && requested > 0 ? Math.min(requested, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS
  const guard = createGuard(timeoutMs)
  let sent = false
  try {
    // 生产只允许调用已固定公网解析的受控通道；测试可注入 fetch + lookup 替身。
    const controlled = options.controlledFetch
    const injected = options.fetch
    if (!controlled && !injected) return notSent('transport_unavailable')
    if (!await guard.race(directImageDecoderAvailable())) return notSent('transport_unavailable')
    if (!controlled) {
      try {
        const addresses = await guard.race(options.lookup ? options.lookup(host) : defaultLookup(host))
        if (!Array.isArray(addresses) || !addresses.length) return notSent('dns_failed')
        if (addresses.some((a) => privateAddress(a?.address))) return notSent('dns_private')
      } catch { return notSent(guard.expired() ? 'dns_timeout' : 'dns_failed') }
    }

    try {
      if (options.beforeSend && (await guard.race(options.beforeSend())) !== true) return notSent('before_send_declined')
    } catch { return notSent('before_send_failed') }

    let res: Response
    try {
      sent = true
      const payload=buildImageRequest(i as ImageDirectInput,selectedModel)
      const request = {
        method: 'POST',
        signal: guard.signal,
        headers: { ...payload.headers, accept:'application/json', authorization: `Bearer ${key}`, 'idempotency-key': jobId },
        body: payload.body,
      }
      res = await guard.race(controlled
        ? controlled(payload.url, request)
        : injected!(payload.url, { ...request, redirect: 'manual' }))
    } catch (e) {
      if (guard.expired()) return uncertain('timeout')
      const codes = errorCodes(e)
      if (codes.length && codes.every((c) => NOT_SENT_CODES.has(c))) return notSent(codes.includes('ECONNREFUSED') ? 'connection_refused' : 'dns_failed')
      return uncertain('network_error')
    }

    if ((res.status >= 300 && res.status < 400) || (res as unknown as { type?: string }).type === 'opaqueredirect') {
      cancelBody(res)
      return uncertain('redirect')
    }
    if (res.status >= 200 && res.status < 300) {
      const bytes = await readLimited(res, IMAGE_DIRECT_MAX_RESPONSE_BYTES, guard)
      if (!bytes) return uncertain('response_too_large')
      const body = parseJson(bytes)
      return body === undefined ? uncertain('invalid_response') : successResult(body)
    }
    if (res.status >= 400 && res.status < 500) {
      const bytes = await readLimited(res, MAX_ERROR_BYTES, guard)
      return refusalResult(res.status, bytes ? parseJson(bytes) : undefined)
    }
    cancelBody(res)
    return { status: 'uncertain', reason: 'upstream_error', detail: `HTTP ${res.status}` }
  } catch {
    if (!sent) return notSent('before_send_failed')
    return uncertain(guard.expired() ? 'timeout' : 'network_error')
  } finally {
    guard.clear()
  }
}
