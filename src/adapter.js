import { createHash } from 'node:crypto'
import { createMediaBridge, imageTarget } from './attachments.js'
import { encodeRequest, mediaFormats } from './encode.js'
import { parseStream } from './streams.js'

const provider = 'mossbridge'
const names = { chat: 'Chat', responses: 'Responses', anthropic: 'Messages', gemini: 'Gemini' }
const effortName = id => id === 'none' || id === 'off' ? '关闭' : id
function metadata(m) {
  const badges = m.inputs.map(x => ({ image: '图', video: '视频', audio: '音频' })[x]).filter(Boolean).join(' · ')
  return {
    provider, id: m.id, name: m.id, description: m.family,
    inputModalities: m.inputs.includes('image') ? ['text', 'image'] : ['text'],
    ...(badges ? { badge: { text: badges, tone: 'neutral' } } : {}),
    context: { contextWindow: m.context }, defaultMaxTokens: m.maxTokens,
    ...(m.efforts.length ? { reasoning: { efforts: m.efforts.map(id => ({ id, name: effortName(id) })), ...(m.effort && { defaultEffort: m.effort }) } } : {}),
  }
}
function select(models, id) {
  const m = models.find(row => row.id === id && row.enabled && row.kind === 'chat')
  if (!m) throw new Error('此模型未启用或不在当前密钥目录中，请刷新 MOSSBRIDGE 模型。')
  return m
}

function sessionFingerprint(sessionId) {
  if (typeof sessionId !== 'string' || sessionId.trim() === '') return ''
  return createHash('sha256').update(`dsh-mossbridge:session:v1:${sessionId.trim()}`).digest('hex').slice(0, 32)
}
function requestHeaders(protocol, key, session) {
  // LLM responses are incremental SSE; do not let a compression layer hold
  // early token frames until its buffer fills.
  const headers = { 'content-type': 'application/json', accept: 'text/event-stream, application/json', 'accept-encoding': 'identity', authorization: `Bearer ${key}` }
  if (protocol === 'anthropic') Object.assign(headers, { 'x-api-key': key, 'anthropic-version': '2023-06-01' })
  if (protocol === 'gemini') headers['x-goog-api-key'] = key
  if (session) headers['x-session-id'] = session
  return headers
}
function httpFailure(status, protocol) {
  // 5xx is a transient upstream/gateway failure. Use DSH's retryable SERVER
  // code instead of the generic HTTP_<status> code so the host retry executor
  // can apply its bounded backoff policy.
  const code = status === 401 || status === 403 ? 'AUTH'
    : status === 429 ? 'RATE_LIMIT'
      : status >= 500 ? 'SERVER'
        : `HTTP_${status}`
  const hint = code === 'AUTH' ? '请核对密钥及模型权限。'
    : status === 429 ? '已限流，请稍后重试。'
      : status >= 500 ? 'MOSSBRIDGE 网关或上游服务暂时异常，请稍后重试；当前 Key 与线路不会被自动停用。'
        : '请检查此模型的协议、输入格式及线路。'
  return { type: 'finish', reason: { kind: 'error', failure: { status, code, message: `MOSSBRIDGE ${names[protocol]} · HTTP ${status}。${hint}` } } }
}

export function createAdapter(ctx, hub, fetchFn = fetch) {
  const bridge = createMediaBridge(ctx.attachments)
  ctx.on('llm/stream', bridge.capture)
  async function* send(options, conn, model) {
    const signal = AbortSignal.any([conn.signal, AbortSignal.timeout(600000), ...(options.signal ? [options.signal] : [])])
    const protocol = model.resolved
    const session = sessionFingerprint(options.sessionId)
    const generation = { ...options, maxTokens: options.maxTokens ?? model.maxTokens,
      ...(session && model.family === 'OpenAI' && (protocol === 'chat' || protocol === 'responses') ? { promptCacheKey: session } : {}),
      ...(session && model.family === 'Anthropic' && protocol === 'anthropic' ? { anthropicCacheKey: session } : {}) }
    const messages = await bridge.prepare({ ...generation, signal }, model.inputs, mediaFormats[protocol])
    const post = async wire => {
      signal.throwIfAborted()
      const { path, body } = encodeRequest(wire, { ...generation, messages })
      const url = new URL(path, conn.origin)
      if (url.origin !== conn.origin || !/^\/v1(?:beta)?\//.test(url.pathname)) throw new Error('无效的模型接口。')
      return fetchFn(url.href, { method: 'POST', headers: requestHeaders(wire, conn.key, session),
        body: JSON.stringify(body), signal, redirect: 'error' })
    }
    let response = await post(protocol)
    let chosen = protocol
    // A user-selected wire is a hard constraint. Never retry ambiguous failures or a partially read stream.
    if (model.protocol === 'auto' && protocol !== 'chat' && [404, 405, 501].includes(response.status) &&
        !messages.some(m => m.content.some(b => ['audio', 'video'].includes(b.type) || b.type === 'image' && !mediaFormats.chat.image.includes(b.mediaType)))) {
      await response.body?.cancel()
      response = await post('chat')
      chosen = 'chat'
    }
    if (!response.ok) {
      await response.body?.cancel()
      yield httpFailure(response.status, chosen)
      return
    }
    yield* parseStream(chosen, response, signal)
  }
  const prepareCall = async (_, id, signal) => {
    signal?.throwIfAborted()
    const conn = await hub.connection()
    signal?.throwIfAborted()
    const model = select(conn.models, id)
    return { model: metadata(model), stream: options => send(options, conn, model) }
  }
  return {
    providerInfo: () => ({ id: provider, name: 'MOSSBRIDGE' }),
    // Retry only transient gateway failures (HTTP 5xx -> SERVER). Authentication,
    // rate-limit and request-shape errors stay non-retried.
    providerRetryPolicy: () => ({ mode: 'normal', maxRetries: 2, retryableCodes: ['SERVER'], initialDelayMs: 1000, maxDelayMs: 5000, jitterRatio: 0.1 }),
    imageRequestPricing: () => undefined,
    imageRequestTarget: (_provider, _id, image) => imageTarget(image),
    listModels: async () => (await hub.list()).filter(m => m.enabled && m.kind === 'chat').map(metadata),
    resolveModel: async (_, id) => metadata(select(await hub.list(), id)),
    prepareCall,
    async *stream(options) {
      const call = await prepareCall(provider, options.model, options.signal)
      yield* call.stream(options)
    },
  }
}
