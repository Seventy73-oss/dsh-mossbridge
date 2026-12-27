import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeRequest, mediaFormats, reasoningEfforts } from '../src/encode.js'

const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03])
const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const wavBytes = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary')
const mp4Bytes = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32])
const mp4BytesB = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
const PNG = pngBytes.toString('base64')
const JPEG = jpegBytes.toString('base64')
const WAV = wavBytes.toString('base64')
const MP4 = mp4Bytes.toString('base64')
const MP4_B = mp4BytesB.toString('base64')

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

function throwsCode(fn, code) {
  assert.throws(fn, (error) => {
    assert.equal(error.code, code)
    return true
  })
}

const alpha = {
  name: 'alpha',
  description: 'Alpha tool',
  parameters: { type: 'object', properties: { x: { type: 'number' } }, required: ['x'] },
}
const beta = {
  name: 'beta',
  description: 'Beta tool',
  parameters: { type: 'object', properties: { y: { type: 'number' } }, required: ['y'] },
}

test('mediaFormats lists only encodable kinds and canonical reasoning effort ids', () => {
  assert.deepEqual(Object.keys(mediaFormats).sort(), ['anthropic', 'chat', 'gemini', 'responses'])
  assert.deepEqual(Object.keys(mediaFormats.responses), ['image'])
  assert.deepEqual(Object.keys(mediaFormats.anthropic), ['image'])
  assert.ok(mediaFormats.chat.audio.includes('audio/wav'))
  assert.ok(mediaFormats.chat.audio.includes('audio/mpeg'))
  assert.ok(mediaFormats.chat.video.includes('video/mp4'))
  assert.ok(mediaFormats.gemini.audio.includes('audio/flac'))
  assert.ok(mediaFormats.gemini.video.includes('video/mp4'))
  assert.ok(!mediaFormats.gemini.image.includes('image/svg+xml'))
  assert.equal(mediaFormats.anthropic.audio, undefined)
  assert.equal(mediaFormats.responses.audio, undefined)
  for (const protocol of ['chat', 'responses', 'anthropic', 'gemini']) {
    assert.deepEqual(reasoningEfforts[protocol], ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
  }
})

test('native prompt cache hints are opt-in: OpenAI cache keys and Anthropic ephemeral breakpoints only when provided', () => {
  const base = { model: 'cache-test', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }] }
  const chat = encodeRequest('chat', { ...base, promptCacheKey: 'session-abc' }).body
  const responses = encodeRequest('responses', { ...base, promptCacheKey: 'session-abc' }).body
  assert.equal(chat.prompt_cache_key, 'session-abc')
  assert.equal(responses.prompt_cache_key, 'session-abc')
  assert.equal('prompt_cache_key' in encodeRequest('chat', base).body, false)
  assert.equal('prompt_cache_key' in encodeRequest('responses', base).body, false)

  const cached = encodeRequest('anthropic', { ...base, system: 'Stable system', tools: [alpha, beta], anthropicCacheKey: 'session-abc' }).body
  assert.deepEqual(cached.system, [{ type: 'text', text: 'Stable system', cache_control: { type: 'ephemeral' } }])
  assert.equal('cache_control' in cached.tools[0], false)
  assert.deepEqual(cached.tools[1].cache_control, { type: 'ephemeral' })
  assert.deepEqual(cached.messages[0].content[0], { type: 'text', text: 'hello', cache_control: { type: 'ephemeral' } })
  assert.deepEqual(cached.metadata, { user_id: 'session-abc' })

  const plain = encodeRequest('anthropic', { ...base, system: 'Stable system', tools: [alpha, beta] }).body
  assert.equal(plain.system, 'Stable system')
  assert.equal(plain.metadata, undefined)
  assert.equal(plain.tools.some(tool => 'cache_control' in tool), false)
  assert.equal('cache_control' in plain.messages[0].content[0], false)
})

test('chat encodes system, history, parallel tools, raw media and reasoning replay', () => {
  const options = deepFreeze({
    provider: 'mossbridge',
    model: 'gpt-test',
    system: 'Top-level system.',
    messages: [
      { role: 'system', content: [{ type: 'text', text: 'Leading system.' }] },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Look' },
          { type: 'image', mediaType: 'image/png', data: PNG },
          { type: 'audio', mediaType: 'audio/wav', data: WAV },
          { type: 'video', mediaType: 'video/mp4', data: MP4 },
        ],
      },
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'fallback reasoning' },
          { type: 'text', text: 'Calling tools' },
          { type: 'tool-call', id: 'call_a', name: 'alpha', arguments: '{"x":1}' },
          { type: 'tool-call', id: 'call_b', name: 'beta', arguments: '{"y":2}' },
        ],
        source: {
          kind: 'model',
          provider: 'mossbridge',
          model: 'gpt-test',
          replayState: { protocol: 'chat', reasoningContent: 'captured chain', response: { protocol: 'chat', reasoningContent: 'ignored duplicate' } },
        },
      },
      { role: 'tool', toolCallId: 'call_a', content: [{ type: 'text', text: 'Result A' }] },
      {
        role: 'tool',
        toolCallId: 'call_b',
        content: [{ type: 'text', text: 'Result B' }, { type: 'image', mediaType: 'image/jpeg', data: JPEG }],
      },
      { role: 'user', content: [{ type: 'text', text: 'Final question' }] },
    ],
    tools: [alpha, beta],
    reasoningEffort: 'high',
    maxTokens: 2048,
    temperature: 0.25,
    stop: ['STOP'],
  })

  const { path, body } = encodeRequest('chat', options)
  assert.equal(path, '/v1/chat/completions')
  assert.deepEqual(Object.keys(body).sort(), ['max_tokens', 'messages', 'model', 'reasoning_effort', 'stop', 'stream', 'temperature', 'tool_choice', 'tools'])
  assert.equal(body.model, 'gpt-test')
  assert.equal(body.stream, true)
  assert.equal(body.max_tokens, 2048)
  assert.equal(body.reasoning_effort, 'high')
  assert.equal(body.temperature, 0.25)
  assert.deepEqual(body.stop, ['STOP'])
  assert.equal(body.tool_choice, 'auto')
  assert.deepEqual(body.tools, [
    { type: 'function', function: { name: 'alpha', description: 'Alpha tool', parameters: alpha.parameters } },
    { type: 'function', function: { name: 'beta', description: 'Beta tool', parameters: beta.parameters } },
  ])
  assert.deepEqual(body.messages.map(item => item.role), ['system', 'system', 'user', 'assistant', 'tool', 'tool', 'user', 'user'])
  assert.deepEqual(body.messages[0], { role: 'system', content: 'Top-level system.' })
  assert.deepEqual(body.messages[1], { role: 'system', content: 'Leading system.' })

  const userParts = body.messages[2].content
  assert.ok(Array.isArray(userParts))
  assert.deepEqual(userParts[0], { type: 'text', text: 'Look' })
  assert.equal(userParts[1].type, 'image_url')
  assert.equal(userParts[1].image_url.url, `data:image/png;base64,${PNG}`)
  assert.ok(Buffer.from(userParts[1].image_url.url.split(',')[1], 'base64').equals(pngBytes))
  assert.deepEqual(userParts[2], { type: 'input_audio', input_audio: { data: WAV, format: 'wav' } })
  assert.deepEqual(userParts[3], { type: 'video_url', video_url: { url: `data:video/mp4;base64,${MP4}` } })
  assert.ok(Buffer.from(userParts[3].video_url.url.split(',')[1], 'base64').equals(mp4Bytes))

  const assistant = body.messages[3]
  assert.equal(assistant.reasoning_content, 'captured chain')
  assert.equal(assistant.content, 'Calling tools')
  assert.deepEqual(assistant.tool_calls, [
    { id: 'call_a', type: 'function', function: { name: 'alpha', arguments: '{"x":1}' } },
    { id: 'call_b', type: 'function', function: { name: 'beta', arguments: '{"y":2}' } },
  ])
  assert.deepEqual(body.messages[4], { role: 'tool', tool_call_id: 'call_a', content: 'Result A' })
  assert.deepEqual(body.messages[5], { role: 'tool', tool_call_id: 'call_b', content: 'Result B' })
  // Media from a run of tool results follows every tool message in that run.
  assert.equal(body.messages[6].role, 'user')
  assert.deepEqual(body.messages[6].content[0], { type: 'text', text: 'Media returned by tool results.' })
  assert.equal(body.messages[6].content[1].type, 'image_url')
  assert.equal(body.messages[6].content[1].image_url.url, `data:image/jpeg;base64,${JPEG}`)
  assert.deepEqual(body.messages[7], { role: 'user', content: 'Final question' })
  assert.ok(JSON.stringify(body).includes(JPEG))
  assert.ok(JSON.stringify(body).includes(PNG))

  const fallback = encodeRequest('chat', {
    model: 'gpt-test',
    messages: [{ role: 'assistant', content: [{ type: 'reasoning', text: 'plain reasoning' }, { type: 'text', text: 'ok' }] }],
  }).body
  assert.equal(fallback.messages[0].reasoning_content, 'plain reasoning')

  // Google-style Chat tool signatures survive via extra_content; a signature
  // without an explicit extraContent object is reconstructed in that shape.
  const signed = encodeRequest('chat', {
    model: 'gemini-3-pro',
    messages: [
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'why' },
          { type: 'tool-call', id: 'call_s', name: 'alpha', arguments: '{"x":1}' },
        ],
        source: {
          kind: 'model',
          replayState: {
            protocol: 'chat',
            reasoningContent: 'captured why',
            blocks: [
              { type: 'reasoning' },
              { type: 'tool-call', id: 'call_s', name: 'alpha', extraContent: { google: { thought_signature: 'old-sig' } }, thoughtSignature: 'old-sig' },
            ],
          },
        },
      },
      { role: 'tool', toolCallId: 'call_s', content: [{ type: 'text', text: 'done' }] },
    ],
  }).body
  assert.equal(signed.messages[0].reasoning_content, 'captured why')
  assert.deepEqual(signed.messages[0].tool_calls[0].extra_content, { google: { thought_signature: 'old-sig' } })
  assert.deepEqual(signed.messages[1], { role: 'tool', tool_call_id: 'call_s', content: 'done' })
  const signatureOnly = encodeRequest('chat', {
    model: 'gemini-3-pro',
    messages: [{
      role: 'assistant',
      content: [{ type: 'tool-call', id: 'call_t', name: 'alpha', arguments: '{}' }],
      source: {
        kind: 'model',
        replayState: { protocol: 'chat', blocks: [{ type: 'tool-call', id: 'call_t', name: 'alpha', thoughtSignature: 'only-sig' }] },
      },
    }],
  }).body
  assert.deepEqual(signatureOnly.messages[0].tool_calls[0].extra_content, { google: { thought_signature: 'only-sig' } })

  const midSystem = encodeRequest('chat', {
    model: 'gpt-test',
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'question' }] },
      { role: 'developer', content: [{ type: 'text', text: 'mid-conversation note' }] },
    ],
  }).body
  assert.deepEqual(midSystem.messages[1], { role: 'system', content: 'mid-conversation note' })
})

test('anthropic encodes system, signed thinking replay, grouped parallel tool results and images', () => {
  const rawBlocks = [
    { type: 'thinking', thinking: 'private reasoning', signature: 'sig-1' },
    { type: 'redacted_thinking', data: 'opaque' },
    { type: 'text', text: 'Calling both' },
    { type: 'tool_use', id: 'call_a', name: 'alpha', input: { x: 1 } },
    { type: 'tool_use', id: 'call_b', name: 'beta', input: { y: 2 } },
  ]
  const options = deepFreeze({
    provider: 'mossbridge',
    model: 'claude-test',
    system: 'Top system',
    messages: [
      { role: 'system', content: [{ type: 'text', text: 'Leading system' }] },
      {
        role: 'user',
        content: [{ type: 'text', text: 'Inspect' }, { type: 'image', mediaType: 'image/png', data: PNG }],
      },
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'fallback blocks are ignored when replayState exists' }],
        source: {
          kind: 'model',
          provider: 'mossbridge',
          model: 'claude-test',
          replayState: { protocol: 'anthropic', response: { protocol: 'anthropic' }, blocks: rawBlocks },
        },
      },
      {
        role: 'tool',
        toolCallId: 'call_a',
        content: [{ type: 'text', text: 'Tool A' }, { type: 'image', mediaType: 'image/jpeg', data: JPEG }],
      },
      { role: 'tool', toolCallId: 'call_b', content: [{ type: 'text', text: 'Tool B' }], isError: true },
      { role: 'user', content: [{ type: 'text', text: 'Continue' }] },
      { role: 'developer', content: [{ type: 'text', text: 'Mid system note' }, { type: 'tool-addition', toolName: 'x' }] },
    ],
    tools: [alpha, beta],
    reasoningEffort: 'medium',
    maxTokens: 16384,
    temperature: 0.4,
    stop: ['HALT'],
  })

  const { path, body } = encodeRequest('anthropic', options)
  assert.equal(path, '/v1/messages')
  assert.equal(body.model, 'claude-test')
  assert.equal(body.stream, true)
  assert.equal(body.max_tokens, 16384)
  assert.deepEqual(body.thinking, { type: 'enabled', budget_tokens: 8192 })
  assert.equal('temperature' in body, false)
  assert.equal(body.system, 'Top system\n\nLeading system')
  assert.deepEqual(body.stop_sequences, ['HALT'])
  assert.deepEqual(body.tool_choice, { type: 'auto' })
  assert.deepEqual(body.tools, [
    { name: 'alpha', description: 'Alpha tool', input_schema: alpha.parameters },
    { name: 'beta', description: 'Beta tool', input_schema: beta.parameters },
  ])
  assert.deepEqual(body.messages.map(item => item.role), ['user', 'assistant', 'user'])

  const firstUser = body.messages[0].content
  assert.deepEqual(firstUser[0], { type: 'text', text: 'Inspect' })
  assert.deepEqual(firstUser[1], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } })
  assert.ok(Buffer.from(firstUser[1].source.data, 'base64').equals(pngBytes))
  assert.deepEqual(body.messages[1].content, rawBlocks)

  const finalUser = body.messages[2].content
  assert.deepEqual(finalUser.map(block => block.type), ['tool_result', 'tool_result', 'text', 'text'])
  assert.equal(finalUser[0].tool_use_id, 'call_a')
  assert.deepEqual(finalUser[0].content, [
    { type: 'text', text: 'Tool A' },
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG } },
  ])
  assert.equal(finalUser[0].is_error, undefined)
  assert.deepEqual(finalUser[1], { type: 'tool_result', tool_use_id: 'call_b', content: 'Tool B', is_error: true })
  assert.deepEqual(finalUser[2], { type: 'text', text: 'Continue' })
  assert.equal(finalUser[3].text, '<system-reminder>\nMid system note\n</system-reminder>')
  assert.ok(JSON.stringify(body).includes('sig-1'))
  assert.ok(JSON.stringify(body).includes('opaque'))

  // Extended thinking: omitted maxTokens grows beyond the budget; explicit
  // maxTokens clamps the budget and still leaves 1024 tokens for the answer;
  // too-small maxTokens is an explicit error.
  const high = encodeRequest('anthropic', {
    model: 'claude-test',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
    reasoningEffort: 'high',
  }).body
  assert.deepEqual(high.thinking, { type: 'enabled', budget_tokens: 16384 })
  assert.equal(high.max_tokens, 20480)
  const clamped = encodeRequest('anthropic', {
    model: 'claude-test',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
    reasoningEffort: 'medium',
    maxTokens: 4096,
  }).body
  assert.deepEqual(clamped.thinking, { type: 'enabled', budget_tokens: 3072 })
  assert.equal(clamped.max_tokens, 4096)
  throwsCode(() => encodeRequest('anthropic', {
    model: 'claude-test',
    messages: [],
    reasoningEffort: 'low',
    maxTokens: 2048,
  }), 'INVALID_REQUEST')
  const disabled = encodeRequest('anthropic', {
    model: 'claude-test',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
    reasoningEffort: 'off',
    temperature: 0.7,
  }).body
  assert.deepEqual(disabled.thinking, { type: 'disabled' })
  assert.equal(disabled.temperature, 0.7)
  assert.equal(disabled.max_tokens, 8192)
})

test('responses encodes instructions, native replay items, flat tools and image-only media', () => {
  const rawItems = [
    {
      type: 'reasoning',
      id: 'rs_1',
      summary: [{ type: 'summary_text', text: 'thought' }],
      encrypted_content: 'encrypted-blob',
    },
    { type: 'function_call', id: 'fc_1', call_id: 'call_a', name: 'alpha', arguments: '{"x":1}', status: 'completed' },
    { type: 'function_call', id: 'fc_2', call_id: 'call_b', name: 'beta', arguments: '{"y":2}', status: 'completed' },
  ]
  const options = deepFreeze({
    provider: 'mossbridge',
    model: 'gpt-test',
    system: 'Top',
    messages: [
      { role: 'developer', content: [{ type: 'text', text: 'Leading dev' }] },
      {
        role: 'user',
        content: [{ type: 'text', text: 'Look' }, { type: 'image', mediaType: 'image/png', data: PNG }],
      },
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'fallback items are ignored when replayState exists' }],
        source: {
          kind: 'model',
          provider: 'mossbridge',
          model: 'gpt-test',
          replayState: { protocol: 'responses', outputItems: rawItems, response: { protocol: 'responses', outputItems: rawItems } },
        },
      },
      {
        role: 'tool',
        toolCallId: 'call_a',
        content: [{ type: 'text', text: 'A' }, { type: 'image', mediaType: 'image/jpeg', data: JPEG }],
      },
      { role: 'tool', toolCallId: 'call_b', content: [{ type: 'text', text: 'B' }], isError: true },
      { role: 'user', content: [{ type: 'text', text: 'Next' }] },
      { role: 'system', content: [{ type: 'text', text: 'Mid note' }] },
    ],
    tools: [alpha, beta],
    reasoningEffort: 'high',
    maxTokens: 1024,
    temperature: 0.2,
    stop: ['responses has no stop parameter'],
  })

  const { path, body } = encodeRequest('responses', options)
  assert.equal(path, '/v1/responses')
  assert.equal(body.model, 'gpt-test')
  assert.equal(body.stream, true)
  assert.equal(body.instructions, 'Top\n\nLeading dev')
  assert.equal(body.max_output_tokens, 1024)
  assert.deepEqual(body.reasoning, { effort: 'high' })
  assert.deepEqual(body.include, ['reasoning.encrypted_content'])
  assert.equal(body.temperature, 0.2)
  assert.equal('stop' in body, false)
  assert.equal(body.tool_choice, 'auto')
  assert.deepEqual(body.tools, [
    { type: 'function', name: 'alpha', description: 'Alpha tool', parameters: alpha.parameters },
    { type: 'function', name: 'beta', description: 'Beta tool', parameters: beta.parameters },
  ])
  assert.deepEqual(body.input[0], {
    role: 'user',
    content: [
      { type: 'input_text', text: 'Look' },
      { type: 'input_image', image_url: `data:image/png;base64,${PNG}` },
    ],
  })
  assert.ok(Buffer.from(body.input[0].content[1].image_url.split(',')[1], 'base64').equals(pngBytes))
  assert.deepEqual(body.input.slice(1, 4), rawItems)
  assert.deepEqual(body.input[4], {
    type: 'function_call_output',
    call_id: 'call_a',
    output: [
      { type: 'input_text', text: 'A' },
      { type: 'input_image', image_url: `data:image/jpeg;base64,${JPEG}` },
    ],
  })
  assert.deepEqual(body.input[5], { type: 'function_call_output', call_id: 'call_b', output: 'B' })
  assert.deepEqual(body.input[6], { role: 'user', content: 'Next' })
  assert.deepEqual(body.input[7], { role: 'system', content: 'Mid note' })
  assert.ok(JSON.stringify(body).includes('encrypted-blob'))

  // Generic replay without raw output items rebuilds text/tool-call items and
  // never invents an unsigned reasoning item.
  const fallback = encodeRequest('responses', {
    model: 'gpt-test',
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'run' }] },
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'unsigned private text' },
          { type: 'text', text: 'calling' },
          { type: 'tool-call', id: 'call_z', name: 'zeta', arguments: '{"z":3}' },
        ],
      },
      { role: 'tool', toolCallId: 'call_z', content: [{ type: 'text', text: 'done' }] },
    ],
    reasoningEffort: 'none',
  }).body
  assert.deepEqual(fallback.input.map(item => item.type ?? item.role), ['user', 'assistant', 'function_call', 'function_call_output'])
  assert.deepEqual(fallback.input[1], { role: 'assistant', content: 'calling' })
  assert.deepEqual(fallback.input[2], { type: 'function_call', call_id: 'call_z', name: 'zeta', arguments: '{"z":3}' })
  assert.deepEqual(fallback.reasoning, { effort: 'none' })
  assert.equal('include' in fallback, false)
  assert.equal(JSON.stringify(fallback).includes('unsigned private text'), false)

  // Aligned fallback metadata keeps encrypted reasoning when outputItems is absent.
  const encryptedFallback = encodeRequest('responses', {
    model: 'gpt-test',
    messages: [{
      role: 'assistant',
      content: [{ type: 'reasoning', text: 'private summary' }],
      source: {
        kind: 'model',
        replayState: {
          protocol: 'responses',
          blocks: [{
            type: 'reasoning',
            raw: { type: 'reasoning', summary: [{ type: 'summary_text', text: 'private summary' }] },
            encryptedContent: 'enc-fallback',
          }],
        },
      },
    }],
  }).body
  assert.deepEqual(encryptedFallback.input, [{
    type: 'reasoning',
    summary: [{ type: 'summary_text', text: 'private summary' }],
    encrypted_content: 'enc-fallback',
  }])
})

test('responses replay strips gateway-only synthetic markers without dropping real replay content', () => {
  const outputItems = [
    {
      type: 'reasoning',
      id: 'rs_1',
      summary: [{ type: 'summary_text', text: 'thought', synthetic: true }],
      encrypted_content: 'encrypted-blob',
      synthetic: true,
    },
    {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_a',
      name: 'alpha',
      arguments: '{"x":1}',
      synthetic: true,
      nested: { keep: true, synthetic: true },
    },
  ]
  const options = deepFreeze({
    model: 'gpt-test',
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'First' }] },
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'ignored' }],
        source: {
          kind: 'model', provider: 'mossbridge', model: 'gpt-test',
          replayState: { protocol: 'responses', outputItems, response: { protocol: 'responses', outputItems } },
        },
      },
      { role: 'user', content: [{ type: 'text', text: 'Next' }] },
    ],
  })
  const { body } = encodeRequest('responses', options)
  assert.equal(JSON.stringify(body).includes('synthetic'), false)
  assert.deepEqual(body.input[1], {
    type: 'reasoning', id: 'rs_1', summary: [{ type: 'summary_text', text: 'thought' }],
    encrypted_content: 'encrypted-blob',
  })
  assert.deepEqual(body.input[2], {
    type: 'function_call', id: 'fc_1', call_id: 'call_a', name: 'alpha', arguments: '{"x":1}',
    nested: { keep: true },
  })
})

test('gemini encodes systemInstruction, inlineData, thoughtSignature replay and sanitized declarations', () => {
  const rawParts = [
    { text: 'internal thought', thought: true, thoughtSignature: 'think-sig' },
    { text: 'Using tools' },
    { functionCall: { name: 'alpha', args: { x: 1 }, id: 'call_a' }, thoughtSignature: 'sig-a' },
    { functionCall: { name: 'beta', args: { y: 2 } }, thoughtSignature: 'sig-b' },
  ]
  const complexParameters = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'test-tool',
    type: 'object',
    additionalProperties: false,
    properties: {
      x: { $ref: '#/$defs/Choice' },
      y: { const: 'fixed' },
    },
    required: ['x'],
    $defs: { Choice: { type: 'string', enum: ['a', 'b'] } },
  }
  const options = deepFreeze({
    provider: 'mossbridge',
    model: 'gemini-2.5-pro',
    system: 'Top',
    messages: [
      { role: 'system', content: [{ type: 'text', text: 'Leading' }] },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Look' },
          { type: 'image', mediaType: 'image/png', data: PNG },
          { type: 'audio', mediaType: 'audio/wav', data: WAV },
          { type: 'video', mediaType: 'video/mp4', data: MP4 },
        ],
      },
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'fallback reasoning' },
          { type: 'text', text: 'Using tools' },
          { type: 'tool-call', id: 'call_a', name: 'alpha', arguments: '{"x":1}' },
          { type: 'tool-call', id: 'call_b', name: 'beta', arguments: '{"y":2}' },
        ],
        source: {
          kind: 'model',
          provider: 'mossbridge',
          model: 'gemini-2.5-pro',
          replayState: { protocol: 'gemini', parts: rawParts, response: { protocol: 'gemini', parts: rawParts } },
        },
      },
      {
        role: 'tool',
        toolCallId: 'call_a',
        content: [{ type: 'text', text: 'A' }, { type: 'image', mediaType: 'image/jpeg', data: JPEG }],
      },
      {
        role: 'tool',
        toolCallId: 'call_b',
        content: [{ type: 'text', text: 'B' }, { type: 'video', mediaType: 'video/mp4', data: MP4_B }],
      },
      { role: 'user', content: [{ type: 'text', text: 'Next' }] },
      { role: 'developer', content: [{ type: 'text', text: 'Mid note' }] },
    ],
    tools: [{ name: 'alpha', description: 'Alpha tool', parameters: complexParameters }, beta],
    reasoningEffort: 'medium',
    maxTokens: 4096,
    temperature: 0.1,
    stop: ['END'],
  })

  const { path, body } = encodeRequest('gemini', options)
  assert.equal(path, '/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse')
  assert.equal(body.systemInstruction.parts[0].text, 'Top\n\nLeading')
  assert.deepEqual(body.contents.map(item => item.role), ['user', 'model', 'user'])
  const first = body.contents[0].parts
  assert.deepEqual(first[0], { text: 'Look' })
  assert.deepEqual(first[1], { inlineData: { mimeType: 'image/png', data: PNG } })
  assert.deepEqual(first[2], { inlineData: { mimeType: 'audio/wav', data: WAV } })
  assert.deepEqual(first[3], { inlineData: { mimeType: 'video/mp4', data: MP4 } })
  assert.ok(Buffer.from(first[1].inlineData.data, 'base64').equals(pngBytes))
  assert.deepEqual(body.contents[1].parts, rawParts)

  const last = body.contents[2].parts
  assert.equal(last.length, 4)
  assert.deepEqual(last[0].functionResponse, {
    name: 'alpha',
    response: { result: 'A' },
    id: 'call_a',
    parts: [{ inlineData: { mimeType: 'image/jpeg', data: JPEG } }],
  })
  assert.deepEqual(last[1].functionResponse, {
    name: 'beta',
    response: { result: 'B' },
    parts: [{ inlineData: { mimeType: 'video/mp4', data: MP4_B } }],
  })
  assert.equal('id' in last[1].functionResponse, false)
  assert.deepEqual(last[2], { text: 'Next' })
  assert.equal(last[3].text, '<system-reminder>\nMid note\n</system-reminder>')

  assert.deepEqual(body.generationConfig, {
    maxOutputTokens: 4096,
    temperature: 0.1,
    stopSequences: ['END'],
    thinkingConfig: { thinkingBudget: 8192, includeThoughts: true },
  })
  assert.deepEqual(body.toolConfig, { functionCallingConfig: { mode: 'AUTO' } })
  assert.deepEqual(body.tools[0].functionDeclarations[0], {
    name: 'alpha',
    description: 'Alpha tool',
    parameters: {
      type: 'object',
      properties: {
        x: { type: 'string', enum: ['a', 'b'] },
        y: { enum: ['fixed'], type: 'string' },
      },
      required: ['x'],
    },
  })
  assert.ok(JSON.stringify(body).includes('think-sig'))
  assert.ok(JSON.stringify(body).includes('sig-a'))
  assert.ok(JSON.stringify(body).includes('sig-b'))

  assert.equal(encodeRequest('gemini', { model: 'models/gemini-2.5-pro', messages: [] }).path, path)

  // No replayState: reconstruct with a docs-compatible placeholder signature,
  // skip unsigned reasoning, and parse object-valued tool output.
  const generic = encodeRequest('gemini', {
    model: 'gemini-x',
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'calculate' }] },
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'unsigned private text' },
          { type: 'text', text: 'calling' },
          { type: 'tool-call', id: 'call_1', name: 'alpha', arguments: '{"a":1}' },
        ],
      },
      { role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: '{"ok":true}' }] },
    ],
    reasoningEffort: 'off',
  }).body
  assert.equal(JSON.stringify(generic).includes('unsigned private text'), false)
  assert.deepEqual(generic.contents[1].parts, [
    { text: 'calling' },
    {
      functionCall: { name: 'alpha', args: { a: 1 }, id: 'call_1' },
      thoughtSignature: 'skip_thought_signature_validator',
    },
  ])
  assert.deepEqual(generic.contents[2].parts, [
    { functionResponse: { name: 'alpha', response: { ok: true }, id: 'call_1' } },
  ])
  assert.deepEqual(generic.generationConfig, { thinkingConfig: { thinkingBudget: 0 } })

  // Aligned fallback metadata (blocks[i].raw) is used when top-level parts are absent.
  const aligned = encodeRequest('gemini', {
    model: 'gemini-x',
    messages: [
      {
        role: 'assistant',
        content: [{ type: 'tool-call', id: 'call_1', name: 'alpha', arguments: '{"a":1}' }],
        source: {
          kind: 'model',
          replayState: {
            protocol: 'gemini',
            blocks: [{
              type: 'tool-call',
              raw: { functionCall: { name: 'alpha', args: { a: 1 }, id: 'call_1' }, thoughtSignature: 'sig-raw' },
            }],
          },
        },
      },
      { role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: 'ok' }] },
    ],
  }).body
  assert.deepEqual(aligned.contents[0].parts, [
    { functionCall: { name: 'alpha', args: { a: 1 }, id: 'call_1' }, thoughtSignature: 'sig-raw' },
  ])
  assert.deepEqual(aligned.contents[1].parts, [
    { functionResponse: { name: 'alpha', response: { result: 'ok' }, id: 'call_1' } },
  ])
})

test('rejects unsupported media, malformed data and unknown calls instead of dropping them', () => {
  const user = (content, extra = {}) => ({ model: 'test-model', messages: [{ role: 'user', content }], ...extra })
  throwsCode(() => encodeRequest('openai', user([])), 'UNSUPPORTED_PROTOCOL')
  throwsCode(() => encodeRequest('chat', user([{ type: 'file', attachment: { attachmentId: 'a' } }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('chat', user([{ type: 'image', mediaType: 'image/svg+xml', data: PNG }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('chat', user([{ type: 'audio', mediaType: 'audio/flac', data: WAV }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('chat', user([{ type: 'image', mediaType: 'image/png', data: 'not base64!' }])), 'INVALID_MEDIA')
  throwsCode(() => encodeRequest('chat', user([{ type: 'image', mediaType: 'image/png', data: `data:image/png;base64,${PNG}` }])), 'INVALID_MEDIA')
  throwsCode(() => encodeRequest('chat', user([{ type: 'image', mediaType: 'image/png', data: '' }])), 'INVALID_MEDIA')
  throwsCode(() => encodeRequest('responses', user([{ type: 'audio', mediaType: 'audio/wav', data: WAV }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('responses', user([{ type: 'video', mediaType: 'video/mp4', data: MP4 }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('anthropic', user([{ type: 'audio', mediaType: 'audio/wav', data: WAV }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('anthropic', user([{ type: 'video', mediaType: 'video/mp4', data: MP4 }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('gemini', user([{ type: 'image', mediaType: 'image/svg+xml', data: PNG }])), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('chat', user([{ type: 'document', mediaType: 'application/pdf', data: PNG }])), 'UNSUPPORTED_BLOCK')
  throwsCode(() => encodeRequest('chat', { messages: [] }), 'INVALID_REQUEST')
  throwsCode(() => encodeRequest('chat', { model: 'test-model', messages: [], reasoningEffort: 'extreme' }), 'UNSUPPORTED_REASONING_EFFORT')
  throwsCode(() => encodeRequest('gemini', {
    model: 'gemini-x',
    messages: [{ role: 'tool', toolCallId: 'missing', content: [{ type: 'text', text: 'x' }] }],
  }), 'UNKNOWN_TOOL_CALL')
  throwsCode(() => encodeRequest('chat', {
    model: 'test-model',
    messages: [{ role: 'tool', content: [{ type: 'text', text: 'x' }] }],
  }), 'INVALID_REQUEST')
  throwsCode(() => encodeRequest('responses', user([{ type: 'image', mediaType: 'image/png', data: PNG }], {
    messages: [
      { role: 'assistant', content: [{ type: 'image', mediaType: 'image/png', data: PNG }] },
    ],
  })), 'UNSUPPORTED_MEDIA')
  throwsCode(() => encodeRequest('gemini', {
    model: 'gemini-x',
    messages: [],
    tools: [{ name: 'loop', description: 'recursive', parameters: { $ref: '#/$defs/Loop', $defs: { Loop: { $ref: '#/$defs/Loop' } } } }],
  }), 'UNSUPPORTED_TOOL_SCHEMA')
})
