import { randomUUID } from 'node:crypto'
import { configure, describe, discover, origins } from './catalog.js'

const credential = id => `dsh-mossbridge/key-${id}`
const num = n => Number.isFinite(n) ? n : null
function quotaOf(usage, status) {
  const u = usage?.data
  if (!u || usage.success === false) return null
  const account = num(u.user_quota?.total_available)
  const token = u.unlimited_quota ? null : num(u.total_available)
  if (token === null && !u.unlimited_quota) return null
  const available = token === null ? account : Math.min(token, account ?? Infinity)
  const perUnit = num(status?.data?.quota_per_unit)
  return { available, used: num(u.total_used), unlimited: available === null,
    unit: perUnit > 0 ? perUnit : null, expires: num(u.expires_at) > 0 ? u.expires_at * 1000 : null }
}

async function load(origin, key, fetchFn, signal, { auxiliary = true } = {}) {
  if (!origins.includes(origin)) throw new Error('请选择内置的接入地址。')
  const start = Date.now()
  async function get(path, auth = false) {
    const headers = { accept: 'application/json' }
    if (auth) headers.authorization = `Bearer ${key}`
    const res = await fetchFn(origin + path, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]), headers, redirect: 'error' })
    if (!res.ok) {
      await res.body?.cancel()
      throw new Error(`HTTP ${res.status}`)
    }
    return res.json()
  }
  let directory
  // Start the optional metadata and the model directory together: a refresh
  // needs one round trip rather than waiting for /v1/models before asking for
  // pricing and quota. fetch keeps the connections reusable.
  const directoryRequest = get('/v1/models', true)
  const optionalRequests = [
    get('/api/pricing').catch(() => null),
    ...(auxiliary ? [get('/api/usage/token/', true).catch(() => null), get('/api/status').catch(() => null)] : []),
  ]
  try { directory = await directoryRequest } catch (e) {
    throw new Error(`无法读取模型，请检查线路与 API Key。${/^HTTP \d{3}$/.test(e.message) ? e.message : ''}`)
  }
  const latency = Date.now() - start
  // All three gateways canonicalize this route with a trailing slash. A bare
  // path answers 301, which would otherwise be rejected by redirect: 'error'.
  const [pricing, usage, status] = await Promise.all(optionalRequests)
  const rows = discover(directory, Array.isArray(pricing?.data) && (!pricing.vendors || Array.isArray(pricing.vendors)) ? pricing : {})
  return { rows, quota: quotaOf(usage, status), latency, fetchedAt: Date.now() }
}

// Measure only the built-in public status endpoint. This deliberately uses no
// credential and never changes the selected route or model configuration.
async function probe(origin, fetchFn, signal) {
  const start = performance.now()
  try {
    const res = await fetchFn(origin + '/api/status', {
      method: 'GET', headers: { accept: 'application/json' }, redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    })
    if (!res.ok) {
      await res.body?.cancel()
      return { origin, ok: false, reason: 'http', status: res.status, at: Date.now() }
    }
    let body
    try { body = await res.json() } catch {
      return { origin, ok: false, reason: 'response', at: Date.now() }
    }
    if (body?.success !== true || !body.data || typeof body.data !== 'object') {
      return { origin, ok: false, reason: 'response', at: Date.now() }
    }
    return { origin, ok: true, ms: Math.max(1, Math.round(performance.now() - start)), at: Date.now() }
  } catch (error) {
    if (signal.aborted) throw error
    return { origin, ok: false, reason: error?.name === 'TimeoutError' ? 'timeout' : 'network', at: Date.now() }
  }
}

export async function createHub(ctx, formats, fetchFn = fetch, now = () => Date.now()) {
  const unit = await ctx.storage.backend.get('json').kv.open({ name: 'dsh_mossbridge', version: 1, tables: [], hasGlobal: true })
  const abort = new AbortController()
  let queue = Promise.resolve()
  let background = null
  let loadGeneration = 0
  ctx.effect(() => async () => {
    abort.abort()
    await Promise.allSettled([queue, background])
    await unit.close()
  }, 'MOSSBRIDGE settings storage')
  let config = { origin: origins[0], accounts: [], active: '', ...(await unit.loadAll()).global }
  if (!origins.includes(config.origin)) config.origin = origins[0]
  let live = null
  let lastError = ''
  let lastAttempt = 0
  let probes = {}
  const account = (state = config) => state.accounts.find(a => a.id === state.active)
  const readKey = async id => {
    const record = await ctx.credentials.readRecord(credential(id))
    if (record?.kind !== 'api-key' || !record.key) throw new Error('找不到密钥，请重新添加。')
    return record.key
  }
  function models() {
    const preferences = account()?.preferences ?? {}
    return (live?.rows ?? []).map(row => describe(row, preferences, formats))
  }
  function view() {
    const a = account()
    return { origins, origin: config.origin, active: config.active,
      accounts: config.accounts.map(({ id, label, mask }) => ({ id, label, mask })),
      models: models(), imageModel: a?.imageModel ?? '', videoModel: a?.videoModel ?? '',
      quota: live?.quota ?? null, latency: live?.latency ?? null, fetchedAt: live?.fetchedAt ?? null,
      probes: { ...probes }, error: lastError }
  }
  function announce() { ctx.emit('llm/models-updated', 'mossbridge') }
  async function save(next) {
    await unit.setGlobal(next)
    config = next
  }
  async function refresh({ auxiliary = true } = {}) {
    const generation = ++loadGeneration
    lastAttempt = now()
    lastError = ''
    const origin = config.origin
    const active = config.active
    const previousQuota = live?.quota ?? null
    try {
      if (!active) {
        if (generation !== loadGeneration) return
        live = null
      } else {
        const result = await load(origin, await readKey(active), fetchFn, abort.signal, { auxiliary })
        if (generation !== loadGeneration || origin !== config.origin || active !== config.active) return
        live = auxiliary ? result : { ...result, quota: previousQuota }
      }
    } catch (error) {
      if (abort.signal.aborted || generation !== loadGeneration || origin !== config.origin || active !== config.active) return
      // A failed refresh never removes, switches or deactivates the selected key.
      // Keep the last successful directory so auth/rate-limit/network failures
      // remain retryable without turning the key into a disabled entry.
      const reason = error.message.startsWith('无法读取模型') ? error.message : '模型刷新失败，请检查线路。'
      lastError = `${reason.replace(/。?$/, '。')}${live ? '已保留上次成功的目录和当前 Key' : '当前 Key 与选择已保留'}，可稍后重试。`
    }
    announce()
  }
  function refreshInBackground() {
    if (background || !live) return
    const task = refresh({ auxiliary: false }).catch(() => {}).finally(() => { if (background === task) background = null })
    background = task
  }
  async function update(input) {
    const { action, id } = input
    if (action === 'status') {
      if (account() && !live && !lastAttempt) await refresh()
    } else if (action === 'refresh') await refresh()
    else if (action === 'latency') {
      const targets = input.origin === undefined ? origins : [input.origin]
      if (targets.some(origin => !origins.includes(origin))) throw new Error('请选择内置的接入地址。')
      const results = await Promise.all(targets.map(origin => probe(origin, fetchFn, abort.signal)))
      for (const result of results) probes[result.origin] = result
    }
    else if (action === 'add') {
      const key = typeof input.key === 'string' ? input.key.trim() : ''
      if (!/^[\x21-\x7e]{8,4096}$/.test(key)) throw new Error('请填写有效的 API Key。')
      const label = String(input.label || '').trim().slice(0, 40)
      if (label && (key.includes(label) && label.length >= 8 || label.includes(key) || /sk-/i.test(label))) throw new Error('请使用不含密钥的备注名。')
      const result = await load(config.origin, key, fetchFn, abort.signal)
      loadGeneration += 1
      const entry = { id: randomUUID(), label: label || `Key ${config.accounts.length + 1}`, mask: `••••${key.slice(-4)}`, preferences: {} }
      await ctx.credentials.modifyRecord(credential(entry.id), async () => ({ kind: 'api-key', key }))
      try { await save({ ...config, accounts: [...config.accounts, entry], active: entry.id }) }
      catch (e) { await ctx.credentials.deleteRecord(credential(entry.id)); throw e }
      live = result
      lastAttempt = now()
      lastError = ''
      announce()
    } else if (action === 'origin' || action === 'switch' || action === 'remove') {
      const next = structuredClone(config)
      if (action === 'origin') {
        if (!origins.includes(input.origin)) throw new Error('无效的接入地址。')
        next.origin = input.origin
      } else {
        if (!next.accounts.some(a => a.id === id)) throw new Error('密钥已不存在，请刷新。')
        if (action === 'switch') next.active = id
        else {
          next.accounts = next.accounts.filter(a => a.id !== id)
          if (next.active === id) next.active = '' // Never spend a different key without selection.
        }
      }
      const changed = config.origin !== next.origin || config.active !== next.active
      const previous = config
      await save(next)
      if (action === 'remove') {
        try { await ctx.credentials.deleteRecord(credential(id)) }
        catch (e) { await save(previous); throw e }
      }
      if (changed) { live = null; await refresh() }
    } else if (action === 'models-enabled') {
      const next = structuredClone(config)
      const a = account(next)
      if (!a || (input.active !== undefined && input.active !== a.id)) throw new Error('当前密钥已变更，请刷新。')
      if (typeof input.enabled !== 'boolean' || !Array.isArray(input.ids) || input.ids.length > 1000 || input.ids.some(id => typeof id !== 'string')) throw new Error('无效的模型选择。')
      const seen = new Set()
      for (const id of input.ids) {
        if (seen.has(id)) continue
        seen.add(id)
        const row = live?.rows.find(m => m.id === id)
        if (!row) throw new Error('请先刷新模型。')
        const old = Object.hasOwn(a.preferences, id) ? a.preferences[id] : {}
        a.preferences = { ...a.preferences, [id]: configure(row, old, { enabled: input.enabled }, formats) }
        if (!input.enabled && a[`${row.kind}Model`] === id) a[`${row.kind}Model`] = ''
      }
      await save(next)
      announce()
    } else if (action === 'model' || action === 'media') {
      const next = structuredClone(config)
      const a = account(next)
      if (!a || (input.active !== undefined && input.active !== a.id)) throw new Error('当前密钥已变更，请刷新。')
      if (action === 'model') {
        const row = live?.rows.find(m => m.id === id)
        if (!row || !input.patch || typeof input.patch !== 'object') throw new Error('请先刷新模型。')
        const old = Object.hasOwn(a.preferences, id) ? a.preferences[id] : {}
        const pref = configure(row, old, input.patch, formats)
        a.preferences = { ...a.preferences, [id]: pref }
        if (pref.enabled === false && a[`${row.kind}Model`] === id) a[`${row.kind}Model`] = ''
      } else {
        if (!['image', 'video'].includes(input.kind) || (id !== '' && !models().some(x => x.id === id && x.kind === input.kind && x.enabled))) throw new Error('请选择已启用的生成模型。')
        a[`${input.kind}Model`] = id
      }
      await save(next)
      announce()
    } else throw new Error('未知操作。')
    return view()
  }
  // Serialize mutations and snapshots. No late response can populate another key's catalog.
  function run(fn) {
    const result = queue.then(() => { abort.signal.throwIfAborted(); return fn() })
    queue = result.then(() => {}, () => {})
    return result
  }
  async function ensure() {
    if (account() && now() - lastAttempt >= (live && !lastError ? 300000 : 30000)) await refresh()
  }
  function snapshots() {
    // A warm catalog makes conversation start immediate; a stale catalog is
    // refreshed in the background instead of delaying the next request.
    if (live && now() - lastAttempt >= (live && !lastError ? 300000 : 30000)) refreshInBackground()
  }
  return {
    action: input => run(() => update(input)),
    list: () => run(async () => {
      if (live) { snapshots(); return models() }
      await ensure()
      return models()
    }),
    connection: () => run(async () => {
      if (live) snapshots()
      else await ensure()
      if (!account() || !live) throw new Error(lastError || '请在 MOSSBRIDGE 设置中添加或选择密钥。')
      return { ...view(), key: await readKey(config.active), signal: abort.signal }
    }),
  }
}
