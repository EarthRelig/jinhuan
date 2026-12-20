# 生图直连解码器与自托管发布

Worker 与自托管 Node 共用图片结构校验；压缩像素的完整解码、元数据清理依赖 `sharp`。`sharp` 是 `website/package.json` 中的直接生产依赖，但由运行时动态加载，不打入 Cloudflare Worker 包，也不打入自托管服务器单文件包。这样 Workers 构建不需要解析或携带 Node 原生模块；Workers 运行时没有该 Node 解码器时，两种生图通道都不会发送上游请求，不会只凭文件头放行。

`website/deploy/release.mjs` 只上传 `server/dist/app.mjs` 等明确列出的文件，不上传 `node_modules`，也不会替站长安装依赖。要在自托管 Node 上启用生图，站长须在发布前通过现有受控的软件供应流程，将锁定版本 `sharp@0.35.5` 及其完整依赖放到 `/meme/app/node_modules/sharp` 可解析的位置（或保证 Node 对发布目录中的 `server/dist/app.mjs` 可解析的等效共享路径）。该位置在 `/meme/app/releases/` 之外，版本切换不会清除它。

准备的二进制必须匹配生产服务器的操作系统、CPU 架构、libc 和 Node 运行时；本项目服务器构建目标为 Node 24，`sharp@0.35.5` 要求 Node.js `>=20.9.0`。不能把开发机的 `node_modules` 或其他平台的原生二进制复制到服务器。供应完成后，站长应在目标服务用户和实际 Node 运行时下执行解码探测，并做一次无真实上游的本地假数据验证；部署脚本本身不下载、安装或复制原生模块。

若运行时、模块解析或原生解码器不可用，探测和图片清理失败都会 fail closed：直连请求返回 `not_sent`，群机器人任务不会派发；两者都不会改用普通 `fetch`。未完成服务器侧验证前，不要启用生图服务；若已开放后运行环境失效，立即暂停相关生图服务并关闭相关群的生图空间。修复运行环境后重启服务（解码器探测结果按进程缓存），重新验证后再由站长决定是否恢复。此限制不影响 Workers 构建或非生图功能。

群机器人复用 `CHAT_BOT_WEBHOOK_KEY` 和自托管 Node 已配置的 `PUBLIC_BOT_CALLBACK`。模型的地址、身份和密钥由机器人自身管理；具体见[群机器人回调协议](image-space-bot.md)。
