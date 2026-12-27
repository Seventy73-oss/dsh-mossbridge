/**
 * Request encoders for the four MOSSBRIDGE protocols.
 *
 * `encodeRequest` is deliberately pure and synchronous: it never performs I/O,
 * never looks at credentials, and never rewrites caller-owned options.  Raw
 * media that a protocol cannot carry is rejected; it is never replaced by text.
 */

const PROTOCOL_NAMES = ['chat', 'responses', 'anthropic', 'gemini']

/** Reasoning effort ids the encoders accept. "off"/"disabled" are aliases for "none". */
export const reasoningEfforts = {
  chat: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  responses: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  anthropic: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  gemini: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
}

/**
 * MIME types that are actually emitted for each protocol.  A protocol/kind
 * missing here (or a MIME absent from its list) is rejected at encode time.
 */
export const mediaFormats = {
  chat: {
    image: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    audio: ['audio/wav', 'audio/mpeg'],
    video: ['video/mp4', 'video/webm', 'video/quicktime'],
  },
  responses: {
    image: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  },
  anthropic: {
    image: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  },
  gemini: {
    image: ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'],
    audio: ['audio/wav', 'audio/mpeg', 'audio/aiff', 'audio/aac', 'audio/ogg', 'audio/flac'],
    video: ['video/mp4', 'video/mpeg', 'video/quicktime', 'video/webm', 'video/x-msvideo', 'video/x-flv', 'video/x-ms-wmv', 'video/3gpp'],
  },
}

const CHAT_AUDIO_FORMATS = { 'audio/wav': 'wav', 'audio/mpeg': 'mp3' }
const ANTHROPIC_THINKING_BUDGETS = { minimal: 1024, low: 2048, medium: 8192, high: 16384, xhigh: 24576, max: 32768 }
const GEMINI_THINKING_BUDGETS = { minimal: 512, low: 1024, medium: 8192, high: 24576, xhigh: 32768, max: 32768 }
const GEMINI_SKIP_THOUGHT_SIGNATURE = 'skip_thought_signature_validator'
const GEMINI_SCHEMA_META = new Set([
  '$schema', '$id', '$comment', '$defs', 'definitions', 'additionalProperties', '$vocabulary', 'examples',
])
const OFF_EFFORTS = new Set(['none', 'off', 'disabled'])
const ROLES = new Set(['system', 'developer', 'user', 'assistant', 'tool'])
const DEFAULT_ANTHROPIC_MAX_TOKENS = 8192

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clone(value) {
  return structuredClone(value)
}

function validateRequest(protocol, options) {
  if (!isRecord(options)) fail('INVALID_REQUEST', 'GenerateOptions must be an object')
  if (typeof options.model !== 'string' || options.model.trim() === '') {
    fail('INVALID_REQUEST', 'GenerateOptions.model must be a non-empty string')
  }
  if (options.messages !== undefined && !Array.isArray(options.messages)) {
    fail('INVALID_REQUEST', 'GenerateOptions.messages must be an array')
  }
  for (const message of options.messages ?? []) {
    if (!isRecord(message) || !ROLES.has(message.role)) {
      fail('INVALID_REQUEST', 'Each message must be an object with a supported role')
    }
    if (message.content !== undefined && !Array.isArray(message.content)) {
      fail('INVALID_REQUEST', 'Each message.content must be an array of content blocks')
    }
  }
  if (options.system !== undefined && typeof options.system !== 'string') {
    fail('INVALID_REQUEST', 'GenerateOptions.system must be a string')
  }
  if (options.tools !== undefined && !Array.isArray(options.tools)) {
    fail('INVALID_REQUEST', 'GenerateOptions.tools must be an array')
  }
  if (options.temperature !== undefined
    && (typeof options.temperature !== 'number' || !Number.isFinite(options.temperature))) {
    fail('INVALID_REQUEST', 'GenerateOptions.temperature must be a finite number')
  }
  if (options.maxTokens !== undefined
    && (!Number.isInteger(options.maxTokens) || options.maxTokens <= 0)) {
    fail('INVALID_REQUEST', 'GenerateOptions.maxTokens must be a positive integer')
  }
  if (options.stop !== undefined
    && (!Array.isArray(options.stop) || options.stop.some(value => typeof value !== 'string'))) {
    fail('INVALID_REQUEST', 'GenerateOptions.stop must be an array of strings')
  }
  requestedEffort(protocol, options)
}

function requestedEffort(protocol, options) {
  const raw = options.reasoningEffort
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') fail('INVALID_REQUEST', 'GenerateOptions.reasoningEffort must be a string')
  const normalized = raw.trim().toLowerCase()
  if (normalized === '') return undefined
  const effort = OFF_EFFORTS.has(normalized) ? 'none' : normalized
  if (!reasoningEfforts[protocol].includes(effort)) {
    fail('UNSUPPORTED_REASONING_EFFORT', `${protocol} does not support reasoning effort ${JSON.stringify(raw)}`)
  }
  return effort
}

function blocksOf(message) {
  return Array.isArray(message.content) ? message.content : []
}

function unsupportedMedia(protocol, kind, mediaType, context) {
  const mime = typeof mediaType === 'string' && mediaType !== '' ? ` ${mediaType}` : ''
  fail('UNSUPPORTED_MEDIA', `${context}: ${protocol} cannot encode ${kind}${mime}`)
}

function readMedia(protocol, block, context) {
  const kind = block.type
  const allowed = mediaFormats[protocol]?.[kind]
  if (!Array.isArray(allowed)) unsupportedMedia(protocol, kind, block.mediaType, context)
  const mediaType = typeof block.mediaType === 'string' ? block.mediaType.trim().toLowerCase() : ''
  if (!allowed.includes(mediaType)) unsupportedMedia(protocol, kind, mediaType || block.mediaType, context)
  if (typeof block.data !== 'string' || block.data === ''
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(block.data) || block.data.length % 4 === 1) {
    fail('INVALID_MEDIA', `${context}: ${kind} data must be a non-empty pure base64 string`)
  }
  return { kind, mediaType, data: block.data }
}

function dataUrl(media) {
  return `data:${media.mediaType};base64,${media.data}`
}

function assertNotFile(block, context) {
  if (block.type === 'file' || block.attachment !== undefined) {
    fail('UNSUPPORTED_MEDIA', `${context}: file blocks cannot be sent as media; supply raw base64 image/audio/video`)
  }
}

function systemTextOf(protocol, message) {
  const parts = []
  for (const block of blocksOf(message)) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, `${protocol} system message`)
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      const text = block.text.trim()
      if (text !== '') parts.push(text)
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Tool lifecycle control blocks are not model-facing text.
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      unsupportedMedia(protocol, block.type, block.mediaType, `${protocol} system message`)
    } else {
      fail('UNSUPPORTED_BLOCK', `${protocol} system message cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  return parts.join('\n\n')
}

function leadingInstructionEnd(messages) {
  let end = 0
  while (end < messages.length && (messages[end].role === 'system' || messages[end].role === 'developer')) end += 1
  return end
}

function firstNonEmptyString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value !== '') return value
  }
  return ''
}

function toolResultOf(message) {
  const content = blocksOf(message)
  const embedded = content.find(block => isRecord(block) && block.type === 'tool-result')
  if (message.role === 'tool') {
    const toolCallId = firstNonEmptyString(message.toolCallId, message.source?.callId, embedded?.toolCallId)
    if (toolCallId === '') fail('INVALID_REQUEST', 'Tool message is missing its toolCallId')
    const resultContent = embedded !== undefined
      ? (Array.isArray(embedded.content) ? embedded.content
        : typeof embedded.content === 'string' ? [{ type: 'text', text: embedded.content }] : [])
      : content
    return {
      toolCallId,
      isError: message.isError === true || embedded?.isError === true,
      content: resultContent,
    }
  }
  if (embedded !== undefined) {
    const toolCallId = firstNonEmptyString(message.toolCallId, message.source?.callId, embedded.toolCallId)
    if (toolCallId === '') fail('INVALID_REQUEST', 'Embedded tool-result block is missing toolCallId')
    return {
      toolCallId,
      isError: message.isError === true || embedded.isError === true,
      content: Array.isArray(embedded.content) ? embedded.content
        : typeof embedded.content === 'string' ? [{ type: 'text', text: embedded.content }] : [],
    }
  }
  return undefined
}

function toolCallFields(block, context) {
  const id = block.id === undefined || block.id === null ? '' : String(block.id)
  if (id === '') fail('INVALID_REQUEST', `${context}: tool-call block is missing id`)
  if (typeof block.name !== 'string' || block.name === '') {
    fail('INVALID_REQUEST', `${context}: tool-call block is missing name`)
  }
  return { id, name: block.name }
}

function argumentsText(value) {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return '{}'
  try {
    const encoded = JSON.stringify(value)
    return encoded === undefined ? '{}' : encoded
  } catch {
    return '{}'
  }
}

/** Anthropic/Gemini need a JSON object; an unparseable legacy argument becomes {}. */
function argumentsObject(value) {
  if (value === undefined || value === null) return {}
  let parsed = value
  if (typeof value === 'string') {
    if (value.trim() === '') return {}
    try {
      parsed = JSON.parse(value)
    } catch {
      return {}
    }
  }
  return isRecord(parsed) ? clone(parsed) : {}
}

function textOfMessage(message) {
  const parts = []
  for (const block of blocksOf(message)) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    if (block.type === 'text' && typeof block.text === 'string' && block.text !== '') parts.push(block.text)
  }
  return parts.join('\n')
}

function readTool(tool, index) {
  if (!isRecord(tool)) fail('INVALID_REQUEST', `tools[${index}] must be an object`)
  if (typeof tool.name !== 'string' || tool.name === '') {
    fail('INVALID_REQUEST', `tools[${index}].name must be a non-empty string`)
  }
  if (tool.description !== undefined && typeof tool.description !== 'string') {
    fail('INVALID_REQUEST', `tools[${index}].description must be a string`)
  }
  if (!isRecord(tool.parameters)) {
    fail('INVALID_REQUEST', `tools[${index}].parameters must be a JSON Schema object`)
  }
  return {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }
}

function readTools(options) {
  return (options.tools ?? []).map((tool, index) => readTool(tool, index))
}

// ---------------------------------------------------------------------------
// Replay metadata.  The streams worker stores provider-native material on an
// assistant message's source.replayState; DSH's public core blocks carry no
// signatures.  Replay data is only consumed when it belongs to this protocol.
// ---------------------------------------------------------------------------

function replayStateOf(message) {
  const state = message.source?.replayState
  return isRecord(state) ? state : undefined
}

function replayProtocol(state) {
  if (!isRecord(state)) return undefined
  const protocol = state.protocol ?? (isRecord(state.response) ? state.response.protocol : undefined)
  return typeof protocol === 'string' ? protocol : undefined
}

function replayFor(message, protocol) {
  const state = replayStateOf(message)
  if (state === undefined) return undefined
  const found = replayProtocol(state)
  if (found !== undefined && found !== protocol) return undefined
  return state
}

function responseOf(state) {
  return isRecord(state?.response) ? state.response : undefined
}

// ---------------------------------------------------------------------------
// Chat Completions
// ---------------------------------------------------------------------------

function chatMediaPart(block, context) {
  const media = readMedia('chat', block, context)
  if (media.kind === 'image') return { type: 'image_url', image_url: { url: dataUrl(media) } }
  if (media.kind === 'audio') {
    const format = CHAT_AUDIO_FORMATS[media.mediaType]
    if (format === undefined) unsupportedMedia('chat', 'audio', media.mediaType, context)
    return { type: 'input_audio', input_audio: { data: media.data, format } }
  }
  return { type: 'video_url', video_url: { url: dataUrl(media) } }
}

function chatUserContent(message) {
  const parts = []
  for (const block of blocksOf(message)) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'chat user message')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') parts.push({ type: 'text', text: block.text })
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      parts.push(chatMediaPart(block, 'chat user message'))
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Control blocks are not conversation content.
    } else {
      fail('UNSUPPORTED_BLOCK', `chat user message cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  if (parts.length === 0) return undefined
  if (parts.every(part => part.type === 'text')) return parts.map(part => part.text).join('\n')
  return parts
}

function chatAssistantMessage(message) {
  const state = replayFor(message, 'chat')
  const aligned = state !== undefined && Array.isArray(state.blocks) ? state.blocks : []
  let replayedReasoning
  if (state !== undefined) {
    const candidate = state.reasoningContent ?? responseOf(state)?.reasoningContent ?? state.reasoning_content
    if (typeof candidate === 'string') replayedReasoning = candidate
  }
  const textParts = []
  const reasoningParts = []
  const toolCalls = []
  let sawReasoning = false
  const blocks = blocksOf(message)
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'chat assistant history')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') textParts.push(block.text)
    } else if (block.type === 'reasoning') {
      sawReasoning = true
      reasoningParts.push(typeof block.text === 'string' ? block.text : '')
    } else if (block.type === 'tool-call') {
      const { id, name } = toolCallFields(block, 'chat assistant history')
      const toolCall = { id, type: 'function', function: { name, arguments: argumentsText(block.arguments) } }
      // Some OpenAI-compatible gateways return Google thought signatures on
      // Chat tool calls.  Streams preserves them in aligned replay metadata.
      const meta = isRecord(aligned[index]) ? aligned[index] : undefined
      const signature = typeof meta?.thoughtSignature === 'string' && meta.thoughtSignature !== ''
        ? meta.thoughtSignature : undefined
      if (isRecord(meta?.extraContent)) {
        const extra = clone(meta.extraContent)
        if (signature !== undefined) {
          const google = isRecord(extra.google) ? { ...extra.google } : {}
          if (google.thought_signature === undefined && google.thoughtSignature === undefined) {
            google.thought_signature = signature
          }
          extra.google = google
        }
        toolCall.extra_content = extra
      } else if (signature !== undefined) {
        toolCall.extra_content = { google: { thought_signature: signature } }
      }
      toolCalls.push(toolCall)
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      unsupportedMedia('chat', block.type, block.mediaType, 'chat assistant history')
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Control blocks are not conversation content.
    } else {
      fail('UNSUPPORTED_BLOCK', `chat assistant history cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  const reasoning = replayedReasoning !== undefined ? replayedReasoning
    : sawReasoning ? reasoningParts.join('\n') : undefined
  const text = textParts.join('\n')
  if (text === '' && toolCalls.length === 0 && reasoning === undefined) return undefined
  const encoded = { role: 'assistant', content: text }
  if (toolCalls.length > 0) encoded.tool_calls = toolCalls
  if (reasoning !== undefined) encoded.reasoning_content = reasoning
  return encoded
}

function chatToolMessage(result) {
  let text = ''
  const mediaParts = []
  for (const block of result.content) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'chat tool result')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      text += (text === '' ? '' : '\n') + block.text
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      mediaParts.push(chatMediaPart(block, 'chat tool result'))
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Ignore control blocks.
    } else {
      fail('UNSUPPORTED_BLOCK', `chat tool result cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  return {
    message: { role: 'tool', tool_call_id: result.toolCallId, content: text },
    mediaParts,
  }
}

function chatTools(options) {
  return readTools(options).map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      ...(tool.description !== undefined ? { description: tool.description } : {}),
      parameters: clone(tool.parameters),
    },
  }))
}

function encodeChat(options) {
  const messages = []
  const system = options.system?.trim()
  if (system !== undefined && system !== '') messages.push({ role: 'system', content: system })
  // Chat cannot attach media to a role:"tool" message.  Media from a run of
  // consecutive tool results is forwarded in one follow-up user message after
  // the run, so every tool message stays directly after the assistant call.
  let pendingMedia = []
  const flushMedia = () => {
    if (pendingMedia.length === 0) return
    messages.push({ role: 'user', content: [{ type: 'text', text: 'Media returned by tool results.' }, ...pendingMedia] })
    pendingMedia = []
  }
  for (const message of options.messages ?? []) {
    const result = toolResultOf(message)
    if (result !== undefined) {
      const { message: toolMessage, mediaParts } = chatToolMessage(result)
      messages.push(toolMessage)
      pendingMedia.push(...mediaParts)
      continue
    }
    flushMedia()
    if (message.role === 'system' || message.role === 'developer') {
      const text = systemTextOf('chat', message)
      if (text !== '') messages.push({ role: 'system', content: text })
    } else if (message.role === 'assistant') {
      const encoded = chatAssistantMessage(message)
      if (encoded !== undefined) messages.push(encoded)
    } else {
      const content = chatUserContent(message)
      if (content !== undefined) messages.push({ role: 'user', content })
    }
  }
  flushMedia()
  const tools = chatTools(options)
  const body = { model: options.model, messages, stream: true }
  if (tools.length > 0) {
    body.tools = tools
    body.tool_choice = 'auto'
  }
  if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens
  if (options.temperature !== undefined) body.temperature = options.temperature
  if (options.stop !== undefined && options.stop.length > 0) body.stop = options.stop
  const effort = requestedEffort('chat', options)
  if (effort !== undefined) body.reasoning_effort = effort
  if (typeof options.promptCacheKey === 'string' && options.promptCacheKey !== '') body.prompt_cache_key = options.promptCacheKey
  return { path: '/v1/chat/completions', body }
}

// ---------------------------------------------------------------------------
// OpenAI Responses
// ---------------------------------------------------------------------------

function responsesUserContent(message) {
  const parts = []
  for (const block of blocksOf(message)) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'responses user message')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') parts.push({ type: 'input_text', text: block.text })
    } else if (block.type === 'image') {
      const media = readMedia('responses', block, 'responses user message')
      parts.push({ type: 'input_image', image_url: dataUrl(media) })
    } else if (block.type === 'audio' || block.type === 'video') {
      unsupportedMedia('responses', block.type, block.mediaType, 'responses user message')
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Control blocks are not conversation content.
    } else {
      fail('UNSUPPORTED_BLOCK', `responses user message cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  if (parts.length === 0) return undefined
  if (parts.every(part => part.type === 'input_text')) return parts.map(part => part.text).join('\n')
  return parts
}

function responsesToolOutput(result) {
  const textParts = []
  const imageParts = []
  for (const block of result.content) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'responses tool result')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') textParts.push(block.text)
    } else if (block.type === 'image') {
      const media = readMedia('responses', block, 'responses tool result')
      imageParts.push({ type: 'input_image', image_url: dataUrl(media) })
    } else if (block.type === 'audio' || block.type === 'video') {
      unsupportedMedia('responses', block.type, block.mediaType, 'responses tool result')
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Ignore control blocks.
    } else {
      fail('UNSUPPORTED_BLOCK', `responses tool result cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  let output
  if (imageParts.length > 0) {
    output = [...textParts.map(text => ({ type: 'input_text', text })), ...imageParts]
  } else {
    output = textParts.join('\n')
  }
  return { type: 'function_call_output', call_id: result.toolCallId, output }
}

function responsesReplayItems(message) {
  const state = replayFor(message, 'responses')
  if (state === undefined) return undefined
  for (const candidate of [state.outputItems, responseOf(state)?.outputItems]) {
    if (Array.isArray(candidate) && candidate.some(isRecord)) return clone(candidate.filter(isRecord))
  }
  return undefined
}

function appendResponsesAssistant(input, message) {
  const rawItems = responsesReplayItems(message)
  if (rawItems !== undefined) {
    input.push(...rawItems)
    return
  }
  const state = replayFor(message, 'responses')
  const aligned = state !== undefined && Array.isArray(state.blocks) ? state.blocks : []
  const blocks = blocksOf(message)
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'responses assistant history')
    const meta = isRecord(aligned[index]) ? aligned[index] : undefined
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') input.push({ role: 'assistant', content: block.text })
    } else if (block.type === 'reasoning') {
      // Reasoning items are only replayable with their encrypted/raw material.
      if (isRecord(meta?.raw)) {
        const raw = clone(meta.raw)
        if (typeof meta.encryptedContent === 'string' && meta.encryptedContent !== ''
          && raw.encrypted_content === undefined) {
          raw.encrypted_content = meta.encryptedContent
        }
        input.push(raw)
      }
    } else if (block.type === 'tool-call') {
      if (isRecord(meta?.raw)) {
        input.push(clone(meta.raw))
      } else {
        const { id, name } = toolCallFields(block, 'responses assistant history')
        input.push({ type: 'function_call', call_id: id, name, arguments: argumentsText(block.arguments) })
      }
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      unsupportedMedia('responses', block.type, block.mediaType, 'responses assistant history')
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Control blocks are not conversation content.
    } else {
      fail('UNSUPPORTED_BLOCK', `responses assistant history cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
}

function responsesTools(options) {
  return readTools(options).map(tool => ({
    type: 'function',
    name: tool.name,
    ...(tool.description !== undefined ? { description: tool.description } : {}),
    parameters: clone(tool.parameters),
  }))
}

// Some Responses-compatible gateways attach their own `synthetic` marker to
// replayed history items. It is transport metadata, not part of OpenAI's
// Responses input schema, so forwarding it makes the next turn fail with
// "Unknown parameter: input[n].synthetic".
function stripSyntheticMarkers(value) {
  if (Array.isArray(value)) {
    value.forEach(stripSyntheticMarkers)
  } else if (isRecord(value)) {
    delete value.synthetic
    Object.values(value).forEach(stripSyntheticMarkers)
  }
  return value
}

function encodeResponses(options) {
  const messages = options.messages ?? []
  const leadingEnd = leadingInstructionEnd(messages)
  const instructionParts = []
  if (options.system !== undefined && options.system.trim() !== '') instructionParts.push(options.system.trim())
  for (let index = 0; index < leadingEnd; index += 1) {
    const text = systemTextOf('responses', messages[index])
    if (text !== '') instructionParts.push(text)
  }
  const instructions = instructionParts.join('\n\n')
  const input = []
  for (let index = leadingEnd; index < messages.length; index += 1) {
    const message = messages[index]
    const result = toolResultOf(message)
    if (result !== undefined) {
      input.push(responsesToolOutput(result))
    } else if (message.role === 'system' || message.role === 'developer') {
      const text = systemTextOf('responses', message)
      if (text !== '') input.push({ role: message.role === 'developer' ? 'developer' : 'system', content: text })
    } else if (message.role === 'assistant') {
      appendResponsesAssistant(input, message)
    } else {
      const content = responsesUserContent(message)
      if (content !== undefined) input.push({ role: 'user', content })
    }
  }
  const tools = responsesTools(options)
  const body = { model: options.model, input: stripSyntheticMarkers(input), stream: true }
  if (instructions !== '') body.instructions = instructions
  if (tools.length > 0) {
    body.tools = tools
    body.tool_choice = 'auto'
  }
  if (options.maxTokens !== undefined) body.max_output_tokens = options.maxTokens
  if (options.temperature !== undefined) body.temperature = options.temperature
  const effort = requestedEffort('responses', options)
  if (effort !== undefined) {
    body.reasoning = { effort }
    if (effort !== 'none') body.include = ['reasoning.encrypted_content']
  }
  if (typeof options.promptCacheKey === 'string' && options.promptCacheKey !== '') body.prompt_cache_key = options.promptCacheKey
  // Responses has no stop-sequence parameter; GenerateOptions.stop is not sent.
  return { path: '/v1/responses', body }
}

// ---------------------------------------------------------------------------
// Anthropic Messages
// ---------------------------------------------------------------------------

function anthropicImageBlock(block, context) {
  const media = readMedia('anthropic', block, context)
  return { type: 'image', source: { type: 'base64', media_type: media.mediaType, data: media.data } }
}

function anthropicReplayBlocks(message) {
  const state = replayFor(message, 'anthropic')
  if (state === undefined || !Array.isArray(state.blocks)) return undefined
  const blocks = state.blocks.filter(isRecord)
  return blocks.length > 0 ? clone(blocks) : undefined
}

function anthropicAssistantBlocks(message) {
  const raw = anthropicReplayBlocks(message)
  if (raw !== undefined) return raw
  const blocks = []
  for (const block of blocksOf(message)) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'anthropic assistant history')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') blocks.push({ type: 'text', text: block.text })
    } else if (block.type === 'reasoning') {
      if (typeof block.signature === 'string' && block.signature !== '') {
        blocks.push({ type: 'thinking', thinking: typeof block.text === 'string' ? block.text : '', signature: block.signature })
      }
    } else if (block.type === 'tool-call') {
      const { id, name } = toolCallFields(block, 'anthropic assistant history')
      blocks.push({ type: 'tool_use', id, name, input: argumentsObject(block.arguments) })
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      unsupportedMedia('anthropic', block.type, block.mediaType, 'anthropic assistant history')
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Control blocks are not conversation content.
    } else {
      fail('UNSUPPORTED_BLOCK', `anthropic assistant history cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  return blocks
}

function anthropicUserBlocks(message) {
  const blocks = []
  for (const block of blocksOf(message)) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'anthropic user message')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') blocks.push({ type: 'text', text: block.text })
    } else if (block.type === 'image') {
      blocks.push(anthropicImageBlock(block, 'anthropic user message'))
    } else if (block.type === 'audio' || block.type === 'video') {
      unsupportedMedia('anthropic', block.type, block.mediaType, 'anthropic user message')
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Control blocks are not conversation content.
    } else {
      fail('UNSUPPORTED_BLOCK', `anthropic user message cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  return blocks
}

function anthropicToolResultBlock(result) {
  const parts = []
  for (const block of result.content) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'anthropic tool result')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') parts.push({ type: 'text', text: block.text })
    } else if (block.type === 'image') {
      parts.push(anthropicImageBlock(block, 'anthropic tool result'))
    } else if (block.type === 'audio' || block.type === 'video') {
      unsupportedMedia('anthropic', block.type, block.mediaType, 'anthropic tool result')
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Ignore control blocks.
    } else {
      fail('UNSUPPORTED_BLOCK', `anthropic tool result cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  const content = parts.length === 0 ? ''
    : parts.every(part => part.type === 'text') ? parts.map(part => part.text).join('\n')
      : parts
  return {
    type: 'tool_result',
    tool_use_id: result.toolCallId,
    content,
    ...(result.isError ? { is_error: true } : {}),
  }
}

function anthropicTools(options) {
  return readTools(options).map(tool => ({
    name: tool.name,
    ...(tool.description !== undefined ? { description: tool.description } : {}),
    input_schema: clone(tool.parameters),
  }))
}

// Newer Claude generations use adaptive thinking and reject either
// thinking.budget_tokens or thinking.type=disabled. Keep older budget-based
// models on their existing wire format.
function isAdaptiveAnthropicModel(model) {
  const id = typeof model === 'string'
    ? model.replace(/\s*\([\d.]+x\)$/i, '').trim().toLowerCase().split('/').at(-1)
    : ''
  const match = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:[-.](\d+))?/.exec(id)
  if (match === null) return false
  const major = Number(match[2])
  const minor = Number(match[3] ?? 0)
  if (match[1] === 'haiku' || match[1] === 'fable') return major >= 5
  return major > 4 || (major === 4 && minor >= 6)
}

function anthropicThinking(options, effort) {
  const adaptive = isAdaptiveAnthropicModel(options.model)
  if (adaptive) {
    const maxTokens = options.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS
    if (effort === undefined || effort === 'none') {
      return { maxTokens, thinking: undefined, outputConfig: undefined, adaptive }
    }
    // Minimal is not an adaptive effort level; use the nearest supported one.
    const adaptiveEffort = effort === 'minimal' ? 'low' : effort
    return {
      maxTokens,
      thinking: { type: 'adaptive', display: 'summarized' },
      outputConfig: { effort: adaptiveEffort },
      adaptive,
    }
  }
  let maxTokens = options.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS
  let thinking
  if (effort !== undefined) {
    if (effort === 'none') {
      thinking = { type: 'disabled' }
    } else {
      let budget = ANTHROPIC_THINKING_BUDGETS[effort]
      if (options.maxTokens !== undefined) {
        if (options.maxTokens <= 2048) {
          fail('INVALID_REQUEST', 'Anthropic thinking requires maxTokens greater than 2048 to leave room for the answer')
        }
        // Keep the caller's max_tokens and leave at least 1024 tokens for the
        // visible answer; a larger mapped effort budget is clamped to fit.
        budget = Math.min(budget, options.maxTokens - 1024)
      } else if (budget >= maxTokens) {
        maxTokens = budget + 4096
      }
      thinking = { type: 'enabled', budget_tokens: budget }
    }
  }
  return { maxTokens, thinking, adaptive }
}

function encodeAnthropic(options) {
  const source = options.messages ?? []
  const leadingEnd = leadingInstructionEnd(source)
  const systemParts = []
  if (options.system !== undefined && options.system.trim() !== '') systemParts.push(options.system.trim())
  for (let index = 0; index < leadingEnd; index += 1) {
    const text = systemTextOf('anthropic', source[index])
    if (text !== '') systemParts.push(text)
  }
  const system = systemParts.join('\n\n')
  const messages = []
  const pushMessage = (role, blocks) => {
    if (blocks.length === 0) return
    const last = messages[messages.length - 1]
    if (last !== undefined && last.role === role) last.content.push(...blocks)
    else messages.push({ role, content: [...blocks] })
  }
  for (let index = leadingEnd; index < source.length; index += 1) {
    const message = source[index]
    const result = toolResultOf(message)
    if (result !== undefined) {
      pushMessage('user', [anthropicToolResultBlock(result)])
    } else if (message.role === 'system' || message.role === 'developer') {
      const text = systemTextOf('anthropic', message)
      if (text !== '') pushMessage('user', [{ type: 'text', text: `<system-reminder>\n${text}\n</system-reminder>` }])
    } else if (message.role === 'assistant') {
      pushMessage('assistant', anthropicAssistantBlocks(message))
    } else {
      pushMessage('user', anthropicUserBlocks(message))
    }
  }
  const tools = anthropicTools(options)
  const effort = requestedEffort('anthropic', options)
  const { maxTokens, thinking, outputConfig, adaptive } = anthropicThinking(options, effort)
  const cacheKey = typeof options.anthropicCacheKey === 'string' && options.anthropicCacheKey !== '' ? options.anthropicCacheKey : ''
  const body = { model: options.model, max_tokens: maxTokens, stream: true, messages }
  if (system !== '') body.system = cacheKey ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system
  if (tools.length > 0) {
    if (cacheKey) tools[tools.length - 1].cache_control = { type: 'ephemeral' }
    body.tools = tools
    body.tool_choice = { type: 'auto' }
  }
  if (cacheKey) {
    // Cache the newest usable prefix block on the final user turn. System and
    // tools carry the other breakpoints, matching Anthropic's recommended
    // immutable-prefix ordering (tools -> system -> conversation).
    const lastMessage = messages[messages.length - 1]
    if (lastMessage?.role === 'user') {
      for (let index = lastMessage.content.length - 1; index >= 0; index -= 1) {
        const block = lastMessage.content[index]
        if (block && ['text', 'image', 'tool_result'].includes(block.type)) {
          block.cache_control = { type: 'ephemeral' }
          break
        }
      }
    }
    body.metadata = { user_id: cacheKey }
  }
  if (options.temperature !== undefined && !adaptive && thinking?.type !== 'enabled') body.temperature = options.temperature
  if (options.stop !== undefined && options.stop.length > 0) body.stop_sequences = options.stop
  if (thinking !== undefined) body.thinking = thinking
  if (outputConfig !== undefined) body.output_config = outputConfig
  return { path: '/v1/messages', body }
}

// ---------------------------------------------------------------------------
// Gemini generateContent
// ---------------------------------------------------------------------------

function geminiInlineData(block, context) {
  const media = readMedia('gemini', block, context)
  return { inlineData: { mimeType: media.mediaType, data: media.data } }
}

function geminiReplayParts(message) {
  const state = replayFor(message, 'gemini')
  if (state === undefined) return undefined
  for (const candidate of [state.parts, responseOf(state)?.parts]) {
    if (Array.isArray(candidate) && candidate.some(isRecord)) return clone(candidate.filter(isRecord))
  }
  return undefined
}

function geminiSignatureOf(block, meta) {
  for (const candidate of [meta?.thoughtSignature, block.thoughtSignature, block.signature]) {
    if (typeof candidate === 'string' && candidate !== '') return candidate
  }
  return undefined
}

function registerGeminiCalls(parts, names, emittedIds) {
  for (const part of parts) {
    if (!isRecord(part) || !isRecord(part.functionCall)) continue
    const call = part.functionCall
    if (typeof call.name === 'string' && call.name !== ''
      && typeof call.id === 'string' && call.id !== '') {
      names.set(call.id, call.name)
      emittedIds.add(call.id)
    }
  }
}

function geminiAssistantParts(message, names, emittedIds) {
  const blocks = blocksOf(message)
  for (const block of blocks) {
    if (isRecord(block) && block.type === 'tool-call') {
      const { id, name } = toolCallFields(block, 'gemini assistant history')
      names.set(id, name)
    }
  }
  const rawParts = geminiReplayParts(message)
  const parts = []
  if (rawParts !== undefined) {
    parts.push(...rawParts)
  } else {
    const state = replayFor(message, 'gemini')
    const aligned = state !== undefined && Array.isArray(state.blocks) ? state.blocks : []
    for (let index = 0; index < blocks.length; index += 1) {
      const block = blocks[index]
      if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
      assertNotFile(block, 'gemini assistant history')
      const meta = isRecord(aligned[index]) ? aligned[index] : undefined
      const raw = meta !== undefined && isRecord(meta.raw) ? meta.raw
        : meta !== undefined && Array.isArray(meta.rawParts) ? meta.rawParts.find(isRecord) : undefined
      if (raw !== undefined && (block.type === 'text' || block.type === 'reasoning' || block.type === 'tool-call')) {
        parts.push(clone(raw))
        continue
      }
      if (block.type === 'text') {
        if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
        if (block.text !== '') parts.push({ text: block.text })
      } else if (block.type === 'reasoning') {
        const signature = geminiSignatureOf(block, meta)
        if (signature !== undefined) {
          parts.push({
            text: typeof block.text === 'string' ? block.text : '',
            thought: true,
            thoughtSignature: signature,
          })
        }
      } else if (block.type === 'tool-call') {
        const { id, name } = toolCallFields(block, 'gemini assistant history')
        const signature = geminiSignatureOf(block, meta) ?? GEMINI_SKIP_THOUGHT_SIGNATURE
        parts.push({
          functionCall: { name, args: argumentsObject(block.arguments), id },
          thoughtSignature: signature,
        })
        names.set(id, name)
        emittedIds.add(id)
      } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
        parts.push(geminiInlineData(block, 'gemini assistant history'))
      } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
        // Control blocks are not conversation content.
      } else {
        fail('UNSUPPORTED_BLOCK', `gemini assistant history cannot encode block type ${JSON.stringify(block.type)}`)
      }
    }
  }
  registerGeminiCalls(parts, names, emittedIds)
  return parts
}

function geminiUserParts(message) {
  const parts = []
  for (const block of blocksOf(message)) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'gemini user message')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') parts.push({ text: block.text })
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      parts.push(geminiInlineData(block, 'gemini user message'))
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Control blocks are not conversation content.
    } else {
      fail('UNSUPPORTED_BLOCK', `gemini user message cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  return parts
}

function geminiFunctionResponsePayload(text, isError) {
  if (isError) return { error: text === '' ? 'Tool execution failed' : text }
  if (text !== '') {
    try {
      const parsed = JSON.parse(text)
      if (isRecord(parsed)) return parsed
    } catch {
      // Plain text is wrapped below.
    }
  }
  return { result: text }
}

function geminiToolResultParts(result, names, emittedIds) {
  const textParts = []
  const mediaParts = []
  for (const block of result.content) {
    if (!isRecord(block)) fail('UNSUPPORTED_BLOCK', 'Content blocks must be objects')
    assertNotFile(block, 'gemini tool result')
    if (block.type === 'text') {
      if (typeof block.text !== 'string') fail('UNSUPPORTED_BLOCK', 'Text block text must be a string')
      if (block.text !== '') textParts.push(block.text)
    } else if (block.type === 'image' || block.type === 'audio' || block.type === 'video') {
      mediaParts.push(geminiInlineData(block, 'gemini tool result'))
    } else if (block.type === 'tool-addition' || block.type === 'tool-removal') {
      // Ignore control blocks.
    } else {
      fail('UNSUPPORTED_BLOCK', `gemini tool result cannot encode block type ${JSON.stringify(block.type)}`)
    }
  }
  const name = names.get(result.toolCallId)
  if (typeof name !== 'string' || name === '') {
    fail('UNKNOWN_TOOL_CALL', `Gemini functionResponse has no matching functionCall for call ${JSON.stringify(result.toolCallId)}`)
  }
  const functionResponse = {
    name,
    response: geminiFunctionResponsePayload(textParts.join('\n'), result.isError),
  }
  if (emittedIds.has(result.toolCallId)) functionResponse.id = result.toolCallId
  if (mediaParts.length > 0) functionResponse.parts = mediaParts
  return [{ functionResponse }]
}

const GEMINI_META_KEYS = GEMINI_SCHEMA_META

/**
 * Gemini function declarations accept an OpenAPI subset of JSON Schema.  Drop
 * meta keywords and inline local $ref targets so a DSH tool schema survives.
 */
function geminiParameters(parameters) {
  if (!isRecord(parameters)) fail('INVALID_REQUEST', 'Tool parameters must be a JSON Schema object')
  const activeRefs = new Set()
  const resolvePointer = (ref) => {
    let current = parameters
    for (const rawPart of ref.slice(2).split('/')) {
      const part = rawPart.replaceAll('~1', '/').replaceAll('~0', '~')
      if (Array.isArray(current)) {
        if (!/^(0|[1-9]\d*)$/.test(part)) return undefined
        current = current[Number(part)]
      } else if (isRecord(current)) {
        if (!Object.hasOwn(current, part)) return undefined
        current = current[part]
      } else {
        return undefined
      }
    }
    return current
  }
  const visit = (node) => {
    if (Array.isArray(node)) return node.map(visit)
    if (!isRecord(node)) return node
    if (typeof node.$ref === 'string') {
      const ref = node.$ref
      if (!ref.startsWith('#/')) fail('UNSUPPORTED_TOOL_SCHEMA', `Gemini tool schema cannot resolve $ref ${JSON.stringify(ref)}`)
      if (activeRefs.has(ref)) fail('UNSUPPORTED_TOOL_SCHEMA', `Gemini tool schema has recursive $ref ${JSON.stringify(ref)}`)
      const target = resolvePointer(ref)
      if (target === undefined) fail('UNSUPPORTED_TOOL_SCHEMA', `Gemini tool schema has unresolved $ref ${JSON.stringify(ref)}`)
      activeRefs.add(ref)
      const merged = { ...target }
      for (const [key, value] of Object.entries(node)) {
        if (key !== '$ref') merged[key] = value
      }
      const resolved = visit(merged)
      activeRefs.delete(ref)
      return resolved
    }
    const result = {}
    for (const [key, value] of Object.entries(node)) {
      if (GEMINI_META_KEYS.has(key)) continue
      result[key] = visit(value)
    }
    if (result.const !== undefined) {
      if (result.enum === undefined) result.enum = [result.const]
      delete result.const
    }
    if (Array.isArray(result.enum) && result.type === undefined) {
      const types = new Set(result.enum.map((value) => {
        if (value === null) return 'null'
        if (Array.isArray(value)) return 'array'
        if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
        if (typeof value === 'string') return 'string'
        if (typeof value === 'boolean') return 'boolean'
        return undefined
      }).filter(Boolean))
      if (types.size === 1) result.type = types.values().next().value
    }
    return result
  }
  return visit(parameters)
}

function geminiDeclarations(options) {
  return readTools(options).map(tool => ({
    name: tool.name,
    ...(tool.description !== undefined ? { description: tool.description } : {}),
    parameters: geminiParameters(tool.parameters),
  }))
}

function geminiModelResource(model) {
  const trimmed = model.trim().replace(/^models\//, '')
  if (trimmed === '') fail('INVALID_REQUEST', 'GenerateOptions.model must name a Gemini model')
  return trimmed.split('/').map(part => encodeURIComponent(part)).join('/')
}

function encodeGemini(options) {
  const source = options.messages ?? []
  const leadingEnd = leadingInstructionEnd(source)
  const systemParts = []
  if (options.system !== undefined && options.system.trim() !== '') systemParts.push(options.system.trim())
  for (let index = 0; index < leadingEnd; index += 1) {
    const text = systemTextOf('gemini', source[index])
    if (text !== '') systemParts.push(text)
  }
  const system = systemParts.join('\n\n')
  const contents = []
  const names = new Map()
  const emittedIds = new Set()
  const pushContent = (role, parts) => {
    if (parts.length === 0) return
    const last = contents[contents.length - 1]
    if (last !== undefined && last.role === role) last.parts.push(...parts)
    else contents.push({ role, parts: [...parts] })
  }
  for (let index = leadingEnd; index < source.length; index += 1) {
    const message = source[index]
    const result = toolResultOf(message)
    if (result !== undefined) {
      pushContent('user', geminiToolResultParts(result, names, emittedIds))
    } else if (message.role === 'system' || message.role === 'developer') {
      const text = systemTextOf('gemini', message)
      if (text !== '') pushContent('user', [{ text: `<system-reminder>\n${text}\n</system-reminder>` }])
    } else if (message.role === 'assistant') {
      pushContent('model', geminiAssistantParts(message, names, emittedIds))
    } else {
      pushContent('user', geminiUserParts(message))
    }
  }
  const declarations = geminiDeclarations(options)
  const body = { contents }
  if (system !== '') body.systemInstruction = { parts: [{ text: system }] }
  if (declarations.length > 0) {
    body.tools = [{ functionDeclarations: declarations }]
    body.toolConfig = { functionCallingConfig: { mode: 'AUTO' } }
  }
  const generationConfig = {}
  if (options.maxTokens !== undefined) generationConfig.maxOutputTokens = options.maxTokens
  if (options.temperature !== undefined) generationConfig.temperature = options.temperature
  if (options.stop !== undefined && options.stop.length > 0) generationConfig.stopSequences = options.stop
  const effort = requestedEffort('gemini', options)
  if (effort !== undefined) {
    generationConfig.thinkingConfig = effort === 'none'
      ? { thinkingBudget: 0 }
      : { thinkingBudget: GEMINI_THINKING_BUDGETS[effort], includeThoughts: true }
  }
  if (Object.keys(generationConfig).length > 0) body.generationConfig = generationConfig
  return {
    path: `/v1beta/models/${geminiModelResource(options.model)}:streamGenerateContent?alt=sse`,
    body,
  }
}

/**
 * Encode one fully assembled DSH GenerateOptions value for a protocol.
 *
 * @param {'chat'|'responses'|'anthropic'|'gemini'} protocol
 * @param {object} options DSH GenerateOptions with media blocks replaced by
 *   {type:'image'|'audio'|'video', mediaType, data(base64)}.
 * @returns {{path:string, body:object}}
 */
export function encodeRequest(protocol, options) {
  if (!PROTOCOL_NAMES.includes(protocol)) {
    fail('UNSUPPORTED_PROTOCOL', `Unsupported protocol ${JSON.stringify(protocol)}`)
  }
  validateRequest(protocol, options)
  switch (protocol) {
    case 'chat':
      return encodeChat(options)
    case 'responses':
      return encodeResponses(options)
    case 'anthropic':
      return encodeAnthropic(options)
    case 'gemini':
      return encodeGemini(options)
    default:
      // validateRequest above makes this unreachable.
      fail('UNSUPPORTED_PROTOCOL', `Unsupported protocol ${JSON.stringify(protocol)}`)
  }
}
