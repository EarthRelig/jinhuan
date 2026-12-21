import type { Env } from '../env.ts'
import { hmacHex } from '../lib/crypto.ts'
import { now } from '../lib/time.ts'
import { botCallbackUrl, botMaintainerActive, botSigningSecret } from './chat-bots.ts'

// i 指现有群机器人安装；仅维护者可以把自己的回调登记为生图服务。
// 回调登记在一个群（登记群）里，主人可以把这个生图服务共享到本人所在的其他已开通群：
// 安装须仍在登记群里有效（维护者仍在群、未被封禁），每个使用群仍按授权记录核对主人在该群的成员身份。
export const imageBotIsActive = `i.enabled=1 AND i.callback_url IS NOT NULL AND ${botMaintainerActive}
  AND EXISTS(SELECT 1 FROM users bot WHERE bot.id=i.bot_id AND bot.kind='bot' AND bot.disabled=0)`
export const imageBotIsBound = `i.id=p.bot_installation_id AND i.created_by=p.owner_id AND ${imageBotIsActive}`
export const imageBotAvailable = `(p.kind='direct' OR EXISTS(SELECT 1 FROM chat_bot_installations i WHERE ${imageBotIsBound}))`
export const imageBotTransportReady = (env: Env) => !!env.CHAT_BOT_WEBHOOK_KEY && typeof env.PUBLIC_BOT_CALLBACK === 'function'

export type ImageBotReceiver = { id: string; key_version: string; callback_url: string; token_hash: string }
export async function dispatchImageBot(env: Env, bot: ImageBotReceiver, event: { event_id: string; job_id: string; prompt: string; size: string }, beforeSend: () => Promise<boolean>) {
  const url = botCallbackUrl(env, bot.callback_url), key = env.CHAT_BOT_WEBHOOK_KEY, transport = env.PUBLIC_BOT_CALLBACK
  if (!url || !key || !transport) return 'not_sent'
  // 未指定尺寸时不带 size 字段，机器人自行决定。
  const { size, ...rest } = event
  const body = JSON.stringify({ type: 'image.generate', ...rest, ...(size ? { size } : {}) })
  const timestamp = String(now())
  const signature = await hmacHex(await botSigningSecret(key, bot.id, bot.key_version), timestamp + '.' + body)
  if (!await beforeSend()) return 'not_sent'
  try {
    const response = await transport(url, {
      method: 'POST', signal: AbortSignal.timeout(5000), body,
      headers: { 'content-type': 'application/json', 'x-jinhuan-event': event.event_id,
        'x-jinhuan-timestamp': timestamp, 'x-jinhuan-signature': 'sha256=' + signature },
    })
    await response.body?.cancel().catch(() => {})
    // 只有 202 表示机器人接了生图任务。其他 2xx 多半是不认识 image.generate 的旧版机器人：
    // 它只确认收到、不会出图，按拒绝处理，立即释放并发位，渠道面板显示「机器人不支持生图」。
    if (response.status === 202) return 'accepted'
    if (response.ok) return 'unsupported'
    return 'uncertain'
  } catch { return 'uncertain' } // 不重发：回调可能已开始生图，只是没能确认收到。
}
