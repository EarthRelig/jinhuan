import { IMAGE_RATIOS, IMAGE_TIERS, describeSize, sizeFor, sizeLabel } from '/chat-image-sizes.js'

/**
 * 服务支持尺寸的勾选表：行是比例，列是清晰度。点击行名或列名可整行/整列切换。
 * 不在预设表中的旧尺寸单独列出，保存时保留，可逐个取消。
 */
export function sizeGrid({ h, value = [] }) {
  const legacy = value.filter(size => !describeSize(size))
  const boxes = new Map()
  const box = size => {
    const el = h('input', { type: 'checkbox', value: size, 'aria-label': sizeLabel(size), title: size })
    el.checked = value.includes(size)
    boxes.set(size, el)
    return el
  }
  const toggle = sizes => {
    const on = !sizes.every(size => boxes.get(size).checked)
    for (const size of sizes) boxes.get(size).checked = on
  }
  const head = h('tr', null, h('th', { scope: 'col' }, '比例'), ...IMAGE_TIERS.map(({ id, label }) => h('th', { scope: 'col' },
    h('button', { type: 'button', class: 'image-grid-toggle', title: `全选或取消所有 ${label}`, onclick: () => toggle(IMAGE_RATIOS.map(r => sizeFor(r, id))) }, label))))
  const rows = IMAGE_RATIOS.map(ratio => h('tr', null,
    h('th', { scope: 'row' }, h('button', { type: 'button', class: 'image-grid-toggle', title: `全选或取消 ${ratio}`, onclick: () => toggle(IMAGE_TIERS.map(({ id }) => sizeFor(ratio, id))) }, ratio)),
    ...IMAGE_TIERS.map(({ id }) => h('td', null, box(sizeFor(ratio, id))))))
  const extra = legacy.length ? h('div', { class: 'image-grid-legacy' }, h('small', { class: 'muted' }, '以前填写的自定义尺寸：'),
    ...legacy.map(size => h('label', null, box(size), ' ', size))) : null
  const root = h('div', { class: 'image-size-grid' }, h('table', null, h('thead', null, head), h('tbody', null, ...rows)), extra)
  return { root, get value() { return [...boxes].filter(([, el]) => el.checked).map(([size]) => size) } }
}

// 只在「我的服务」页内保存编辑状态。地址与密钥只写，不从接口回填、不写本地存储。
export function showImageProviders({ root, h, button, request, confirm, toast, groupName, track, alive }) {
  const base = '/image-providers'
  const hint = text => h('small', { class: 'muted' }, text)
  const row = (...nodes) => h('div', { class: 'image-actions' }, ...nodes)
  const title = text => h('strong', { class: 'grow' }, text)
  const paragraph = text => h('p', { class: 'image-explainer' }, text)
  const checksFor = terms => h('div', { class: 'image-consents' }, ...Object.entries(terms).map(([name, text]) =>
    h('label', null, input({ type: 'checkbox', name, required: true }), h('span', null, text))))
  const field = (label, el) => h('label', { class: 'image-field' }, label, el)
  const label = p => p.kind === 'bot' ? `群机器人 · ${p.bot_name || '回调不可用'}` : `API 直连 · ${p.model || '默认模型'} · ${p.id.slice(0, 6)}`
  const input = attrs => h('input', { class: 'input', autocomplete: 'off', ...attrs })
  let busy = false
  function render(...nodes) {
    root.replaceChildren(...nodes)
    root.scrollTop = 0
  }
  async function run(action) {
    if (!alive() || busy) return
    busy = root.inert = true
    try { await action() }
    catch (error) {
      if (alive()) {
        if (!root.childElementCount) render(button('重新加载', list))
        toast(error.message, 'err')
      }
    } finally {
      busy = false
      if (alive()) root.inert = false
    }
  }
  async function providers() {
    const { providers } = await request(base)
    if (!alive()) return
    render(row(title('我的服务'), button('＋ 添加服务', () => edit())),
      hint('新服务默认暂停。设置共享群、启用后，群成员才能使用你的服务。'),
      ...providers.map(p => h('section', { class: 'image-box' },
        row(title(label(p)), hint(p.paused ? '已暂停' : '已启用')),
        hint(`并发 ${p.max_concurrency} · ${p.sizes.length ? p.sizes.map(sizeLabel).join('、') : '不限尺寸'}`),
        row(button('管理与测试', () => run(() => manage(p.id))), button('编辑配置', () => edit(p))))))
  }
  function list() { run(providers) }
  function edit(p) {
    if (p?.kind === 'bot') return editBot(p)
    if (p) return editDirect(p)
    const method = (name, when, how, action, select) => h('section', { class: 'image-box image-method' },
      h('h3', null, name), paragraph(when), hint(how),
      h('button', { type: 'button', class: 'btn btn-primary sm', onclick: select }, action))
    render(row(title('选择接入方式'), button('取消', list)),
      paragraph('本群已有共享服务时，可直接在「我的创作」生图。要共享自己的服务，请先选择接入方式，再选择群聊并启用。'),
      method('API 直连', '我已有一个尽欢能访问的 HTTPS 生图 API 和 API Key。',
        '在这里填地址和密钥，尽欢替你调用。不用在自己电脑上常驻程序。', '填写 API 配置', () => editDirect()),
      method('已登记的群机器人', '我已经在群设置中登记了机器人回调。',
        '复用这个机器人的回调和凭证。生图由机器人自行完成，不用填写模型 API 或密钥，也不用领取新令牌。', '选择现有机器人', () => run(async () => {
          const { bots } = await request(base + '/bot-installations')
          if (alive()) editBot(null, bots)
        })))
  }
  function editBot(p, bots = []) {
    const back = button(p ? '取消' : '返回选择', p ? list : () => edit())
    const header = row(title(p ? '编辑群机器人' : '选择已登记的机器人'), back)
    if (!p && !bots.length) {
      render(header, paragraph('暂时没有可选机器人。请检查「群设置 → 机器人」：回调须由你登记并启用，且该群已开通生图空间、这个回调尚未添加为生图服务。站点也须启用机器人回调和图片处理。'))
      return
    }
    const bot = !p && h('select', { class: 'input', required: true }, h('option', { value: '' }, '请选择机器人'),
      ...bots.map(item => h('option', { value: item.id }, `${item.name || '未命名回调'} · ${groupName(item.group_id) || `群 ${item.group_id}`}`)))
    const sizes = sizeGrid({ h, value: p?.sizes ?? [] })
    const limit = input({ type: 'number', min: 1, max: 4, required: true, value: p?.max_concurrency || 1 })
    const terms = { self_paid: '我承担机器人的运行成本，包括群友生成和测试。', prompt_to_provider: '我同意将群友提示词交给我的机器人。' }
    const form = h('form', { class: 'image-box', autocomplete: 'off', onsubmit: e => {
      e.preventDefault()
      const body = { sizes: sizes.value, max_concurrency: Number(limit.value) }
      if (!p) Object.assign(body, { kind: 'bot', bot_installation_id: bot.value, acknowledgements: Object.fromEntries(Object.keys(terms).map(k => [k, form.elements.namedItem(k).checked])) })
      run(async () => {
        const result = await request(p ? base + '/' + p.id : base, { method: p ? 'PATCH' : 'POST', body })
        if (!alive()) return
        await manage(result.provider.id)
      })
    } }, p ? paragraph(label(p)) : field('机器人回调', bot),
    !p && paragraph('机器人需支持 image.generate 事件，生成结果会发布到作品墙，而不是发一条聊天消息。保存后请共享到要使用的群（可以不止登记群）、启用并测试。'),
    h('div', { class: 'image-field' }, '支持的比例和清晰度', sizes.root), hint('全部不勾表示不限尺寸：任务原样转给机器人，未指定尺寸时由机器人自己决定。勾选后只派匹配的任务。点比例或清晰度可整行、整列切换。'),
    field('同时处理的任务数（1–4）', limit), !p && checksFor(terms),
    h('button', { type: 'submit', class: 'btn btn-primary sm' }, p ? '保存修改' : '保存为暂停状态'))
    render(header, form)
  }
  function editDirect(p) {
    const endpoint = input({ type: 'url', required: !p, placeholder: p ? '留空保留现有地址' : 'https://api.example.com/v1' })
    const model = input({ value: p?.model || '', placeholder: '可留空，由上游选择默认模型', maxlength: 100 })
    const key = input({ type: 'password', autocomplete: 'new-password', maxlength: 512, required: !p,
      placeholder: p ? '留空不变，修改地址时须重填' : '仅用于调用上游服务' })
    const sizes = sizeGrid({ h, value: p?.sizes ?? [] })
    const limit = input({ type: 'number', min: 1, max: 4, required: true, value: p?.max_concurrency || 1 })
    const edits = input({ type: 'checkbox', name: 'supports_image_edits', checked: p?.supports_image_edits === true })
    const terms = { self_paid: '我承担所有调用费用，包括群友生成和测试。', account_risk: '我了解上游账号可能受限。', prompt_to_provider: '我同意将提示词发送给我的服务商。' }
    const form = h('form', { class: 'image-box', autocomplete: 'off', onsubmit: e => {
      e.preventDefault()
      const body = { sizes: sizes.value, max_concurrency: Number(limit.value), supports_image_edits: edits.checked }
      if (model.value.trim()) body.model = model.value.trim()
      if (endpoint.value && !key.value) return toast('修改地址时请重新输入密钥', 'err')
      if (endpoint.value) body.endpoint = endpoint.value.trim()
      if (key.value) body.api_key = key.value
      if (!p) body.acknowledgements = Object.fromEntries(Object.keys(terms).map(k => [k, form.elements.namedItem(k).checked]))
      run(async () => {
        const { provider } = await request(p ? base + '/' + p.id : base, { method: p ? 'PATCH' : 'POST', body })
        if (!alive()) return
        key.value = endpoint.value = ''
        render('配置已保存，正在读取共享状态…')
        await manage(provider.id)
      })
    } }, !p && paragraph('填写服务商给你的 API 地址和密钥。尽欢会加密保存密钥，并直接向服务商发送生图请求。'),
    field('API 基础地址', endpoint), hint('不是网页地址。仅 HTTPS，自动追加 /images/generations，需支持 b64_json。'),
    field('API Key', key), field('模型（可选）', model), hint('留空时由服务商选择默认模型。'),
    h('div', { class: 'image-field' }, '支持的比例和清晰度', sizes.root), hint('全部不勾表示不限尺寸：任务原样转给API，未指定尺寸时由API自己决定。勾选后只派匹配的任务。点比例或清晰度可整行、整列切换。'), field('同时处理的任务数（1–4，所有群共用）', limit),
    field('图片编辑接口', h('span', { class: 'image-checkbox-line' }, edits, h('span', null, '此 API 支持 /images/edits，可接收参考图。'))), hint('只勾选确实支持图片编辑的 API；机器人回调不会接收参考图。'),
    !p && checksFor(terms), h('button', { type: 'submit', class: 'btn btn-primary sm' }, p ? '保存修改' : '保存为暂停状态'))
    render(row(title(p ? '编辑 API 直连' : '添加 API 直连'), button(p ? '取消' : '返回选择', p ? list : () => edit())), form)
  }
  async function manage(id) {
    const path = base + '/' + id
    const [{ provider: p }, { groups }] = await Promise.all([request(path), request(base + '/groups')])
    if (!alive()) return
    const change = (suffix, method, body, question) => run(async () => {
      if (question && !await confirm(question) || !alive()) return
      await request(path + suffix, { method, body })
      if (!alive()) return
      if (method === 'DELETE') await providers()
      else await manage(id)
    })
    const groupIds = new Set([...groups, ...p.groups.filter(g => g.shared)].map(g => g.group_id))
    const sharing = Array.from(groupIds, gid => {
      const grant = p.groups.find(g => g.group_id === gid)
      const name = groupName(gid) || `群 ${gid}`
      const state = grant?.disabled ? '群管理已禁用' : grant?.active ? '已共享' : grant?.shared ? '授权失效' : '未共享'
      return row(title(name), hint(state), button(grant?.shared ? '撤销' : '共享', () =>
        change('/groups/' + gid, 'PUT', { shared: !grant?.shared }, grant?.shared ? null : `向「${name}」共享服务？群友生成产生的费用由你承担。`)))
    })
    const prompt = input({ value: '一朵白色的小花', maxlength: 2000 })
    const size = h('select', { class: 'input' }, h('option', { value: '' }, '不指定尺寸'), ...p.sizes.map(value => h('option', { value }, `${sizeLabel(value)}（${value}）`)))
    const test = button('测试生成', () => run(async () => {
      if (!prompt.value.trim()) return toast('请输入测试提示词', 'err')
      if (!await confirm(p.kind === 'bot' ? '测试任务会发送到已登记的机器人回调，不发布作品。继续？' : '这次测试会调用上游并可能产生费用，不发布作品。继续？') || !alive()) return
      const { job } = await request(path + '/test', { method: 'POST', body: { confirm_cost: true, prompt: prompt.value, size: size.value } })
      track({ ...job, size: size.value, purpose: 'test' })
    }))
    test.disabled = p.paused || !p.groups.some(g => g.active)
    render(row(title('管理服务'), button('返回列表', list)),
      h('section', { class: 'image-box' }, row(title(label(p)), hint(p.paused ? '已暂停' : '已启用')),
        hint(`并发 ${p.max_concurrency} · ${p.sizes.length ? p.sizes.map(sizeLabel).join('、') : '不限尺寸'}`),
        row(button(p.paused ? '启用服务' : '暂停服务', () => change('', 'PATCH', { paused: !p.paused }, p.paused && '启用后，已共享的群可使用你的服务。继续？')),
          button('编辑配置', () => edit(p)),
          button('删除', () => change('', 'DELETE', undefined, p.kind === 'bot' ? '移除此生图服务？不会删除机器人回调，也不会修改其凭证。' : '删除此服务和保存的密钥，并撤销全部共享？')))),
      ...(p.held ?? []).map(job => h('section', { class: 'image-box' }, title('任务失联，已保留一个并发位'),
        hint(`${new Date(job.sent_at * 1000).toLocaleString()} · ${job.id}`),
        button('确认已停止并释放', () => change(`/jobs/${job.id}/release`, 'POST', { confirmed_stopped: true }, '请先核实该任务已经停止。释放后可领取新任务，原任务不会重试。继续？')))),
      h('section', { class: 'image-box' }, title('群共享'), p.kind === 'bot' && hint(`回调登记在「${groupName(p.bot_group_id) || `群 ${p.bot_group_id}`}」。也可以共享到你所在的其他已开通群，各群管理员可在「渠道管理」里停用。`), ...sharing),
      h('section', { class: 'image-box' }, title('连接测试'), hint(test.disabled ? '请先共享到至少一个群并启用服务。' : '测试占用生成名额，仅显示结果状态。'),
        field('测试提示词', prompt), field('测试尺寸', size), test))
  }
  list()
}

const CHANNEL_STATES = { active: '可用', cooling: '自动冷却中', paused: '主人已暂停', disabled: '本群已停用', unshared: '已撤销共享', deleted: '主人已删除' }
const PRIORITIES = [[2, '优先'], [1, '普通'], [0, '备用']]
const OUTCOMES = { succeeded: '成功', refused: '被拒绝', uncertain: '失败', not_sent: '未发出', lost: '失联' }
const when = at => at ? new Date(at * 1000).toLocaleString() : '—'

/**
 * 群管理员的渠道面板：停用/启用本群渠道、起备注名、设派单优先级，查看近 7 天统计和每次派单记录。
 * 地址、密钥、并发和尺寸仍由渠道主人在「我的服务」里管理。
 */
export function showGroupChannels({ root, h, button, request, confirm, toast, groupId, alive }) {
  const base = `/chat/groups/${groupId}/image-providers`
  const hint = text => h('small', { class: 'muted' }, text)
  const row = (...nodes) => h('div', { class: 'image-actions' }, ...nodes)
  let busy = false
  async function run(action) {
    if (!alive() || busy) return
    busy = root.inert = true
    try { await action() } catch (error) { if (alive()) toast(error.message, 'err') }
    finally { busy = false; if (alive()) root.inert = false }
  }
  const patch = (id, body) => run(async () => { await request(`${base}/${id}`, { method: 'PATCH', body }); if (alive()) await list() })
  function channelBox(ch) {
    const s = ch.stats, total = s.succeeded + s.faults
    const period = s.days === 1 ? '今日' : '近 7 天'
    const rate = total ? `成功率 ${Math.round(s.succeeded / total * 100)}%` : '没有派单'
    const label = h('input', { class: 'input', maxlength: 20, value: ch.label ?? '', placeholder: '备注名（成员可见）', 'aria-label': `${ch.name} 的备注名` })
    const priority = h('select', { class: 'input', 'aria-label': `${ch.name} 的派单优先级` },
      ...PRIORITIES.map(([value, text]) => { const o = h('option', { value: String(value) }, text); o.selected = value === ch.priority; return o }))
    priority.addEventListener('change', () => patch(ch.id, { priority: Number(priority.value) }))
    const editable = !['deleted', 'unshared'].includes(ch.state)
    const fault = s.last_fault
    return h('section', { class: 'image-box image-channel' + (ch.state === 'active' ? '' : ' is-off') },
      row(h('strong', { class: 'grow' }, ch.name), hint(CHANNEL_STATES[ch.state] ?? ch.state)),
      hint(`${ch.kind === 'bot' ? `群机器人${ch.bot_name ? ' · ' + ch.bot_name : ''}` : `API 直连 · ${ch.model || '默认模型'}`} · 主人 ${ch.owner} · 并发 ${ch.max_concurrency}${ch.running ? ` · 生成中 ${ch.running}` : ''}`),
      hint(`${period}：成功 ${s.succeeded} · 渠道故障 ${s.faults}${s.content_refused ? ` · 内容被拒 ${s.content_refused}` : ''} · ${rate}`),
      fault ? hint(`最近故障：${when(fault.at)} · ${fault.text}${fault.detail ? `（${fault.detail}）` : ''}`) : null,
      ch.cooldown_until ? hint(`连续失败，自动冷却到 ${when(ch.cooldown_until)}`) : null,
      ch.disabled ? hint(`由 ${ch.disabled_by || '管理员'} 于 ${when(ch.disabled_at)} 停用`) : null,
      editable ? row(label, button('保存备注', () => patch(ch.id, { label: label.value.trim() || null })), priority) : null,
      row(editable ? button(ch.disabled ? '在本群启用' : '在本群停用', () => run(async () => {
        if (!ch.disabled && !await confirm(`在本群停用「${ch.name}」？排队任务会改派给其他渠道，已发出的任务不受影响。`)) return
        await request(`${base}/${ch.id}`, { method: 'PATCH', body: { disabled: !ch.disabled } })
        if (alive()) await list()
      })) : null, button('派单记录', () => run(() => attempts(ch)))))
  }
  async function list() {
    const { channels } = await request(base)
    if (!alive()) return
    root.replaceChildren(row(h('strong', { class: 'grow' }, '渠道管理'), button('全部派单记录', () => run(() => attempts(null)))),
      hint('群友共享到本群的生图渠道。新任务先派给「优先」渠道，忙或不可用时再派「普通」，最后才用「备用」。停用只影响本群。'),
      ...(channels.length ? channels.map(channelBox) : [h('p', { class: 'muted' }, '本群还没有共享进来的渠道。')]))
    root.scrollTop = 0
  }
  async function attempts(ch, before, rows = []) {
    const query = new URLSearchParams({ ...(ch ? { provider: ch.id } : {}), ...(before ? { before: String(before) } : {}) })
    const data = await request(`${base}/attempts?${query}`)
    if (!alive()) return
    const all = [...rows, ...data.attempts]
    const item = a => h('li', { class: 'image-attempt is-' + a.outcome },
      h('strong', null, OUTCOMES[a.outcome] ?? a.outcome), ' ',
      hint(`${when(a.finished_at)} · ${a.purpose === 'test' ? '测试' : a.requester ?? '任务已清理'}${a.reason_text ? ' · ' + a.reason_text : ''}${a.detail ? `（${a.detail}）` : ''}`),
      !ch ? hint(` · 渠道 ${a.provider_id.slice(0, 6)}`) : null,
      // 单个渠道的记录只在模型与当前配置不同时标出。
      a.provider_kind === 'direct' && a.model && (!ch || a.model !== ch.model) ? hint(` · ${a.model}`) : null)
    root.replaceChildren(row(h('strong', { class: 'grow' }, ch ? `派单记录 · ${ch.name}` : '本群派单记录'), button('返回渠道', () => run(list))),
      hint('每次实际派给渠道的尝试各一条，含改派与测试。失败记录保留 90 天，不记录提示词。'),
      all.length ? h('ul', { class: 'image-attempts' }, ...all.map(item)) : h('p', { class: 'muted' }, '还没有记录。'),
      ...(data.next ? [button('加载更多', () => run(() => attempts(ch, data.next, all)))] : []))
  }
  run(list)
}
