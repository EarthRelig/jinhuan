// 人生得意需尽欢：群里机器人相关的消息（群机器人、被标记为 BOT 的成员、指令和回复）单独放在侧栏，
// 和投票 / 接龙用同一个分屏位置。消息用群聊同一个渲染函数画，发言带 bot_space 标记，留在侧栏。
const BOT_USER = /^bot_[a-f0-9]{12}$/
const POLL_MS = 4000, PEEK_MS = 60000
const clock = (s) => new Date(s * 1000).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

// live()：群聊 WebSocket 连着时为真。连着时新 BOT 消息靠推送的 bot_space 计数触发 signal()，不再定时请求；断开时才按间隔轮询兜底
export function createBotSpace({ pane, chat, scroller, opener, group, me, h, icon, api, toast, confirm, render, onJump, live = () => false }) {
  const doc = pane.ownerDocument, win = doc.defaultView
  const seenKey = `botSpaceSeen:${me?.id || 0}:${group.id}`
  const readSeen = () => { try { return Number(win.localStorage.getItem(seenKey)) || 0 } catch { return 0 } }
  const writeSeen = (id) => { try { win.localStorage.setItem(seenKey, String(id)) } catch { /* 只影响小红点 */ } }
  let opened = false, dead = false, prior = null, version = 0, timer = 0, peekTimer = 0, busy = false
  let first = 0, last = 0, more = false, canManage = false, reply = null, marked = new Set(), latest = 0
  const items = new Map(), rows = new Map()

  const head = h('div', { class: 'bs-heading' },
    h('img', { src: '/logo.svg', alt: '', width: 25, height: 25 }),
    h('strong', null, '人生得意需尽欢'))
  const tool = (ic, label, fn) => h('button', { class: 'gr-tool', type: 'button', title: label, 'aria-label': label, onclick: fn }, icon(ic))
  const manageButton = h('button', { class: 'btn btn-ghost sm', type: 'button', hidden: true, 'aria-expanded': 'false', onclick: () => toggleManage() }, '管理 BOT 成员')
  const collapse = tool('close', '收起侧栏', () => close(true))
  const older = h('button', { type: 'button', class: 'btn btn-ghost sm bs-older', hidden: true, onclick: () => loadOlder() }, '更早的消息')
  const list = h('div', { class: 'bs-list', role: 'log', 'aria-label': '人生得意需尽欢消息' })
  const empty = h('p', { class: 'muted bs-empty', hidden: true }, '发送 /help，查看本群机器人指令。')
  const feed = h('div', { class: 'bs-feed', tabindex: 0 }, older, empty, list)
  const manage = h('div', { class: 'bs-manage', hidden: true })
  const status = h('p', { class: 'muted bs-status', role: 'status' })
  const replyChip = h('div', { class: 'bs-reply', hidden: true })
  const input = h('textarea', { class: 'input bs-input', rows: 2, maxlength: 2000, 'aria-label': '在「人生得意需尽欢」发言',
    placeholder: '和机器人说点什么，或输入 /help 查看指令',
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } } })
  const sendButton = h('button', { class: 'btn btn-primary sm', type: 'submit' }, '发送')
  const help = h('button', { type: 'button', class: 'bs-help', title: '填入 /help，发送后查看本群指令',
    onclick: () => {
      if (!input.value.trim()) input.value = '/help'
      help.hidden = true
      input.focus({ preventScroll: true })
    } }, '/help')
  input.addEventListener('input', () => { help.hidden = !!input.value.trim() })
  const compose = me ? h('form', { class: 'bs-compose', onsubmit: (e) => { e.preventDefault(); send() } }, replyChip, input, h('div', { class: 'bs-send-row' }, help, status, sendButton)) : status
  const body = h('div', { class: 'gr-current bs-body' }, h('div', { class: 'bs-actions' }, h('span', { class: 'muted bs-hint' }, '机器人消息不计入群聊未读'), h('span', { class: 'grow' }), manageButton), manage, feed, compose)
  const panel = h('section', { class: 'gr-panel bs-panel', hidden: true, 'aria-label': '人生得意需尽欢',
    onkeydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); close(true) } } },
    h('header', { class: 'gr-head' }, head, h('span', { class: 'grow' }), tool('refresh', '刷新「人生得意需尽欢」', () => reload()), collapse), body)
  const gutter = h('div', { class: 'gr-divider ca-gap', 'aria-hidden': 'true', hidden: true })
  pane.append(gutter, panel)

  function layout() {
    if (!opened) return
    const wide = pane.clientWidth >= 720
    if (!wide && !chat.inert) prior = scroller.scrollTop
    if (wide && chat.inert && prior !== null) { chat.inert = false; scroller.scrollTop = prior; prior = null }
    chat.inert = !wide
    pane.classList.add('gr-open', 'ca-open'); pane.classList.toggle('gr-wide', wide)
    pane.style.setProperty('--guess-w', Math.min(460, Math.max(320, pane.clientWidth - 320)) + 'px')
    panel.hidden = false; gutter.hidden = !wide
  }
  const observer = new ResizeObserver(layout); observer.observe(pane)

  // ---- 消息列表 ----
  const nearBottom = () => feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80
  const toBottom = () => { feed.scrollTop = feed.scrollHeight }
  function rowOf(m) {
    const node = render(m, api_)
    const uid = m.user?.id, botUser = BOT_USER.test(m.user?.username || '')
    const tools = canManage && uid && uid !== me?.id && !botUser && !m.system_kind && h('div', { class: 'bs-row-tools' },
      marked.has(uid)
        ? h('button', { class: 'btn-text sm', type: 'button', onclick: () => unmark(uid, m.user.name || m.user.username) }, '移回群聊')
        : h('button', { class: 'btn-text sm', type: 'button', onclick: () => mark(uid, m.user.name || m.user.username) }, '标记发送者为 BOT'))
    return h('div', { class: 'bs-item', 'data-bot-space': m.id }, node, tools)
  }
  function paint(m) {
    items.set(m.id, m)
    const node = rowOf(m), old = rows.get(m.id)
    rows.set(m.id, node)
    if (old) { old.replaceWith(node); return }
    const after = [...rows.keys()].filter(id => id > m.id && rows.get(id).isConnected).sort((a, b) => a - b)[0]
    if (after) list.insertBefore(node, rows.get(after)); else list.append(node)
  }
  function repaintAll() { for (const m of items.values()) paint(m) }
  function reset() { items.clear(); rows.clear(); list.replaceChildren(); first = last = 0 }
  function take(data) {
    canManage = !!data.can_manage
    manageButton.hidden = !canManage
    for (const m of data.items) paint(m)
    if (data.items.length) {
      first = first ? Math.min(first, data.items[0].id) : data.items[0].id
      last = Math.max(last, data.items.at(-1).id)
    }
    empty.hidden = items.size > 0
    if (last > latest) latest = last
    if (opened) markSeen()
  }
  async function reload() {
    const rev = ++version
    status.textContent = '正在加载…'
    try {
      const data = await api(`/chat/groups/${group.id}/bot-space`)
      if (data.can_manage) await loadMarked()
      if (dead || rev !== version) return
      reset(); take(data); more = data.more; older.hidden = !more
      status.textContent = ''
      toBottom()
    } catch (e) { if (!dead && rev === version) status.textContent = e.message }
  }
  async function loadOlder() {
    if (!first || busy) return
    busy = true; older.disabled = true
    const height = feed.scrollHeight, rev = version
    try {
      const data = await api(`/chat/groups/${group.id}/bot-space?before=${first}`)
      if (dead || rev !== version) return
      take(data); more = data.more; older.hidden = !more
      feed.scrollTop += feed.scrollHeight - height
    } catch (e) { toast(e.message, 'err') } finally { busy = false; older.disabled = false }
  }
  async function poll() {
    win.clearTimeout(timer)
    if (dead || !opened) return
    if (!doc.hidden && !busy && last) {
      const rev = version, stick = nearBottom()
      try {
        let data
        do {
          data = await api(`/chat/groups/${group.id}/bot-space?after=${last}`)
          if (dead || rev !== version) return
          take(data)
        } while (data.more)
        if (stick) toBottom()
      } catch { /* 下一轮再试 */ }
    } else if (!last && !doc.hidden && version) await reload()
    if (!dead && opened && !live()) timer = win.setTimeout(poll, POLL_MS)
  }

  // ---- 小红点：侧栏关着时低频看一眼有没有新的 BOT 消息 ----
  function markSeen() { if (latest > readSeen()) writeSeen(latest); opener.classList.remove('has-bot-news') }
  async function peek() {
    win.clearTimeout(peekTimer)
    if (dead) return
    if (!opened && !doc.hidden && me) {
      try {
        const data = await api(`/chat/groups/${group.id}/bot-space?peek=1`)
        if (!dead && !opened) {
          latest = Math.max(latest, data.latest || 0)
          const seen = readSeen()
          if (!seen && latest) writeSeen(latest) // 第一次用：已有的消息不算新消息
          opener.classList.toggle('has-bot-news', !!seen && latest > seen)
        }
      } catch { /* 小红点失败不影响聊天 */ }
    }
    if (!dead && !live()) peekTimer = win.setTimeout(peek, PEEK_MS)
  }

  // ---- 发言 ----
  function setReply(m) {
    reply = m && !m.deleted ? m : null
    replyChip.hidden = !reply
    replyChip.replaceChildren(...(reply ? [h('span', null, '回复 ', h('strong', null, reply.user?.name || reply.user?.username || ''), '：', (reply.body || '[图片]').slice(0, 40)),
      h('button', { class: 'btn-text sm', type: 'button', 'aria-label': '取消回复', onclick: () => setReply(null) }, '×')] : []))
    if (reply) input.focus({ preventScroll: true })
  }
  async function send(text) {
    const value = (text ?? input.value).trim()
    if (!value || sendButton.disabled) return
    sendButton.disabled = true; status.textContent = '正在发送…'
    try {
      const d = await api(`/chat/groups/${group.id}/messages`, { method: 'POST', body: { body: value, bot_space: true, ...(reply && text === undefined ? { reply_to: reply.id } : {}) } })
      if (dead) return
      if (text === undefined) { input.value = ''; help.hidden = false; setReply(null) }
      status.textContent = ''
      if (d.message) { take({ items: [d.message], can_manage: canManage }); toBottom() }
      poll()
    } catch (e) { if (!dead) status.textContent = e.message } finally { sendButton.disabled = false }
  }
  function atUser(name) {
    const before = input.value.slice(0, input.selectionStart ?? input.value.length)
    const insert = (/\S$/.test(before) ? ' ' : '') + '@' + name + ' '
    input.setRangeText(insert, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end')
    help.hidden = !!input.value.trim()
    input.focus()
  }
  function jumpTo(id) {
    const node = rows.get(id)
    if (!node) return onJump?.(id)
    node.scrollIntoView({ block: 'center' })
    node.classList.remove('bs-flash'); void node.offsetWidth; node.classList.add('bs-flash')
  }

  // ---- 标记 / 移回 ----
  async function loadMarked() {
    try {
      const d = await api(`/chat/groups/${group.id}/bot-space/members`)
      marked = new Set(d.members.map(m => m.id))
      drawManage(d)
    } catch (e) { marked = new Set(); manage.replaceChildren(h('p', { role: 'alert' }, e.message)) }
  }
  function drawManage(d) {
    manage.replaceChildren(
      h('h3', null, '被标记为 BOT 的成员'),
      h('p', { class: 'muted' }, '标记后，这个成员在本群的消息（包括以前的）都只出现在「人生得意需尽欢」；移回群聊后，消息会回到群聊。'),
      d.members.length ? h('ul', { class: 'ca-list' }, d.members.map(m => h('li', null,
        h('span', null, h('strong', null, m.name || m.username), h('small', { class: 'muted' }, ` @${m.username} · ${m.marked_by_name || m.marked_by_username || '未知'} 于 ${clock(m.marked_at)} 标记`)),
        h('button', { class: 'btn btn-ghost sm', type: 'button', onclick: () => unmark(m.id, m.name || m.username) }, '移回群聊')))) : h('p', { class: 'muted' }, '还没有标记任何成员。可以在群成员列表或这里的消息下方标记。'),
      d.log.length ? h('details', { class: 'bs-log' }, h('summary', null, '最近的标记记录'), h('ul', null, d.log.map(l =>
        h('li', null, `${clock(l.at)} · ${l.actor_name || l.actor_username || '未知'} ${l.action === 'mark' ? '标记' : '移回'}了 ${l.name || l.username || '已注销用户'}`)))) : null)
  }
  function toggleManage(force) {
    const show = force ?? manage.hidden
    manage.hidden = !show
    manageButton.setAttribute('aria-expanded', String(show))
    manageButton.textContent = show ? '收起管理' : '管理 BOT 成员'
  }
  async function mark(uid, name) {
    if (!await confirm(`把「${name}」标记为 BOT？TA 在本群的消息（包括以前的）以后只在「人生得意需尽欢」显示。`)) return
    await change(() => api(`/chat/groups/${group.id}/bot-space/members/${uid}`, { method: 'PUT' }), `已把「${name}」标记为 BOT`)
  }
  async function unmark(uid, name) {
    if (!await confirm(`把「${name}」移回群聊？TA 的消息会重新出现在群聊里。`)) return
    await change(() => api(`/chat/groups/${group.id}/bot-space/members/${uid}`, { method: 'DELETE' }), `已把「${name}」移回群聊`)
  }
  async function change(run, done) {
    try { await run(); toast(done, 'ok'); await reload(); api_.onRouting?.() } catch (e) { toast(e.message, 'err') }
  }

  // ---- 打开 / 关闭 ----
  function open() {
    if (dead) return
    if (opened) { close(true); return }
    opened = true
    opener.setAttribute('aria-expanded', 'true')
    layout()
    reload().then(() => { if (opened && !live()) timer = win.setTimeout(poll, POLL_MS) })
    collapse.focus({ preventScroll: true })
  }
  function close(focus = false) {
    if (!opened) return
    opened = false; version++; win.clearTimeout(timer)
    pane.classList.remove('gr-open', 'gr-wide', 'ca-open'); pane.style.removeProperty('--guess-w'); chat.inert = false
    panel.hidden = gutter.hidden = true
    opener.setAttribute('aria-expanded', 'false')
    if (prior !== null) { scroller.scrollTop = prior; prior = null }
    if (focus) opener.focus({ preventScroll: true })
    peek()
  }
  const onVisible = () => { if (!doc.hidden && opened) poll() }
  doc.addEventListener('visibilitychange', onVisible)
  function destroy() {
    dead = true; opened = false; win.clearTimeout(timer); win.clearTimeout(peekTimer); observer.disconnect()
    doc.removeEventListener('visibilitychange', onVisible)
    panel.remove(); gutter.remove()
  }
  // 实时连接告诉我们有 BOT 消息时立刻拉一次（没有实时连接时靠轮询）
  function signal() { if (opened) poll(); else peek() }
  const api_ = { open, close, destroy, signal, send, atUser, setReply, jumpTo, refresh: reload, items: () => [...items.values()], get opened() { return opened }, onRouting: null }
  peek()
  return api_
}
