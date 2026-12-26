export const origins = ['https://mossbridge.top', 'https://z1rry.cyou', 'https://api.z1rry.cyou']
export const protocols = ['auto', 'chat', 'responses', 'anthropic', 'gemini']
const strings = value => Array.isArray(value) ? value.filter(x => typeof x === 'string') : []
const positive = n => Number.isSafeInteger(n) && n > 0 && n <= 100000000 ? n : null
// User-defined defaults: mainstream models get 1M, OpenAI models get 300K.
// Prefer official per-model directory values whenever the gateway provides them.
const DEFAULT_CONTEXT_WINDOW = 1_000_000
const OPENAI_DEFAULT_CONTEXT_WINDOW = 300_000
const DEFAULT_MAX_OUTPUT_TOKENS = 128_000

// Group only by the company that provides the model. Product names such as
// Claude or Gemini belong inside Anthropic or Google, not in place of them.
function vendorOf(id, vendor) {
  const known = [
    [/^(gpt-|chatgpt-|codex|o[134](?:-|$)|dall-e|whisper|tts-|text-embedding|sora)/, 'OpenAI'],
    [/^claude/, 'Anthropic'], [/^(gemini|gemma|imagen|veo|nano-banana)/, 'Google'],
    [/^deepseek/, 'DeepSeek'], [/^(glm|chatglm)/, '智谱'], [/^(kimi|moonshot)/, 'Moonshot'],
    [/^qwen/, '阿里巴巴'], [/^minimax/, 'MiniMax'], [/^(doubao|seed)/, '字节跳动'],
    [/^mimo/, '小米'], [/^ernie/, '百度'], [/^step-/, '阶跃星辰'], [/^midjourney/, 'Midjourney'],
  ]
  const mapped = known.find(([pattern]) => pattern.test(id))?.[1]
  if (mapped) return mapped
  const raw = typeof vendor === 'string' ? vendor.trim() : ''
  const aliases = { openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google', deepseek: 'DeepSeek',
    zhipu: '智谱', qwen: '阿里巴巴', alibaba: '阿里巴巴', moonshot: 'Moonshot', minimax: 'MiniMax' }
  return aliases[raw.toLowerCase()] ?? (raw || 'Other')
}

function kindOf(id, endpoints) {
  if (endpoints.some(x => /video[-_]?generation|^video$/.test(x)) || /^(sora|veo|kling|seedance|minimax-hailuo|wan\d.*(?:t2v|i2v)|minimax-h\d)/.test(id)) return 'video'
  if (endpoints.some(x => /image[-_]?(?:generation|edit)/.test(x)) ||
      /^(gpt-image|dall-e|midjourney|seedream|flux[-.]|imagen-|nano-banana)/.test(id) || /^gemini-.*-image/.test(id)) return 'image'
  if (/embedding|rerank|^whisper|^tts-|^text-moderation/.test(id)) return 'other'
  return 'chat'
}

function automatic(id, endpoints) {
  if (endpoints.some(x => /responses?$/i.test(x))) return 'responses'
  if (endpoints.includes('anthropic') || /^claude/.test(id)) return 'anthropic'
  if (endpoints.includes('gemini')) return 'gemini'
  return /^(gpt-|codex|o[134](?:-|$))/.test(id) ? 'responses' : 'chat'
}

// Every chat model exposed by MOSSBRIDGE accepts image input. Audio and video
// stay opt-in and require an explicit declaration from the gateway.
function defaultInputs(info) {
  const declared = info.input_modalities ?? info.architecture?.input_modalities ?? info.modalities?.input
  return ['image', ...(Array.isArray(declared) ? ['audio', 'video'].filter(x => declared.includes(x)) : [])]
}

export function discover(listing, pricing = {}) {
  if (!Array.isArray(listing?.data) || listing.success === false) throw new Error('模型目录响应格式不正确。')
  const vendors = new Map((pricing?.vendors ?? []).map(v => [String(v.id), v.name]))
  const prices = new Map((pricing?.data ?? []).map(x => [x.model_name, x]))
  const rows = new Map()
  for (const raw of listing.data) {
    const id = raw?.id ?? raw?.model_name
    if (typeof id !== 'string' || !id.trim() || id.length > 256 || rows.has(id) || /[\x00-\x1f]/.test(id)) continue
    const clean = id.replace(/\s*\([\d.]+x\)$/i, '').trim()
    const short = clean.split('/').at(-1).toLowerCase()
    const price = prices.get(id) ?? prices.get(clean) ?? {}
    const endpoints = strings(raw.supported_endpoint_types).length ? strings(raw.supported_endpoint_types) : strings(price.supported_endpoint_types)
    // vendor_id comes from the gateway's own vendor list and is authoritative.
    // Fall back to known model prefixes only when that metadata is absent.
    const listedVendor = vendors.get(String(price.vendor_id))
    const vendor = listedVendor ?? raw.owned_by
    const family = listedVendor || (typeof vendor === 'string' ? vendorOf(short, vendor) : vendorOf(short))
    const kind = kindOf(short, endpoints)
    const efforts = strings(raw.reasoning_efforts).filter(x => /^(off|none|minimal|low|medium|high|xhigh|max)$/.test(x))
    rows.set(id, {
      id, kind, family,
      automatic: automatic(short, endpoints), endpoints,
      suggested: kind === 'chat' ? defaultInputs(raw) : [],
      context: positive(raw.context_window ?? raw.context_length ?? raw.max_context_tokens ?? raw.input_token_limit)
        ?? (family === 'OpenAI' ? OPENAI_DEFAULT_CONTEXT_WINDOW : DEFAULT_CONTEXT_WINDOW),
      maxTokens: positive(raw.max_output_tokens ?? raw.maxTokens ?? raw.output_token_limit) ?? DEFAULT_MAX_OUTPUT_TOKENS,
      efforts: efforts.length ? [...new Set(efforts)] : kind === 'chat' ? ['none', 'low', 'medium', 'high', 'xhigh', 'max'] : [],
    })
  }
  return [...rows.values()]
}

export function describe(row, preferences, formats) {
  const pref = Object.hasOwn(preferences, row.id) ? preferences[row.id] : {}
  const protocol = protocols.includes(pref.protocol) ? pref.protocol : 'auto'
  const resolved = protocol === 'auto' ? row.automatic : protocol
  const allowed = Object.keys(formats[resolved])
  const override = pref.inputs?.[resolved]
  const selected = (override ?? row.suggested).filter(x => allowed.includes(x))
  const inputs = row.kind === 'chat' ? ['image', ...selected.filter(x => x !== 'image')] : selected
  // contextWindow/maxOutputTokens are explicit per-model overrides. The older
  // read-only era ignored a legacy `context` preference; keep ignoring it so
  // stale values do not silently reappear when editing becomes available.
  const contextWindow = positive(pref.contextWindow)
  const maxOutputTokens = positive(pref.maxOutputTokens)
  return { ...row, enabled: pref.enabled !== false, protocol, resolved, allowed, inputs,
    custom: !!override,
    context: contextWindow ?? row.context, maxTokens: maxOutputTokens ?? row.maxTokens,
    defaultContext: row.context, defaultMaxTokens: row.maxTokens,
    contextCustom: contextWindow !== null, maxTokensCustom: maxOutputTokens !== null,
    effort: row.efforts.includes(pref.effort) ? pref.effort : '' }
}

export function configure(row, current, patch, formats) {
  const next = { ...current }
  if ('enabled' in patch) {
    if (typeof patch.enabled !== 'boolean') throw new Error('无效的启用状态。')
    next.enabled = patch.enabled
  }
  if ('protocol' in patch) {
    if (!protocols.includes(patch.protocol)) throw new Error('协议无效。')
    next.protocol = patch.protocol
  }
  if ('contextWindow' in patch) {
    if (patch.contextWindow === null) delete next.contextWindow
    else {
      if (!positive(patch.contextWindow) || patch.contextWindow < 1024) throw new Error('上下文窗口需为 1024 至 100000000 的整数。')
      next.contextWindow = patch.contextWindow
    }
  }
  if ('maxOutputTokens' in patch) {
    if (patch.maxOutputTokens === null) delete next.maxOutputTokens
    else {
      if (!positive(patch.maxOutputTokens)) throw new Error('最大输出需为 1 至 100000000 的整数。')
      next.maxOutputTokens = patch.maxOutputTokens
    }
  }
  if ('effort' in patch) {
    if (patch.effort !== '' && !row.efforts.includes(patch.effort)) throw new Error('此模型不支持该推理设置。')
    next.effort = patch.effort
  }
  if ('inputs' in patch) {
    const { resolved, allowed } = describe(row, { [row.id]: next }, formats)
    if (patch.forProtocol !== resolved) throw new Error('协议已变更，请刷新后重试。')
    next.inputs = { ...next.inputs }
    if (patch.inputs === null) delete next.inputs[resolved]
    else {
      if (!Array.isArray(patch.inputs) || patch.inputs.some(x => !allowed.includes(x))) throw new Error('当前协议不支持所选输入类型。')
      const selected = [...new Set(patch.inputs)]
      next.inputs[resolved] = row.kind === 'chat' ? ['image', ...selected.filter(x => x !== 'image')] : selected
    }
  }
  return next
}
