import test from 'node:test'
import assert from 'node:assert/strict'
import { parseStream } from '../src/streams.js'

const encoder = new TextEncoder()

function byteStream(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk)
      }
      controller.close()
    },
  })
}

function textResponse(text, status = 200, split = 0) {
  const bytes = encoder.encode(text)
  let chunks
  if (split > 0) {
    chunks = []
    for (let offset = 0; offset < bytes.length; offset += split) {
      chunks.push(bytes.slice(offset, offset + split))
    }
  } else {
    chunks = [bytes]
  }
  return new Response(byteStream(chunks), {
    status,
    headers: { 'content-type': 'text/event-stream' },
  })
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function sse(events, separator = '\n') {
  const tail = separator === '\r\n' ? '\r\n\r\n' : '\n\n'
  return events.map((event) => {
    if (typeof event === 'string') return `data: ${event}${tail}`
    return `data: ${JSON.stringify(event)}${tail}`
  }).join('')
}

async function collect(protocol, response, signal) {
  const chunks = []
  for await (const chunk of parseStream(protocol, response, signal)) chunks.push(chunk)
  return chunks
}

function assertJsonSafe(value, path = 'value', depth = 0) {
  assert.ok(depth < 50, `too deeply nested at ${path}`)
  assert.notStrictEqual(value, undefined, `undefined at ${path}`)
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number') assert.ok(Number.isFinite(value), `non-finite at ${path}`)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertJsonSafe(item, `${path}[${index}]`, depth + 1))
    return
  }
  for (const [key, item] of Object.entries(value)) {
    assert.notStrictEqual(item, undefined, `undefined at ${path}.${key}`)
    assertJsonSafe(item, `${path}.${key}`, depth + 1)
  }
}

function assertValidStream(chunks, finishKind, blockCount) {
  assert.ok(chunks.length > 0, 'expected chunks')
  assertJsonSafe(chunks)
  assert.doesNotThrow(() => JSON.stringify(chunks))
  const finish = chunks.at(-1)
  assert.equal(finish.type, 'finish')
  assert.equal(finish.reason.kind, finishKind)
  assert.equal(chunks.filter((chunk) => chunk.type === 'finish').length, 1)
  assert.equal(chunks.filter((chunk) => chunk.type === 'usage').length <= 1, true)
  assert.ok(chunks.findIndex((chunk) => chunk.type === 'usage') < chunks.length - 1)

  const starts = chunks.filter((chunk) => chunk.type === 'block-start')
  const ends = chunks.filter((chunk) => chunk.type === 'block-end')
  assert.equal(starts.length, blockCount)
  assert.equal(ends.length, blockCount)
  const indexes = starts.map((chunk) => chunk.index)
  assert.deepEqual(indexes, starts.map((_, index) => index))
  for (const chunk of chunks) {
    if (chunk.type === 'block-start' || chunk.type === 'block-end'
      || chunk.type === 'text-delta' || chunk.type === 'reasoning-delta'
      || chunk.type === 'tool-call-delta') {
      assert.equal(Number.isSafeInteger(chunk.index) && chunk.index >= 0, true)
    }
  }
  assert.ok(finish.replayState && typeof finish.replayState === 'object')
  assert.equal(finish.replayState.protocol, finish.replayState.response.protocol)
  assert.equal(finish.replayState.blocks.length, blockCount)
  return finish
}

function textOf(chunks) {
  return chunks
    .filter((chunk) => chunk.type === 'text-delta')
    .map((chunk) => chunk.text)
    .join('')
}

function reasoningOf(chunks) {
  return chunks
    .filter((chunk) => chunk.type === 'reasoning-delta')
    .map((chunk) => chunk.text)
    .join('')
}

function toolsOf(chunks) {
  return chunks
    .filter((chunk) => chunk.type === 'block-end' && chunk.block.type === 'tool-call')
    .map((chunk) => chunk.block)
}

function usageOf(chunks) {
  return chunks.find((chunk) => chunk.type === 'usage')?.usage
}

test('chat SSE: split CRLF/UTF-8, reasoning, text, parallel tools, inert empty updates, usage', async () => {
  const lines = [
    { id: 'chat-1', model: 'chat-model', choices: [{ index: 0, delta: { reasoning_content: '思考中' } }] },
    { id: 'chat-1', choices: [{ index: 0, delta: { content: '你好，' } }] },
    { id: 'chat-1', choices: [{ index: 0, delta: { tool_calls: [] } }] },
    { id: 'chat-1', choices: [{ index: 0, delta: { content: '世界' } }] },
    {
      id: 'chat-1',
      choices: [{
        index: 0,
        delta: {
          tool_calls: [{
            index: 0,
            id: 'call_a',
            type: 'function',
            function: { name: 'lookup', arguments: '{"q":' },
          }],
        },
      }],
    },
    {
      id: 'chat-1',
      choices: [{
        index: 0,
        delta: {
          tool_calls: [{
            index: 1,
            id: 'call_b',
            type: 'function',
            function: { name: 'calc', arguments: '{"x":' },
          }],
        },
      }],
    },
    {
      id: 'chat-1',
      choices: [{
        index: 0,
        delta: {
          tool_calls: [{ index: 0, id: '', function: { name: '', arguments: '"a"}' } }],
        },
      }],
    },
    {
      id: 'chat-1',
      choices: [{
        index: 0,
        delta: { tool_calls: [{ index: 1, function: { name: '', arguments: '2}' } }] },
      }],
    },
    {
      id: 'chat-1',
      model: 'chat-model',
      choices: [],
      usage: {
        prompt_tokens: 100,
        completion_tokens: 30,
        total_tokens: 130,
        prompt_tokens_details: { cached_tokens: 20, cache_write_tokens: 5 },
        completion_tokens_details: { reasoning_tokens: 7 },
      },
    },
    { id: 'chat-1', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
    '[DONE]',
  ]
  const wire = `: keep-alive\r\n\r\n${sse(lines, '\r\n')}`
  const chunks = await collect('chat', textResponse(wire, 200, 7))

  const finish = assertValidStream(chunks, 'tool-calls', 4)
  assert.equal(reasoningOf(chunks), '思考中')
  assert.equal(textOf(chunks), '你好，世界')
  assert.deepEqual(toolsOf(chunks), [
    { type: 'tool-call', id: 'call_a', name: 'lookup', arguments: '{"q":"a"}' },
    { type: 'tool-call', id: 'call_b', name: 'calc', arguments: '{"x":2}' },
  ])
  const toolDeltas = chunks.filter((chunk) => chunk.type === 'tool-call-delta')
  assert.ok(toolDeltas.length >= 4)
  assert.equal(toolDeltas.some((chunk) => chunk.name === ''), false)
  assert.equal(toolDeltas.some((chunk) => chunk.id === ''), false)
  assert.deepEqual(usageOf(chunks), {
    inputTokens: 75,
    outputTokens: 30,
    cacheReadTokens: 20,
    cacheWriteTokens: 5,
    reasoningTokens: 7,
    totalTokens: 130,
  })
  assert.equal(finish.replayState.protocol, 'chat')
  assert.equal(finish.replayState.reasoningContent, '思考中')
  assert.equal(finish.replayState.blocks.length, 4)
})

test('chat single JSON: BOM/whitespace, complete snapshot, parallel tool calls', async () => {
  const payload = {
    id: 'chat-json',
    model: 'chat-model',
    choices: [{
      index: 0,
      message: {
        role: 'assistant',
        reasoning_content: 'plan',
        content: 'answer',
        tool_calls: [
          { id: 'a', type: 'function', function: { name: 'one', arguments: '{"a":1}' } },
          { id: 'b', type: 'function', function: { name: 'two', arguments: '{"b":2}' } },
        ],
      },
      finish_reason: 'tool_calls',
    }],
    usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
  }
  const response = new Response(`\uFEFF\n  ${JSON.stringify(payload)}`, {
    headers: { 'content-type': 'application/json' },
  })
  const chunks = await collect('chat', response)

  const finish = assertValidStream(chunks, 'tool-calls', 4)
  assert.equal(reasoningOf(chunks), 'plan')
  assert.equal(textOf(chunks), 'answer')
  assert.deepEqual(toolsOf(chunks).map((tool) => [tool.id, tool.name, tool.arguments]), [
    ['a', 'one', '{"a":1}'],
    ['b', 'two', '{"b":2}'],
  ])
  assert.deepEqual(usageOf(chunks), { inputTokens: 12, outputTokens: 8, totalTokens: 20 })
  assert.equal(finish.replayState.blocks.length, 4)
})

test('responses SSE: encrypted reasoning, text, parallel tools, terminal snapshot adoption', async () => {
  const reasoningItem = {
    id: 'rs_1',
    type: 'reasoning',
    summary: [{ type: 'summary_text', text: 'plan more' }],
    encrypted_content: 'opaque-reasoning',
  }
  const messageItem = {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    content: [{ type: 'output_text', text: 'Hello world' }],
  }
  const callOne = {
    id: 'fc_1', type: 'function_call', call_id: 'call_1', name: 'lookup', arguments: '{"q":"x"}',
  }
  const callTwo = {
    id: 'fc_2', type: 'function_call', call_id: 'call_2', name: 'calc', arguments: '{"x":7}',
  }
  const events = [
    { type: 'response.created', response: { id: 'resp_1', model: 'research-model', status: 'in_progress', output: [] } },
    { type: 'response.output_item.added', output_index: 0, item: { ...reasoningItem, summary: [] } },
    { type: 'response.reasoning_summary_text.delta', item_id: 'rs_1', output_index: 0, delta: 'plan ' },
    { type: 'response.reasoning_summary_text.delta', item_id: 'rs_1', output_index: 0, delta: 'more' },
    { type: 'response.output_item.done', output_index: 0, item: reasoningItem },
    { type: 'response.output_text.delta', item_id: 'msg_1', output_index: 1, delta: 'Hello ' },
    { type: 'response.output_text.delta', item_id: 'msg_1', output_index: 1, delta: 'world' },
    { type: 'response.output_item.added', output_index: 2, item: { ...callOne, arguments: '' } },
    { type: 'response.output_item.added', output_index: 3, item: { ...callTwo, arguments: '' } },
    { type: 'response.function_call_arguments.delta', item_id: 'fc_1', output_index: 2, delta: '{"q":' },
    { type: 'response.function_call_arguments.delta', item_id: 'fc_2', output_index: 3, delta: '{"x":' },
    { type: 'response.function_call_arguments.delta', item_id: 'fc_1', output_index: 2, delta: '"x"}' },
    { type: 'response.function_call_arguments.delta', item_id: 'fc_2', output_index: 3, delta: '7}' },
    { type: 'response.function_call_arguments.done', item_id: 'fc_1', output_index: 2, arguments: '{"q":"x"}' },
    {
      type: 'response.completed',
      response: {
        id: 'resp_1',
        model: 'research-model',
        status: 'completed',
        output: [reasoningItem, messageItem, callOne, callTwo],
        usage: {
          input_tokens: 50,
          input_tokens_details: { cached_tokens: 10 },
          output_tokens: 20,
          output_tokens_details: { reasoning_tokens: 4 },
          total_tokens: 70,
        },
      },
    },
  ]
  const chunks = await collect('responses', textResponse(sse(events), 200, 11))

  const finish = assertValidStream(chunks, 'tool-calls', 4)
  assert.equal(reasoningOf(chunks), 'plan more')
  assert.equal(textOf(chunks), 'Hello world')
  assert.deepEqual(toolsOf(chunks), [
    { type: 'tool-call', id: 'call_1', name: 'lookup', arguments: '{"q":"x"}' },
    { type: 'tool-call', id: 'call_2', name: 'calc', arguments: '{"x":7}' },
  ])
  assert.deepEqual(usageOf(chunks), {
    inputTokens: 40,
    outputTokens: 20,
    cacheReadTokens: 10,
    reasoningTokens: 4,
    totalTokens: 70,
  })
  const replay = finish.replayState
  assert.equal(replay.protocol, 'responses')
  assert.equal(replay.outputItems.length, 4)
  assert.equal(replay.outputItems[0].encrypted_content, 'opaque-reasoning')
  assert.equal(replay.outputItems[2].call_id, 'call_1')
  assert.equal(replay.response.outputItems.length, 4)
  const reasoningReplay = replay.blocks.find((block) => block.type === 'reasoning')
  assert.equal(reasoningReplay.encryptedContent, 'opaque-reasoning')
  assert.equal(reasoningReplay.raw.encrypted_content, 'opaque-reasoning')
  assert.equal(replay.blocks.find((block) => block.type === 'tool-call').raw.call_id, 'call_1')
})

test('responses single JSON: terminal output becomes blocks and replay items', async () => {
  const payload = {
    id: 'resp_json',
    model: 'research-model',
    status: 'completed',
    output: [
      {
        id: 'rs_json',
        type: 'reasoning',
        summary: [{ type: 'summary_text', text: 'deliberate' }],
        encrypted_content: 'sealed-reasoning',
      },
      {
        id: 'msg_json',
        type: 'message',
        content: [{ type: 'output_text', text: 'final answer' }],
      },
      { id: 'fc_json_1', type: 'function_call', call_id: 'c1', name: 'one', arguments: '{"a":1}' },
      { id: 'fc_json_2', type: 'function_call', call_id: 'c2', name: 'two', arguments: '{"b":2}' },
    ],
    usage: { input_tokens: 9, output_tokens: 6, total_tokens: 15 },
  }
  const chunks = await collect('responses', jsonResponse(payload))

  const finish = assertValidStream(chunks, 'tool-calls', 4)
  assert.equal(reasoningOf(chunks), 'deliberate')
  assert.equal(textOf(chunks), 'final answer')
  assert.deepEqual(toolsOf(chunks).map((tool) => [tool.id, tool.arguments]), [
    ['c1', '{"a":1}'],
    ['c2', '{"b":2}'],
  ])
  assert.equal(finish.replayState.outputItems.length, 4)
  assert.equal(finish.replayState.outputItems[0].encrypted_content, 'sealed-reasoning')
})

test('responses aligns terminal output items by output_index when delta item_id is omitted', async () => {
  const events = [
    { type: 'response.reasoning_summary_text.delta', output_index: 0, delta: 'why' },
    { type: 'response.output_text.delta', output_index: 1, delta: 'full' },
    { type: 'response.function_call_arguments.delta', output_index: 2, delta: '{"a":1}' },
    {
      type: 'response.completed',
      response: {
        id: 'resp_alias',
        status: 'completed',
        output: [
          { id: 'rs_alias', type: 'reasoning', summary: [{ type: 'summary_text', text: 'why' }], encrypted_content: 'sealed' },
          { id: 'msg_alias', type: 'message', content: [{ type: 'output_text', text: 'full' }] },
          { id: 'fc_alias', type: 'function_call', call_id: 'call_alias', name: 'lookup', arguments: '{"a":1}' },
        ],
      },
    },
  ]
  const chunks = await collect('responses', textResponse(sse(events)))

  const finish = assertValidStream(chunks, 'tool-calls', 3)
  assert.equal(reasoningOf(chunks), 'why')
  assert.equal(textOf(chunks), 'full')
  assert.equal(toolsOf(chunks).length, 1)
  assert.deepEqual(toolsOf(chunks)[0], {
    type: 'tool-call', id: 'call_alias', name: 'lookup', arguments: '{"a":1}',
  })
  assert.equal(finish.replayState.outputItems[0].encrypted_content, 'sealed')
  assert.equal(finish.replayState.blocks.find((block) => block.type === 'reasoning').encryptedContent, 'sealed')
})

test('anthropic SSE: thinking signature, redacted thinking, text, parallel tools and cumulative usage', async () => {
  const events = [
    ['message_start', { type: 'message_start', message: { id: 'msg_a', model: 'claude-test', usage: { input_tokens: 20, cache_read_input_tokens: 5, cache_creation_input_tokens: 3, output_tokens: 1 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'step ' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'one' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig-part1' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig-part2' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Hi' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 1 }],
    ['content_block_start', { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'toolu_1', name: 'lookup', input: {} } }],
    ['content_block_delta', { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"q":' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '"x"}' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 2 }],
    ['content_block_start', { type: 'content_block_start', index: 3, content_block: { type: 'tool_use', id: 'toolu_2', name: 'calc', input: {} } }],
    ['content_block_delta', { type: 'content_block_delta', index: 3, delta: { type: 'input_json_delta', partial_json: '{"x":7}' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 3 }],
    ['content_block_start', { type: 'content_block_start', index: 4, content_block: { type: 'redacted_thinking', data: 'opaque-data', signature: 'redacted-sig' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 4 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 12, output_tokens_details: { thinking_tokens: 4 } } }],
    ['message_stop', { type: 'message_stop' }],
  ]
  const wire = events.map(([name, value]) => `event: ${name}\ndata: ${JSON.stringify(value)}\n\n`).join('')
  const chunks = await collect('anthropic', textResponse(wire, 200, 13))

  const finish = assertValidStream(chunks, 'tool-calls', 5)
  assert.equal(reasoningOf(chunks), 'step one')
  assert.equal(textOf(chunks), 'Hi')
  assert.deepEqual(toolsOf(chunks), [
    { type: 'tool-call', id: 'toolu_1', name: 'lookup', arguments: '{"q":"x"}' },
    { type: 'tool-call', id: 'toolu_2', name: 'calc', arguments: '{"x":7}' },
  ])
  assert.deepEqual(usageOf(chunks), {
    inputTokens: 20,
    outputTokens: 12,
    cacheReadTokens: 5,
    cacheWriteTokens: 3,
    reasoningTokens: 4,
  })
  const rawBlocks = finish.replayState.blocks
  assert.equal(finish.replayState.protocol, 'anthropic')
  assert.deepEqual(rawBlocks.map((block) => block.type), [
    'thinking', 'text', 'tool_use', 'tool_use', 'redacted_thinking',
  ])
  assert.equal(rawBlocks[0].thinking, 'step one')
  assert.equal(rawBlocks[0].signature, 'sig-part1sig-part2')
  assert.deepEqual(rawBlocks[2].input, { q: 'x' })
  assert.equal(rawBlocks[4].data, 'opaque-data')
  assert.equal(rawBlocks[4].signature, 'redacted-sig')
})

test('anthropic single JSON: complete content blocks and usage', async () => {
  const payload = {
    id: 'msg_json',
    type: 'message',
    role: 'assistant',
    model: 'claude-test',
    content: [
      { type: 'thinking', thinking: 'quiet plan', signature: 'json-sig' },
      { type: 'redacted_thinking', data: 'json-redacted' },
      { type: 'text', text: 'answer' },
      { type: 'tool_use', id: 't1', name: 'one', input: { a: 1 } },
      { type: 'tool_use', id: 't2', name: 'two', input: { b: 2 } },
    ],
    stop_reason: 'tool_use',
    usage: { input_tokens: 11, cache_read_input_tokens: 2, cache_creation_input_tokens: 1, output_tokens: 7 },
  }
  const chunks = await collect('anthropic', jsonResponse(payload))

  const finish = assertValidStream(chunks, 'tool-calls', 5)
  assert.equal(reasoningOf(chunks), 'quiet plan')
  assert.equal(textOf(chunks), 'answer')
  assert.deepEqual(toolsOf(chunks).map((tool) => [tool.id, tool.arguments]), [
    ['t1', '{"a":1}'],
    ['t2', '{"b":2}'],
  ])
  const blocks = finish.replayState.blocks
  assert.equal(blocks[0].signature, 'json-sig')
  assert.equal(blocks[1].type, 'redacted_thinking')
  assert.deepEqual(blocks[3].input, { a: 1 })
  assert.deepEqual(usageOf(chunks), {
    inputTokens: 11,
    outputTokens: 7,
    cacheReadTokens: 2,
    cacheWriteTokens: 1,
  })
})

test('gemini SSE: thought/text runs, parallel tool calls, thoughtSignature pass-through and usage', async () => {
  const thought1 = { thought: true, text: 'plan ' }
  const thought2 = { thought: true, text: 'more' }
  const text1 = { text: 'Hello ' }
  const text2 = { text: 'world', thoughtSignature: 'text-sig' }
  const call1 = {
    functionCall: { id: 'fc1', name: 'lookup', args: { q: 'x' } },
    thoughtSignature: 'tool-sig-1',
  }
  const call2 = { functionCall: { name: 'calc', args: { x: 7 } } }
  const events = [
    { responseId: 'gem1', modelVersion: 'gemini-test', candidates: [{ content: { role: 'model', parts: [thought1] } }] },
    { candidates: [{ content: { role: 'model', parts: [thought2, text1] } }] },
    { candidates: [{ content: { role: 'model', parts: [text2] } }] },
    { candidates: [{ content: { role: 'model', parts: [call1, call2] } }] },
    {
      candidates: [{ finishReason: 'STOP' }],
      usageMetadata: {
        promptTokenCount: 100,
        cachedContentTokenCount: 10,
        candidatesTokenCount: 30,
        thoughtsTokenCount: 20,
        totalTokenCount: 150,
      },
    },
  ]
  const chunks = await collect('gemini', textResponse(sse(events), 200, 9))

  const finish = assertValidStream(chunks, 'tool-calls', 4)
  assert.equal(reasoningOf(chunks), 'plan more')
  assert.equal(textOf(chunks), 'Hello world')
  assert.deepEqual(toolsOf(chunks), [
    { type: 'tool-call', id: 'fc1', name: 'lookup', arguments: '{"q":"x"}' },
    { type: 'tool-call', id: 'call_gemini_3', name: 'calc', arguments: '{"x":7}' },
  ])
  assert.deepEqual(usageOf(chunks), {
    inputTokens: 90,
    outputTokens: 50,
    cacheReadTokens: 10,
    reasoningTokens: 20,
    totalTokens: 150,
  })
  const replay = finish.replayState
  assert.equal(replay.protocol, 'gemini')
  assert.equal(replay.parts.length, 6)
  assert.equal(replay.parts[3].thoughtSignature, 'text-sig')
  assert.equal(replay.parts[4].thoughtSignature, 'tool-sig-1')
  assert.equal(replay.parts[5].functionCall.id, undefined)
  assert.equal(replay.response.parts.length, 6)
  const toolsReplay = replay.blocks.filter((block) => block.type === 'tool-call')
  assert.equal(toolsReplay[0].thoughtSignature, 'tool-sig-1')
  assert.equal(toolsReplay[0].callId, 'fc1')
  assert.equal(toolsReplay[0].raw.functionCall.id, 'fc1')
  assert.equal(toolsReplay[1].callId, undefined)
  assert.equal(Object.hasOwn(toolsReplay[1], 'callId'), false)
  assert.equal(Object.hasOwn(toolsReplay[1].raw.functionCall, 'id'), false)
  assert.equal(replay.blocks.find((block) => block.type === 'text').thoughtSignature, 'text-sig')
})

test('gemini single JSON: complete parts and signature are retained', async () => {
  const payload = {
    responseId: 'gem_json',
    modelVersion: 'gemini-test',
    candidates: [{
      content: {
        role: 'model',
        parts: [
          { thought: true, text: 'ponder' },
          { text: 'result' },
          { functionCall: { id: 'native-id', name: 'one', args: { a: 1 } }, thoughtSignature: 'opaque-sig' },
          { functionCall: { name: 'two', args: { b: 2 } } },
        ],
      },
      finishReason: 'STOP',
    }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 4, totalTokenCount: 14 },
  }
  const chunks = await collect('gemini', jsonResponse(payload))

  const finish = assertValidStream(chunks, 'tool-calls', 4)
  assert.equal(reasoningOf(chunks), 'ponder')
  assert.equal(textOf(chunks), 'result')
  assert.deepEqual(toolsOf(chunks).map((tool) => tool.arguments), ['{"a":1}', '{"b":2}'])
  assert.equal(finish.replayState.parts[2].thoughtSignature, 'opaque-sig')
  assert.equal(finish.replayState.blocks.find((block) => block.type === 'tool-call').raw.functionCall.id, 'native-id')
})

test('invalid, failed and interrupted streams throw fixed non-disclosing errors', async () => {
  const secret = 'TOP-SECRET-PAYLOAD'
  const cases = [
    ['chat', textResponse(sse([{ error: { message: secret } }])), 'reported an error'],
    ['chat', textResponse(`data: {"choices":[{"delta":{"content":"${secret}`), 'invalid'],
    ['chat', textResponse(sse([
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'x', function: { name: 'bad', arguments: '{"a":' } }] } }] },
      '[DONE]',
    ])), 'invalid'],
    ['responses', textResponse(sse([{ type: 'response.output_text.delta', item_id: 'm', delta: 'partial' }])), 'ended before completion'],
    ['responses', textResponse(sse([{ type: 'response.incomplete', response: { status: 'incomplete', incomplete_details: { reason: 'content_filter' } } }])), 'without a usable answer'],
    ['anthropic', textResponse(sse([{ type: 'message_start', message: { id: 'x', usage: { input_tokens: 1 } } }])), 'ended before completion'],
    ['gemini', textResponse(sse([{ candidates: [{ content: { parts: [{ text: 'partial' }] } }] }])), 'ended before completion'],
    ['gemini', textResponse(sse([{ candidates: [{ finishReason: 'SAFETY' }] }])), 'without a usable answer'],
  ]
  for (const [protocol, response, fragment] of cases) {
    await assert.rejects(collect(protocol, response), (error) => {
      assert.equal(error.name, 'MossbridgeStreamError')
      assert.ok(error.message.includes(fragment), `${error.message} should include ${fragment}`)
      assert.equal(error.message.includes(secret), false)
      assert.equal(error.message.includes('{"a":'), false)
      assert.equal('cause' in error, false)
      return true
    })
  }
  await assert.rejects(collect('chat', new Response('', { status: 200 })), /empty/)
  await assert.rejects(collect('chat', jsonResponse({ error: { message: secret } }, 500)), /could not be read|not successful/)
  await assert.rejects(collect('unknown', jsonResponse({})), TypeError)
})

test('abort cancels an awaiting body read and rejects with AbortError', async () => {
  let cancelled = false
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(sse([{ choices: [{ delta: { content: 'partial' } }] }])))
    },
    cancel() {
      cancelled = true
    },
  })
  const controller = new AbortController()
  const iterator = parseStream('chat', new Response(stream), controller.signal)
  const first = await iterator.next()
  assert.equal(first.value.type, 'block-start')
  const second = await iterator.next()
  assert.equal(second.value.type, 'text-delta')
  const awaiting = iterator.next()
  await new Promise((resolve) => setImmediate(resolve))
  controller.abort()
  await assert.rejects(awaiting, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.message, 'The operation was aborted.')
    return true
  })
  assert.equal(cancelled, true)
})
