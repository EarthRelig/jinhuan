import { openPromoEditor } from '/community-promo-editor.js'

for (const href of ['/community-promos.css', '/community-promo-editor.css']) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }))
}
const el = (tag, className, ...children) => {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}
const picture = (src, alt = '') => Object.assign(el('img', 'cp-picture'), {
  src, alt, width: 768, height: 432, decoding: 'async', loading: 'lazy'
})

// Small, separately animated watercolor details keep the artwork and link still.
const accents = {
  video: ['M-22 6 Q-22 -10 0 0 Q-4 16 -22 6 M0 0 Q10 -22 22 -10 Q20 1 0 0', 622, 31, '#6a954c'],
  invite: ['M0 15 C-37 -6 -9 -22 0 -9 C11 -24 34 -6 0 15', 476, 164, '#e78279'],
  locker: ['M0 -17 Q3 -3 13 0 Q2 3 0 17 Q-3 3 -13 0 Q-2 -3 0 -17', 378, 197, '#fff'],
  cloud: ['M-39 -12 Q-18 -14 0 3 Q13 -18 37 -15 Q10 -7 1 11 Q-23 -11 -39 -12', 492, 301, '#819caa']
}
function detail(kind) {
  const [shape, x, y, color] = accents[kind]
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '0 0 768 432')
  svg.setAttribute('class', 'cp-accent cp-mark-' + kind)
  const glyph = (d, x, y, fill, i) => {
    const group = document.createElementNS(svg.namespaceURI, 'g')
    group.setAttribute('transform', 'translate(' + x + ' ' + y + ')')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('fill', fill)
    path.setAttribute('d', d)
    if (i != null) {
      path.setAttribute('class', 'cp-mote')
      path.style.animationDelay = -(i * 1.9) + 's'
    }
    group.append(path)
    svg.append(group)
  }
  glyph(shape, x, y, color)
  const mote = kind === 'locker' ? 'M-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0' : 'M-11 5Q-4 -10 11 -5Q3 8 -11 5'
  const tint = { locker: '#fff', cloud: '#93aaba', video: '#ed9d82', invite: '#dfaaa2' }
  for (const [i, [dx, dy]] of [[-.23, .24], [.11, .43], [-.34, .68], [.32, .17]].entries()) {
    glyph(mote, 384 + dx * 768, dy * 432, tint[kind], i)
  }
  return svg
}

function card(item) {
  const src = item.image || (item.theme === 'custom' && item.poster) || '/community-promos/' + item.theme + '.webp'
  const link = el('a', 'cp-card', picture(src, item.title))
  if (!item.image && item.theme === 'custom' && item.poster) {
    const kind = item.poster.match(/poster-(cloud|locker|video)\.webp$/)?.[1]
    if (kind) link.append(detail(kind))
  }
  Object.assign(link, { href: item.url, target: '_blank', rel: 'noopener noreferrer' })
  const track = async event => {
    if (event.defaultPrevented || event.button !== (event.type === 'auxclick' ? 1 : 0)) return
    try {
      await fetch('/api/community-promos/click', {
        method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: item.id, revision: item.revision })
      })
    } catch { /* The destination has opened. Never retry a click on behalf of the user. */ }
  }
  link.addEventListener('click', track)
  link.addEventListener('auxclick', track)
  return link
}

export function mountPromos(page, userId) {
  const workspace = page.closest('.chat-workspace')
  const left = el('aside', 'cp-rail')
  const right = el('aside', 'cp-rail')
  const toggle = el('button', 'cp-toggle', el('span', '', '收起两侧广告'))
  const manage = el('button', 'cp-manage', '管理友链')
  manage.type = 'button'
  manage.title = '新增、编辑或删除我的友链'
  manage.onclick = () => edit('friend')
  const dock = el('div', 'cp-dock', left, el('div', 'cp-tools', manage, toggle))
  const key = 'chatPromosHidden:' + userId
  let collapsed = false
  try { collapsed = localStorage.getItem(key) === '1' } catch {}
  left.ariaLabel = '社区友链'
  right.ariaLabel = 'OAuth 应用'
  left.id = 'cp-friends'
  right.id = 'cp-apps'
  toggle.type = 'button'
  toggle.setAttribute('aria-controls', left.id + ' ' + right.id)
  toggle.onclick = () => {
    collapsed = !collapsed
    try {
      if (collapsed) localStorage.setItem(key, '1')
      else localStorage.removeItem(key)
    } catch {}
    syncVisibility()
  }
  dock.hidden = left.hidden = right.hidden = true
  document.body.append(dock, right)
  let editor, pending, wide, frame, closed = false
  function syncVisibility() {
    dock.hidden = !wide
    manage.hidden = left.hidden = right.hidden = !wide || collapsed
    toggle.title = toggle.ariaLabel = collapsed ? '显示两侧广告' : '收起两侧广告'
    toggle.setAttribute('aria-expanded', String(!collapsed))
    if (left.hidden) {
      pending?.abort()
      left.replaceChildren()
      right.replaceChildren()
    } else void refresh()
  }
  const edit = kind => {
    editor = openPromoEditor(kind, refresh)
  }
  function render(container, kind, data) {
    const items = data.items.filter(item => item.kind === kind)
    container.replaceChildren(...items.map(card))
    if (kind === 'friend' && !items.length) {
      const invite = el('button', 'cp-invite', picture('/community-promos/poster-invite.webp', '友链招募 · 我要上榜'))
      invite.append(detail('invite'))
      invite.type = 'button'
      invite.onclick = () => edit(kind)
      container.append(invite)
    }
  }
  async function refresh() {
    if (closed || left.hidden) return
    pending?.abort()
    const request = pending = new AbortController()
    let data
    try {
      const res = await fetch('/api/community-promos/feed', { cache: 'no-store', signal: request.signal })
      if (res.ok) data = await res.json()
    } catch { /* Keep chat independent from the promotional feed. */ }
    if (closed || request.signal.aborted) return
    if (!data) return
    render(left, 'friend', data)
    render(right, 'oauth', data)
  }
  // Measure both sides after the gallery or another panel has taken its space.
  // The rails never participate in chat's grid or in its height calculation.
  function layout() {
    frame = 0
    const box = workspace.getBoundingClientRect()
    const chat = page.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const gap = Math.min(box.left, vw - box.right)
    const width = Math.min(320, Math.floor(gap - (gap < 180 ? 16 : 32)))
    const top = Math.max(0, chat.top)
    const height = Math.min(innerHeight, chat.bottom) - top
    const show = width >= 100 && height >= 250 && vw > 1000
    if (wide !== show) {
      wide = show
      syncVisibility()
    }
    if (wide) {
      const inset = Math.round((gap - width) / 2) + 'px'
      for (const rail of [dock, right]) Object.assign(rail.style, {
        width: width + 'px', top: top + 'px', maxHeight: height + 'px'
      })
      dock.style.left = right.style.right = inset
    }
  }
  const queue = () => { if (!frame) frame = requestAnimationFrame(layout) }
  const observer = new ResizeObserver(queue)
  for (const elem of [page, workspace, document.body]) observer.observe(elem)
  window.addEventListener('resize', queue)
  window.addEventListener('scroll', queue, { passive: true })
  layout()
  const url = new URL(location.href)
  const kind = url.searchParams.get('promo')
  if (['friend', 'oauth', 'review'].includes(kind)) {
    url.searchParams.delete('promo')
    history.replaceState(history.state, '', url)
    edit(kind)
  }
  return () => {
    closed = true
    pending?.abort()
    if (editor?.open) editor.close()
    cancelAnimationFrame(frame)
    observer.disconnect()
    window.removeEventListener('resize', queue)
    window.removeEventListener('scroll', queue)
    for (const node of [dock, right]) node.remove()
  }
}
