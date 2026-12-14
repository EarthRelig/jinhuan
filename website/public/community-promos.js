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

function card(item) {
  const src = item.image || (item.theme === 'custom' && item.poster) || '/community-promos/' + item.theme + '.webp'
  const link = el('a', 'cp-card', picture(src, item.title))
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

export function mountPromos(page) {
  const workspace = page.closest('.chat-workspace')
  const left = el('aside', 'cp-rail')
  const right = el('aside', 'cp-rail')
  left.ariaLabel = '社区友链'
  right.ariaLabel = 'OAuth 应用'
  left.hidden = right.hidden = true
  document.body.append(left, right)
  let editor, pending, loaded = false, wide, frame, closed = false
  const edit = kind => {
    editor = openPromoEditor(kind, refresh)
  }
  function render(container, kind, data) {
    const items = data.items.filter(item => item.kind === kind)
    container.replaceChildren(...items.map(card))
    if (kind === 'friend' && !items.length) {
      const invite = el('button', 'cp-invite', picture('/community-promos/poster-invite.webp', '友链招募 · 我要上榜'))
      invite.type = 'button'
      invite.onclick = () => edit(kind)
      container.append(invite)
    }
  }
  async function refresh() {
    pending?.abort()
    const request = pending = new AbortController()
    let data
    try {
      const res = await fetch('/api/community-promos/feed', { cache: 'no-store', signal: request.signal })
      if (res.ok) data = await res.json()
    } catch { /* Keep chat independent from the promotional feed. */ }
    if (closed || request.signal.aborted) return
    if (!data) return
    loaded = true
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
      left.hidden = right.hidden = !show
      if (show && !loaded) void refresh()
    }
    if (wide) {
      const inset = Math.round((gap - width) / 2) + 'px'
      for (const rail of [left, right]) Object.assign(rail.style, {
        width: width + 'px', top: top + 'px', maxHeight: height + 'px'
      })
      left.style.left = right.style.right = inset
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
    for (const node of [left, right]) node.remove()
  }
}
