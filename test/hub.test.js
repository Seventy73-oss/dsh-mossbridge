import test from 'node:test'
import assert from 'node:assert/strict'
import { createHub } from '../src/hub.js'
import { origins } from '../src/catalog.js'

const formats = { chat: { image: [], audio: [], video: [] }, responses: { image: [] }, gemini: { image: [], audio: [], video: [] }, anthropic: { image: [] } }
function fixture(usage = { data: { total_available: 500, user_quota: { total_available: 100 }, total_used: 25 } }, perUnit = 100, onRequest, clock = () => Date.now()) {
  let state
  const keys = new Map(), calls = []
  let release
  const store = { loadAll: async () => ({ global: state }), setGlobal: async v => { state = structuredClone(v) }, close: async () => {} }
  const ctx = { credentials: {
    readRecord: async id => keys.get(id), modifyRecord: async (id, fn) => { keys.set(id, await fn(keys.get(id))) }, deleteRecord: async id => keys.delete(id),
  }, storage: { backend: { get: () => ({ kv: { open: async () => store } }) } }, emit() {}, effect(fn) { release = fn() } }
  const request = async (url, opts) => {
    const path = new URL(url).pathname
    calls.push([url, opts.headers.authorization])
    if (onRequest) {
      const custom = await onRequest(path, url, opts)
      if (custom !== undefined) return custom
    }
    if (path === '/v1/models') return Response.json({ data: [{ id: 'plain' }, { id: 'claude-sonnet-5' }] })
    if (path === '/api/usage/token/') return Response.json(usage)
    if (path === '/api/status') return Response.json({ success: true, data: { quota_per_unit: perUnit } })
    return Response.json({ data: [{ model_name: 'not-authorized' }] })
  }
  return { open: () => createHub(ctx, formats, request, clock), close: () => release(), calls, keys, settings: () => state }
}
async function waitFor(check, timeout = 1000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    try { if (await check()) return } catch {}
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.fail('timed out waiting for condition')
}
test('key stays in credential service, per-model choices persist and switching origin refreshes all services', async () => {
  const f = fixture()
  const hub = await f.open()
  const key = 'sk-test-secret-001'
  const added = await hub.action({ action: 'add', key, label: 'work' })
  assert.equal(added.models.length, 2)
  assert.equal(added.quota.available, 100)
  assert.ok(f.calls.some(([url, authorization]) => url === origins[0] + '/api/usage/token/' && authorization === `Bearer ${key}`))
  assert.ok(!JSON.stringify([added, f.settings()]).includes(key))
  await hub.action({ action: 'model', id: 'plain', patch: { protocol: 'chat', inputs: ['audio'], forProtocol: 'chat' } })
  await hub.action({ action: 'model', id: 'plain', patch: { contextWindow: 131072, maxOutputTokens: 64000 } })
  await assert.rejects(hub.action({ action: 'model', id: 'plain', patch: { protocol: 'anthropic', inputs: ['audio'], forProtocol: 'anthropic' } }))
  await f.close()
  await assert.rejects(hub.action({ action: 'status' }), { name: 'AbortError' })
  const again = await f.open()
  const state = await again.action({ action: 'refresh' })
  assert.equal(state.models[0].protocol, 'chat')
  assert.deepEqual(state.models[0].inputs, ['image', 'audio'])
  assert.equal(state.models[0].context, 131072)
  assert.equal(state.models[0].maxTokens, 64000)
  assert.equal(state.models[0].defaultContext, 1_000_000)
  assert.equal(state.models[0].defaultMaxTokens, 128_000)
  assert.equal(state.models[0].contextCustom, true)
  assert.equal(state.models[0].maxTokensCustom, true)
  assert.equal(state.models[1].protocol, 'auto')
  f.calls.length = 0
  await again.action({ action: 'origin', origin: origins[2] })
  assert.equal(f.calls.length, 4)
  assert.ok(f.calls.every(([url]) => url.startsWith(origins[2] + '/')))
  await assert.rejects(again.action({ action: 'origin', origin: 'https://other.invalid' }))
  assert.equal(f.calls.length, 4)
  await again.action({ action: 'remove', id: added.active })
  assert.equal(f.keys.size, 0)
  await f.close()
})

test('quota maps token balance, optional account balance, unlimited tokens and expiry from the canonical usage route', async () => {
  const cases = [
    [{ code: true, message: 'ok', data: { total_granted: 5000, total_available: 4321, total_used: 679, unlimited_quota: false, expires_at: 1800000000 } }, 500000,
      { available: 4321, used: 679, unlimited: false, unit: 500000, expires: 1800000000000 }],
    [{ success: true, data: { total_available: 500, total_used: 25, unlimited_quota: true, user_quota: { total_available: 100 }, expires_at: 0 } }, 500000,
      { available: 100, used: 25, unlimited: false, unit: 500000, expires: null }],
    [{ success: true, data: { total_available: 0, total_used: 12, unlimited_quota: true, expires_at: -1 } }, 500000,
      { available: null, used: 12, unlimited: true, unit: 500000, expires: null }],
    [{ success: true, data: { total_available: 0, total_used: 500, unlimited_quota: false, expires_at: 0 } }, 500000,
      { available: 0, used: 500, unlimited: false, unit: 500000, expires: null }],
  ]
  for (const [usage, perUnit, expected] of cases) {
    const f = fixture(usage, perUnit)
    const hub = await f.open()
    const added = await hub.action({ action: 'add', key: 'sk-test-secret-001', label: 'balance' })
    assert.deepEqual(added.quota, expected)
    await f.close()
  }
})

test('an unavailable or rejected balance does not discard the authorized model catalog', async () => {
  const f = fixture({ success: false, message: 'Invalid token' })
  const hub = await f.open()
  const added = await hub.action({ action: 'add', key: 'sk-test-secret-001', label: 'balance' })
  assert.equal(added.quota, null)
  assert.equal(added.models.length, 2)
  assert.equal(added.error, '')
  await f.close()
})

test('model refresh starts pricing, balance and status requests before the directory response completes', async () => {
  const started = []
  let resolveDirectory
  const f = fixture(undefined, 100, async path => {
    started.push(path)
    if (path === '/v1/models') return new Promise(resolve => { resolveDirectory = () => resolve(Response.json({ data: [{ id: 'plain' }] })) })
    return undefined
  })
  const hub = await f.open()
  const adding = hub.action({ action: 'add', key: 'sk-test-secret-001', label: 'parallel' })
  for (let attempt = 0; attempt < 10 && !resolveDirectory; attempt += 1) await new Promise(resolve => setTimeout(resolve, 0))
  assert.ok(resolveDirectory, 'directory request should start')
  assert.deepEqual(new Set(started), new Set(['/v1/models', '/api/pricing', '/api/usage/token/', '/api/status']))
  resolveDirectory()
  const added = await adding
  assert.deepEqual(added.models.map(m => m.id), ['plain'])
  assert.ok(added.quota)
  await f.close()
})

test('model group selection validates all ids, updates atomically, and preserves other preferences', async () => {
  const f = fixture()
  const hub = await f.open()
  await hub.action({ action: 'add', key: 'sk-test-secret-001', label: 'groups' })
  await hub.action({ action: 'model', id: 'plain', patch: { protocol: 'chat' } })
  const disabled = await hub.action({ action: 'models-enabled', enabled: false, ids: ['plain', 'claude-sonnet-5'] })
  assert.ok(disabled.models.every(m => !m.enabled))
  assert.equal(disabled.models[0].protocol, 'chat')
  assert.deepEqual(disabled.models[0].inputs, ['image'])
  await assert.rejects(hub.action({ action: 'models-enabled', enabled: true, ids: ['plain', 'missing-model'] }))
  assert.ok(hub.list && (await hub.list()).every(m => !m.enabled))
  const enabled = await hub.action({ action: 'models-enabled', enabled: true, ids: ['plain', 'plain'] })
  assert.equal(enabled.models.find(m => m.id === 'plain').enabled, true)
  assert.equal(enabled.models.find(m => m.id === 'claude-sonnet-5').enabled, false)
  assert.equal(enabled.models.find(m => m.id === 'plain').protocol, 'chat')
  await assert.rejects(hub.action({ action: 'models-enabled', enabled: 'yes', ids: ['plain'] }))
  await assert.rejects(hub.action({ action: 'models-enabled', enabled: true, ids: 'plain' }))
  await f.close()
})

test('latency probes all three public status endpoints without a key or changing the selected route', async () => {
  const f = fixture()
  const hub = await f.open()
  const result = await hub.action({ action: 'latency' })
  assert.deepEqual(f.calls.map(([url]) => url), origins.map(origin => origin + '/api/status'))
  assert.ok(f.calls.every(([, authorization]) => authorization === undefined))
  assert.equal(f.settings(), undefined)
  assert.equal(result.origin, origins[0])
  for (const origin of origins) {
    assert.equal(result.probes[origin].origin, origin)
    assert.equal(result.probes[origin].ok, true)
    assert.ok(Number.isFinite(result.probes[origin].ms) && result.probes[origin].ms >= 1)
    assert.ok(Number.isFinite(result.probes[origin].at))
  }
  f.calls.length = 0
  const one = await hub.action({ action: 'latency', origin: origins[1] })
  assert.deepEqual(f.calls.map(([url]) => url), [origins[1] + '/api/status'])
  assert.equal(one.probes[origins[0]].at, result.probes[origins[0]].at)
  await assert.rejects(hub.action({ action: 'latency', origin: 'https://unexpected.invalid' }))
  assert.equal(f.calls.length, 1)
  await f.close()
})

test('latency starts all three probes concurrently', { timeout: 2000 }, async () => {
  const store = { loadAll: async () => ({ global: {} }), setGlobal: async () => {}, close: async () => {} }
  let release, markStarted
  const allStarted = new Promise(resolve => { markStarted = resolve })
  const ctx = { credentials: {}, storage: { backend: { get: () => ({ kv: { open: async () => store } }) } }, emit() {},
    effect(fn) { release = fn() } }
  const calls = [], responders = []
  const request = url => new Promise(resolve => {
    calls.push(url)
    responders.push(() => resolve(Response.json({ success: true, data: {} })))
    if (calls.length === origins.length) markStarted()
  })
  const hub = await createHub(ctx, formats, request)
  const pending = hub.action({ action: 'latency' })
  await allStarted
  assert.deepEqual(calls, origins.map(origin => origin + '/api/status'))
  for (const respond of responders) respond()
  const result = await pending
  assert.ok(origins.every(origin => result.probes[origin].ok))
  await release()
})

test('latency reports HTTP, timeout, network and invalid status responses independently', async () => {
  const failed = [
    () => Promise.resolve(new Response('offline', { status: 503 })),
    () => Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' })),
    () => Promise.reject(new TypeError('fetch failed')),
    () => Response.json({ success: false, data: {} }),
    () => Promise.resolve(new Response('not JSON', { status: 200 })),
  ]
  for (const [index, fail] of failed.entries()) {
    const store = { loadAll: async () => ({ global: {} }), setGlobal: async () => {}, close: async () => {} }
    let release, calls = 0
    const ctx = { credentials: {}, storage: { backend: { get: () => ({ kv: { open: async () => store } }) } }, emit() {},
      effect(fn) { release = fn() } }
    const request = async () => ++calls === 1 ? fail() : Response.json({ success: true, data: {} })
    const hub = await createHub(ctx, formats, request)
    let result
    try { result = await hub.action({ action: 'latency', origin: origins[0] }) } finally { await release() }
    const bad = result.probes[origins[0]]
    assert.equal(bad.ok, false)
    assert.equal(calls, 1)
    assert.equal(bad.reason, index === 0 ? 'http' : index === 1 ? 'timeout' : index === 2 ? 'network' : 'response')
    if (index === 0) assert.equal(bad.status, 503)
  }
})

test('401, 403, 429 and other refresh failures keep the selected key, stored preferences and last good catalog', async () => {
  let state, release, failure = ''
  let deleteCount = 0
  const key = 'sk-test-secret-001'
  const keys = new Map()
  const directory = [{ id: 'plain' }, { id: 'claude-sonnet-5' }]
  const store = { loadAll: async () => ({ global: state }), setGlobal: async v => { state = structuredClone(v) }, close: async () => {} }
  const ctx = { credentials: {
    readRecord: async id => keys.get(id),
    modifyRecord: async (id, fn) => { keys.set(id, await fn(keys.get(id))) },
    deleteRecord: async id => { deleteCount++; keys.delete(id) },
  }, storage: { backend: { get: () => ({ kv: { open: async () => store } }) } }, emit() {}, effect(fn) { release = fn() } }
  const request = async url => {
    const path = new URL(url).pathname
    if (path === '/v1/models') {
      if (failure === 'network') throw new TypeError('fetch failed')
      if (failure) return new Response('temporary failure', { status: Number(failure) })
      return Response.json({ data: directory })
    }
    if (path === '/api/usage/token/') return Response.json({ data: { total_available: 500, total_used: 25 } })
    if (path === '/api/status') return Response.json({ success: true, data: { quota_per_unit: 100 } })
    return Response.json({ data: [] })
  }
  const hub = await createHub(ctx, formats, request)
  try {
    const added = await hub.action({ action: 'add', key, label: 'keep' })
    const activeId = added.active
    await hub.action({ action: 'model', id: 'plain', patch: { protocol: 'chat' } })
    const before = await hub.action({ action: 'status' })
    for (const problem of ['401', '403', '429', '500', 'network']) {
      failure = problem
      const result = await hub.action({ action: 'refresh' })
      assert.equal(result.active, activeId)
      assert.deepEqual(result.accounts.map(x => x.id), [activeId])
      assert.deepEqual(result.models.map(m => m.id), ['plain', 'claude-sonnet-5'])
      assert.equal(result.models[0].protocol, 'chat')
      assert.deepEqual(result.quota, before.quota)
      assert.match(result.error, /已保留上次成功的目录和当前 Key，可稍后重试/)
      if (problem !== 'network') assert.match(result.error, new RegExp(`HTTP ${problem}`))
      assert.equal(state.active, activeId)
      assert.equal(state.accounts.length, 1)
      assert.equal(state.accounts[0].preferences.plain.protocol, 'chat')
      assert.equal(deleteCount, 0)
      assert.equal(keys.get(`dsh-mossbridge/key-${activeId}`)?.key, key)
      const connection = await hub.connection()
      assert.equal(connection.active, activeId)
      assert.equal(connection.key, key)
      assert.equal(connection.models.length, 2)
    }
    failure = ''
    directory.push({ id: 'refreshed-model' })
    const recovered = await hub.action({ action: 'refresh' })
    assert.equal(recovered.active, activeId)
    assert.equal(recovered.error, '')
    assert.deepEqual(recovered.models.map(m => m.id), ['plain', 'claude-sonnet-5', 'refreshed-model'])
    assert.equal(deleteCount, 0)
  } finally { await release() }
})

test('a stale catalog is refreshed in the background; connection and list return immediately without duplicate refreshes', async () => {
  let holdDirectory = false
  let directoryStarted
  let heldDirectoryCalls = 0
  const clock = { now: Date.now() }
  const f = fixture(undefined, 100, async path => {
    if (holdDirectory && path === '/v1/models') {
      heldDirectoryCalls += 1
      return new Promise(resolve => { directoryStarted = () => resolve(Response.json({ data: [{ id: 'fresh-model' }] })) })
    }
    return undefined
  }, () => clock.now)
  const hub = await f.open()
  await hub.action({ action: 'add', key: 'sk-test-secret-001' })
  const initial = (await hub.connection()).models.map(model => model.id)
  assert.deepEqual(initial, ['plain', 'claude-sonnet-5'])

  holdDirectory = true
  const beforeRefresh = f.calls.length
  clock.now += 300001
  const started = Date.now()
  const connection = await hub.connection()
  await waitFor(() => directoryStarted)
  assert.ok(Date.now() - started < 100, 'stale connection must not wait for the directory refresh')
  assert.deepEqual(connection.models.map(model => model.id), initial)
  assert.deepEqual((await hub.list()).map(model => model.id), initial)
  assert.ok(Date.now() - started < 100, 'stale list must not wait for the directory refresh')
  assert.equal(heldDirectoryCalls, 1)
  const backgroundPaths = f.calls.slice(beforeRefresh).map(([url]) => new URL(url).pathname)
  assert.ok(backgroundPaths.includes('/v1/models'))
  assert.ok(backgroundPaths.includes('/api/pricing'))
  assert.equal(backgroundPaths.includes('/api/usage/token/'), false)
  assert.equal(backgroundPaths.includes('/api/status'), false)

  directoryStarted()
  await waitFor(async () => (await hub.list()).some(model => model.id === 'fresh-model'))
  const afterBackground = await hub.action({ action: 'status' })
  assert.equal(afterBackground.quota.available, 100)
  holdDirectory = false
  const refreshed = await hub.action({ action: 'refresh' })
  assert.deepEqual(refreshed.models.map(model => model.id), ['plain', 'claude-sonnet-5'])
  assert.equal(refreshed.quota.available, 100)
  assert.ok(f.calls.slice(beforeRefresh).some(([url]) => new URL(url).pathname === '/api/usage/token/'))
  assert.ok(f.calls.slice(beforeRefresh).some(([url]) => new URL(url).pathname === '/api/status'))
  await f.close()
})
