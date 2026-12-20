import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateDirectImage, normalizeImageEndpoint, validateImageDirectInput } from '../src/services/image-space-direct.ts'

import { PNG, JPG, WEBP, CORRUPT_PNG, TRUNCATED_PNG, ANIMATED_PNG, OVER_EDGE_PNG, OVER_PIXELS_PNG, MULTI_PICTURE_JPG } from './group-image-space-image-fixtures.mjs'
import sharp from 'sharp'
const publicLookup = async () => [{ address: '93.184.216.34' }, { address: '2606:2800:220:1:248:1893:25c8:1946' }]
const input = { endpoint: 'https://api.example.com/v1', model: 'img-1', key: 'sk-secret', jobId: 'job-1', prompt: '第一行\n第二行 🎨', size: '1024x768' }
const json = (body, status = 200, init = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' }, ...init })
const ok = (bytes) => json({ data: [{ b64_json: Buffer.from(bytes).toString('base64') }] })
function spy(handler) {
  const calls = []
  const fetch = async (url, init) => { calls.push({ url, init }); return handler(url, init) }
  return { fetch, calls }
}
const run = (s, over = {}, opts = {}) => generateDirectImage({ ...input, ...over }, { fetch: s.fetch, lookup: publicLookup, ...opts })

test('endpoint 规范化与输入校验', () => {
  assert.equal(normalizeImageEndpoint('https://API.Example.com/v1/'), 'https://api.example.com/v1')
  for (const bad of [
    'http://api.example.com', 'https://api.example.com:443', 'https://api.example.com:8443', 'https://u:p@api.example.com',
    'https://api.example.com?x=1', 'https://api.example.com#f', 'https://127.0.0.1', 'https://[::1]', 'https://10.0.0.1',
    'https://2130706433', 'https://localhost', 'https://a.localhost', 'https://x.local', 'https://x.internal', 'https://x.lan',
    'https://intranet', 'https://api.example.com/a b', 'https://api.example.com\\@evil.com', '', null, 42,
  ]) assert.equal(normalizeImageEndpoint(bad), null, String(bad))
  assert.equal(validateImageDirectInput('a\nb', '4096x1'), true)
  assert.equal(validateImageDirectInput('🎨'.repeat(2000), '1x1'), true)
  assert.equal(validateImageDirectInput('🎨'.repeat(2001), '1x1'), false)
  assert.equal(validateImageDirectInput('', '1x1'), false)
  assert.equal(validateImageDirectInput('x', '4097x1'), false)
  assert.equal(validateImageDirectInput('x', '12345x1'), false)
  assert.equal(validateImageDirectInput('x', '0x10'), false)
  assert.equal(validateImageDirectInput('x', '10X10'), false)
  assert.equal(validateImageDirectInput(1, '10x10'), false)
})

test('参考图片使用 multipart images/edits 并保留文件 MIME', async () => {
  const refs=[{position:0,mime:'image/png',bytes:new Uint8Array(PNG)},{position:1,mime:'image/webp',bytes:new Uint8Array(WEBP)}]
  const s=spy(()=>ok(PNG))
  const result=await run(s,{references:refs})
  assert.equal(result.status,'succeeded')
  const {url,init}=s.calls[0]
  assert.equal(url,'https://api.example.com/v1/images/edits')
  assert.ok(init.headers['content-type'].startsWith('multipart/form-data; boundary=----JinhuanImage'))
  const body=Buffer.from(init.body).toString('latin1')
  assert.ok(body.includes('Content-Disposition: form-data; name="image[]"; filename="reference-0.png"'))
  assert.ok(body.includes('Content-Disposition: form-data; name="image[]"; filename="reference-1.webp"'))
  assert.ok(body.includes('Content-Type: image/png'))
  assert.ok(body.includes('Content-Type: image/webp'))
  assert.ok(body.includes('name="prompt"'))
  assert.ok(body.includes('name="response_format"') && body.includes('b64_json'))
})

test('成功：多行 prompt，出站字段最少，支持三种格式', async () => {
  const s = spy(() => ok(PNG))
  const sent = []
  const r = await run(s, {}, { beforeSend: async () => (sent.push(1), true) })
  assert.equal(r.status, 'succeeded')
  assert.equal(r.mime, 'image/png')
  const metadata = await sharp(Buffer.from(r.bytes)).metadata()
  assert.equal(metadata.width, 3)
  assert.equal(metadata.height, 2)
  assert.equal(metadata.exif, undefined)
  assert.equal(metadata.xmp, undefined)
  assert.equal(sent.length, 1)
  assert.equal(s.calls.length, 1)
  const { url, init } = s.calls[0]
  assert.equal(url, 'https://api.example.com/v1/images/generations')
  assert.equal(init.method, 'POST')
  assert.equal(init.redirect, 'manual')
  assert.deepEqual(JSON.parse(init.body), { model: 'img-1', prompt: '第一行\n第二行 🎨', size: '1024x768', n: 1, response_format: 'b64_json' })
  assert.deepEqual(Object.keys(init.headers).sort(), ['accept', 'authorization', 'content-type', 'idempotency-key'])
  assert.equal(init.headers['idempotency-key'], 'job-1')
  assert.equal(init.headers.authorization, 'Bearer sk-secret')
  assert.equal((await run(spy(() => ok(JPG)))).mime, 'image/jpeg')
  assert.equal((await run(spy(() => ok(WEBP)))).mime, 'image/webp')
})

test('发送前校验：缺凭据、参数、endpoint、beforeSend 都不发', async () => {
  const cases = [
    [{ key: '' }, {}, 'missing_credentials'],
    [{ prompt: '' }, {}, 'invalid_input'],
    [{ size: '5000x1' }, {}, 'invalid_input'],
    [{ endpoint: 'https://localhost' }, {}, 'invalid_endpoint'],
    [{}, { beforeSend: async () => false }, 'before_send_declined'],
    [{}, { beforeSend: async () => { throw new Error('boom') } }, 'before_send_failed'],
  ]
  for (const [over, opts, reason] of cases) {
    const s = spy(() => ok(PNG))
    const r = await run(s, over, opts)
    assert.deepEqual(r, { status: 'not_sent', reason })
    assert.equal(s.calls.length, 0)
  }
})

test('无受控通道且无测试替身时不发', async () => {
  assert.deepEqual(await generateDirectImage(input), { status: 'not_sent', reason: 'transport_unavailable' })
})

test('明确拒绝码为 refused，且不含上游原文；其他 4xx/5xx 不确定', async () => {
  const secret = 'UPSTREAM-SECRET-TEXT'
  const refused = await run(spy(() => json({ error: { code: 'content_policy_violation', message: secret } }, 400)))
  assert.deepEqual(refused, { status: 'refused', reason: 'content_policy', detail: 'HTTP 400 · content_policy_violation' })
  assert.ok(!JSON.stringify(refused).includes(secret))
  const other = await run(spy(() => json({ error: { code: 'invalid_api_key', message: secret } }, 401)))
  assert.deepEqual(other, { status: 'refused', reason: 'upstream_rejected', detail: 'HTTP 401 · invalid_api_key' })
  const bad = await run(spy(() => json({ error: { message: secret, type: 'invalid_request_error' } }, 400)))
  assert.deepEqual(bad, { status: 'refused', reason: 'upstream_rejected', detail: 'HTTP 400 · invalid_request_error' })
  assert.ok(!JSON.stringify(other).includes(secret) && !JSON.stringify(bad).includes(secret))
  const s5 = spy(() => json({ error: { message: secret } }, 503))
  assert.deepEqual(await run(s5), { status: 'uncertain', reason: 'upstream_error', detail: 'HTTP 503' })
  assert.equal(s5.calls.length, 1)
})

test('超时：等待响应与读取 body 阶段均为 uncertain', async () => {
  const hang = spy((_u, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))))
  assert.deepEqual(await run(hang, {}, { timeoutMs: 30 }), { status: 'uncertain', reason: 'timeout' })
  const stall = spy(() => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"data":[')) } }), { status: 200 }))
  assert.deepEqual(await run(stall, {}, { timeoutMs: 30 }), { status: 'uncertain', reason: 'timeout' })
  const slowDns = await generateDirectImage(input, { fetch: hang.fetch, lookup: () => new Promise(() => {}), timeoutMs: 30 })
  assert.deepEqual(slowDns, { status: 'not_sent', reason: 'dns_timeout' })
  assert.equal(hang.calls.length, 1)
})

test('连接拒绝为 not_sent，其他网络错误为 uncertain', async () => {
  const refused = spy(() => { throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('x'), { code: 'ECONNREFUSED' }) }) })
  assert.deepEqual(await run(refused), { status: 'not_sent', reason: 'connection_refused' })
  const reset = spy(() => { throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) }) })
  assert.deepEqual(await run(reset), { status: 'uncertain', reason: 'network_error' })
  const midBody = spy(() => new Response(new ReadableStream({ pull(c) { c.error(new Error('reset')) } }), { status: 200 }))
  assert.deepEqual(await run(midBody), { status: 'uncertain', reason: 'network_error' })
})

test('URL 型响应、错误文件、HTML、多张图均为 uncertain', async () => {
  assert.deepEqual(await run(spy(() => json({ data: [{ url: 'https://cdn.example.com/a.png' }] }))), { status: 'uncertain', reason: 'url_response' })
  assert.deepEqual(await run(spy(() => json({ data: [{ url: 'https://cdn.example.com/a.png', b64_json: Buffer.from(PNG).toString('base64') }] }))), { status: 'uncertain', reason: 'url_response' })
  assert.deepEqual(await run(spy(() => ok(Buffer.from('<html>hi</html>')))), { status: 'uncertain', reason: 'not_image' })
  assert.deepEqual(await run(spy(() => ok(Buffer.from('GIF89a....')))), { status: 'uncertain', reason: 'not_image' })
  assert.deepEqual(await run(spy(() => new Response('<html></html>', { status: 200 }))), { status: 'uncertain', reason: 'invalid_response' })
  const two = { b64_json: Buffer.from(PNG).toString('base64') }
  assert.deepEqual(await run(spy(() => json({ data: [two, two] }))), { status: 'uncertain', reason: 'invalid_response' })
  assert.deepEqual(await run(spy(() => json({ data: [{ b64_json: '!!!!' }] }))), { status: 'uncertain', reason: 'invalid_response' })
})

test('超大响应流在上限处中止，不需要真实分配 28MiB', async () => {
  let pulled = 0, cancelled = false
  const chunk = new Uint8Array(4 * 1024 * 1024)
  const big = spy(() => new Response(new ReadableStream({
    pull(c) { pulled++; c.enqueue(chunk) },
    cancel() { cancelled = true },
  }), { status: 200 }))
  assert.deepEqual(await run(big), { status: 'uncertain', reason: 'response_too_large' })
  assert.ok(pulled <= 9 && cancelled)
  const declared = spy(() => new Response('{}', { status: 200, headers: { 'content-length': String(29 * 1024 * 1024) } }))
  assert.deepEqual(await run(declared), { status: 'uncertain', reason: 'response_too_large' })
  // 解码后超过 20MiB 的 base64（仅声明长度，内容合法字符）
  const b64 = 'A'.repeat(Math.ceil((20 * 1024 * 1024 + 3) / 3) * 4)
  assert.deepEqual(await run(spy(() => json({ data: [{ b64_json: b64 }] }))), { status: 'uncertain', reason: 'image_too_large' })
})

test('DNS：私有地址、映射地址、任一地址私有、失败均不发', async () => {
  for (const addr of ['10.0.0.5', '127.0.0.1', '169.254.169.254', '192.168.1.1', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:7f00:1', 'garbage']) {
    const s = spy(() => ok(PNG))
    const r = await run(s, {}, { lookup: async () => [{ address: '93.184.216.34' }, { address: addr }] })
    assert.deepEqual(r, { status: 'not_sent', reason: 'dns_private' }, addr)
    assert.equal(s.calls.length, 0)
  }
  const fail = spy(() => ok(PNG))
  assert.deepEqual(await run(fail, {}, { lookup: async () => { throw new Error('ENOTFOUND') } }), { status: 'not_sent', reason: 'dns_failed' })
  assert.deepEqual(await run(fail, {}, { lookup: async () => [] }), { status: 'not_sent', reason: 'dns_failed' })
  assert.equal(fail.calls.length, 0)
  assert.equal((await run(spy(() => ok(PNG)), {}, { lookup: async () => [{ address: '::ffff:8.8.8.8' }] })).status, 'succeeded')
})

test('重定向不跟随且不重试', async () => {
  for (const status of [301, 302, 307, 308]) {
    const s = spy(() => new Response(null, { status, headers: { location: 'https://evil.example.com/' } }))
    assert.deepEqual(await run(s), { status: 'uncertain', reason: 'redirect' })
    assert.equal(s.calls.length, 1)
  }
})
