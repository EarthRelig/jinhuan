import { IMAGE_RATIOS, IMAGE_TIERS, describeSize, sizeFor, sizeLabel } from '/chat-image-sizes.js'

/**
 * 比例 + 清晰度选择器。默认「不指定」：不传尺寸，由服务或上游决定。
 * available 为可用的具体尺寸集合；不在集合里的组合会禁用（「不指定」始终可用）。
 * 旧作品或旧服务里的自定义尺寸不在预设表中时，以「自定义」选项保留原值。
 */
export const AUTO = 'auto'
export function sizePicker({ h, value = '', label = '图片尺寸' }) {
  let available = null, custom = null
  const ratio = h('select', { class: 'input image-ratio', 'aria-label': label + '比例' },
    h('option', { value: AUTO }, '不指定比例'), ...IMAGE_RATIOS.map(r => h('option', { value: r }, r)))
  const tiers = IMAGE_TIERS.map(({ id, label: text }) => h('button', { type: 'button', class: 'image-tier', 'data-tier': id, 'aria-pressed': 'false',
    onclick: () => { if (!tierButton(id).disabled) choose(ratio.value, id) } }, text))
  const tierButton = id => tiers.find(b => b.dataset.tier === id)
  const tierGroup = h('div', { class: 'image-tiers', role: 'radiogroup', 'aria-label': '清晰度' }, ...tiers)
  const pixels = h('small', { class: 'muted image-size-pixels' })
  const root = h('div', { class: 'image-size-picker', role: 'group', 'aria-label': label }, ratio, tierGroup, pixels)
  let tier = '1k'
  const auto = () => !custom && ratio.value === AUTO
  const allowed = size => !available || available.has(size)
  const current = () => custom ?? (auto() ? '' : sizeFor(ratio.value, tier))
  function sync() {
    tierGroup.hidden = auto()
    for (const b of tiers) {
      const size = sizeFor(ratio.value, b.dataset.tier)
      b.disabled = !!custom || !allowed(size)
      b.setAttribute('aria-pressed', String(!custom && b.dataset.tier === tier))
      b.title = b.disabled && !custom ? '本群暂无服务支持此尺寸' : size
    }
    for (const option of ratio.options) {
      if (option.value === 'custom' || option.value === AUTO) continue
      option.disabled = !!available && !IMAGE_TIERS.some(({ id }) => allowed(sizeFor(option.value, id)))
    }
    const size = current()
    pixels.textContent = size ? `${size.replace('x', ' × ')} 像素` : '由服务决定尺寸'
    root.dataset.size = size
  }
  function choose(r, t) {
    custom = null
    ratio.querySelector('option[value=custom]')?.remove()
    ratio.value = r
    tier = t
    sync()
  }
  /** 选定比例后，优先保留当前清晰度；不可用时退到可用的最低档。 */
  function pickTierFor(r) {
    if (allowed(sizeFor(r, tier))) return tier
    return IMAGE_TIERS.map(x => x.id).find(id => allowed(sizeFor(r, id))) ?? tier
  }
  ratio.addEventListener('change', () => {
    if (ratio.value === AUTO) return choose(AUTO, tier)
    if (ratio.value === 'custom') return
    // 禁用的比例（本群没有服务支持）不接受，退回「不指定」。
    if (ratio.selectedOptions[0]?.disabled) return choose(AUTO, tier)
    choose(ratio.value, pickTierFor(ratio.value))
  })
  function set(size) {
    if (!size) return choose(AUTO, tier)
    const found = describeSize(size)
    if (found) return choose(found.ratio, found.tier)
    custom = size
    ratio.querySelector('option[value=custom]')?.remove()
    ratio.querySelector(`option[value=${AUTO}]`).after(h('option', { value: 'custom' }, `自定义 ${size}`))
    ratio.value = 'custom'
    sync()
  }
  set(value)
  return {
    root,
    /** 空串表示不指定尺寸。 */
    get value() { return current() },
    set,
    /** 传入可用尺寸列表以禁用不可用组合；传 null 取消限制。当前选择不可用时退回「不指定」。 */
    restrict(sizes) {
      available = sizes ? new Set(sizes) : null
      if (!custom && !auto() && !allowed(current())) {
        if (allowed(sizeFor(ratio.value, pickTierFor(ratio.value)))) choose(ratio.value, pickTierFor(ratio.value))
        else choose(AUTO, tier)
      }
      sync()
    },
    get usable() { return !!custom || auto() || allowed(current()) },
  }
}

/** 复制到剪贴板；不支持时退回到选中文本，再提示手动复制。 */
export async function copyText(text, doc = document) {
  try { await navigator.clipboard.writeText(text); return true }
  catch {
    const area = doc.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
    doc.body.append(area)
    area.select()
    const ok = doc.execCommand?.('copy') === true
    area.remove()
    return ok
  }
}

/**
 * 卡片上的「复制提示词」。text 已在手时直接复制；否则调用 read() 按当前阅读权取原文。
 * 无阅读权时不显示按钮。
 */
export function promptCopyButton({ h, allowed, text, read, toast = () => {} }) {
  if (!allowed) return null
  const button = h('button', { type: 'button', class: 'btn btn-ghost sm image-copy-prompt' }, '复制提示词')
  button.addEventListener('click', async () => {
    button.disabled = true
    try {
      const value = typeof text === 'string' ? text : (await read()).prompt
      if (typeof value !== 'string') throw new Error()
      toast(await copyText(value, button.ownerDocument) ? '已复制提示词' : '复制失败，请在详情里手动选择', 'ok')
    } catch { toast('提示词暂不可用', 'err') }
    finally { button.disabled = false }
  })
  return button
}

/** 详情里的尺寸说明：上游没按请求出图时，同时写出请求和实际像素。 */
export function sizeText(work) {
  const requested = sizeLabel(work.size)
  if (!work.image_width || !work.image_height) return requested
  const actual = `${work.image_width}×${work.image_height}`
  if (!work.size) return `未指定尺寸 · 实际 ${actual}`
  return `${work.image_width}x${work.image_height}` === work.size ? `${requested}（${actual}）` : `请求 ${requested} · 实际 ${actual}`
}

export function createImageSpace({ pane, chat, scroller, opener, group, groupName = () => null, h, api, active, toast = () => {}, confirm }) {
  const base = `/chat/groups/${group.id}`
  const wall = base + '/image-works'
  const button = (title, onclick) => h('button', { type: 'button', class: 'btn btn-ghost sm', onclick }, title)
  const feed = h('div', { class: 'bs-feed image-wall', tabindex: 0, 'aria-label': '作品墙' })
  const status = h('div', { class: 'image-jobs', role: 'status' })
  const settings = h('div', { class: 'bs-feed image-settings', hidden: true })
  // 页签：wall=作品墙，mine=我的创作（生成入口在这里），favorites=收藏室，services=我的服务。
  const tabs = {
    wall: button('作品墙', () => load({ tab: 'wall' })),
    mine: button('我的创作', () => load({ tab: 'mine' })),
    favorites: button('收藏室', () => load({ tab: 'favorites' })),
    personas: button('人物画像', personas),
    services: button('我的服务', services),
    channels: button('渠道管理', channels),
  }
  tabs.channels.hidden = true
  const SORTS = [['latest', '最新'], ['favorites', '收藏最多'], ['likes', '爱心最多']]
  let sort = 'latest'
  const sortBar = h('div', { class: 'image-sort', role: 'radiogroup', 'aria-label': '作品排序' },
    ...SORTS.map(([id, text]) => h('button', { type: 'button', class: 'image-sort-option', 'data-sort': id, 'aria-pressed': String(id === sort),
      onclick: () => { if (sort !== id) { sort = id; load({ tab: 'wall' }) } } }, text)))
  const capacity = h('small', { class: 'muted' })
  const count = h('select', { class: 'input', 'aria-label': '生成张数', hidden: true },
    h('option', { value: '1' }, '1 张'), h('option', { value: '2' }, '2 张'))
  const lightbox = h('dialog', { class: 'image-lightbox', 'aria-label': '查看大图',
    onclick: () => lightbox.close(), onclose: () => lightbox.replaceChildren() })
  const input = h('textarea', { class: 'input bs-input', rows: 2, placeholder: '输入提示词，最多 2000 字', 'aria-label': '创作提示词', required: true })
  const promptHint = '输入提示词，最多 2000 字。可直接粘贴或拖入图片作为参考图'
  const references = h('input', { class: 'input image-reference-input', type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true, 'aria-label': '上传参考图片', hidden: true })
  const referenceButton = h('button', { type: 'button', class: 'btn btn-ghost sm', hidden: true, onclick: () => references.click() }, '＋ 参考图')
  const referenceList = h('div', { class: 'image-reference-list', 'aria-live': 'polite' })
  const hintError = text => h('small',{class:'image-reference-error'},text)
  // 参考图统一存在这里。选择文件、粘贴截图、拖入图片都追加到同一列表，不互相覆盖。
  const REFERENCE_TYPES = ['image/png','image/jpeg','image/webp'], REFERENCE_MAX = 4, REFERENCE_BYTES = 20 * 1024 * 1024
  let referenceFiles = []
  const previews = new Map()
  const previewOf = file => { if (!previews.has(file)) previews.set(file, URL.createObjectURL(file)); return previews.get(file) }
  function setReferences(files) {
    for (const [file, url] of previews) if (!files.includes(file)) { URL.revokeObjectURL(url); previews.delete(file) }
    referenceFiles = files
    referenceList.replaceChildren(...files.map((file, index) => h('span', { class: 'image-reference-chip' },
      h('img', { src: previewOf(file), alt: '' }), h('span', { class: 'image-reference-name' }, file.name),
      h('button', { type: 'button', 'aria-label': `移除 ${file.name}`, onclick: () => setReferences(referenceFiles.filter((_, i) => i !== index)) }, '×'))))
    restrictSizes()
  }
  /** 追加参考图；不合规的跳过并提示原因，超出上限的不加。返回实际加入的张数。 */
  function addReferences(incoming) {
    if (referenceButton.hidden) { toast('本群暂无支持参考图的服务', 'err'); return 0 }
    const accepted = [], problems = new Set()
    for (const file of incoming) {
      if (!REFERENCE_TYPES.includes(file.type)) { problems.add('只支持 PNG、JPEG 或 WebP'); continue }
      if (file.size > REFERENCE_BYTES) { problems.add('每张不超过 20 MiB'); continue }
      if (referenceFiles.length + accepted.length >= REFERENCE_MAX) { problems.add(`最多 ${REFERENCE_MAX} 张参考图`); continue }
      // 剪贴板里的截图常叫 image.png，补上序号便于区分。
      const name = /^image\.(png|jpe?g|webp)$/i.test(file.name) || !file.name
        ? `粘贴图片-${referenceFiles.length + accepted.length + 1}.${file.type.split('/')[1].replace('jpeg', 'jpg')}` : file.name
      accepted.push(name === file.name ? file : new File([file], name, { type: file.type, lastModified: file.lastModified }))
    }
    if (accepted.length) setReferences([...referenceFiles, ...accepted])
    if (problems.size) toast([...problems].join('；'), 'err')
    return accepted.length
  }
  references.addEventListener('change', () => { addReferences(Array.from(references.files ?? [])); references.value = '' })
  const imagesOf = data => Array.from(data?.items ?? []).filter(item => item.kind === 'file').map(item => item.getAsFile()).filter(Boolean)
  // 粘贴：剪贴板里有图片时当参考图；只有文字时照常粘贴文字。
  input.addEventListener('paste', e => {
    const files = imagesOf(e.clipboardData)
    if (!files.length) return
    e.preventDefault()
    const added = addReferences(files)
    const text = e.clipboardData.getData('text/plain')
    if (text) input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end')
    if (added) toast(`已添加 ${added} 张参考图`, 'ok')
  })
  // 拖放：把图片拖到提示词框或参考图区域。
  const dropZone = h('div', { class: 'image-drop-zone' })
  for (const target of [input, dropZone]) {
    target.addEventListener('dragover', e => {
      if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; form.classList.add('is-dropping')
    })
    target.addEventListener('dragleave', () => form.classList.remove('is-dropping'))
    target.addEventListener('drop', e => {
      const files = Array.from(e.dataTransfer?.files ?? [])
      form.classList.remove('is-dropping')
      if (!files.length) return
      e.preventDefault()
      const added = addReferences(files)
      if (added) toast(`已添加 ${added} 张参考图`, 'ok')
    })
  }
  // 提示词里识别到的人物。用户点 × 排除后本次不带；改写提示词后重新识别，已排除的保持排除。
  const personaBar = h('div', { class: 'image-persona-bar', 'aria-live': 'polite', hidden: true })
  let personaMatches = [], excludedPersonas = new Set(), personaTimer, personaVersion = 0
  function renderPersonas() {
    const shown = personaMatches.filter(m => !excludedPersonas.has(m.user_id))
    personaBar.hidden = !personaMatches.length
    personaBar.replaceChildren(h('small', { class: 'muted' }, shown.length ? '已识别：' : '已排除全部人物'),
      ...personaMatches.map(m => {
        const off = excludedPersonas.has(m.user_id)
        return h('span', { class: 'image-persona-chip' + (off ? ' is-off' : ''), title: [m.look, m.memory].filter(Boolean).join('；') || '没有文字描述' },
          m.avatar || m.has_reference ? h('img', { src: m.has_reference ? `/api${base}/image-personas/${m.user_id}/image?v=${m.updated_at}` : m.avatar, alt: '' }) : null,
          m.name, m.matched !== m.name ? h('small', null, `（${m.matched}）`) : null,
          h('button', { type: 'button', 'aria-label': off ? `重新带上 ${m.name}` : `本次不带 ${m.name}`,
            onclick: () => { off ? excludedPersonas.delete(m.user_id) : excludedPersonas.add(m.user_id); renderPersonas() } }, off ? '＋' : '×'))
      }))
  }
  function detectPersonas() {
    clearTimeout(personaTimer)
    const s = session, version = ++personaVersion, prompt = input.value
    if (tabs.personas.hidden || !prompt.trim()) { personaMatches = []; renderPersonas(); return }
    personaTimer = setTimeout(async () => {
      try {
        const { matches } = await request(`${base}/image-personas/match`, { method: 'POST', body: { prompt } })
        if (!current(s) || version !== personaVersion) return
        personaMatches = matches; renderPersonas()
      } catch { /* 识别只是提示，失败不影响提交；服务端会再识别一次 */ }
    }, 400)
  }
  input.addEventListener('input', detectPersonas)
  const size = sizePicker({ h })
  // 有参考图时只能派给支持图片编辑的服务，可选尺寸随之收窄。
  let groupSizes = null, referenceSizes = null
  const restrictSizes = () => size.restrict(referenceFiles.length ? referenceSizes : groupSizes)
  const submit = h('button', { type: 'submit', class: 'btn btn-primary sm' }, '生成')
  const notice = h('small', { class: 'muted' })
  const policyNote = h('small', { class: 'muted image-policy-note', hidden: true })
  const form = h('form', { class: 'bs-compose', onsubmit: create }, notice, input, personaBar,
    references, h('div', { class: 'image-reference-area' }, referenceList, dropZone), h('div', { class: 'image-reference-toolbar' }, referenceButton, h('span', { class: 'grow' })),
    size.root, h('div', { class: 'bs-send-row' }, count, h('span', { class: 'grow' }), submit))
  const panel = h('section', { class: 'gr-panel image-space', hidden: true, 'aria-label': '群生图空间',
    onkeydown: e => { if (e.key === 'Escape' && !lightbox.open) { e.preventDefault(); close(true) } } },
    h('header', { class: 'gr-head' }, h('strong', null, '群生图空间'), h('span', { class: 'grow' }),
      button('刷新', () => tab === 'services' ? services() : tab === 'channels' ? channels() : tab === 'personas' ? personas() : load({ tab })), button('收起', () => close(true))),
    h('div', { class: 'gr-current bs-body' },
      h('div', { class: 'image-tabs' }, ...Object.values(tabs), h('span', { class: 'grow' }), capacity),
      policyNote, sortBar, feed, settings, status, form), lightbox)
  const gutter = h('div', { class: 'gr-divider ca-gap', hidden: true })
  pane.append(gutter, panel)
  let session, page = 0, prior = null, retry, timer, canCreate, detailId, sending = false, maxRunning = 1, tab = 'wall'
  let hasChannel = false
  const jobs = new Map()
  const current = s => s && s === session && active()
  const request = (path, options) => api(path, { ...options, signal: session.signal, cache: 'no-store' })
  function layout() {
    if (!session) return
    const wide = pane.clientWidth >= 720
    if (!wide && !chat.inert) prior = scroller.scrollTop
    chat.inert = !wide
    if (wide && prior !== null) { scroller.scrollTop = prior; prior = null }
    pane.classList.add('gr-open', 'ca-open')
    pane.classList.toggle('gr-wide', wide)
    pane.style.setProperty('--guess-w', Math.min(460, Math.max(320, pane.clientWidth - 320)) + 'px')
    panel.hidden = false
    gutter.hidden = !wide
  }
  const observer = new ResizeObserver(layout)
  observer.observe(pane)
  function close(focus = false) {
    if (!session) return
    session.abort()
    session = null
    retry = null
    clearTimeout(timer)
    lightbox.close()
    count.value = '1'
    count.hidden = true
    jobs.clear()
    sending = false
    maxRunning = 1
    settings.replaceChildren()
    feed.replaceChildren()
    input.value = status.textContent = ''
    references.value='';setReferences([]);referenceButton.hidden=true
    clearTimeout(personaTimer); personaMatches = []; excludedPersonas = new Set(); renderPersonas()
    groupSizes = referenceSizes = null
    size.set('')
    size.restrict(null)
    submit.disabled = false
    panel.hidden = gutter.hidden = true
    pane.classList.remove('gr-open', 'gr-wide', 'ca-open')
    pane.style.removeProperty('--guess-w')
    chat.inert = false
    if (prior !== null) { scroller.scrollTop = prior; prior = null }
    opener.setAttribute('aria-expanded', 'false')
    if (focus) opener.focus({ preventScroll: true })
  }
  /** 切换页签。生成表单和任务列表只在「我的创作」显示，排序只在作品墙列表显示。 */
  function view(next, id) {
    tab = next
    detailId = id
    for (const [key, el] of Object.entries(tabs)) el.setAttribute('aria-pressed', String(key === next))
    const config = next === 'services' || next === 'personas' || next === 'channels'
    settings.hidden = !config
    feed.hidden = config
    form.hidden = next !== 'mine' || !canCreate || !hasChannel || !!id
    status.hidden = next !== 'mine'
    sortBar.hidden = next !== 'wall' || !!id
    for (const b of sortBar.children) b.setAttribute('aria-pressed', String(b.dataset.sort === sort))
    feed.classList.toggle('is-detail', !!id)
    feed.setAttribute('aria-label', ({ wall: '作品墙', mine: '我的创作', favorites: '收藏室' })[next] ?? '作品')
    settings.replaceChildren()
    settings.inert = false
  }
  /**
   * 人物画像页：只能编辑自己的画像，群友生图时都用这一份；其他成员只读。
   * 没填写的成员使用默认画像（昵称 + 头像）。
   */
  async function personas() {
    const s = session, version = ++page
    view('personas')
    settings.textContent = '正在加载…'
    const alive = () => current(s) && version === page
    const field = (label, el, hint) => h('label', { class: 'image-field' }, label, el, hint && h('small', { class: 'muted' }, hint))
    // 没有头像时显示名字首字，不出现破图。
    const avatar = p => {
      const src = p.has_reference ? `/api${base}/image-personas/${p.user_id}/image?v=${p.updated_at}` : p.avatar
      const initial = h('span', { class: 'image-persona-avatar image-persona-initial', 'aria-hidden': 'true' }, Array.from(p.name || '?')[0])
      if (!src) return initial
      const img = h('img', { class: 'image-persona-avatar', alt: '', loading: 'lazy', src })
      img.addEventListener('error', () => img.replaceWith(initial), { once: true })
      return img
    }
    const head = (p, ...extra) => h('div', { class: 'image-actions' }, avatar(p),
      h('div', { class: 'grow image-persona-head' }, h('strong', null, p.name),
        p.aliases.length ? h('small', { class: 'muted' }, '也叫 ' + p.aliases.join('、')) : null), ...extra)
    const details = p => [
      p.look && h('p', { class: 'image-persona-text' }, h('b', null, '长相 '), p.look),
      p.memory && h('p', { class: 'image-persona-text' }, h('b', null, '记忆 '), p.memory)]
    // 我的画像：可编辑。
    function mineBox(p) {
      const aliases = h('input', { class: 'input', value: p.aliases.join('，'), placeholder: '用逗号分隔，例如：老D，52D', maxlength: 200 })
      const look = h('textarea', { class: 'input', rows: 3, maxlength: 500, placeholder: '例如：圆脸，黑框眼镜，短卷发，常穿格子衬衫' }, p.look)
      const memory = h('textarea', { class: 'input', rows: 3, maxlength: 1000, placeholder: '例如：爱喝奶茶，经常熬夜，口头禅「再说吧」' }, p.memory)
      const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true })
      const save = async e => {
        e.preventDefault()
        try {
          await request(`${base}/image-personas/${p.user_id}`, { method: 'PUT', body: {
            aliases: aliases.value.split(/[,，、\n]+/).map(x => x.trim()).filter(Boolean), look: look.value, memory: memory.value } })
          if (file.files?.[0]) {
            const form = new FormData(); form.append('image', file.files[0])
            await request(`${base}/image-personas/${p.user_id}/image`, { method: 'POST', body: form })
          }
          if (!alive()) return
          toast('画像已保存', 'ok'); personas()
        } catch (error) { if (alive()) toast(error.message, 'err') }
      }
      const reset = async () => {
        if (confirm && !await confirm('清空你填写的外号、长相、记忆和形象图，恢复成默认画像？')) return
        try { await request(`${base}/image-personas/${p.user_id}`, { method: 'DELETE' }); if (alive()) { toast('已恢复默认画像', 'ok'); personas() } }
        catch (error) { toast(error.message, 'err') }
      }
      const imageNote = h('small', { class: 'muted grow' }, p.has_reference ? '使用你上传的形象图' : p.usable_image ? '使用你的头像' : '还没有可用头像，只用文字描述')
      file.addEventListener('change', () => { if (file.files?.[0]) imageNote.textContent = `将上传：${file.files[0].name}` })
      return h('form', { class: 'image-box image-persona image-persona-mine image-persona-form', onsubmit: save },
        head(p, h('small', { class: 'image-persona-badge' }, '我的画像')),
        field('外号', aliases, '群友在提示词里写你的昵称或任一外号都会识别出你，每个至少 2 个字'),
        field('长相', look), field('记忆', memory, '性格、爱好、口头禅、群里的梗'),
        h('div', { class: 'image-field' }, '形象参考图', h('div', { class: 'image-actions' }, imageNote,
          button(p.has_reference ? '更换形象图' : '上传形象图', () => file.click()),
          p.has_reference && button('改回头像', async () => {
            try { await request(`${base}/image-personas/${p.user_id}/image`, { method: 'DELETE' }); if (alive()) personas() }
            catch (error) { toast(error.message, 'err') }
          })), file),
        h('div', { class: 'image-actions' }, h('button', { type: 'submit', class: 'btn btn-primary sm' }, '保存我的画像'),
          !p.is_default && button('恢复默认', reset)))
    }
    // 其他成员：只读。
    const card = p => h('section', { class: 'image-box image-persona' + (p.is_default ? ' is-default' : '') },
      head(p), ...details(p),
      h('small', { class: 'muted' }, p.is_default
        ? (p.usable_image ? '默认画像：用名字和头像' : '默认画像：只用名字（没有可用头像）')
        : `${p.usable_image ? '' : '没有可用头像，只用文字描述 · '}本人更新于 ${new Date(p.updated_at * 1000).toLocaleString()}`))
    try {
      const { personas: list } = await request(`${base}/image-personas`)
      if (!alive()) return
      const mine = list.find(p => p.mine)
      const others = list.filter(p => !p.mine)
      const filled = others.filter(p => !p.is_default), defaults = others.filter(p => p.is_default)
      settings.replaceChildren(
        h('strong', null, '人物画像'),
        h('small', { class: 'muted' }, '在「我的创作」的提示词里写成员的昵称或外号，生成时会带上对应的画像：长相和记忆附在提示词后面，头像（或专用形象图）作为参考图。每个人只能编辑自己的画像，没填写的成员使用默认画像。'),
        mine ? mineBox(mine) : h('p', { class: 'muted' }, '你当前不在本群成员名单中，不能编辑画像。'),
        ...filled.map(card),
        defaults.length ? h('details', { class: 'image-persona-defaults' },
          h('summary', null, `其他 ${defaults.length} 位成员（默认画像）`), ...defaults.map(card)) : null,
        !others.length ? h('p', { class: 'muted' }, '本群还没有其他成员。') : null)
    } catch { if (alive()) settings.replaceChildren('人物画像暂不可用') }
  }
  function services() {
    const s = session, version = ++page
    view('services')
    settings.textContent = '正在加载…'
    import('/chat-image-providers.js').then(({ showImageProviders }) => {
      if (current(s) && version === page) showImageProviders({ root: settings, h, button, request, confirm, toast, groupName,
        track: job => { if (current(s)) track(job) }, alive: () => current(s) && version === page })
    }).catch(() => { if (current(s)) settings.textContent = '配置页暂不可用' })
  }
  /** 渠道管理：只有能管理本群的人看得到这个页签，服务端同样校验。 */
  function channels() {
    const s = session, version = ++page
    view('channels')
    settings.textContent = '正在加载…'
    import('/chat-image-providers.js').then(({ showGroupChannels }) => {
      if (current(s) && version === page) showGroupChannels({ root: settings, h, button, request, confirm, toast, groupId: group.id,
        alive: () => current(s) && version === page })
    }).catch(() => { if (current(s)) settings.textContent = '渠道管理暂不可用' })
  }
  /** 作品卡片。收藏室里的作品可能来自其他群，路径按作品所属群拼。 */
  function card(work, caps, detail) {
    const home = work.group_id ?? group.id
    const url = `/chat/groups/${home}/image-works/${work.work_id}`
    const media = `/api/image-works/${work.work_id}/media`
    // 下载走同一媒体接口，由服务端按同样的权限给原图并带上文件名。
    const download = () => h('a', { class: 'btn btn-ghost sm image-download', href: media + '?download=1', download: '', rel: 'noopener' }, '下载原图')
    const photo = h('img', { loading: 'lazy', src: detail ? media : media + '?thumb=1', alt: `${work.author} 的作品` })
    const preview = h('button', { type: 'button', class: 'image-preview', 'aria-label': '放大查看作品',
      onclick: () => {
        lightbox.replaceChildren(h('img', { src: media, alt: photo.alt }),
          h('div', { class: 'image-lightbox-actions', onclick: e => e.stopPropagation() }, download(), button('关闭大图', () => lightbox.close())))
        lightbox.showModal()
      } }, photo)
    const s = session
    // 爱心只计数，收藏另进收藏室。乐观更新，失败时恢复。
    const toggle = (kind, el) => {
      const key = kind === 'like' ? 'liked' : 'favorited', countKey = kind === 'like' ? 'like_count' : 'favorite_count'
      const paint = () => {
        el.setAttribute('aria-pressed', String(!!work[key]))
        el.querySelector('.image-reaction-count').textContent = String(work[countKey] ?? 0)
        el.title = kind === 'like' ? (work[key] ? '取消爱心' : '点爱心') : (work[key] ? '取消收藏' : '收藏到收藏室')
      }
      paint()
      el.addEventListener('click', async () => {
        if (el.disabled) return
        const before = { [key]: work[key], [countKey]: work[countKey] }
        const on = !work[key]
        work[key] = on; work[countKey] = Math.max(0, (work[countKey] ?? 0) + (on ? 1 : -1)); paint()
        el.disabled = true
        try {
          const result = await request(`${url}/${kind}`, { method: on ? 'PUT' : 'DELETE' })
          if (!current(s)) return
          Object.assign(work, result); paint()
          if (tab === 'favorites' && kind === 'favorite' && !on) el.closest('article')?.remove()
          else if (kind === 'favorite') toast(on ? '已收藏到收藏室' : '已取消收藏', 'ok')
        } catch (error) {
          if (!current(s)) return
          Object.assign(work, before); paint()
          toast(error.message, 'err')
        } finally { el.disabled = false }
      })
      return el
    }
    const reaction = (kind, icon, label) => toggle(kind, h('button', { type: 'button', class: `image-reaction image-${kind}`, 'aria-label': label },
      h('span', { 'aria-hidden': 'true' }, icon), h('span', { class: 'image-reaction-count' })))
    const like = work.mine ? null : reaction('like', '♥', '爱心')
    const favorite = reaction('favorite', '★', '收藏')
    // 详情与本人作品已带原文；他人作品列表里点「复制提示词」时再按权限读取。
    const copy = promptCopyButton({ h, toast, allowed: caps.can_read_prompt ?? true, text: work.prompt ?? undefined, read: () => request(url + '/prompt') })
    async function change(path, method, body, message) {
      if (message && !await confirm(message)) return
      if (!current(s)) return
      try {
        await request(url + path, { method, body })
        if (current(s)) load({ tab })
      } catch (error) { if (current(s)) toast(error.message, 'err') }
    }
    const reuse = typeof work.prompt === 'string' && canCreate && button('用这个提示词', () => {
      load({ tab: 'mine' }); input.value = work.prompt; size.set(work.size); restrictSizes(); detectPersonas(); input.focus()
    })
    const actions = h('div', { class: 'image-actions' },
      button(detail ? '返回' : '详情', () => load(detail ? { tab: detailFrom } : { tab, id: work.work_id, group: home })),
      detail && download(),
      detail && reuse,
      detail && work.mine && button('删除', () => change('', 'DELETE', undefined, '确定删除这张作品？')),
      detail && caps.can_manage && button('下架', () => change('/moderation', 'PUT', { action: 'remove' }, '确定下架这张作品？')))
    const where = work.group_name && home !== group.id ? h('small', { class: 'muted image-work-group' }, `来自 ${work.group_name}`) : null
    const promptText = detail && typeof work.prompt === 'string'
      ? h('div', { class: 'image-prompt-full' }, h('strong', null, '提示词'), h('div', { class: 'image-prompt-text', dir: 'auto' }, work.prompt)) : null
    return h('article', null, preview,
      h('div', { class: 'image-credit' }, h('strong', { title: work.author }, work.mine ? '我的作品' : work.author), detail ? h('small', { class: 'muted', title: work.channel_detail ? `渠道 ${work.channel_detail.id}` : '' }, `渠道：${work.channel ?? work.provider}`) : actions),
      where,
      detail && h('small', { class: 'muted image-work-meta' }, sizeText(work), ' · ', new Date(work.published_at * 1000).toLocaleString()),
      detail && work.channel_detail && h('small', { class: 'muted image-work-meta' }, `管理员可见：${work.channel_detail.kind === 'bot' ? `机器人 ${work.channel_detail.bot_name ?? ''}` : `API 直连 · ${work.channel_detail.model || '默认模型'}`} · 渠道 ${work.channel_detail.id.slice(0, 8)}`),
      promptText,
      h('div', { class: 'image-card-tools' }, like, favorite, h('span', { class: 'grow' }), copy),
      detail && actions)
  }
  const wallMessage = (...nodes) => h('div', { class: 'image-wall-message' }, ...nodes)
  let detailFrom = 'wall'
  /** 加载某个页签。id 为作品详情；before 为翻页游标。 */
  async function load({ tab: next = tab, id, group: home, before } = {}) {
    const s = session, version = ++page
    if (!current(s)) return
    if (id) detailFrom = next
    view(next, id)
    if (!before) feed.replaceChildren(wallMessage('正在加载…'))
    const groupWall = `/chat/groups/${home ?? group.id}/image-works`
    const path = id ? `${groupWall}/${id}`
      : next === 'favorites' ? '/image-favorites' + (before ? '?before=' + encodeURIComponent(before) : '')
      : wall + '?' + new URLSearchParams({ ...(next === 'mine' ? { mine: '1' } : { sort }), ...(before ? { before } : {}) })
    try {
      const data = await request(path)
      if (!current(s) || page !== version) return
      if (data.capabilities && !id && !before && next !== 'favorites') {
        updateCapabilities(data.capabilities)
        form.hidden = next !== 'mine' || !canCreate || !hasChannel
      }
      if (!before) { feed.replaceChildren(); feed.scrollTop = 0 }
      else feed.lastElementChild?.remove()
      const empty = { wall: '还没有作品，去「我的创作」画第一张吧。', mine: '还没有你的作品，在下方输入提示词生成。', favorites: '收藏室还是空的。在作品上点 ★ 收藏。' }[next]
      if (!hasChannel && !before && !id && (next === 'mine' || next === 'wall')) {
        feed.append(wallMessage('本群暂无共享的生图服务。你可以添加自己的服务，或等待群友共享。',button('去配置服务',services)))
      } else if (!data.works.length && !before) feed.append(wallMessage(empty))
      for (const work of data.works) feed.append(card(work, { can_read_prompt: data.can_read_prompt ?? true, can_manage: data.can_manage ?? false }, !!id))
      if (data.next) feed.append(wallMessage(button('更多作品', () => load({ tab: next, before: data.next }))))
    } catch {
      if (current(s) && page === version) feed.replaceChildren(wallMessage('作品暂不可用', button('返回作品墙', () => load({ tab: 'wall' }))))
    }
  }
  function renderJobs() {
    const live = [...jobs.values()]
    const running = live.filter(j => j.status === 'running').length
    const waiting = live.some(j => j.status === 'queued')
    capacity.textContent = `并发 ${running}/${maxRunning}`
    count.hidden = maxRunning < 2
    count.disabled = sending || live.length > 0
    if (!sending && live.length) count.value = '1'
    submit.disabled = sending || waiting
    submit.textContent = sending ? '提交中' : waiting ? '排队中' : running >= maxRunning ? '加入队列' : '生成'
    status.replaceChildren(...live.map(j => {
      const where = j.group_id && j.group_id !== group.id ? groupName(j.group_id) || '其他群' : ''
      return h('div', { class: 'image-job' }, h('span', null, `${where} ${j.purpose === 'test' ? '测试' : '创作'} · ${j.id.slice(0, 5)} · ${sizeLabel(j.size)}`),
        h('strong', null, j.status === 'running' ? '生成中' : '排队中'))
    }))
  }
  function track(job) {
    jobs.set(job.id, job)
    renderJobs()
    clearTimeout(timer)
    timer = setTimeout(() => refreshJobs(session), 350)
  }
  async function refreshJobs(s) {
    if (!current(s)) return
    const known = [...jobs.keys()]
    const revision = ++s.revision
    const latest = () => current(s) && revision === s.revision
    try {
      const state = await request('/image-jobs')
      if (!latest()) return
      maxRunning = state.max_running
      const activeIds = new Set(state.jobs.map(j => j.id))
      for (const j of state.jobs) jobs.set(j.id, j)
      let published = false
      for (const id of known) {
        if (activeIds.has(id)) continue
        const { job } = await request('/image-jobs/' + id)
        if (!latest()) return
        if (['queued', 'running'].includes(job.status)) continue
        jobs.delete(id)
        const ok = job.status === 'succeeded'
        if (ok && job.purpose === 'creation' && job.group_id === group.id) published = true
        const result = ({ succeeded: '成功', expired: '排队超时', cancelled: '已取消' })[job.status] || job.failure_code || '失败'
        toast(`${job.purpose === 'test' ? '测试' : '创作'} ${id.slice(0, 5)} · ${result}`, ok ? 'ok' : 'err')
      }
      renderJobs()
      if (published && !detailId && (tab === 'mine' || tab === 'wall')) load({ tab })
      if (jobs.size) timer = setTimeout(() => refreshJobs(s), 1800)
    } catch {
      if (!latest()) return
      capacity.textContent = '任务查询重试中'
      timer = setTimeout(() => refreshJobs(s), 4000)
    }
  }
  async function create(e) {
    e.preventDefault()
    const s = session, prompt = input.value, dimension = size.value
    if (!current(s) || !hasChannel || submit.disabled) return
    if (!prompt.trim() || Array.from(prompt).length > 2000) return toast('请输入 1 至 2000 字提示词', 'err')
    if (!size.usable) return toast('本群暂无服务支持这个比例和清晰度，请换一个', 'err')
    const total = count.disabled || count.hidden ? 1 : Number(count.value)
    const files=[...referenceFiles]
    sending = true
    renderJobs()
    try {
      for (let i = 0; i < total; i++) {
        const exclude=[...excludedPersonas].sort().join(',')
        if (!retry || retry.prompt !== prompt || retry.size !== dimension || retry.exclude !== exclude || retry.references?.some((file,index)=>file!==files[index]) || retry.references?.length!==files.length)
          retry = { prompt, size: dimension, exclude, references:files, idempotency_key: crypto.randomUUID() }
        const body=new FormData()
        body.set('prompt',prompt);if(dimension)body.set('size',dimension);body.set('idempotency_key',retry.idempotency_key)
        files.forEach(file=>body.append('references',file,file.name))
        excludedPersonas.forEach(uid=>body.append('exclude_personas',String(uid)))
        const { job } = await request(base + '/image-jobs', { method: 'POST', body })
        if (!current(s)) return
        retry = null
        track({ ...job, size: dimension, group_id: group.id, purpose: 'creation' })
        if (i + 1 === total) break
        // 每人仅有一个等待位。等首单被领取再投第二张，不在后台无限重试。
        count.value = '1'
        for (let attempt = 0; attempt < 8; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 200))
          if (!current(s)) return
          const result = await request('/image-jobs/' + job.id)
          if (!current(s)) return
          if (['running', 'succeeded'].includes(result.job.status)) break
          if (result.job.status !== 'queued' || attempt === 7) return toast('只提交了第一张，暂无可用位置', 'err')
        }
      }
    } catch (error) { if (current(s)) toast(error.message, 'err') }
    finally { if (current(s)) { sending = false; renderJobs() } }
  }
  function updateCapabilities(caps) {
    canCreate = caps.can_create
    hasChannel = caps.has_channel !== false
    tabs.personas.hidden = !!caps.anonymous
    policyNote.hidden = !caps.anonymous && !caps.daily_reset
    policyNote.textContent = caps.anonymous ? '作品匿名展示，不使用成员画像。请勿在提示词和参考图中透露个人信息。'
      : caps.daily_reset ? '每天北京时间 0 点清空本群作品、收藏和画像。重新入群后，需重新授权共享服务。' : ''
    tabs.channels.hidden = !caps.can_manage
    referenceButton.hidden = !caps.can_reference
    input.placeholder = caps.can_reference ? promptHint : '输入提示词，最多 2000 字'
    // null 表示有服务不限尺寸。
    groupSizes = Array.isArray(caps.sizes) && caps.sizes.length ? caps.sizes : null
    referenceSizes = Array.isArray(caps.reference_sizes) && caps.reference_sizes.length ? caps.reference_sizes : null
    restrictSizes()
    notice.textContent = (caps.anonymous ? '提示词会在群内展示并发送给生图服务。' : '提示词在群内展示，并会连同选中的人物画像发给服务提供者及其上游。')
      + (caps.can_reference ? '参考图会发给图片编辑服务，任务结束后删除临时副本。' : '')
      + (caps.media_public ? '图片链接公开。' : '图片仅本群可见。')
  }
  function open(caps) {
    if (session) return close(true)
    session = new AbortController()
    session.revision = 0
    updateCapabilities(caps)
    renderJobs()
    refreshJobs(session)
    opener.setAttribute('aria-expanded', 'true')
    layout()
    load({ tab: 'wall' })
    feed.focus()
  }
  return { open, close, destroy() { close(); observer.disconnect(); panel.remove(); gutter.remove() } }
}
