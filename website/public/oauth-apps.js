// 应用管理页：已授权的应用（撤销）、我的应用（登记 / 修改 / 重置密钥 / 删除）、站长审核
(() => {
  const $ = (id) => document.getElementById(id)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  const STATUS = { pending: '待审核', active: '已启用', rejected: '未通过', disabled: '已停用' }
  const SCOPE = { openid: '账号身份', profile: '昵称和头像', email: '邮箱' }
  const time = (t) => t ? new Date(t * 1000).toLocaleString('zh-CN', { hour12: false }) : '—'
  async function api(path, opts = {}) {
    const res = await fetch(path, { credentials: 'same-origin', ...opts, headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { const e = new Error(data.error || '请求失败（' + res.status + '）'); e.status = res.status; throw e }
    return data
  }
  const icon = (a) => a.icon_url ? `<img class="oauth-app-icon" src="${esc(a.icon_url)}" alt="" referrerpolicy="no-referrer">` : `<div class="oauth-app-icon oauth-app-letter">${esc([...(a.name || '?')][0])}</div>`
  const tag = (s) => `<span class="oauth-tag ${esc(s)}">${esc(STATUS[s] || s)}</span>`
  let me = null, apps = [], adminApps = [], groupNames = {}
  const ADMIN = { site: '只限尽欢管理员', site_or_group: '管理员或群管理员' }
  // 使用条件的一行说明；群名只在知道名字时显示（自己的群 / 站长）
  function rulesText(r) {
    if (!r) return ''
    const parts = []
    if (r.groups.length) parts.push('群聊：' + r.groups.map((g) => esc(groupNames[g] ? groupNames[g] + '（' + g + '）' : '#' + g)).join('、'))
    if (r.admin !== 'none') parts.push(ADMIN[r.admin])
    if (r.min_days) parts.push('注册满 ' + r.min_days + ' 天')
    if (r.min_trust) parts.push('信任等级 ≥ ' + r.min_trust)
    if (r.block_silenced) parts.push('禁言中不可用')
    return parts.length ? `<div class="oauth-hint">使用条件：${parts.join(' · ')}</div>` : '<div class="oauth-hint">使用条件：不限</div>'
  }
  function renderGroupChoices(selected = []) {
    const mine = me.groups || [], ids = new Set(mine.map((g) => g.id))
    // 每个群一整行：点行内任意位置都能勾选，手机上不用对准小方框
    $('f-groups').innerHTML = mine.map((g) => `<label class="oauth-check${selected.includes(g.id) ? ' on' : ''}" data-name="${esc(String(g.name).toLowerCase())}"><input type="checkbox" name="group" value="${g.id}" ${selected.includes(g.id) ? 'checked' : ''}><span class="oauth-check-name">${esc(g.name)}</span><span class="oauth-check-id">#${g.id}</span></label>`).join('')
    $('f-groups-empty').hidden = mine.length > 0
    $('f-groups-filter').hidden = mine.length <= 8
    $('f-groups-filter').value = ''
    syncGroups()
    $('f-groups-extra-wrap').hidden = !me.owner
    $('f-groups-extra').value = selected.filter((g) => !ids.has(g)).join(', ')
  }
  // 勾选状态 → 行高亮和「已选 N 个」
  function syncGroups() {
    let n = 0
    for (const row of $('app-form').querySelectorAll('.oauth-check')) row.classList.toggle('on', row.querySelector('input').checked)
    for (const box of $('f-groups').querySelectorAll('input')) if (box.checked) n++
    $('f-groups-count').textContent = n ? `已选 ${n} 个` : '不限'
  }
  function filterGroups() {
    const q = $('f-groups-filter').value.trim().toLowerCase()
    for (const row of $('f-groups').querySelectorAll('.oauth-check')) row.hidden = !!q && !row.dataset.name.includes(q) && !row.querySelector('input').checked
  }
  function readRules(f) {
    const groups = [...f.querySelectorAll('input[name=group]:checked')].map((x) => Number(x.value))
    for (const x of (f.groups_extra.value || '').split(/[\s,，]+/).filter(Boolean)) groups.push(Number(x))
    return { groups, admin: f.admin.value, min_days: Number(f.min_days.value || 0), min_trust: Number(f.min_trust.value || 0), block_silenced: f.block_silenced.checked }
  }

  function showSecret(clientId, secret, note) {
    const box = $('secret-box')
    box.hidden = false
    box.innerHTML = `<strong>${esc(note)}</strong><div>client_id：<code>${esc(clientId)}</code></div>` + (secret ? `<div>client_secret（只显示这一次，请立即保存）：<code>${esc(secret)}</code></div>` : '')
    box.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function loadGrants() {
    const { grants } = await api('/api/oauth/grants')
    $('grant-empty').hidden = grants.length > 0
    $('grant-list').innerHTML = grants.map((g) => `<li>${icon(g)}<div class="oauth-grow"><strong>${esc(g.name)}</strong>${g.status !== 'active' ? tag(g.status) : ''}
      <div class="oauth-hint">权限：${g.scope.split(' ').map((s) => esc(SCOPE[s] || s)).join('、')} · 授权于 ${time(g.created_at)} · 最近使用 ${time(g.last_used_at)}</div></div>
      <button class="oauth-btn oauth-danger" data-revoke="${esc(g.client_id)}" data-name="${esc(g.name)}">撤销</button></li>`).join('')
  }

  async function loadApps() {
    ({ apps } = await api('/api/oauth/apps'))
    $('app-list').innerHTML = apps.map((a) => `<li>${icon(a)}<div class="oauth-grow"><strong>${esc(a.name)}</strong>${tag(a.status)}<span class="oauth-tag">${a.client_type === 'public' ? 'public' : 'confidential'}</span>
      <div class="oauth-hint">client_id：<code>${esc(a.client_id)}</code></div>
      <div class="oauth-hint">回调：${a.redirect_uris.map((u) => `<code>${esc(u)}</code>`).join('<br>')}</div>
      ${rulesText(a.access)}
      ${a.review_note ? `<div class="oauth-hint">审核备注：${esc(a.review_note)}</div>` : ''}
      <div class="oauth-row"><button class="oauth-btn oauth-secondary" data-edit="${esc(a.client_id)}">修改</button>
      ${a.client_type === 'confidential' ? `<button class="oauth-btn oauth-secondary" data-rotate="${esc(a.client_id)}">重置密钥</button>` : ''}
      <button class="oauth-btn oauth-danger" data-delete="${esc(a.client_id)}" data-name="${esc(a.name)}">删除</button></div></div></li>`).join('')
  }

  async function loadAdmin() {
    const { apps: list, group_names } = await api('/api/oauth/admin/apps')
    adminApps = list; Object.assign(groupNames, group_names || {})
    $('admin-empty').hidden = list.length > 0
    $('admin-list').innerHTML = list.map((a) => `<li>${icon(a)}<div class="oauth-grow"><strong>${esc(a.name)}</strong>${tag(a.status)}<span class="oauth-tag">${esc(a.client_type)}</span>
      <div class="oauth-hint">开发者：@${esc(a.owner_username || a.owner_id)} · ${a.grant_count} 人授权 · 主页 <a href="${esc(a.homepage)}" target="_blank" rel="noopener noreferrer">${esc(a.homepage)}</a></div>
      ${a.description ? `<div class="oauth-hint">${esc(a.description)}</div>` : ''}
      <div class="oauth-hint">回调：${a.redirect_uris.map((u) => `<code>${esc(u)}</code>`).join('<br>')}</div>
      ${rulesText(a.access)}
      <div class="oauth-row">
        <button class="oauth-btn oauth-secondary" data-edit="${esc(a.client_id)}" data-admin="1">修改（含使用条件）</button>
        ${a.status !== 'active' ? `<button class="oauth-btn" data-review="approve" data-id="${esc(a.client_id)}">${a.status === 'disabled' ? '重新启用' : '通过'}</button>` : ''}
        ${a.status === 'pending' ? `<button class="oauth-btn oauth-secondary" data-review="reject" data-id="${esc(a.client_id)}">不通过</button>` : ''}
        ${a.status === 'active' ? `<button class="oauth-btn oauth-secondary" data-review="disable" data-id="${esc(a.client_id)}">停用</button>` : ''}
        <label class="oauth-hint"><input type="checkbox" data-email="${esc(a.client_id)}" ${a.email_allowed ? 'checked' : ''}> 允许 email</label>
      </div></div></li>`).join('')
  }

  function resetForm() {
    const f = $('app-form')
    f.reset(); f.client_id.value = ''; renderGroupChoices([])
    f.hidden = me.newbie && !me.auto_publish
    $('edit-note').hidden = true
    $('form-title').textContent = '登记新应用'; $('form-submit').textContent = me.auto_publish ? '登记并启用' : '提交审核'; $('form-cancel').hidden = true; $('form-error').textContent = ''
  }

  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return
    try {
      if (b.dataset.revoke) {
        if (!confirm(`撤销对「${b.dataset.name}」的授权？`)) return
        await api('/api/oauth/grants/' + b.dataset.revoke, { method: 'DELETE' }); await loadGrants()
      } else if (b.dataset.delete) {
        if (!confirm(`删除应用「${b.dataset.name}」？所有用户的授权和令牌都会失效，无法恢复。`)) return
        await api('/api/oauth/apps/' + b.dataset.delete, { method: 'DELETE' }); await loadApps()
      } else if (b.dataset.rotate) {
        if (!confirm('重置后旧密钥立即失效，确定？')) return
        const r = await api('/api/oauth/apps/' + b.dataset.rotate + '/secret', { method: 'POST' })
        showSecret(b.dataset.rotate, r.client_secret, '已生成新密钥')
      } else if (b.dataset.edit) {
        const a = (b.dataset.admin ? adminApps : apps).find((x) => x.client_id === b.dataset.edit), f = $('app-form')
        f.hidden = false
        const r = a.access || { groups: [], admin: 'none', min_days: 0, min_trust: 0, block_silenced: false }
        renderGroupChoices(r.groups); f.admin.value = r.admin; f.min_days.value = r.min_days; f.min_trust.value = r.min_trust; f.block_silenced.checked = r.block_silenced; syncGroups()
        f.client_id.value = a.client_id; f.name.value = a.name; f.homepage.value = a.homepage; f.icon_url.value = a.icon_url || ''
        f.description.value = a.description || ''; f.redirect_uris.value = a.redirect_uris.join('\n'); f.client_type.value = a.client_type
        $('form-title').textContent = '修改「' + a.name + '」'; $('form-submit').textContent = '保存'; $('form-cancel').hidden = false
        $('edit-note').hidden = me.auto_publish || a.status !== 'active'
        f.scrollIntoView({ behavior: 'smooth' })
      } else if (b.id === 'form-cancel') resetForm()
      else if (b.dataset.review) {
        const note = b.dataset.review === 'approve' ? '' : (prompt('备注（开发者可见，可留空）') ?? null)
        if (note === null) return
        await api('/api/oauth/admin/apps/' + b.dataset.id, { method: 'POST', body: JSON.stringify({ action: b.dataset.review, note }) }); await loadAdmin()
      }
    } catch (e) { alert(e.message) }
  })

  document.addEventListener('input', (ev) => { if (ev.target.id === 'f-groups-filter') filterGroups() })
  document.addEventListener('change', async (ev) => {
    const el = ev.target
    if (el.name === 'group' || el.name === 'block_silenced') return syncGroups()
    try {
      if (el.dataset?.email) await api('/api/oauth/admin/apps/' + el.dataset.email, { method: 'POST', body: JSON.stringify({ email_allowed: el.checked }) })
      else if (el.id === 'email-scope') await api('/api/oauth/admin/settings', { method: 'PUT', body: JSON.stringify({ email_scope: el.checked ? 'on' : 'off' }) })
    } catch (e) { el.checked = !el.checked; alert(e.message) }
  })

  $('app-form').addEventListener('submit', async (ev) => {
    ev.preventDefault()
    const f = ev.target, id = f.client_id.value
    const body = { name: f.name.value, homepage: f.homepage.value, icon_url: f.icon_url.value, description: f.description.value, redirect_uris: f.redirect_uris.value.split(/\r?\n/), client_type: f.client_type.value, access: readRules(f) }
    $('form-submit').disabled = true; $('form-error').textContent = ''
    try {
      if (id) {
        const r = await api('/api/oauth/apps/' + id, { method: 'PUT', body: JSON.stringify(body) })
        const note = { active: '修改已生效', pending: '已保存，等待站长审核', rejected: '已保存，应用仍未通过审核', disabled: '已保存，应用仍处于停用状态' }
        showSecret(id, r.client_secret, note[r.status] || '已保存')
      } else {
        const r = await api('/api/oauth/apps', { method: 'POST', body: JSON.stringify(body) })
        showSecret(r.client_id, r.client_secret, r.status === 'active' ? '应用已启用' : '已提交，等待站长审核')
      }
      resetForm(); await loadApps(); if (me.owner) await loadAdmin()
    } catch (e) { $('form-error').textContent = e.message } finally { $('form-submit').disabled = false }
  })

  async function main() {
    $('discovery').textContent = location.origin + '/.well-known/openid-configuration'
    try { me = await api('/api/oauth/me') } catch (e) {
      $('status').innerHTML = e.status === 401 ? `请先 <a href="/login?next=${encodeURIComponent('/oauth-apps')}">登录</a>。` : esc(e.message)
      return
    }
    $('status').hidden = true; $('content').hidden = false
    for (const g of me.groups || []) groupNames[g.id] = g.name
    if (me.auto_publish) $('review-note').textContent = '你已获得免审资格，登记和修改应用可直接生效。已停用或未通过审核的应用须由站长重新启用。'
    resetForm()
    $('newbie-note').hidden = !$('app-form').hidden
    await Promise.all([loadGrants(), loadApps()])
    if (me.owner) { $('admin').hidden = false; $('email-scope').checked = me.email_scope; await loadAdmin() }
    if (location.hash) document.querySelector(location.hash)?.scrollIntoView()
  }
  main()
})()
