const PROTOCOLS = new Set(['chat', 'responses', 'anthropic', 'gemini'])
const GENERIC_ERROR = 'The model response could not be read.'
const INVALID_JSON = 'The model response contained invalid JSON.'
const INCOMPLETE = 'The model response ended before completion.'

class MossbridgeStreamError extends Error {
  constructor(message) {
    super(message)
    this.name = 'MossbridgeStreamError'
    this.code = 'ERR_MOSSBRIDGE_STREAM'
  }
}

function fail(message = GENERIC_ERROR) {
  throw new MossbridgeStreamError(message)
}

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmptyString(value) {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function firstNonEmptyString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value !== '') return value
  }
  return undefined
}

function safeIndex(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function tokenCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined
}

function jsonClone(value) {
  try {
    const text = JSON.stringify(value)
    if (text === undefined) fail(GENERIC_ERROR)
    return JSON.parse(text)
  } catch (error) {
    if (error instanceof MossbridgeStreamError) throw error
    fail(GENERIC_ERROR)
  }
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    fail(INVALID_JSON)
  }
}

function toolDelta(index, id, name, argumentsDelta) {
  const chunk = { type: 'tool-call-delta', index, id, argumentsDelta }
  if (typeof name === 'string' && name !== '') chunk.name = name
  return chunk
}

function makeUsage({ input, output, cacheRead, cacheWrite, reasoning, total }) {
  const usage = {
    inputTokens: Math.max(0, input ?? 0),
    outputTokens: Math.max(0, output ?? 0),
  }
  if (cacheRead !== undefined) usage.cacheReadTokens = cacheRead
  if (cacheWrite !== undefined) usage.cacheWriteTokens = cacheWrite
  if (reasoning !== undefined) usage.reasoningTokens = Math.min(reasoning, usage.outputTokens)
  if (total !== undefined) usage.totalTokens = total
  return usage
}

/** OpenAI Chat and Responses share the same top-level usage counters. */
function parseOpenAiUsage(raw) {
  if (!isRecord(raw)) return undefined
  const prompt = tokenCount(raw.prompt_tokens) ?? tokenCount(raw.input_tokens)
  const completion = tokenCount(raw.completion_tokens) ?? tokenCount(raw.output_tokens)
  if (prompt === undefined && completion === undefined) return undefined

  const promptDetails = isRecord(raw.prompt_tokens_details)
    ? raw.prompt_tokens_details
    : isRecord(raw.input_tokens_details) ? raw.input_tokens_details : {}
  const completionDetails = isRecord(raw.completion_tokens_details)
    ? raw.completion_tokens_details
    : isRecord(raw.output_tokens_details) ? raw.output_tokens_details : {}
  const cached = tokenCount(promptDetails.cached_tokens)
    ?? tokenCount(raw.cached_tokens)
    ?? tokenCount(raw.prompt_cache_hit_tokens)
  const cacheWrite = tokenCount(promptDetails.cache_write_tokens)
    ?? tokenCount(raw.cache_creation_input_tokens)
    ?? tokenCount(raw.cache_write_tokens)
  const reasoning = tokenCount(completionDetails.reasoning_tokens)
    ?? tokenCount(raw.reasoning_tokens)

  const promptTotal = prompt ?? 0
  const completionTotal = completion ?? 0
  const cacheReadTotal = cached ?? 0
  const cacheWriteTotal = cacheWrite ?? 0
  const usage = makeUsage({
    input: Math.max(0, promptTotal - cacheReadTotal - cacheWriteTotal),
    output: completionTotal,
    cacheRead: cached,
    cacheWrite,
    reasoning,
  })
  const total = tokenCount(raw.total_tokens)
  if (prompt !== undefined && completion !== undefined
    && total !== undefined && total === promptTotal + completionTotal) {
    usage.totalTokens = total
  }
  return usage
}

function parseAnthropicUsage(state) {
  const raw = state.usageRaw
  if (!raw) return undefined
  const input = state.usageInput
  const output = state.usageOutput ?? 0
  const usage = makeUsage({
    input: input ?? 0,
    output,
    cacheRead: state.usageCacheRead,
    cacheWrite: state.usageCacheWrite,
    reasoning: state.usageReasoning,
  })
  if (state.usageTotal !== undefined && input !== undefined && state.usageOutput !== undefined) {
    const total = input + (state.usageCacheRead ?? 0) + (state.usageCacheWrite ?? 0) + state.usageOutput
    if (state.usageTotal === total) usage.totalTokens = state.usageTotal
  }
  return usage
}

function parseGeminiUsage(raw) {
  if (!isRecord(raw)) return undefined
  const prompt = tokenCount(raw.promptTokenCount)
  const candidates = tokenCount(raw.candidatesTokenCount)
  const thoughts = tokenCount(raw.thoughtsTokenCount)
  const cached = tokenCount(raw.cachedContentTokenCount)
  const total = tokenCount(raw.totalTokenCount)
  if (prompt === undefined && candidates === undefined && total === undefined) return undefined
  const promptTotal = prompt ?? 0
  const reasoning = thoughts ?? 0
  const output = (candidates ?? 0) + reasoning
  const usage = makeUsage({
    input: Math.max(0, promptTotal - (cached ?? 0)),
    output,
    cacheRead: cached,
    reasoning: thoughts,
  })
  if (prompt !== undefined && candidates !== undefined
    && total !== undefined && total === promptTotal + output) {
    usage.totalTokens = total
  }
  return usage
}

function buildReplay(protocol, response, blocks, extras = {}, responseExtras = {}) {
  const replay = {
    protocol,
    response: { protocol, ...response, ...responseExtras },
    blocks,
    ...extras,
  }
  return jsonClone(replay)
}

function extractTextParts(parts) {
  if (!Array.isArray(parts)) return ''
  let text = ''
  for (const part of parts) {
    if (isRecord(part) && typeof part.text === 'string') text += part.text
  }
  return text
}

function responsesReasoningText(item) {
  const summary = extractTextParts(item.summary)
  if (summary !== '') return { text: summary, channel: 'summary' }
  const content = extractTextParts(item.content)
  if (content !== '') return { text: content, channel: 'raw' }
  return undefined
}

function responsesMessageText(item) {
  if (typeof item.text === 'string' && item.text !== '') return item.text
  return extractTextParts(item.content)
}

function responseItemKey(item, event, fallback) {
  const id = nonEmptyString(item?.id) ?? nonEmptyString(event?.item_id)
  if (id !== undefined) return `item:${id}`
  const outputIndex = safeIndex(event?.output_index)
  if (outputIndex !== undefined) return `out:${outputIndex}`
  return `default:${fallback}`
}

function toolExtraInfo(raw) {
  const extra = isRecord(raw.extra_content)
    ? raw.extra_content
    : isRecord(raw.extraContent) ? raw.extraContent : undefined
  const google = isRecord(extra?.google) ? extra.google : undefined
  const signature = firstNonEmptyString(
    raw.thoughtSignature,
    raw.thought_signature,
    google?.thoughtSignature,
    google?.thought_signature,
  )
  return { extra, signature }
}

function geminiSignature(part) {
  const fc = isRecord(part.functionCall)
    ? part.functionCall
    : isRecord(part.function_call) ? part.function_call : undefined
  const extra = isRecord(part.extra_content)
    ? part.extra_content
    : isRecord(part.extraContent) ? part.extraContent : undefined
  const google = isRecord(extra?.google) ? extra.google : undefined
  return firstNonEmptyString(
    part.thoughtSignature,
    part.thought_signature,
    fc?.thoughtSignature,
    fc?.thought_signature,
    google?.thoughtSignature,
    google?.thought_signature,
  )
}

/** @returns {Promise<AsyncGenerator<any, void, unknown>>} */
async function* readFrames(response, signal) {
  let reader
  try {
    reader = response.body.getReader()
  } catch {
    fail(GENERIC_ERROR)
  }
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let mode = 'unknown'
  const sse = makeSseDecoder()
  let onAbort

  if (signal) {
    if (signal.aborted) {
      try { await reader.cancel() } catch {}
      try { reader.releaseLock() } catch {}
      throw abortError()
    }
    onAbort = () => { try { void reader.cancel().catch(() => {}) } catch {} }
    signal.addEventListener('abort', onAbort, { once: true })
  }

  try {
    while (true) {
      if (signal?.aborted) throw abortError()
      let step
      try {
        step = await reader.read()
      } catch {
        if (signal?.aborted) throw abortError()
        fail(GENERIC_ERROR)
      }
      if (signal?.aborted) throw abortError()
      if (step.done) {
        buffer += decoder.decode()
        break
      }
      if (step.value !== undefined) buffer += decoder.decode(step.value, { stream: true })

      if (mode === 'unknown') {
        if (buffer.charCodeAt(0) === 0xfeff) buffer = buffer.slice(1)
        const first = buffer.trimStart()[0]
        if (first === undefined) continue
        mode = first === '{' || first === '[' ? 'json' : 'sse'
      }
      if (mode === 'sse') {
        yield* sse.push(buffer, false)
        buffer = ''
      }
    }

    if (mode === 'unknown') {
      if (buffer.charCodeAt(0) === 0xfeff) buffer = buffer.slice(1)
      const first = buffer.trimStart()[0]
      if (first === undefined) fail('The model response was empty.')
      mode = first === '{' || first === '[' ? 'json' : 'sse'
    }
    if (mode === 'json') {
      const text = buffer.trim()
      if (text === '') fail('The model response was empty.')
      yield { kind: 'json', payload: parseJson(text) }
    } else {
      yield* sse.push(buffer, true)
    }
  } finally {
    if (signal) signal.removeEventListener('abort', onAbort)
    try { await reader.cancel() } catch {}
    try { reader.releaseLock() } catch {}
  }
}

function makeSseDecoder() {
  let pending = ''
  let eventName = ''
  let data = []

  function flushEvent(events) {
    if (data.length > 0) {
      const payload = data.join('\n')
      if (payload.trim() !== '') {
        const frame = { kind: 'sse', data: payload }
        if (eventName !== '') frame.event = eventName
        events.push(frame)
      }
    }
    data = []
    eventName = ''
  }

  function processLine(line, events) {
    if (line === '') {
      flushEvent(events)
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') data.push(value)
    else if (field === 'event') eventName = value
  }

  return {
    *push(text, eof) {
      pending += text
      const events = []
      let start = 0
      let i = 0
      while (i < pending.length) {
        const ch = pending[i]
        if (ch !== '\n' && ch !== '\r') {
          i += 1
          continue
        }
        if (ch === '\r' && i + 1 === pending.length && !eof) break
        const line = pending.slice(start, i)
        if (ch === '\r' && pending[i + 1] === '\n') i += 2
        else i += 1
        start = i
        processLine(line, events)
      }
      pending = pending.slice(start)
      if (eof) {
        if (pending !== '') {
          processLine(pending, events)
          pending = ''
        }
        flushEvent(events)
      }
      for (const event of events) yield event
    },
  }
}

class ChatStream {
  constructor() {
    this.blocks = []
    this.open = null
    this.tools = new Map()
    this.finishReason = undefined
    this.usage = undefined
    this.sawUsage = false
    this.sawDone = false
    this.jsonComplete = false
    this.ready = false
    this.finished = false
    this.meta = {}
    this.reasoningText = ''
  }

  _closeText(out) {
    if (this.open === null) return
    const block = {
      type: this.open.kind,
      text: this.open.text,
    }
    out.push({ type: 'block-end', index: this.open.index, block })
    this.open = null
  }

  _appendText(kind, delta, out) {
    if (delta === '') return
    if (this.open !== null && this.open.kind !== kind) this._closeText(out)
    if (this.open === null) {
      const index = this.blocks.length
      this.blocks.push({ type: kind })
      this.open = { kind, index, text: '' }
      out.push({ type: 'block-start', index, blockType: kind })
    }
    this.open.text += delta
    if (kind === 'reasoning') this.reasoningText += delta
    out.push({
      type: kind === 'text' ? 'text-delta' : 'reasoning-delta',
      index: this.open.index,
      text: delta,
    })
  }

  _consumeToolCalls(toolCalls, out) {
    if (!Array.isArray(toolCalls) || toolCalls.length === 0) return
    let closedText = false
    for (let position = 0; position < toolCalls.length; position += 1) {
      const raw = toolCalls[position]
      if (!isRecord(raw)) continue
      if (!closedText) {
        this._closeText(out)
        closedText = true
      }
      const fn = isRecord(raw.function) ? raw.function : {}
      const incomingId = firstNonEmptyString(raw.id, raw.tool_call_id)
      const incomingName = firstNonEmptyString(fn.name, raw.name)
      const rawArgs = typeof fn.arguments === 'string'
        ? fn.arguments
        : typeof raw.arguments === 'string' ? raw.arguments : ''
      const rawIndex = safeIndex(raw.index)
      const key = rawIndex !== undefined
        ? `index:${rawIndex}`
        : incomingId !== undefined ? `id:${incomingId}` : `position:${position}`
      let tool = this.tools.get(key)
      if (tool === undefined) {
        const index = this.blocks.length
        tool = {
          index,
          id: incomingId ?? `call_chat_${index}`,
          name: incomingName ?? '',
          args: '',
          extra: undefined,
          thoughtSignature: undefined,
        }
        this.tools.set(key, tool)
        this.blocks.push({ type: 'tool-call', tool })
        out.push({ type: 'block-start', index, blockType: 'tool-call' })
      }
      if (incomingId !== undefined) tool.id = incomingId
      if (incomingName !== undefined) tool.name = incomingName
      const extraInfo = toolExtraInfo(raw)
      if (extraInfo.extra !== undefined) tool.extra = extraInfo.extra
      if (extraInfo.signature !== undefined) tool.thoughtSignature = extraInfo.signature
      tool.args += rawArgs
      out.push(toolDelta(tool.index, tool.id, tool.name, rawArgs))
    }
  }

  _consumeMessage(message, out) {
    const reasoning = firstNonEmptyString(
      message.reasoning_content,
      message.reasoning,
      message.reasoning_text,
    )
    if (reasoning !== undefined) this._appendText('reasoning', reasoning, out)

    if (typeof message.content === 'string') {
      this._appendText('text', message.content, out)
    } else if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (isRecord(part) && typeof part.text === 'string') this._appendText('text', part.text, out)
      }
    }
    this._consumeToolCalls(message.tool_calls, out)
  }

  _consumePayload(payload, out) {
    if (isRecord(payload.error) || typeof payload.error === 'string' || payload.type === 'error') {
      fail('The model response reported an error.')
    }
    if (isRecord(payload.usage)) {
      const usage = parseOpenAiUsage(payload.usage)
      if (usage !== undefined) {
        this.usage = usage
        this.sawUsage = true
      }
    }
    const id = nonEmptyString(payload.id)
    const model = nonEmptyString(payload.model)
    if (id !== undefined) this.meta.id = id
    if (model !== undefined) this.meta.model = model

    const choices = Array.isArray(payload.choices) ? payload.choices : []
    const choice = choices.find(isRecord)
    if (choice === undefined) return
    const message = isRecord(choice.delta)
      ? choice.delta
      : isRecord(choice.message) ? choice.message : {}
    this._consumeMessage(message, out)
    const finishReason = nonEmptyString(choice.finish_reason)
    if (finishReason !== undefined) this.finishReason = finishReason
  }

  consume(payload, _eventName) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    const out = []
    this._consumePayload(payload, out)
    return out
  }

  consumeJson(payload) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    const choices = Array.isArray(payload.choices) ? payload.choices.filter(isRecord) : []
    if (choices.length === 0) fail('The model response did not contain an answer.')
    const out = []
    this._consumePayload(payload, out)
    this.jsonComplete = true
    return out
  }

  consumeDone() {
    this.sawDone = true
    this.ready = true
    return []
  }

  close() {
    if (this.finished) return []
    this.finished = true
    if (!this.jsonComplete && !this.sawDone && this.finishReason === undefined) fail(INCOMPLETE)

    const out = []
    this._closeText(out)
    const tools = [...this.tools.values()].sort((a, b) => a.index - b.index)
    const validated = []
    for (const tool of tools) {
      if (tool.name === '') fail('The model response contained an unnamed tool call.')
      const finalArgs = tool.args === '' ? '{}' : tool.args
      let parsed
      try {
        parsed = JSON.parse(finalArgs)
      } catch {
        fail('The model response contained invalid tool arguments.')
      }
      validated.push({ tool, finalArgs, parsed })
    }
    for (const { tool, finalArgs } of validated) {
      if (tool.args === '') out.push(toolDelta(tool.index, tool.id, tool.name, '{}'))
      out.push({
        type: 'block-end',
        index: tool.index,
        block: { type: 'tool-call', id: tool.id, name: tool.name, arguments: finalArgs },
      })
    }
    if (this.sawUsage && this.usage !== undefined) out.push({ type: 'usage', usage: this.usage })

    const rawReason = this.finishReason
    if (rawReason === 'content_filter' || rawReason === 'safety' || rawReason === 'error') {
      fail('The model response was stopped without a usable answer.')
    }
    let reason
    if (rawReason === 'length' || rawReason === 'max_tokens') {
      reason = { kind: 'max-tokens' }
    } else if (tools.length > 0 || rawReason === 'tool_calls' || rawReason === 'function_call') {
      reason = { kind: 'tool-calls' }
    } else {
      reason = { kind: 'stop' }
    }

    const replayBlocks = this.blocks.map((block) => {
      if (block.type === 'tool-call') {
        const tool = block.tool
        const replay = { type: 'tool-call', id: tool.id, name: tool.name }
        if (tool.extra !== undefined) replay.extraContent = jsonClone(tool.extra)
        if (tool.thoughtSignature !== undefined) replay.thoughtSignature = tool.thoughtSignature
        return replay
      }
      return { type: block.type }
    })
    const response = { ...this.meta }
    if (rawReason !== undefined) response.finishReason = rawReason
    const extras = {}
    const responseExtras = {}
    if (this.reasoningText !== '') {
      extras.reasoningContent = this.reasoningText
      responseExtras.reasoningContent = this.reasoningText
    }
    out.push({
      type: 'finish',
      reason,
      replayState: buildReplay('chat', response, replayBlocks, extras, responseExtras),
    })
    return out
  }
}

class ResponsesStream {
  constructor() {
    this.blocks = []
    this.texts = new Map()
    this.reasonings = new Map()
    this.reasoningMeta = new Map()
    this.tools = []
    this.collectedItems = new Map()
    this.finalOutputItems = []
    this.usage = undefined
    this.sawUsage = false
    this.finishType = undefined
    this.incompleteReason = undefined
    this.jsonComplete = false
    this.ready = false
    this.finished = false
    this.meta = {}
  }

  _captureMeta(payload) {
    const response = isRecord(payload.response) ? payload.response : payload
    const id = nonEmptyString(response.id)
    const model = nonEmptyString(response.model)
    if (id !== undefined) this.meta.id = id
    if (model !== undefined) this.meta.model = model
  }

  _applyUsage(raw) {
    const usage = parseOpenAiUsage(raw)
    if (usage !== undefined) {
      this.usage = usage
      this.sawUsage = true
    }
  }

  _ensureText(key, out) {
    let state = this.texts.get(key)
    if (state === undefined) {
      state = { kind: 'text', index: this.blocks.length, key, text: '' }
      this.texts.set(key, state)
      this.blocks.push(state)
      out.push({ type: 'block-start', index: state.index, blockType: 'text' })
    }
    return state
  }

  _appendText(key, delta, out) {
    if (delta === '') return
    const state = this._ensureText(key, out)
    state.text += delta
    out.push({ type: 'text-delta', index: state.index, text: delta })
  }

  _adoptText(key, text, out) {
    if (text === '') return
    const state = this.texts.get(key)
    if (state !== undefined && state.text !== '') return
    if (state === undefined) {
      this._appendText(key, text, out)
    } else {
      state.text = text
      out.push({ type: 'text-delta', index: state.index, text })
    }
  }

  _noteReasoningItem(key, item, event) {
    const meta = this.reasoningMeta.get(key) ?? {}
    if (isRecord(item)) {
      meta.raw = item
      const encrypted = nonEmptyString(item.encrypted_content)
      if (encrypted !== undefined) meta.encryptedContent = encrypted
      const signature = firstNonEmptyString(item.thoughtSignature, item.thought_signature)
      if (signature !== undefined) meta.thoughtSignature = signature
    }
    const eventEncrypted = nonEmptyString(event?.encrypted_content)
    if (eventEncrypted !== undefined) meta.encryptedContent = eventEncrypted
    this.reasoningMeta.set(key, meta)
    const state = this.reasonings.get(key)
    if (state !== undefined) {
      if (meta.raw !== undefined) state.raw = meta.raw
      if (meta.encryptedContent !== undefined) state.encryptedContent = meta.encryptedContent
      if (meta.thoughtSignature !== undefined) state.thoughtSignature = meta.thoughtSignature
    }
  }

  _ensureReasoning(key, channel, out) {
    let state = this.reasonings.get(key)
    if (state === undefined) {
      const meta = this.reasoningMeta.get(key) ?? {}
      state = {
        kind: 'reasoning',
        index: this.blocks.length,
        key,
        text: '',
        channel,
      }
      if (meta.raw !== undefined) state.raw = meta.raw
      if (meta.encryptedContent !== undefined) state.encryptedContent = meta.encryptedContent
      if (meta.thoughtSignature !== undefined) state.thoughtSignature = meta.thoughtSignature
      this.reasonings.set(key, state)
      this.blocks.push(state)
      out.push({ type: 'block-start', index: state.index, blockType: 'reasoning' })
    }
    return state
  }

  _appendReasoning(key, channel, delta, out) {
    if (delta === '') return
    let state = this.reasonings.get(key)
    if (state !== undefined && state.text !== '' && state.channel !== channel) return
    state = this._ensureReasoning(key, channel, out)
    if (state.text === '') state.channel = channel
    state.text += delta
    out.push({ type: 'reasoning-delta', index: state.index, text: delta })
  }

  _adoptReasoning(key, channel, text, out) {
    if (text === '') return
    const state = this.reasonings.get(key)
    if (state !== undefined && state.text !== '') return
    if (state === undefined) {
      this._appendReasoning(key, channel, text, out)
    } else {
      state.text = text
      state.channel = channel
      out.push({ type: 'reasoning-delta', index: state.index, text })
    }
  }

  _findTool({ itemId, callId, outputIndex }) {
    for (const tool of this.tools) {
      if (itemId !== undefined && tool.itemId === itemId) return tool
      if (callId !== undefined && tool.callId === callId) return tool
      if (outputIndex !== undefined && tool.outputIndex === outputIndex) return tool
    }
    return undefined
  }

  _ensureTool(fields, out) {
    let tool = this._findTool(fields)
    if (tool !== undefined) return tool
    const index = this.blocks.length
    const id = fields.callId ?? fields.itemId ?? `call_responses_${index}`
    tool = {
      kind: 'tool-call',
      index,
      id,
      name: fields.name ?? '',
      args: '',
      initialArgs: fields.initialArgs ?? '',
      fallbackArgs: '',
      callId: fields.callId,
      itemId: fields.itemId,
      outputIndex: fields.outputIndex,
      thoughtSignature: fields.thoughtSignature,
      raw: fields.raw,
    }
    this.tools.push(tool)
    this.blocks.push(tool)
    out.push({ type: 'block-start', index, blockType: 'tool-call' })
    out.push(toolDelta(index, tool.id, tool.name, ''))
    return tool
  }

  _updateTool(tool, fields, done) {
    if (fields.callId !== undefined) {
      tool.callId = fields.callId
      tool.id = fields.callId
    }
    if (fields.itemId !== undefined) {
      tool.itemId = fields.itemId
      if (tool.callId === undefined) tool.id = fields.itemId
    }
    if (fields.outputIndex !== undefined) tool.outputIndex = fields.outputIndex
    if (fields.name !== undefined) tool.name = fields.name
    if (fields.thoughtSignature !== undefined) tool.thoughtSignature = fields.thoughtSignature
    if (isRecord(fields.raw)) tool.raw = fields.raw
    if (typeof fields.initialArgs === 'string' && fields.initialArgs !== '') {
      tool.initialArgs = fields.initialArgs
      if (done) tool.fallbackArgs = fields.initialArgs
    }
  }

  _noteCollectedItem(event, item) {
    if (!isRecord(item)) return
    const key = responseItemKey(item, event, `collected-${this.collectedItems.size}`)
    this.collectedItems.set(key, jsonClone(item))
  }

  _handleOutputItem(event, out) {
    const item = isRecord(event.item) ? event.item : undefined
    if (item === undefined) return
    const done = event.type === 'response.output_item.done'
    const itemId = nonEmptyString(item.id) ?? nonEmptyString(event.item_id)
    const outputIndex = safeIndex(event.output_index)
    if (done) this._noteCollectedItem(event, item)
    if (item.type === 'message') {
      if (done) {
        const key = responseItemKey(item, event, 'message')
        this._adoptText(key, responsesMessageText(item), out)
      }
      return
    }
    if (item.type === 'reasoning') {
      const key = responseItemKey(item, event, 'reasoning')
      this._noteReasoningItem(key, item, event)
      if (done) {
        const reasoning = responsesReasoningText(item)
        if (reasoning !== undefined) this._adoptReasoning(key, reasoning.channel, reasoning.text, out)
      }
      return
    }
    if (item.type === 'function_call') {
      const fields = {
        itemId,
        callId: nonEmptyString(item.call_id) ?? nonEmptyString(event.call_id),
        outputIndex,
        name: nonEmptyString(item.name) ?? nonEmptyString(event.name),
        initialArgs: typeof item.arguments === 'string' ? item.arguments : undefined,
        thoughtSignature: firstNonEmptyString(item.thoughtSignature, item.thought_signature),
        raw: item,
      }
      let tool = this._findTool(fields)
      if (tool === undefined) tool = this._ensureTool(fields, out)
      this._updateTool(tool, fields, done)
    }
  }

  _ingestFinalItem(item, out, outputIndex) {
    if (!isRecord(item)) return
    if (item.type === 'message') {
      const idKey = nonEmptyString(item.id) !== undefined ? `item:${item.id}` : undefined
      const outKey = outputIndex !== undefined ? `out:${outputIndex}` : undefined
      const key = [idKey, outKey].find((candidate) => candidate !== undefined && this.texts.has(candidate))
        ?? idKey ?? outKey ?? `item:final-message-${this.blocks.length}`
      this._adoptText(key, responsesMessageText(item), out)
      return
    }
    if (item.type === 'reasoning') {
      const idKey = nonEmptyString(item.id) !== undefined ? `item:${item.id}` : undefined
      const outKey = outputIndex !== undefined ? `out:${outputIndex}` : undefined
      const key = [idKey, outKey].find((candidate) => candidate !== undefined && this.reasonings.has(candidate))
        ?? idKey ?? outKey ?? `item:final-reasoning-${this.blocks.length}`
      this._noteReasoningItem(key, item, undefined)
      const reasoning = responsesReasoningText(item)
      if (reasoning !== undefined) this._adoptReasoning(key, reasoning.channel, reasoning.text, out)
      return
    }
    if (item.type === 'function_call') {
      const fields = {
        itemId: nonEmptyString(item.id),
        callId: nonEmptyString(item.call_id),
        outputIndex,
        name: nonEmptyString(item.name),
        initialArgs: typeof item.arguments === 'string' ? item.arguments : undefined,
        thoughtSignature: firstNonEmptyString(item.thoughtSignature, item.thought_signature),
        raw: item,
      }
      let tool = this._findTool(fields)
      if (tool === undefined) tool = this._ensureTool(fields, out)
      this._updateTool(tool, fields, true)
    }
  }

  _adoptFinalOutput(items, out) {
    if (!Array.isArray(items)) return
    for (let index = 0; index < items.length; index += 1) {
      this._ingestFinalItem(items[index], out, index)
    }
  }

  _handleTerminal(event, out) {
    const response = isRecord(event.response) ? event.response : {}
    this._captureMeta({ response })
    const rawUsage = isRecord(response.usage)
      ? response.usage
      : isRecord(event.usage) ? event.usage : undefined
    if (rawUsage !== undefined) this._applyUsage(rawUsage)

    const isIncomplete = event.type === 'response.incomplete' || response.status === 'incomplete'
    this.finishType = isIncomplete ? 'incomplete' : 'completed'
    if (isIncomplete) {
      this.incompleteReason = firstNonEmptyString(
        response.incomplete_details?.reason,
        event.incomplete_details?.reason,
      )
    }
    const output = Array.isArray(response.output)
      ? response.output
      : Array.isArray(event.output) ? event.output : []
    if (output.length > 0) {
      this._adoptFinalOutput(output, out)
      this.finalOutputItems = output.filter(isRecord).map(jsonClone)
    } else if (this.collectedItems.size > 0) {
      this.finalOutputItems = [...this.collectedItems.values()]
    } else {
      this.finalOutputItems = []
    }
    this.ready = true
  }

  consume(payload, eventName) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    const type = nonEmptyString(payload.type) ?? nonEmptyString(eventName)
    if (type === undefined) fail(GENERIC_ERROR)
    if (type === 'error' || type === 'response.failed' || type === 'response.cancelled'
      || isRecord(payload.error) || typeof payload.error === 'string') {
      fail('The model response reported an error.')
    }
    if (isRecord(payload.response)) this._captureMeta(payload)
    else if (type === 'response.created' || type === 'response.in_progress') this._captureMeta(payload)

    const out = []
    switch (type) {
      case 'response.output_text.delta':
      case 'response.refusal.delta': {
        const key = responseItemKey(undefined, payload, type === 'response.refusal.delta' ? 'refusal' : 'text')
        this._appendText(key, typeof payload.delta === 'string' ? payload.delta : '', out)
        break
      }
      case 'response.output_text.done':
      case 'response.refusal.done': {
        const key = responseItemKey(undefined, payload, type === 'response.refusal.done' ? 'refusal' : 'text')
        this._adoptText(key, typeof payload.text === 'string' ? payload.text : '', out)
        break
      }
      case 'response.reasoning_summary_text.delta':
      case 'response.reasoning_text.delta': {
        const channel = type.includes('summary') ? 'summary' : 'raw'
        const key = responseItemKey(undefined, payload, 'reasoning')
        this._appendReasoning(key, channel, typeof payload.delta === 'string' ? payload.delta : '', out)
        break
      }
      case 'response.reasoning_summary_text.done':
      case 'response.reasoning_text.done': {
        const channel = type.includes('summary') ? 'summary' : 'raw'
        const key = responseItemKey(undefined, payload, 'reasoning')
        this._adoptReasoning(key, channel, typeof payload.text === 'string' ? payload.text : '', out)
        break
      }
      case 'response.content_part.done': {
        const part = isRecord(payload.part) ? payload.part : undefined
        if (part === undefined) break
        const key = responseItemKey(undefined, payload, 'part')
        const text = typeof part.text === 'string' ? part.text : ''
        if (part.type === 'reasoning_text' || part.type === 'summary_text') {
          this._adoptReasoning(key, part.type === 'summary_text' ? 'summary' : 'raw', text, out)
        } else if (part.type === 'output_text' || part.type === 'refusal') {
          this._adoptText(key, text, out)
        }
        break
      }
      case 'response.output_item.added':
      case 'response.output_item.done':
        this._handleOutputItem(payload, out)
        break
      case 'response.function_call_arguments.delta': {
        const fields = {
          itemId: nonEmptyString(payload.item_id),
          callId: nonEmptyString(payload.call_id),
          outputIndex: safeIndex(payload.output_index),
          name: nonEmptyString(payload.name),
          raw: undefined,
          initialArgs: undefined,
          thoughtSignature: undefined,
        }
        let tool = this._findTool(fields)
        if (tool === undefined) tool = this._ensureTool(fields, out)
        this._updateTool(tool, fields, false)
        const delta = typeof payload.delta === 'string' ? payload.delta : ''
        if (delta !== '') {
          tool.args += delta
          out.push(toolDelta(tool.index, tool.id, tool.name, delta))
        }
        break
      }
      case 'response.function_call_arguments.done': {
        const fields = {
          itemId: nonEmptyString(payload.item_id),
          callId: nonEmptyString(payload.call_id),
          outputIndex: safeIndex(payload.output_index),
          name: nonEmptyString(payload.name),
          raw: undefined,
          initialArgs: undefined,
          thoughtSignature: undefined,
        }
        let tool = this._findTool(fields)
        if (tool === undefined) tool = this._ensureTool(fields, out)
        this._updateTool(tool, fields, false)
        const finalArgs = typeof payload.arguments === 'string' ? payload.arguments : ''
        if (finalArgs !== '') tool.fallbackArgs = finalArgs
        break
      }
      case 'response.completed':
      case 'response.incomplete':
        this._handleTerminal(payload, out)
        break
      default:
        break
    }
    return out
  }

  consumeJson(payload) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    if (isRecord(payload.error) || typeof payload.error === 'string' || payload.status === 'failed') {
      fail('The model response reported an error.')
    }
    if (!Array.isArray(payload.output)) fail(GENERIC_ERROR)
    this._captureMeta({ response: payload })
    if (isRecord(payload.usage)) this._applyUsage(payload.usage)
    const out = []
    this._adoptFinalOutput(payload.output, out)
    this.finalOutputItems = payload.output.filter(isRecord).map(jsonClone)
    this.finishType = payload.status === 'incomplete' ? 'incomplete' : 'completed'
    if (this.finishType === 'incomplete') {
      this.incompleteReason = nonEmptyString(payload.incomplete_details?.reason)
    }
    this.jsonComplete = true
    return out
  }

  consumeDone() {
    return []
  }

  close() {
    if (this.finished) return []
    this.finished = true
    if (!this.ready && !this.jsonComplete) fail(INCOMPLETE)

    const rawReason = this.finishType === 'incomplete' ? this.incompleteReason : undefined
    if (this.finishType === 'incomplete' && rawReason === 'content_filter') {
      fail('The model response was stopped without a usable answer.')
    }
    const out = []
    const validated = []
    for (const tool of this.tools) {
      if (tool.name === '') fail('The model response contained an unnamed tool call.')
      let finalArgs
      if (tool.args !== '') finalArgs = tool.args
      else finalArgs = firstNonEmptyString(tool.fallbackArgs, tool.initialArgs) ?? '{}'
      let parsed
      try {
        parsed = JSON.parse(finalArgs)
      } catch {
        fail('The model response contained invalid tool arguments.')
      }
      validated.push({ tool, finalArgs, parsed })
    }

    for (const block of this.blocks) {
      if (block.kind === 'tool-call') {
        const item = validated.find((entry) => entry.tool === block)
        if (block.args === '') {
          out.push(toolDelta(block.index, block.id, block.name, item.finalArgs))
        }
        out.push({
          type: 'block-end',
          index: block.index,
          block: { type: 'tool-call', id: block.id, name: block.name, arguments: item.finalArgs },
        })
      } else {
        out.push({
          type: 'block-end',
          index: block.index,
          block: { type: block.kind, text: block.text },
        })
      }
    }
    if (this.sawUsage && this.usage !== undefined) out.push({ type: 'usage', usage: this.usage })

    let reason
    if (this.finishType === 'incomplete'
      && (rawReason === 'max_output_tokens' || rawReason === 'max_tokens' || rawReason === 'length')) {
      reason = { kind: 'max-tokens' }
    } else if (this.tools.length > 0) {
      reason = { kind: 'tool-calls' }
    } else {
      reason = { kind: 'stop' }
    }

    const replayBlocks = this.blocks.map((block) => {
      if (block.kind === 'tool-call') {
        const entry = validated.find((item) => item.tool === block)
        let raw
        if (isRecord(block.raw)) {
          raw = jsonClone(block.raw)
          if (block.itemId !== undefined && nonEmptyString(raw.id) === undefined) raw.id = block.itemId
          if (block.callId !== undefined && nonEmptyString(raw.call_id) === undefined) raw.call_id = block.callId
          if (nonEmptyString(raw.name) === undefined) raw.name = block.name
          if (typeof raw.arguments !== 'string' || raw.arguments === '') raw.arguments = entry.finalArgs
        } else {
          raw = { type: 'function_call' }
          if (block.itemId !== undefined) raw.id = block.itemId
          raw.call_id = block.callId ?? block.id
          raw.name = block.name
          raw.arguments = entry.finalArgs
        }
        const replay = { type: 'tool-call', id: block.id, name: block.name, raw }
        if (block.callId !== undefined) replay.callId = block.callId
        if (block.itemId !== undefined) replay.itemId = block.itemId
        if (block.thoughtSignature !== undefined) replay.thoughtSignature = block.thoughtSignature
        return replay
      }
      if (block.kind === 'reasoning') {
        const replay = { type: 'reasoning' }
        if (isRecord(block.raw)) replay.raw = jsonClone(block.raw)
        else {
          replay.raw = {
            type: 'reasoning',
            summary: [{ type: 'summary_text', text: block.text }],
          }
        }
        if (block.encryptedContent !== undefined) replay.encryptedContent = block.encryptedContent
        if (block.thoughtSignature !== undefined) replay.thoughtSignature = block.thoughtSignature
        return replay
      }
      return { type: 'text' }
    })

    const response = { ...this.meta }
    if (this.finishType === 'incomplete') {
      response.finishReason = rawReason ?? 'incomplete'
    } else {
      response.finishReason = 'completed'
    }
    const extras = { outputItems: this.finalOutputItems }
    const responseExtras = { outputItems: this.finalOutputItems }
    out.push({
      type: 'finish',
      reason,
      replayState: buildReplay('responses', response, replayBlocks, extras, responseExtras),
    })
    return out
  }
}

class AnthropicStream {
  constructor() {
    this.blocks = []
    this.active = new Map()
    this.stopReason = undefined
    this.meta = {}
    this.usageRaw = undefined
    this.usageInput = undefined
    this.usageOutput = undefined
    this.usageCacheRead = undefined
    this.usageCacheWrite = undefined
    this.usageReasoning = undefined
    this.usageTotal = undefined
    this.sawUsage = false
    this.sawMessageStop = false
    this.jsonComplete = false
    this.ready = false
    this.finished = false
  }

  _applyUsage(raw) {
    if (!isRecord(raw)) return
    let any = false
    const assign = (field, value) => {
      if (value !== undefined) {
        this[field] = value
        any = true
      }
    }
    assign('usageInput', tokenCount(raw.input_tokens))
    assign('usageOutput', tokenCount(raw.output_tokens))
    assign('usageCacheRead', tokenCount(raw.cache_read_input_tokens))
    assign('usageCacheWrite', tokenCount(raw.cache_creation_input_tokens))
    assign('usageTotal', tokenCount(raw.total_tokens))
    if (isRecord(raw.output_tokens_details)) {
      assign('usageReasoning', tokenCount(raw.output_tokens_details.thinking_tokens))
    }
    if (any) {
      this.usageRaw = raw
      this.sawUsage = true
    }
  }

  _startContent(contentIndex, block, out) {
    if (this.active.has(contentIndex)) fail(GENERIC_ERROR)
    if (!isRecord(block)) fail(GENERIC_ERROR)
    const kind = nonEmptyString(block.type)
    if (kind === 'text') {
      const state = {
        kind: 'text',
        index: this.blocks.length,
        text: typeof block.text === 'string' ? block.text : '',
        closed: false,
      }
      this.blocks.push(state)
      this.active.set(contentIndex, state)
      out.push({ type: 'block-start', index: state.index, blockType: 'text' })
      if (state.text !== '') out.push({ type: 'text-delta', index: state.index, text: state.text })
      return
    }
    if (kind === 'thinking') {
      const state = {
        kind: 'thinking',
        index: this.blocks.length,
        text: typeof block.thinking === 'string' ? block.thinking : '',
        signature: nonEmptyString(block.signature) ?? '',
        closed: false,
      }
      this.blocks.push(state)
      this.active.set(contentIndex, state)
      out.push({ type: 'block-start', index: state.index, blockType: 'reasoning' })
      if (state.text !== '') out.push({ type: 'reasoning-delta', index: state.index, text: state.text })
      return
    }
    if (kind === 'redacted_thinking') {
      const state = {
        kind: 'redacted_thinking',
        index: this.blocks.length,
        data: typeof block.data === 'string' ? block.data : '',
        signature: nonEmptyString(block.signature) ?? '',
        closed: false,
      }
      this.blocks.push(state)
      this.active.set(contentIndex, state)
      out.push({ type: 'block-start', index: state.index, blockType: 'reasoning' })
      return
    }
    if (kind === 'tool_use') {
      const index = this.blocks.length
      const state = {
        kind: 'tool-call',
        index,
        id: nonEmptyString(block.id) ?? `call_anthropic_${index}`,
        name: nonEmptyString(block.name) ?? '',
        args: '',
        initialInput: block.input,
        hasDelta: false,
        finalArgs: undefined,
        parsedInput: undefined,
        closed: false,
      }
      this.blocks.push(state)
      this.active.set(contentIndex, state)
      out.push({ type: 'block-start', index, blockType: 'tool-call' })
      out.push(toolDelta(index, state.id, state.name, ''))
      return
    }
    this.active.set(contentIndex, { kind: 'ignored' })
  }

  _stopContent(contentIndex, out) {
    const state = this.active.get(contentIndex)
    if (state === undefined) return
    this.active.delete(contentIndex)
    if (state.kind === 'ignored' || state.closed) return
    state.closed = true
    if (state.kind === 'text' || state.kind === 'thinking') {
      out.push({
        type: 'block-end',
        index: state.index,
        block: { type: 'text' === state.kind ? 'text' : 'reasoning', text: state.text },
      })
      return
    }
    if (state.kind === 'redacted_thinking') {
      out.push({
        type: 'block-end',
        index: state.index,
        block: { type: 'reasoning', text: '' },
      })
      return
    }
    if (state.kind === 'tool-call') {
      if (state.name === '') fail('The model response contained an unnamed tool call.')
      let finalArgs
      if (state.args !== '') finalArgs = state.args
      else if (state.initialInput !== undefined) {
        try {
          finalArgs = JSON.stringify(state.initialInput)
        } catch {
          fail(GENERIC_ERROR)
        }
        if (finalArgs === undefined || finalArgs === '') finalArgs = '{}'
      } else {
        finalArgs = '{}'
      }
      let parsed
      try {
        parsed = JSON.parse(finalArgs)
      } catch {
        fail('The model response contained invalid tool arguments.')
      }
      if (state.args === '') out.push(toolDelta(state.index, state.id, state.name, finalArgs))
      state.finalArgs = finalArgs
      state.parsedInput = parsed
      out.push({
        type: 'block-end',
        index: state.index,
        block: { type: 'tool-call', id: state.id, name: state.name, arguments: finalArgs },
      })
    }
  }

  _delta(payload, out) {
    const contentIndex = safeIndex(payload.index)
    if (contentIndex === undefined) fail(GENERIC_ERROR)
    const state = this.active.get(contentIndex)
    if (state === undefined) fail(GENERIC_ERROR)
    if (state.kind === 'ignored' || state.closed) return
    const delta = isRecord(payload.delta) ? payload.delta : {}
    const kind = nonEmptyString(delta.type)
    if (kind === 'text_delta' && state.kind === 'text') {
      const text = typeof delta.text === 'string' ? delta.text : ''
      if (text !== '') {
        state.text += text
        out.push({ type: 'text-delta', index: state.index, text })
      }
    } else if (kind === 'thinking_delta' && state.kind === 'thinking') {
      const text = typeof delta.thinking === 'string' ? delta.thinking : ''
      if (text !== '') {
        state.text += text
        out.push({ type: 'reasoning-delta', index: state.index, text })
      }
    } else if (kind === 'signature_delta'
      && (state.kind === 'thinking' || state.kind === 'redacted_thinking')) {
      const signature = typeof delta.signature === 'string' ? delta.signature : ''
      if (signature !== '') state.signature += signature
    } else if (kind === 'input_json_delta' && state.kind === 'tool-call') {
      const part = typeof delta.partial_json === 'string' ? delta.partial_json : ''
      if (part !== '') {
        state.hasDelta = true
        state.args += part
        out.push(toolDelta(state.index, state.id, state.name, part))
      }
    }
  }

  _handleMessageStart(payload) {
    const message = isRecord(payload.message) ? payload.message : undefined
    if (message === undefined) return
    const id = nonEmptyString(message.id)
    const model = nonEmptyString(message.model)
    if (id !== undefined) this.meta.id = id
    if (model !== undefined) this.meta.model = model
    if (isRecord(message.usage)) this._applyUsage(message.usage)
  }

  consume(payload, eventName) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    const type = nonEmptyString(payload.type) ?? nonEmptyString(eventName)
    if (type === 'error' || eventName === 'error' || isRecord(payload.error)) {
      fail('The model response reported an error.')
    }
    const out = []
    switch (type) {
      case 'message_start':
        this._handleMessageStart(payload)
        break
      case 'content_block_start': {
        const contentIndex = safeIndex(payload.index)
        if (contentIndex === undefined) fail(GENERIC_ERROR)
        this._startContent(contentIndex, payload.content_block, out)
        break
      }
      case 'content_block_delta':
        this._delta(payload, out)
        break
      case 'content_block_stop': {
        const contentIndex = safeIndex(payload.index)
        if (contentIndex === undefined) fail(GENERIC_ERROR)
        this._stopContent(contentIndex, out)
        break
      }
      case 'message_delta': {
        const delta = isRecord(payload.delta) ? payload.delta : {}
        const stopReason = nonEmptyString(delta.stop_reason)
        if (stopReason !== undefined) this.stopReason = stopReason
        if (isRecord(payload.usage)) this._applyUsage(payload.usage)
        break
      }
      case 'message_stop':
        this.sawMessageStop = true
        this.ready = true
        break
      default:
        break
    }
    return out
  }

  consumeJson(payload) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    if (payload.type === 'error' || isRecord(payload.error)) fail('The model response reported an error.')
    if (!Array.isArray(payload.content)) fail(GENERIC_ERROR)
    const id = nonEmptyString(payload.id)
    const model = nonEmptyString(payload.model)
    if (id !== undefined) this.meta.id = id
    if (model !== undefined) this.meta.model = model
    if (isRecord(payload.usage)) this._applyUsage(payload.usage)
    const out = []
    for (let index = 0; index < payload.content.length; index += 1) {
      this._startContent(index, payload.content[index], out)
      this._stopContent(index, out)
    }
    const stopReason = nonEmptyString(payload.stop_reason)
    if (stopReason !== undefined) this.stopReason = stopReason
    this.jsonComplete = true
    return out
  }

  consumeDone() {
    return []
  }

  close() {
    if (this.finished) return []
    this.finished = true
    if (!this.jsonComplete && !this.sawMessageStop) fail(INCOMPLETE)
    const out = []
    const activeStates = [...this.active.values()]
      .filter((state) => state.kind !== 'ignored')
      .sort((a, b) => a.index - b.index)
    for (const state of activeStates) {
      const contentIndex = [...this.active.entries()].find(([, value]) => value === state)?.[0]
      if (contentIndex !== undefined) this._stopContent(contentIndex, out)
    }
    if (this.sawUsage) {
      const usage = parseAnthropicUsage(this)
      if (usage !== undefined) out.push({ type: 'usage', usage })
    }

    const rawReason = this.stopReason
    if (rawReason === 'refusal' || rawReason === 'sensitive' || rawReason === 'content_filter'
      || rawReason === 'error') {
      fail('The model response was stopped without a usable answer.')
    }
    let reason
    if (rawReason === 'max_tokens' || rawReason === 'model_context_window_exceeded') {
      reason = { kind: 'max-tokens' }
    } else if (this.blocks.some((block) => block.kind === 'tool-call') || rawReason === 'tool_use') {
      reason = { kind: 'tool-calls' }
    } else {
      reason = { kind: 'stop' }
    }

    const rawBlocks = this.blocks.map((block) => {
      if (block.kind === 'text') return { type: 'text', text: block.text }
      if (block.kind === 'thinking') {
        const raw = { type: 'thinking', thinking: block.text }
        if (block.signature !== '') raw.signature = block.signature
        return raw
      }
      if (block.kind === 'redacted_thinking') {
        const raw = { type: 'redacted_thinking', data: block.data }
        if (block.signature !== '') raw.signature = block.signature
        return raw
      }
      return {
        type: 'tool_use',
        id: block.id,
        name: block.name,
        input: block.parsedInput,
      }
    })
    const response = { ...this.meta }
    if (rawReason !== undefined) response.finishReason = rawReason
    const responseExtras = { contentBlocks: rawBlocks }
    out.push({
      type: 'finish',
      reason,
      replayState: buildReplay('anthropic', response, rawBlocks, {}, responseExtras),
    })
    return out
  }
}

class GeminiStream {
  constructor() {
    this.blocks = []
    this.tools = []
    this.open = null
    this.parts = []
    this.usageRaw = undefined
    this.sawUsage = false
    this.finishReason = undefined
    this.promptBlocked = false
    this.meta = {}
    this.jsonComplete = false
    this.ready = false
    this.finished = false
  }

  _closeOpen(out) {
    if (this.open === null) return
    const state = this.open
    out.push({
      type: 'block-end',
      index: state.index,
      block: { type: state.kind, text: state.text },
    })
    state.closed = true
    this.open = null
  }

  _ensureOpen(kind, out) {
    if (this.open !== null && this.open.kind === kind) return this.open
    this._closeOpen(out)
    const state = {
      kind,
      index: this.blocks.length,
      text: '',
      rawParts: [],
      thoughtSignature: undefined,
      closed: false,
    }
    this.blocks.push(state)
    this.open = state
    out.push({ type: 'block-start', index: state.index, blockType: kind })
    return state
  }

  _attachPart(state, part, signature) {
    state.rawParts.push(part)
    if (signature !== undefined) state.thoughtSignature = signature
  }

  _lastBlock() {
    return this.blocks.length > 0 ? this.blocks[this.blocks.length - 1] : undefined
  }

  _handlePart(part, out) {
    if (!isRecord(part)) return
    this.parts.push(part)
    const signature = geminiSignature(part)
    const fc = isRecord(part.functionCall)
      ? part.functionCall
      : isRecord(part.function_call) ? part.function_call : undefined

    if (fc !== undefined) {
      this._closeOpen(out)
      const name = nonEmptyString(fc.name) ?? nonEmptyString(part.name)
      if (name === undefined) fail('The model response contained an unnamed tool call.')
      const nativeId = nonEmptyString(fc.id)
      const index = this.blocks.length
      let argsJson
      const rawArgs = fc.args
      if (rawArgs === undefined || rawArgs === null) argsJson = '{}'
      else if (typeof rawArgs === 'string') argsJson = rawArgs === '' ? '{}' : rawArgs
      else {
        try {
          argsJson = JSON.stringify(rawArgs)
        } catch {
          fail(GENERIC_ERROR)
        }
        if (argsJson === undefined) argsJson = '{}'
      }
      const tool = {
        kind: 'tool-call',
        index,
        id: nativeId ?? `call_gemini_${index}`,
        name,
        callId: nativeId,
        argsJson,
        rawPart: part,
        rawParts: [],
        thoughtSignature: signature,
        closed: false,
      }
      this._attachPart(tool, part, signature)
      this.blocks.push(tool)
      this.tools.push(tool)
      out.push({ type: 'block-start', index, blockType: 'tool-call' })
      out.push(toolDelta(index, tool.id, tool.name, argsJson))
      return
    }

    const text = typeof part.text === 'string' ? part.text : ''
    const kind = part.thought === true ? 'reasoning' : 'text'
    if (text === '') {
      const target = this.open ?? this._lastBlock()
      if (target !== undefined) this._attachPart(target, part, signature)
      return
    }
    const state = this._ensureOpen(kind, out)
    this._attachPart(state, part, signature)
    state.text += text
    out.push({
      type: kind === 'reasoning' ? 'reasoning-delta' : 'text-delta',
      index: state.index,
      text,
    })
  }

  _handleCandidate(candidate, out) {
    if (!isRecord(candidate)) return
    if (isRecord(candidate.content) && Array.isArray(candidate.content.parts)) {
      for (const part of candidate.content.parts) this._handlePart(part, out)
    }
    const finishReason = nonEmptyString(candidate.finishReason)
    if (finishReason !== undefined) this.finishReason = finishReason
  }

  _consumePayload(payload, out) {
    if (isRecord(payload.error) || typeof payload.error === 'string' || payload.type === 'error') {
      fail('The model response reported an error.')
    }
    if (isRecord(payload.promptFeedback) && nonEmptyString(payload.promptFeedback.blockReason) !== undefined) {
      this.promptBlocked = true
    }
    const id = nonEmptyString(payload.responseId)
    const model = nonEmptyString(payload.modelVersion)
    if (id !== undefined) this.meta.id = id
    if (model !== undefined) this.meta.model = model
    if (isRecord(payload.usageMetadata)) {
      this.usageRaw = { ...(this.usageRaw ?? {}), ...payload.usageMetadata }
      this.sawUsage = true
    }
    const candidates = Array.isArray(payload.candidates) ? payload.candidates : []
    const candidate = candidates.find(isRecord)
    if (candidate !== undefined) this._handleCandidate(candidate, out)
  }

  consume(payload, _eventName) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    const out = []
    this._consumePayload(payload, out)
    return out
  }

  consumeJson(payload) {
    if (!isRecord(payload)) fail(GENERIC_ERROR)
    if (isRecord(payload.error) || typeof payload.error === 'string') {
      fail('The model response reported an error.')
    }
    if (!Array.isArray(payload.candidates) || payload.candidates.length === 0) fail(GENERIC_ERROR)
    const out = []
    this._consumePayload(payload, out)
    this.jsonComplete = true
    return out
  }

  consumeDone() {
    return []
  }

  close() {
    if (this.finished) return []
    this.finished = true
    if (this.promptBlocked) fail('The model response was blocked by the provider.')
    if (!this.jsonComplete && this.finishReason === undefined) fail(INCOMPLETE)

    const rawReason = this.finishReason
    const blockedReasons = new Set([
      'SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY',
      'MALFORMED_FUNCTION_CALL', 'UNEXPECTED_TOOL_CALL',
    ])
    if (rawReason !== undefined && blockedReasons.has(rawReason.toUpperCase())) {
      fail('The model response was stopped without a usable answer.')
    }
    let reason
    if (rawReason !== undefined && rawReason.toUpperCase() === 'MAX_TOKENS') {
      reason = { kind: 'max-tokens' }
    } else if (this.tools.length > 0) {
      reason = { kind: 'tool-calls' }
    } else {
      reason = { kind: 'stop' }
    }

    const out = []
    this._closeOpen(out)
    const validated = []
    for (const tool of this.tools) {
      let parsed
      try {
        parsed = JSON.parse(tool.argsJson)
      } catch {
        fail('The model response contained invalid tool arguments.')
      }
      validated.push({ tool, parsed })
    }
    for (const block of this.blocks) {
      if (block.closed) continue
      if (block.kind === 'tool-call') {
        out.push({
          type: 'block-end',
          index: block.index,
          block: {
            type: 'tool-call',
            id: block.id,
            name: block.name,
            arguments: block.argsJson,
          },
        })
        block.closed = true
      } else {
        out.push({
          type: 'block-end',
          index: block.index,
          block: { type: block.kind, text: block.text },
        })
        block.closed = true
      }
    }
    if (this.sawUsage) {
      const usage = parseGeminiUsage(this.usageRaw)
      if (usage !== undefined) out.push({ type: 'usage', usage })
    }

    const replayBlocks = this.blocks.map((block) => {
      if (block.kind === 'tool-call') {
        const replay = {
          type: 'tool-call',
          id: block.id,
          name: block.name,
          raw: jsonClone(block.rawPart),
          rawParts: jsonClone(block.rawParts),
        }
        if (block.callId !== undefined) replay.callId = block.callId
        if (block.thoughtSignature !== undefined) replay.thoughtSignature = block.thoughtSignature
        return replay
      }
      const replay = { type: block.kind, rawParts: jsonClone(block.rawParts) }
      if (block.thoughtSignature !== undefined) replay.thoughtSignature = block.thoughtSignature
      return replay
    })
    const response = { ...this.meta }
    if (rawReason !== undefined) response.finishReason = rawReason
    const rawParts = this.parts.map(jsonClone)
    const extras = { parts: rawParts }
    const responseExtras = { parts: rawParts }
    out.push({
      type: 'finish',
      reason,
      replayState: buildReplay('gemini', response, replayBlocks, extras, responseExtras),
    })
    return out
  }
}

function makeStream(protocol) {
  if (protocol === 'chat') return new ChatStream()
  if (protocol === 'responses') return new ResponsesStream()
  if (protocol === 'anthropic') return new AnthropicStream()
  return new GeminiStream()
}

/**
 * Parse one successful MOSSBRIDGE response (SSE or a single JSON body) into
 * provider-neutral DSH stream chunks. Errors and cancellation are thrown so
 * the caller can turn them into the terminal error/aborted finish.
 *
 * Replay metadata is attached only to the terminal finish chunk. Its top-level
 * protocol and provider-native arrays (Anthropic blocks, Responses outputItems,
 * Gemini parts, Chat reasoningContent) are what the request encoder consumes.
 *
 * @param {'chat'|'responses'|'anthropic'|'gemini'} protocol
 * @param {Response} response
 * @param {AbortSignal} [signal]
 */
export async function* parseStream(protocol, response, signal) {
  if (!PROTOCOLS.has(protocol)) throw new TypeError('Unsupported protocol.')
  if (!response || typeof response !== 'object'
    || !response.body || typeof response.body.getReader !== 'function') {
    fail(GENERIC_ERROR)
  }
  if (response.ok === false) fail('The model response was not successful.')

  const handler = makeStream(protocol)
  for await (const frame of readFrames(response, signal)) {
    if (frame.kind === 'json') {
      for (const chunk of handler.consumeJson(frame.payload)) yield chunk
    } else if (frame.data.trim() === '[DONE]') {
      for (const chunk of handler.consumeDone()) yield chunk
    } else {
      for (const chunk of handler.consume(parseJson(frame.data), frame.event)) yield chunk
    }
    if (handler.ready) break
  }
  if (signal?.aborted) throw abortError()
  for (const chunk of handler.close()) yield chunk
}
