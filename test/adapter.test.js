import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { createAdapter } from '../src/adapter.js'
import { describe, discover } from '../src/catalog.js'
import { mediaFormats } from '../src/encode.js'
import { settingsRoute } from '../src/settings.js'

const origin = 'https://mossbridge.top'
function fixture(protocol, fetch, media = [], modelId = 'gpt-6-astra') {
  const [row] = discover({ data: [{ id: modelId }] })
  const model = describe(row, { [row.id]: { protocol, inputs: { chat: media } } }, mediaFormats)
  const ctx = { attachments: { async *readFileStream() { yield Buffer.from('RIFF0000WAVE1') } }, on(_, cb) { this.capture = cb } }
  const adapter = createAdapter(ctx, {
    list: async () => [model], connection: async () => ({ origin, key: 'dummy', models: [model], signal: new AbortController().signal }),
  }, fetch)
  const options = { provider: 'mossbridge', model: row.id, messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }] }
  return { ctx, adapter, options }
}
const ok = () => Response.json({ choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }] })
for (const [mode, path] of [['responses', '/v1/responses'], ['chat', '/v1/chat/completions'], ['anthropic', '/v1/messages'], ['gemini', '/v1beta/models/gpt-6-astra:streamGenerateContent?alt=sse']]) {
  test(`manual ${mode} stays pinned even on 404`, async () => {
    const calls = []
    const { adapter, options } = fixture(mode, async url => { calls.push(url); return new Response('', { status: 404 }) })
    const chunks = await Array.fromAsync(adapter.stream(options))
    assert.deepEqual(calls, [origin + path])
    assert.equal(chunks.at(-1).reason.failure.status, 404)
  })
}
test('auto only retries an unsupported endpoint, not auth or rate failures', async () => {
  for (const status of [404, 401, 429, 500]) {
    const calls = []
    const { adapter, options } = fixture('auto', async url => {
      calls.push(url)
      return calls.length === 1 ? new Response('', { status }) : ok()
    })
    const chunks = await Array.fromAsync(adapter.stream(options))
    assert.equal(chunks.at(-1).reason.kind, status === 404 ? 'stop' : 'error')
    assert.equal(calls.length, status === 404 ? 2 : 1)
  }
})
test('gateway 5xx errors are reported as an upstream retryable condition', async () => {
  const { adapter, options } = fixture('responses', async () => new Response('', { status: 502 }))
  const chunks = await Array.fromAsync(adapter.stream(options))
  const failure = chunks.at(-1).reason.failure
  assert.equal(chunks.at(-1).reason.kind, 'error')
  assert.equal(failure.status, 502)
  assert.equal(failure.code, 'SERVER')
  assert.match(failure.message, /网关或上游服务暂时异常/)
  assert.match(failure.message, /请稍后重试/)
  assert.doesNotMatch(failure.message, /请检查此模型的协议、输入格式及线路/)
})
test('provider retry policy retries only transient server failures with bounded backoff', () => {
  const { adapter } = fixture('responses', async () => new Response('', { status: 503 }))
  const policy = adapter.providerRetryPolicy('mossbridge')
  assert.equal(policy.mode, 'normal')
  assert.equal(policy.maxRetries, 3)
  assert.deepEqual(policy.retryableCodes, ['SERVER'])
  assert.equal(policy.initialDelayMs, 1000)
  assert.equal(policy.maxDelayMs, 5000)
  assert.equal(policy.jitterRatio, 0.1)
})
test('session id is sent as a stable opaque header across every protocol and auto fallback, with native keys only on matching routes', async () => {
  const sessionId = 'raw-dsh-session-private-123'
  let fingerprint = ''
  for (const mode of ['chat', 'responses', 'anthropic', 'gemini']) {
    let seen
    const { adapter, options } = fixture(mode, async (_, init) => {
      seen = { headers: new Headers(init.headers), body: init.body }
      return new Response('', { status: 500 })
    })
    options.sessionId = sessionId
    await Array.fromAsync(adapter.stream(options))
    const value = seen.headers.get('x-session-id')
    assert.match(value, /^[0-9a-f]{32}$/)
    assert.notEqual(value, sessionId)
    if (!fingerprint) fingerprint = value
    assert.equal(value, fingerprint)
    assert.equal(seen.headers.get('accept-encoding'), 'identity')
    assert.ok(!seen.body.includes(sessionId))
    const body = JSON.parse(seen.body)
    if (mode === 'chat' || mode === 'responses') assert.equal(body.prompt_cache_key, fingerprint)
    else {
      assert.equal(body.prompt_cache_key, undefined)
      assert.ok(!seen.body.includes(fingerprint))
    }
    assert.equal(options.sessionId, sessionId)
  }
  let other
  let without
  for (const id of ['another-session', undefined]) {
    const { adapter, options } = fixture('chat', async (_, init) => {
      if (id) other = new Headers(init.headers).get('x-session-id')
      else without = new Headers(init.headers).has('x-session-id')
      return new Response('', { status: 500 })
    })
    if (id) options.sessionId = id
    await Array.fromAsync(adapter.stream(options))
  }
  assert.match(other, /^[0-9a-f]{32}$/)
  assert.notEqual(other, fingerprint)
  assert.equal(without, false)
  const headers = []
  const bodies = []
  const { adapter, options } = fixture('auto', async (_, init) => {
    const h = new Headers(init.headers)
    headers.push(h.get('x-session-id'))
    bodies.push(init.body)
    return headers.length === 1 ? new Response('', { status: 404 }) : ok()
  })
  options.sessionId = sessionId
  await Array.fromAsync(adapter.stream(options))
  assert.deepEqual(headers, [fingerprint, fingerprint])
  assert.ok(bodies.every(body => !body.includes(sessionId) && JSON.parse(body).prompt_cache_key === fingerprint))
})
test('native Claude prompt caching is enabled only for the Anthropic family, while Gemini keeps the sticky header without unsupported fields', async () => {
  let seen
  const claude = fixture('anthropic', async (_, init) => {
    seen = { headers: new Headers(init.headers), body: JSON.parse(init.body) }
    return new Response('', { status: 500 })
  }, [], 'claude-opus-5')
  claude.options.sessionId = 'raw-claude-session'
  await Array.fromAsync(claude.adapter.stream(claude.options))
  const cache = seen.headers.get('x-session-id')
  assert.match(cache, /^[0-9a-f]{32}$/)
  assert.equal(seen.body.metadata.user_id, cache)
  assert.deepEqual(seen.body.messages.at(-1).content.at(-1).cache_control, { type: 'ephemeral' })
  assert.ok(!JSON.stringify(seen.body).includes('raw-claude-session'))

  let plain
  const noSession = fixture('anthropic', async (_, init) => {
    plain = JSON.parse(init.body)
    return new Response('', { status: 500 })
  }, [], 'claude-opus-5')
  await Array.fromAsync(noSession.adapter.stream(noSession.options))
  assert.equal(plain.metadata, undefined)
  assert.equal(plain.messages.at(-1).content.at(-1).cache_control, undefined)

  let gemini
  const google = fixture('chat', async (_, init) => {
    gemini = { headers: new Headers(init.headers), body: JSON.parse(init.body) }
    return new Response('', { status: 500 })
  }, [], 'gemini-4-neon')
  google.options.sessionId = 'raw-gemini-session'
  await Array.fromAsync(google.adapter.stream(google.options))
  assert.match(gemini.headers.get('x-session-id'), /^[0-9a-f]{32}$/)
  assert.equal(gemini.body.prompt_cache_key, undefined)
})
test('every chat protocol advertises image input and the exact official context and output values', async () => {
  const [row] = discover({ data: [{ id: 'plain', context_window: 131072, max_output_tokens: 100000 }] })
  for (const protocol of ['auto', 'chat', 'responses', 'anthropic', 'gemini']) {
    const model = describe(row, { [row.id]: { protocol } }, mediaFormats)
    assert.deepEqual(model.inputs, ['image'])
    const adapter = createAdapter({ on() {}, attachments: {} }, { list: async () => [model] }, async () => { throw new Error('unexpected request') })
    const [info] = await adapter.listModels()
    assert.deepEqual(info.inputModalities, ['text', 'image'])
    assert.equal(info.description, model.family)
    assert.deepEqual(info.badge, { text: '图', tone: 'neutral' })
    assert.deepEqual(info.reasoning.efforts.map(x => x.id), ['none', 'low', 'medium', 'high', 'xhigh', 'max'])
    assert.equal(info.reasoning.efforts[0].name, '关闭')
    assert.equal(info.reasoning.defaultEffort, undefined)
    assert.equal(info.context.contextWindow, 131072)
    assert.equal(info.defaultMaxTokens, 100000)
  }
  const [fallback] = discover({ data: [{ id: 'plain' }] })
  const model = describe(fallback, {}, mediaFormats)
  const adapter = createAdapter({ on() {}, attachments: {} }, { list: async () => [model] }, async () => { throw new Error('unexpected request') })
  const [info] = await adapter.listModels()
  assert.equal(info.context.contextWindow, 1_000_000)
  assert.equal(info.defaultMaxTokens, 128_000)
})
test('an omitted output limit uses the official default instead of an invented cap', async () => {
  let sent
  const { adapter, options } = fixture('chat', async (_, init) => { sent = JSON.parse(init.body); return ok() })
  await Array.fromAsync(adapter.stream(options))
  assert.equal(sent.max_tokens, 128_000)
})
test('saved context and max output overrides reach adapter metadata and request payload', async () => {
  let sent
  const [row] = discover({ data: [{ id: 'gpt-6.3-astra', context_window: 262144, max_output_tokens: 200000 }] })
  const model = describe(row, { [row.id]: { protocol: 'chat', contextWindow: 400000, maxOutputTokens: 64000 } }, mediaFormats)
  const ctx = { attachments: { async *readFileStream() { yield Buffer.from('RIFF0000WAVE1') } }, on(_, cb) { this.capture = cb } }
  const adapter = createAdapter(ctx, {
    list: async () => [model],
    connection: async () => ({ origin, key: 'dummy', models: [model], signal: new AbortController().signal }),
  }, async (_, init) => { sent = JSON.parse(init.body); return ok() })
  const [info] = await adapter.listModels()
  assert.equal(info.context.contextWindow, 400000)
  assert.equal(info.defaultMaxTokens, 64000)
  const options = { provider: 'mossbridge', model: row.id, messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }] }
  await Array.fromAsync(adapter.stream(options))
  assert.equal(sent.max_tokens, 64000)
})
test('audio is transmitted as audio data, never a path; cancelled requests do not start', async () => {
  let count = 0
  const { ctx, adapter, options } = fixture('chat', async (_, init) => {
    count++
    const message = JSON.parse(init.body).messages.at(-1)
    assert.deepEqual(message.content.at(-1), { type: 'input_audio', input_audio: { format: 'wav', data: Buffer.from('RIFF0000WAVE1').toString('base64') } })
    return ok()
  }, ['audio'])
  const raw = structuredClone(options)
  raw.messages[0].content.push({ type: 'file', attachment: { name: 'voice.wav', bytes: 13 } })
  options.messages[0].content.push({ type: 'text', text: 'path to voice.wav' })
  const chunks = await Array.fromAsync(ctx.capture(raw, () => adapter.stream(options)))
  assert.equal(chunks.at(-1).reason.kind, 'stop')
  await assert.rejects(Array.fromAsync(adapter.stream({ ...options, signal: AbortSignal.abort() })), { name: 'AbortError' })
  assert.equal(count, 1)
})
test('settings require a same-origin owner; invalid JSON never echoes submitted credentials', async () => {
  const route = settingsRoute({ action: () => ({ ready: true }) })
  async function send(origin, kind, body) {
    const req = Object.assign(Readable.from([body]), { method: 'POST', headers: { origin, host: 'localhost:8080', 'content-type': 'application/json' } })
    const res = { writeHead(n) { this.status = n }, end(text) { this.body = text } }
    await route.handler(req, res, { principal: { kind } })
    return res
  }
  const here = 'http://localhost:8080', json = '{"action":"status"}'
  assert.equal((await send('https://unrelated.invalid', 'owner', json)).status, 403)
  assert.equal((await send(here, 'guest', json)).status, 403)
  assert.equal((await send(here, 'owner', json)).status, 200)
  assert.doesNotMatch((await send(here, 'owner', 'sk-not-json')).body, /sk-not-json/)
})

test('Desktop forwarding omits Origin; only an authenticated local owner on a loopback host is admitted', async () => {
  const actions = []
  const route = settingsRoute({ action: ({ action }) => { actions.push(action); return { ready: true } } })
  assert.equal(route.auth, 'required')
  async function send({ host = '127.0.0.1:19940', remoteAddress = '127.0.0.1', kind = 'owner', extra = {}, action = 'status' } = {}) {
    const req = Object.assign(Readable.from([JSON.stringify({ action })]), {
      method: 'POST', socket: { remoteAddress }, headers: { host, 'content-type': 'application/json', ...extra },
    })
    const res = { writeHead(n) { this.status = n }, end(text) { this.body = text } }
    await route.handler(req, res, kind ? { principal: { kind } } : undefined)
    return res
  }
  const desktop = await send()
  assert.equal(desktop.status, 200, desktop.body)
  assert.equal((await send({ host: 'localhost:19940', remoteAddress: '::ffff:127.0.0.1', action: 'refresh' })).status, 200)
  assert.equal((await send({ host: '[::1]:19940', remoteAddress: '::1', action: 'model' })).status, 200)
  for (const opts of [{ kind: 'guest' }, { kind: null }, { host: 'other.invalid' }, { host: 'localhost@other.invalid' },
    { remoteAddress: '192.0.2.4' }, { extra: { origin: 'null' } }, { extra: { origin: '' } },
    { extra: { origin: 'http://127.0.0.1:19941' } }, { extra: { 'sec-fetch-site': 'cross-site' } }]) {
    const denied = await send(opts)
    assert.equal(denied.status, 403, JSON.stringify(opts))
    assert.match(JSON.parse(denied.body).error, 'kind' in opts ? /所有者/ : /请求来源/)
  }
  assert.deepEqual(actions, ['status', 'refresh', 'model'])
})
