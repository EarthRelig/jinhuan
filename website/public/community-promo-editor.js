// 友链与应用管理。图片只在保存时随本次修改提交。
const tabs = { friend: '友链', oauth: 'OAuth 应用', review: '审核' }
const themes = { friend: '友链', video: '影音', locker: '储物柜', cloud: '云端' }
const statuses = { pending: '待审核', active: '已展示', rejected: '未通过', disabled: '已停用', hidden: '已下架' }
const actions = { approve: '通过', reject: '拒绝', disable: '停用', enable: '重新启用', hide: '下架', delete: '删除' }

function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(child => child != null))
  return node
}
const box = (className, ...children) => el('div', { className }, ...children)
const button = (label, onclick, style = 'btn-ghost') =>
  el('button', { type: 'button', className: 'btn ' + style, onclick }, label)
const field = (label, input) => el('label', { className: 'field' }, el('span', { className: 'field-label' }, label), input)
const option = (value, label) => el('option', { value }, label)

async function request(route, body) {
  const response = await fetch('/api/community-promos/' + route, {
    credentials: 'same-origin', cache: 'no-store',
    ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data || data.error || (body && !data.ok)) {
    throw new Error(data?.error || '请求失败，请刷新后重试')
  }
  return data
}

function safeUrl(value) {
  if (!/^https:\/\//i.test(value)) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url : null
  } catch { return null }
}

function address(value) {
  const url = safeUrl(value)
  if (!url) return el('span', null, value)
  const link = el('a', { href: url.href, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr' }, value)
  if (url.origin !== location.origin && window.siteOpenExternal) {
    link.onclick = event => { event.preventDefault(); window.siteOpenExternal(url) }
  }
  return link
}

function picture(image, theme, poster) {
  if (!image && theme === 'custom') image = poster
  if (image && /^data:image\/webp;base64,/i.test(image)) return image
  if (image) {
    try {
      const url = new URL(image, location.origin)
      if (url.origin === location.origin && /^https?:$/.test(url.protocol)) return url.href
    } catch {}
  }
  return '/community-promos/' + (Object.hasOwn(themes, theme) ? theme : 'friend') + '.webp'
}

const allowedImages = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif', 'image/bmp']
const clamp = (n, max) => Math.min(Math.max(n, 0), max)
async function decodeImage(file) {
  if (!allowedImages.includes(file.type)) throw new Error('请选择 JPG、PNG、WebP、GIF 等常用图片。')
  let bitmap
  if (typeof createImageBitmap === 'function') bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) {
    const img = new Image()
    img.src = URL.createObjectURL(file)
    try { await img.decode(); bitmap = img }
    catch { throw new Error('浏览器无法读取这张图片，请更换图片。') }
    finally { URL.revokeObjectURL(img.src) }
  }
  try {
    const scale = Math.min(1, 3600 / Math.max(bitmap.width, bitmap.height))
    const source = el('canvas', { width: Math.max(1, Math.round(scale * bitmap.width)), height: Math.max(1, Math.round(scale * bitmap.height)) })
    const ctx = source.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, source.width, source.height)
    return source
  } finally { bitmap.close?.() }
}

async function encodeImage(source, rect, full) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  let scale = Math.min(1, 1200 / rect.w, 1000 / rect.h)
  const blob = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality))
  let jpeg = false
  for (const quality of [.91, .8, .68, .57, .46]) {
    const units = Math.max(1, Math.floor(rect.w * scale / 16))
    canvas.width = full ? Math.max(1, Math.round(rect.w * scale)) : units * 16
    canvas.height = full ? Math.max(1, Math.round(rect.h * scale)) : units * 9
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height)
    let encoded = jpeg ? null : await blob('image/webp', quality)
    if (encoded?.type !== 'image/webp') {
      jpeg = true
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      encoded = await blob('image/jpeg', quality)
    }
    if (!encoded || !['image/webp', 'image/jpeg'].includes(encoded.type)) throw new Error('无法保存这张图片，请重新选择。')
    if (encoded.size <= 500 * 1024) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(new Error('图片读取失败'))
        reader.readAsDataURL(encoded)
      })
    }
    if (quality <= .8) scale *= .74
  }
  throw new Error('图片过大，请再缩小裁剪范围。')
}

// Preview and export share the same crop in source pixels. Keep the source until submit.
function cropTool(source) {
  const canvas = el('canvas', { className: 'cpe-canvas', tabIndex: 0, ariaLabel: '拖动图片或按方向键调整裁剪位置' })
  const ctx = canvas.getContext('2d')
  const zoom = el('input', { type: 'range', min: 1, max: 4, step: .01, value: 1, ariaLabel: '裁剪缩放' })
  const percent = el('span', null, '100%')
  const reset = button('重置', () => { zoom.value = 1; cx = cy = .5; draw() })
  const controls = box('cpe-zoom', zoom, percent, reset)
  const fit = button('保留原图比例', () => mode(true))
  const crop = button('裁剪 16∶9', () => mode(false))
  const tip = box('cpe-tip', '拖动调整位置，用滑块放大。保存时自动裁剪。')
  const choices = box('cpe-modes', crop, fit)
  const root = box('cpe-crop', choices, canvas, controls, tip)
  let cx = .5, cy = .5, full = false, drag
  function bounds() {
    const { width, height } = source
    if (full) return { x: 0, y: 0, w: width, h: height }
    const w = Math.min(width, height * 16 / 9) / Number(zoom.value)
    const h = w * 9 / 16
    const x = clamp(cx * width - w / 2, width - w)
    const y = clamp(cy * height - h / 2, height - h)
    return { x, y, w, h }
  }
  function draw() {
    const { x, y, w, h } = bounds()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height)
    percent.textContent = Math.round(zoom.value * 100) + '%'
  }
  function mode(original) {
    full = original
    drag = null
    fit.setAttribute('aria-pressed', String(full))
    crop.setAttribute('aria-pressed', String(!full))
    tip.hidden = controls.hidden = full
    canvas.classList.toggle('cpe-full', full)
    canvas.tabIndex = full ? -1 : 0
    const scale = Math.min(1, 800 / Math.max(source.width, source.height))
    canvas.width = full ? Math.max(1, Math.round(source.width * scale)) : 800
    canvas.height = full ? Math.max(1, Math.round(source.height * scale)) : 450
    draw()
  }
  function move(dx, dy) {
    const { x, y, w, h } = bounds()
    cx = (clamp(x - dx * w, source.width - w) + w / 2) / source.width
    cy = (clamp(y - dy * h, source.height - h) + h / 2) / source.height
    draw()
  }
  canvas.onpointerdown = e => {
    if (full || !e.isPrimary || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  canvas.onpointermove = e => {
    if (!drag || drag.id !== e.pointerId) return
    const rect = canvas.getBoundingClientRect()
    move((e.clientX - drag.x) / rect.width, (e.clientY - drag.y) / rect.height)
    drag.x = e.clientX
    drag.y = e.clientY
  }
  canvas.onlostpointercapture = canvas.onpointercancel = canvas.onpointerup = () => { drag = null }
  canvas.onkeydown = e => {
    if (full || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    move(e.key === 'ArrowLeft' ? -.04 : e.key === 'ArrowRight' ? .04 : 0, e.key === 'ArrowUp' ? -.04 : e.key === 'ArrowDown' ? .04 : 0)
  }
  zoom.oninput = draw
  mode(false)
  return { root, encode: () => encodeImage(source, bounds(), full) }
}

export function openPromoEditor(kind, onChange) {
  let tab = Object.hasOwn(tabs, kind) ? kind : 'friend'
  let data, busy = false, query = '', filter = ''
  const nav = box('cpe-tabs')
  const area = box('cpe-area')
  const message = box('cpe-message')
  message.setAttribute('role', 'status')
  const close = el('button', { type: 'button', className: 'btn-icon', ariaLabel: '关闭', onclick: () => dialog.close() }, '×')
  const dialog = el('dialog', { className: 'cpe', ariaLabel: '友链与应用' },
    box('cpe-head', el('h2', null, '友链与应用'), close), nav, area, message)
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  dialog.addEventListener('click', event => {
    if (event.target !== dialog || busy) return
    const r = dialog.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close()
  })
  document.body.append(dialog)
  dialog.showModal()

  function feedback(text = '', error = false) {
    message.textContent = text
    message.classList.toggle('cpe-error', error)
  }

  function lock(value) {
    busy = value
    nav.inert = area.inert = value
    dialog.setAttribute('aria-busy', String(value))
  }

  async function load(notice = '') {
    lock(true)
    feedback()
    area.replaceChildren(box('cpe-empty', '正在加载…'))
    try {
      data = await request('manage')
      if (!dialog.open) return
      if (tab === 'review' && !data.moderator) tab = 'friend'
      list()
      feedback(notice)
    } catch (error) {
      nav.replaceChildren()
      area.replaceChildren(box('cpe-empty', (notice ? notice + '。' : '') + error.message,
        button('重新加载', () => load())))
    } finally { lock(false) }
  }

  async function write(route, body, notice) {
    if (busy) return
    lock(true)
    feedback('正在提交…')
    try {
      await request(route, body)
    } catch (error) {
      feedback(error.message, true)
      lock(false)
      return
    }
    try { await onChange?.() } catch { notice += '，页面广告位未更新，请刷新页面' }
    if (dialog.open) await load(notice)
  }

  function list() {
    feedback()
    const pending = data.moderator ? data.review.filter(row => row.status === 'pending').length : 0
    nav.replaceChildren()
    for (const [key, label] of Object.entries(tabs)) {
      if (key === 'review' && !data.moderator) continue
      const item = el('button', { type: 'button', onclick: () => { tab = key; list() } }, label)
      item.setAttribute('aria-pressed', String(key === tab))
      if (key === 'review' && pending) item.append(el('span', null, pending))
      nav.append(item)
    }
    area.replaceChildren()
    area.scrollTop = 0
    if (tab === 'review') return review()
    const rows = data.mine.filter(row => row.kind === tab)
    const intro = box('cpe-bar', box('cpe-tip', data.auto ? '你可免审发布，提交后直接展示。' : '提交后需审核。活跃等级达 3 级的用户和 8 群成员可免审。'))
    area.append(intro)
    if (tab === 'friend') {
      const add = button('新增友链', () => edit(), 'btn-primary')
      add.disabled = rows.length >= 3
      intro.append(box('cpe-actions', el('span', null, rows.length + ' / 3'), add))
      if (!rows.length) area.append(box('cpe-empty', '还没有友链。你可以在页面广告位分享最多 3 个网站。'))
    } else {
      intro.append(el('a', { href: '/oauth-apps', target: '_blank', rel: 'noopener', className: 'btn btn-ghost' }, '管理应用 ↗'))
      const active = data.apps.filter(app => app.status === 'active')
      const select = el('select', { className: 'input', ariaLabel: '选择已启用应用' }, option('', '选择已启用应用，编辑宣传内容'))
      for (const app of active) {
        const row = rows.find(row => row.appId === app.id)
        const item = option(app.id, app.name)
        item.disabled = row?.status === 'disabled'
        select.append(item)
      }
      select.onchange = () => {
        const app = active.find(app => app.id === select.value)
        if (app) edit(rows.find(row => row.appId === app.id), app)
      }
      if (active.length) area.append(select)
      else area.append(box('cpe-empty', data.apps.length ? '应用启用后才会展示宣传内容。' : '还没有应用，请先前往应用管理登记 OAuth 应用。'))
    }
    for (const row of rows) area.append(entry(row))
  }

  function review() {
    const search = el('input', { className: 'input', type: 'search', placeholder: '搜索申请人、标题或网址', ariaLabel: '搜索申请人、标题或网址', value: query })
    const status = el('select', { className: 'input', ariaLabel: '筛选审核状态' }, option('', '全部状态'),
      ...Object.entries(statuses).map(([key, label]) => option(key, label)))
    status.value = filter
    const results = box('cpe-results')
    const update = () => {
      query = search.value
      filter = status.value
      const term = query.trim().toLowerCase()
      const matches = data.review.filter(row => (!filter || row.status === filter) &&
        [row.owner, row.title, row.url].some(text => text.toLowerCase().includes(term)))
      matches.sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'))
      results.replaceChildren(...matches.map(row => entry(row)))
      if (!matches.length) results.append(box('cpe-empty', '没有符合条件的宣传记录。'))
    }
    search.oninput = status.onchange = update
    area.append(box('cpe-filters', search, status), results)
    update()
  }

  function entry(row) {
    const reviewing = tab === 'review'
    const app = row.kind === 'oauth' ? data.apps.find(app => app.id === row.appId) : null
    const inactive = !reviewing && row.kind === 'oauth' && app?.status !== 'active'
    const image = el('img', { alt: row.title + '宣传图', loading: 'lazy', src: picture(row.image, row.theme, row.poster || app?.poster) })
    const thumb = el('button', { type: 'button', className: 'cpe-thumb', ariaLabel: '展开或收起宣传图', ariaExpanded: 'false' }, image)
    const controls = box('cpe-actions')
    const item = el('article', { className: 'cpe-entry' }, thumb, box('cpe-details',
      box('cpe-title', el('strong', null, row.title),
        el('span', { className: 'cpe-state cpe-' + (inactive ? 'hidden' : row.status) }, inactive ? '应用未启用' : statuses[row.status])),
      box('cpe-meta', reviewing ? tabs[row.kind] + ' · ' : '', '申请人 ', el('bdi', null, row.owner), ' · 点击 ' + row.clicks + ' 次'),
      row.description ? box('cpe-description', row.description) : null,
      address(row.url), row.note ? box('cpe-note', '审核备注：' + row.note) : null,
      controls))
    thumb.onclick = () => thumb.setAttribute('aria-expanded', String(item.classList.toggle('cpe-expanded')))

    const control = (action, note) => write('control', { id: row.id, revision: row.revision, action, note }, '已' + actions[action])
    function confirmAction(action) {
      feedback()
      const note = ['reject', 'disable'].includes(action)
        ? el('input', { className: 'input', maxLength: 100, placeholder: '审核备注（选填，申请人可见）', ariaLabel: '审核备注' })
        : null
      const question = action === 'delete' ? '删除后无法恢复，确定删除这条友链？'
        : action === 'hide' ? '下架后可编辑并重新提交，确定下架？' : '确定' + actions[action] + '这条宣传？'
      const cancel = button('取消', () => { confirm.remove(); controls.hidden = false })
      const confirm = box('cpe-confirm', question, note, box('cpe-actions', cancel,
        button('确认' + actions[action], () => control(action, note?.value.trim()), 'btn-primary')))
      controls.hidden = true
      controls.after(confirm)
      ;(note || cancel).focus()
    }
    const actionButton = action => button(actions[action], () => confirmAction(action))
    if (reviewing) {
      if (row.status === 'pending') controls.append(button('通过', () => control('approve'), 'btn-primary'), actionButton('reject'))
      if (row.status === 'active') controls.append(actionButton('disable'))
      if (row.status === 'disabled') controls.append(button('重新启用', () => control('enable'), 'btn-primary'))
    } else {
      if (row.status !== 'disabled' && !inactive) controls.append(button('编辑', () => edit(row, app), 'btn-primary'))
      if (['active', 'pending'].includes(row.status)) controls.append(actionButton('hide'))
      if (row.kind === 'friend') controls.append(actionButton('delete'))
    }
    return item
  }

  function edit(row, app) {
    feedback()
    const form = el('form', { className: 'cpe-form' })
    const heading = (row ? '编辑' : '新增') + tabs[tab]
    const title = el('input', { className: 'input', value: app?.name ?? row?.title ?? '', maxLength: 40, required: true, readOnly: !!app, placeholder: '网站名称' })
    const url = el('input', { className: 'input', type: 'url', value: app?.homepage ?? row?.url ?? '', maxLength: 300, required: true, readOnly: !!app, placeholder: 'https://example.com' })
    const description = el('textarea', { className: 'input', rows: 3, value: (row?.description ?? app?.description ?? '').slice(0, 100), maxLength: 100, placeholder: '简单介绍一下，最多 100 字' })
    const poster = app?.poster || row?.poster
    const theme = el('select', { className: 'input' }, poster ? option('custom', '专属海报') : null,
      ...Object.entries(themes).map(([key, label]) => option(key, label)))
    theme.value = row?.theme || (poster ? 'custom' : 'friend')

    let image, cropper
    const preview = el('img', { alt: '宣传图预览' })
    const stage = box('cpe-stage', preview)
    const file = el('input', { type: 'file', hidden: true, accept: allowedImages.join(',') })
    const upload = button('上传图片', () => file.click())
    const recrop = button('重新裁剪', () => prepare(async () => {
      const res = await fetch(row.image, { cache: 'no-store' })
      if (!res.ok) throw new Error('原图读取失败，请重新上传。')
      return res.blob()
    }))
    const remove = button('移除上传图', () => { image = null; cropper = null; update(); feedback() })
    const template = field('默认插图', theme)
    function update() {
      const saved = image === undefined && row?.image
      const picked = !!(saved || cropper)
      if (!cropper) preview.src = picture(saved, theme.value, poster)
      stage.replaceChildren(cropper?.root || preview)
      template.hidden = theme.disabled = picked
      recrop.hidden = !saved || !!cropper
      remove.hidden = !picked
      upload.textContent = picked ? '替换图片' : '上传图片'
    }
    async function prepare(read) {
      lock(true)
      feedback('正在处理图片…')
      try {
        cropper = cropTool(await decodeImage(await read()))
        update()
        feedback()
      } catch (error) {
        feedback(error.message, true)
      } finally { lock(false) }
    }
    update()
    theme.onchange = update
    file.onchange = () => {
      const source = file.files[0]
      file.value = ''
      if (source) void prepare(() => source)
    }

    const save = el('button', { type: 'submit', className: 'btn btn-primary' }, data.auto ? '保存并发布' : '提交审核')
    const fields = box('cpe-fields',
      field(app ? '应用名称' : '友链名称', title), field(app ? '应用主页' : '网站地址（HTTPS）', url),
      app ? box('cpe-tip', '应用名称和主页与', el('a', { href: '/oauth-apps', target: '_blank', rel: 'noopener' }, '应用管理'), '同步。') : null,
      field('宣传简介（选填）', description))
    const art = box('cpe-art', stage, file, box('cpe-actions', upload, recrop, remove),
      template, box('cpe-tip', '直接选择图片即可，系统会自动转码和压缩。动图仅保留首帧。'))
    form.append(el('h3', null, heading))
    if (!data.auto && row?.status === 'active') form.append(box('cpe-note', '提交修改后，原内容会暂停展示，直至审核通过。'))
    form.append(box('cpe-columns', fields, art),
      box('cpe-foot', button('取消', list), save))
    form.onsubmit = async event => {
      event.preventDefault()
      if (!title.value.trim()) { feedback('请填写名称。', true); title.focus(); return }
      if (!safeUrl(url.value.trim()) || url.value.trim().length > 300) {
        feedback(app ? '请先在应用管理中填写有效的 HTTPS 主页，最多 300 个字符。' : '请填写有效的 HTTPS 地址，最多 300 个字符。', true)
        url.focus()
        return
      }
      if (busy) return
      if (cropper) {
        lock(true)
        feedback('正在保存图片…')
        try { image = await cropper.encode() }
        catch (error) { feedback(error.message, true); return }
        finally { lock(false) }
        if (!dialog.open) return
      }
      await write('save', {
        id: row?.id, revision: row?.revision, kind: tab, appId: app?.id,
        title: title.value.trim(), url: url.value.trim(), description: description.value.trim(), theme: theme.value, image
      }, data.auto ? '已保存并发布' : '已提交审核')
    }
    area.replaceChildren(form)
    area.scrollTop = 0
    if (!app) title.focus({ preventScroll: true })
  }
  void load()
  return dialog
}
