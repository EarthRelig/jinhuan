// 离线 Chrome 冒烟测试。只用本地脚本、样式和模拟接口，禁止页面访问网络。
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

async function exercise() {
  const check = (value, label) => { if (!value) throw new Error(label) }
  const tick = () => new Promise(resolve => setTimeout(resolve, 50))
  for (const width of [320, 390, 980]) {
    const pane = h('div', { class: 'cm-pane', style: { width: width + 'px', height: '680px' } })
    const chat = h('div', { class: 'cm-chat-column' }), opener = h('button')
    pane.append(chat, opener)
    document.body.append(pane)
    let reads = 0, allowed = true
    const long = '<b>测试</b>\n'.padEnd(2000, 'a')
    const list = ['first', 'second', 'own'].map((work_id, i) => ({
      work_id, mine: i === 2, prompt: i === 2 ? '自己的文字' : null, liked: false, favorited: false, like_count: i, favorite_count: 0,
      author: '其他人的长昵称'.repeat(10), provider: '提供者', size: '768x1024', image_width: 1254, image_height: 1254, published_at: 100,
    }))
    const calls = []
    let savedPersona = null
    const api = async (path, options = {}) => {
      calls.push([options.method ?? 'GET', path])
      if (path.endsWith('/prompt')) { reads++; return { prompt: long } }
      if (path === '/image-jobs') return { max_running: 1, jobs: [] }
      if (/\/(like|favorite)$/.test(path)) {
        // 和服务端一样返回绝对计数（服务端记录是权威），不依赖界面上的乐观值。
        const id = list.findIndex(w => path.includes('/' + w.work_id + '/')), on = options.method === 'PUT', like = path.endsWith('/like')
        const base = ['first', 'second', 'own'][id] && { like_count: id, favorite_count: 0 }
        return like ? { like_count: base.like_count + (on ? 1 : 0), favorite_count: 0, liked: on, favorited: false }
          : { like_count: base.like_count, favorite_count: on ? 1 : 0, liked: false, favorited: on }
      }
      if (path.startsWith('/image-favorites')) return { works: [{ ...list[0], favorited: true, group_id: 7, group_name: '守矢神社' }], next: null }
      if (path.endsWith('/image-personas/match')) {
        const prompt = options.body?.prompt ?? ''
        return { matches: [['小满', 601, ['满满']], ['晚风', 605, []]].filter(([n, , a]) => [n, ...a].some(x => prompt.includes(x)))
          .map(([name, user_id, aliases]) => ({ user_id, name, matched: aliases.find(a => prompt.includes(a)) ?? name, aliases, look: '圆脸', memory: '', avatar: null, has_reference: false, updated_at: 1 })) }
      }
      if (path.endsWith('/image-personas')) return { me: 604, personas: [
        { user_id: 604, name: '麦麦', username: 'mm', aliases: [], look: '', memory: '', avatar: null, has_reference: false, usable_image: false, updated_at: 0, is_default: true, mine: true },
        { user_id: 601, name: '小满', username: 'xm', aliases: ['满满'], look: '圆脸，黑框眼镜', memory: '爱喝奶茶', avatar: null, has_reference: false, usable_image: false, updated_at: 100, is_default: false, mine: false },
        { user_id: 605, name: '晚风', username: 'wind', aliases: [], look: '', memory: '', avatar: null, has_reference: false, usable_image: true, updated_at: 0, is_default: true, mine: false },
        { user_id: 606, name: '路人', username: 'x', aliases: [], look: '', memory: '', avatar: null, has_reference: false, usable_image: false, updated_at: 0, is_default: true, mine: false }] }
      if (/\/image-personas\/\d+$/.test(path)) { savedPersona = [path, options.body]; return { ok: true } }
      if (path.endsWith('/members')) return { members: [{ id: 601, name: '小满' }, { id: 605, name: '晚风' }, { id: 606, nick: '路人', username: 'x' }] }
      const detail = list.find(w => path.split('?')[0].endsWith('/' + w.work_id))
      if (detail) return { works: [{ ...detail, prompt: allowed ? long : null }], can_read_prompt: allowed }
      const query = new URL(path, 'https://x').searchParams
      return { works: query.get('mine') === '1' ? list.filter(w => w.mine) : list, can_read_prompt: allowed }
    }
    const copied = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { copied.push(text) } } })
    const toasts = []
    const space = createImageSpace({ pane, chat, opener, scroller: chat, group: { id: 1 }, h, api, active: () => true, toast: (m, k) => toasts.push([m, k]) })
    // 本群服务只支持 1:1 全档和 3:4 的 1K/2K。
    space.open({ can_create: true, can_reference: true, sizes: ['1024x1024', '2048x2048', '3968x3968', '768x1024', '1536x2048'], reference_sizes: ['1024x1024'] })
    await tick()
    const tab = text => [...pane.querySelectorAll('.image-tabs button')].find(b => b.textContent === text)
    const form = pane.querySelector('.image-space form'), sortBar = pane.querySelector('.image-sort')
    // 作品墙只浏览：不显示生成表单；有排序。
    check(form.hidden && !sortBar.hidden && tab('作品墙').getAttribute('aria-pressed') === 'true', '作品墙与生成隔离 ' + width)
    check(!pane.querySelector('details, .image-prompt summary'), '不再有展开提示词')
    const wall = pane.querySelector('.image-wall')
    const [first, second] = wall.querySelectorAll('article')
    const credit = first.querySelector('.image-credit')
    const detailButton = credit.querySelector('button')
    const card1 = first.getBoundingClientRect(), card2 = second.getBoundingClientRect()
    check(width === 320 ? card2.top - card1.bottom >= 12 : card2.left - card1.right >= 12, '列数和卡片间距 ' + width)
    check(credit.scrollWidth <= credit.clientWidth && detailButton.offsetHeight >= 34, '长昵称不挤占详情按钮 ' + width)
    check(first.querySelector('img').getAttribute('src').endsWith('?thumb=1'), '作品墙使用缩略图')
    check(wall.scrollWidth <= wall.clientWidth, '卡片工具栏不撑破 ' + width)
    // 排序。
    ;[...sortBar.children].find(b => b.textContent === '爱心最多').click()
    await tick()
    check(calls.some(([m, p]) => m === 'GET' && p.includes('sort=likes')), '按爱心排序请求')
    // 爱心：本人作品没有爱心按钮；点他人作品立即更新，并以服务端返回的计数为准。
    const own = [...wall.querySelectorAll('article')][2]
    check(!own.querySelector('.image-like') && own.querySelector('.image-favorite'), '本人作品不能点爱心')
    const heart = wall.querySelector('article .image-like')
    const startLikes = list[0].like_count
    heart.click(); await tick()
    check(heart.getAttribute('aria-pressed') === 'true' && heart.querySelector('.image-reaction-count').textContent === String(startLikes + 1)
      && calls.some(([m, p]) => m === 'PUT' && p.endsWith('/first/like')), '点爱心')
    const star = wall.querySelector('article .image-favorite')
    star.click(); await tick()
    check(star.getAttribute('aria-pressed') === 'true' && toasts.some(([m]) => m.includes('收藏室')), '收藏进收藏室')
    // 复制提示词：他人作品按权限读取原文后复制，本人作品直接复制。
    wall.querySelector('article .image-copy-prompt').click(); await tick()
    check(copied.at(-1) === long && reads === 1, '复制他人提示词')
    own.querySelector('.image-copy-prompt').click(); await tick()
    check(copied.at(-1) === '自己的文字' && reads === 1, '复制自己的提示词不再请求')
    // 详情：完整提示词、尺寸、下载。
    detailButton.click(); await tick()
    const full = pane.querySelector('.image-prompt-full .image-prompt-text')
    check(full && full.textContent === long && !full.children.length, '详情显示完整提示词且不解析 HTML')
    check(full.scrollWidth <= full.clientWidth + 1, '详情提示词长行换行 ' + width)
    const meta = pane.querySelector('.image-work-meta')?.textContent ?? ''
    check(meta.includes('请求 3:4 · 1K') && meta.includes('实际 1254×1254'), '详情同时显示请求与实际尺寸：' + meta)
    const link = pane.querySelector('.image-wall article .image-download')
    check(link && link.getAttribute('href') === '/api/image-works/first/media?download=1' && link.hasAttribute('download'), '详情有下载原图')
    pane.querySelector('.image-wall article .image-preview').click()
    await tick()
    const boxLink = pane.querySelector('.image-lightbox .image-download')
    check(boxLink && boxLink.getAttribute('href').endsWith('?download=1'), '大图里有下载原图')
    pane.querySelector('.image-lightbox').close()
    // 我的创作：生成入口在这里，只列本人作品。
    tab('我的创作').click(); await tick()
    check(!form.hidden && sortBar.hidden && wall.querySelectorAll('article').length === 1, '我的创作有生成表单且只列本人作品 ' + width)
    check(!pane.querySelector('.image-reference-toolbar button').hidden && pane.querySelector('input[type=file]').accept.includes('image/png'), '支持参考图的服务显示图片选择器')
    // 粘贴与拖放参考图。用真实的剪贴板/拖放事件对象，和用户操作走同一路径。
    const prompt = pane.querySelector('.image-space textarea'), chips = () => [...pane.querySelectorAll('.image-reference-chip')]
    const png = name => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], name, { type: 'image/png' })
    const paste = (...items) => {
      const data = new DataTransfer()
      for (const item of items) typeof item === 'string' ? data.setData('text/plain', item) : data.items.add(item)
      const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
      prompt.dispatchEvent(event)
      return event
    }
    prompt.value = ''
    const textOnly = paste('普通文字')
    check(!textOnly.defaultPrevented && !chips().length, '只有文字时照常粘贴')
    const shot = paste(png('image.png'))
    check(shot.defaultPrevented && chips().length === 1 && chips()[0].textContent.includes('粘贴图片-1.png'), '粘贴截图成为参考图')
    check(chips()[0].querySelector('img')?.src.startsWith('blob:'), '参考图显示缩略图')
    paste(png('image.png'), '一起复制的说明')
    check(chips().length === 2 && chips()[1].textContent.includes('粘贴图片-2.png') && prompt.value === '一起复制的说明', '图文混合：图进参考图，文字进提示词')
    const drop = new DataTransfer(); drop.items.add(png('drag.png')); drop.items.add(new File(['x'], 'note.txt', { type: 'text/plain' }))
    prompt.dispatchEvent(new DragEvent('drop', { dataTransfer: drop, bubbles: true, cancelable: true }))
    await tick()
    check(chips().length === 3 && chips()[2].textContent.includes('drag.png'), '拖入图片，非图片跳过')
    check(toasts.some(([m, k]) => k === 'err' && m.includes('PNG')), '非图片给出原因')
    paste(png('a.png'), )
    paste(png('b.png'))
    check(chips().length === 4 && toasts.some(([m]) => m.includes('最多 4 张')), '超过 4 张不再添加')
    chips()[0].querySelector('button').click()
    check(chips().length === 3, '可移除单张参考图')
    check(pane.querySelector('.image-space form').scrollWidth <= pane.querySelector('.image-space form').clientWidth + 1, '参考图列表不撑破面板 ' + width)
    // 有参考图时可选尺寸收窄到支持编辑的服务（这里只有 1:1 · 1K）。
    const pickerNow = pane.querySelector('.image-size-picker select')
    pickerNow.value = '3:4'; pickerNow.dispatchEvent(new Event('change'))
    check(pane.querySelector('.image-size-picker').dataset.size === '' && pickerNow.querySelector('option[value="3:4"]').disabled, '有参考图时只能选支持编辑的尺寸')
    while (chips().length) chips()[0].querySelector('button').click()
    prompt.value = ''
    const picker = pane.querySelector('.image-size-picker'), ratio = picker.querySelector('select')
    const tier = id => picker.querySelector(`[data-tier="${id}"]`)
    check(picker.dataset.size === '' && ratio.value === 'auto' && picker.querySelector('.image-tiers').hidden && picker.textContent.includes('由服务决定尺寸'), '默认不指定尺寸')
    ratio.value = '1:1'; ratio.dispatchEvent(new Event('change'))
    check(picker.dataset.size === '1024x1024' && !picker.querySelector('.image-tiers').hidden && tier('1k').getAttribute('aria-pressed') === 'true', '选 1:1 后出现清晰度，默认 1K')
    check([...ratio.options].find(o => o.value === '16:9').disabled && !ratio.querySelector('option[value="3:4"]').disabled, '无服务支持的比例被禁用 ' + width)
    tier('4k').click()
    check(picker.dataset.size === '3968x3968', '1:1 可切到 4K')
    ratio.value = '3:4'; ratio.dispatchEvent(new Event('change'))
    check(picker.dataset.size === '768x1024' && tier('4k').disabled && !tier('2k').disabled, '换比例后 4K 不可用时退到可用档')
    tier('2k').click()
    check(picker.dataset.size === '1536x2048' && picker.textContent.includes('1536 × 2048'), '3:4 · 2K 显示像素 ' + width)
    tier('4k').click()
    check(picker.dataset.size === '1536x2048', '点禁用档不改变选择')
    check(picker.getBoundingClientRect().width <= form.clientWidth + 1, '选择器不撑破面板 ' + width)
    ratio.value = '1:1'; ratio.dispatchEvent(new Event('change'))
    // 提示词里写名字或外号：实时识别人物，可排除、可重新带上；提交时把排除的人物发给服务端。
    const promptBox = pane.querySelector('.image-space textarea'), bar = pane.querySelector('.image-persona-bar')
    promptBox.value = '满满和晚风在喝奶茶'; promptBox.dispatchEvent(new Event('input'))
    await new Promise(resolve => setTimeout(resolve, 500))
    const personaChips = () => [...bar.querySelectorAll('.image-persona-chip')]
    check(!bar.hidden && personaChips().length === 2 && personaChips()[0].textContent.includes('小满') && personaChips()[0].textContent.includes('满满'), '识别出人物与外号')
    personaChips()[1].querySelector('button').click()
    check(personaChips()[1].classList.contains('is-off') && bar.textContent.includes('已识别'), '点 × 排除人物')
    personaChips()[1].querySelector('button').click()
    check(!personaChips()[1].classList.contains('is-off'), '可重新带上')
    personaChips()[1].querySelector('button').click()
    pane.querySelector('.image-space form button[type=submit]').click()
    await tick()
    const sent = calls.findLast(([m, p]) => m === 'POST' && p.endsWith('/image-jobs'))
    check(sent, '提交了任务')
    check(bar.scrollWidth <= bar.clientWidth + 1, '人物标签不撑破面板 ' + width)
    promptBox.value = '一只猫'; promptBox.dispatchEvent(new Event('input'))
    await new Promise(resolve => setTimeout(resolve, 500))
    check(bar.hidden, '没写人名时不显示')
    // 收藏室：跨群，标明来源群。
    tab('收藏室').click(); await tick()
    check(form.hidden && wall.querySelector('.image-work-group')?.textContent === '来自 守矢神社', '收藏室跨群并标出来源')
    check(calls.some(([, p]) => p === '/image-favorites'), '收藏室请求')
    // 人物画像页：只能编辑自己的；其他成员只读，填过的在上，默认画像折叠。
    tab('人物画像').click(); await tick()
    const personaPage = pane.querySelector('.image-settings')
    const mineBox = personaPage.querySelector('.image-persona-mine')
    check(mineBox && mineBox.textContent.includes('麦麦') && mineBox.textContent.includes('我的画像') && mineBox.querySelector('textarea'), '我的画像可编辑 ' + width)
    const readOnly = [...personaPage.querySelectorAll('.image-persona:not(.image-persona-mine)')]
    check(readOnly.length === 3 && readOnly.every(card => !card.querySelector('input,textarea') && ![...card.querySelectorAll('button')].some(b => /编辑|补充/.test(b.textContent))), '其他成员只读，没有编辑入口')
    check(readOnly[0].textContent.includes('也叫 满满') && readOnly[0].textContent.includes('本人更新于'), '他人自填的画像显示在上方')
    const folded = personaPage.querySelector('.image-persona-defaults')
    check(folded && folded.querySelector('summary').textContent.includes('其他 2 位成员') && folded.textContent.includes('默认画像：用名字和头像') && folded.textContent.includes('默认画像：只用名字（没有可用头像）'), '默认画像折叠列出')
    mineBox.querySelector('input:not([type=file])').value = '麦子，小麦'
    mineBox.querySelector('textarea').value = '短发，戴耳机'
    mineBox.querySelector('button[type=submit]').click(); await tick()
    check(savedPersona && savedPersona[0].endsWith('/image-personas/604') && JSON.stringify(savedPersona[1].aliases) === '["麦子","小麦"]' && savedPersona[1].look === '短发，戴耳机', '只保存自己的画像：' + JSON.stringify(savedPersona))
    check(![...mineBox.querySelectorAll('button')].some(b => b.textContent === '恢复默认'), '还是默认画像时不显示恢复默认')
    check(personaPage.scrollWidth <= personaPage.clientWidth + 1, '人物画像页不撑破面板 ' + width)
    // 无阅读权：不显示复制按钮。
    allowed = false
    tab('作品墙').click(); await tick()
    check(!pane.querySelector('.image-wall .image-copy-prompt'), '无权不显示复制')
    space.close()
    check(!pane.querySelector('textarea').value && !pane.querySelector('article'), '关闭清空')
    space.destroy()
    pane.remove()
  }
  const root = h('div', { class: 'bs-feed image-settings' })
  const panel = h('section', { class: 'gr-panel image-space', style: { width: '306px', height: '580px' } }, root)
  document.body.append(panel)
  let created, error
  const bot = { id: 'bot-fixture', group_id: 101, name: '绘图机器人' }
  const provider = { id: 'image-fixture', kind: 'bot', bot_name: bot.name, bot_group_id: bot.group_id,
    paused: true, max_concurrency: 1, sizes: ['1024x1024'], groups: [] }
  showImageProviders({ root, h, button: (text, onclick) => h('button', { type: 'button', class: 'btn btn-ghost sm', onclick }, text),
    request: async (path, options) => {
      if (path.endsWith('/bot-installations')) return { bots: [bot] }
      if (path.endsWith('/groups')) return { groups: [{ group_id: 101 }, { group_id: 102 }] }
      if (path.endsWith('/' + provider.id)) return { provider }
      check(path === '/image-providers', '配置页请求路径')
      if (!options) return { providers: [] }
      created = options.body
      return { provider }
    }, groupName: id => `测试群 ${id}`, alive: () => true, toast: message => { error = message } })
  const click = text => {
    const target = Array.from(root.querySelectorAll('button')).find(b => b.textContent === text)
    check(target, '按钮存在：' + text)
    target.click()
  }
  await tick()
  click('＋ 添加服务')
  check(root.querySelectorAll('.image-method').length === 2 && root.scrollWidth <= root.clientWidth, '窄屏接入方式选择')
  click('填写 API 配置')
  check(root.querySelector('input[type=url]') && root.querySelector('input[type=password]') && root.querySelector('input[name=supports_image_edits]'), 'API 直连可声明支持图片编辑')
  const grid = root.querySelector('.image-size-grid')
  check(grid.querySelectorAll('tbody tr').length === 7 && grid.querySelectorAll('tbody input[type=checkbox]').length === 21, '尺寸表 7 种比例 × 3 档')
  check(grid.querySelectorAll('input:checked').length === 0 && root.textContent.includes('不限尺寸'), '新服务默认不限尺寸')
  ;[...grid.querySelectorAll('thead button')].find(b => b.textContent === '2K').click()
  check(grid.querySelectorAll('input:checked').length === 7 && grid.querySelector('input[value="1152x2048"]').checked, '整列切换 2K')
  ;[...grid.querySelectorAll('tbody th button')].find(b => b.textContent === '9:16').click()
  check(grid.querySelector('input[value="2304x4096"]').checked && grid.querySelector('input[value="576x1024"]').checked, '整行切换 9:16')
  check(root.scrollWidth <= root.clientWidth, '尺寸表不横向溢出')
  check(root.textContent.includes('images/edits'), '参考图能力说明')
  click('返回选择')
  click('选择现有机器人')
  await tick()
  check(!root.querySelector('input[type=url], input[type=password]'), '群机器人不填写地址和密钥')
  root.querySelector('select').value = bot.id
  root.querySelectorAll('.image-consents input[type=checkbox]').forEach(el => { el.checked = true })
  click('保存为暂停状态')
  await tick()
  check(!error && created?.kind === 'bot' && created.bot_installation_id === bot.id && !('api_key' in created), '绑定原有回调')
  check(JSON.stringify(created.sizes) === '[]', '不勾选即保存为不限尺寸：' + JSON.stringify(created.sizes))
  check(root.textContent.includes('测试群 101') && root.textContent.includes('测试群 102') && !root.querySelector('input[readonly]'), '可共享到登记群以外的本人所在群，不发新令牌')
  check(root.textContent.includes('回调登记在「测试群 101」'), '说明回调登记在哪个群')
  check(root.scrollWidth <= root.clientWidth, '管理页不横向溢出')

}

const dir = mkdtempSync(join(tmpdir(), 'image-prompt-'))
try {
  const read = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8')
  // 页面内联各模块，去掉模块之间的 import 行（它们共享同一作用域）。
  const strip = code => code.replace(/^import .*$/gm, '')
  const helper = read('app.js').match(/^function h\(tag,[\s\S]*?^}/m)?.[0]
  assert.ok(helper, '未找到站点 DOM 辅助函数')
  const page = join(dir, 'check.html')
  writeFileSync(page, `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
    <style>${read('style.css')}${read('chat.css')}</style><body><script type="module">
    const mediaUrl = value => value
    ${helper}
    ${read('chat-image-sizes.js')}
    ${strip(read('chat-image-space.js'))}
    ${strip(read('chat-image-providers.js'))}
    (${exercise.toString()})().then(() => {document.body.textContent='PASS'}, e => {document.body.textContent=e.stack})
    </script>`)
  const html = execFileSync(process.env.CHROME_BIN || 'google-chrome', ['--headless', '--disable-gpu', '--disable-background-networking',
    '--user-data-dir=' + join(dir, 'profile'), '--virtual-time-budget=15000', '--dump-dom', pathToFileURL(page).href],
  { encoding: 'utf8', timeout: 40000, stdio: ['ignore', 'pipe', 'pipe'] })
  assert.equal(html.split('<body>').at(-1).split('</body>')[0].slice(0, 500), 'PASS')
  console.log('作品墙布局、提示词、详情与接入方式检查通过，面板宽度 320 / 390 / 980 px')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
