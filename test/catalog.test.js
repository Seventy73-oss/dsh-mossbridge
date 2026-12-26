import test from 'node:test'
import assert from 'node:assert/strict'
import { discover, describe, configure } from '../src/catalog.js'

test('only authorised model ids; protocols and input switches are isolated by model and protocol', () => {
  const rows = discover({ data: [{ id: 'plain' }, { id: 'gemini-4-neon' }, { id: 'claude-sonnet-5', input_modalities: ['text','image'] }, { id: 'plain' }] },
    { data: [{ model_name: 'other' }, { model_name: 'gemini-4-neon', supported_endpoint_types: ['openai'] }] })
  assert.equal(rows.length, 3)
  const f = { chat: { image: [], audio: [], video: [] }, anthropic: { image: [] }, gemini: { image: [], audio: [], video: [] } }
  const prefs = { 'gemini-4-neon': { protocol: 'gemini', inputs: { gemini: ['audio', 'video'] } } }
  const [plain, gemini, claude] = rows.map(r => describe(r, prefs, f))
  assert.deepEqual(plain.inputs, ['image'])
  assert.equal(plain.resolved, 'chat')
  assert.equal(claude.resolved, 'anthropic')
  assert.deepEqual(claude.inputs, ['image'])
  assert.equal(gemini.resolved, 'gemini')
  assert.deepEqual(gemini.inputs, ['image', 'audio', 'video'])
  prefs['gemini-4-neon'].protocol = 'chat'
  assert.deepEqual(describe(rows[1], prefs, f).inputs, ['image'])
})

test('every chat model accepts image input, while audio and video remain explicit opt-ins', () => {
  const ids = ['gpt-6-astra', 'claude-sonnet-5', 'gemini-4-neon', 'qwen-omni', 'deepseek-flash', 'plain']
  for (const row of discover({ data: ids.map(id => ({ id, supports_vision: false, input_modalities: ['text'] })) })) assert.deepEqual(row.suggested, ['image'])
  const declared = discover({ data: [{ id: 'declared', input_modalities: ['text', 'image', 'audio', 'video'] }] })[0]
  assert.deepEqual(declared.suggested, ['image', 'audio', 'video'])
  const f = { chat: { image: [], audio: [], video: [] }, anthropic: { image: [] } }
  const selected = configure(declared, {}, { inputs: ['audio'], forProtocol: 'chat' }, f)
  assert.deepEqual(selected.inputs.chat, ['image', 'audio'])
  assert.deepEqual(describe(declared, { [declared.id]: { inputs: { chat: ['audio'] } } }, f).inputs, ['image', 'audio'])
})

test('context and max output default to directory values and accept validated per-model overrides', () => {
  const rows = discover({ data: [
    { id: 'official', context_window: 262144, max_output_tokens: 200000 },
    { id: 'legacy', context_length: 131072, max_output_tokens: 100000 },
    { id: 'default' },
    { id: 'gpt-6.3-astra' },
    { id: 'claude-sonnet-5' },
    { id: 'gemini-4-neon' },
  ] })
  const [official, legacy, fallback, openai, claude, gemini] = rows
  assert.equal(official.context, 262144)
  assert.equal(official.maxTokens, 200000)
  assert.equal(legacy.context, 131072)
  assert.equal(legacy.maxTokens, 100000)
  assert.equal(fallback.context, 1_000_000)
  assert.equal(fallback.maxTokens, 128_000)
  assert.equal(openai.context, 300_000)
  assert.equal(claude.context, 1_000_000)
  assert.equal(gemini.context, 1_000_000)
  const directoryOverride = discover({ data: [{ id: 'gpt-6.3-astra', context_window: 200000 }] })[0]
  assert.equal(directoryOverride.context, 200_000)
  const formats = { chat: { image: [], audio: [], video: [] }, responses: { image: [] }, anthropic: { image: [] }, gemini: { image: [] } }
  // Legacy context values saved while the setting was read-only stay ignored.
  const legacySaved = describe(official, { official: { context: 65536, maxTokens: 99999, inputs: { chat: ['text'] } } }, formats)
  assert.equal(legacySaved.context, 262144)
  assert.equal(legacySaved.maxTokens, 200000)
  assert.equal(legacySaved.defaultContext, 262144)
  assert.equal(legacySaved.defaultMaxTokens, 200000)
  assert.equal(legacySaved.contextCustom, false)
  assert.equal(legacySaved.maxTokensCustom, false)
  assert.deepEqual(legacySaved.inputs, ['image'])
  const chosen = configure(official, {}, { contextWindow: 131072, maxOutputTokens: 64000 }, formats)
  const applied = describe(official, { official: chosen }, formats)
  assert.equal(applied.context, 131072)
  assert.equal(applied.maxTokens, 64000)
  assert.equal(applied.defaultContext, 262144)
  assert.equal(applied.defaultMaxTokens, 200000)
  assert.equal(applied.contextCustom, true)
  assert.equal(applied.maxTokensCustom, true)
  const reset = configure(official, chosen, { contextWindow: null, maxOutputTokens: null }, formats)
  assert.equal('contextWindow' in reset, false)
  assert.equal('maxOutputTokens' in reset, false)
  const restored = describe(official, { official: reset }, formats)
  assert.equal(restored.context, 262144)
  assert.equal(restored.maxTokens, 200000)
  assert.equal(restored.contextCustom, false)
  assert.equal(restored.maxTokensCustom, false)
  assert.throws(() => configure(official, {}, { contextWindow: 1023 }, formats), /上下文窗口/)
  assert.throws(() => configure(official, {}, { contextWindow: 4096.5 }, formats), /上下文窗口/)
  assert.throws(() => configure(official, {}, { maxOutputTokens: 0 }, formats), /最大输出/)
  assert.throws(() => configure(official, {}, { maxOutputTokens: 100000001 }, formats), /最大输出/)
  assert.throws(() => configure(official, {}, { maxOutputTokens: '64000' }, formats), /最大输出/)
})

test('every chat model exposes reasoning strength choices even when the gateway omits reasoning metadata', () => {
  const ids = ['gpt-6.3-astra', 'gemini-helium', 'claude-haiku-5-5', 'claude-fable-5-2',
    'deepseek-v4.1-flash-1214', 'glm-5.3-flash', 'kimi-k3.1-pro', 'minimax-m3.1-flash', 'step-5-preview']
  const rows = discover({ data: ids.map(id => ({ id })) })
  assert.ok(rows.every(row => row.kind === 'chat'))
  for (const row of rows) assert.deepEqual(row.efforts, ['none', 'low', 'medium', 'high', 'xhigh', 'max'])
  const explicit = discover({ data: [{ id: 'catalog-declared', reasoning_efforts: ['off', 'high', 'max', 'unknown', 'high'] }] })[0]
  assert.deepEqual(explicit.efforts, ['off', 'high', 'max'])
  const selected = configure(rows[0], {}, { effort: 'xhigh' }, { chat: { image: [], audio: [], video: [] } })
  assert.equal(selected.effort, 'xhigh')
  const media = { chat: { image: [] }, responses: { image: [] }, anthropic: { image: [] }, gemini: { image: [] } }
  assert.equal(describe(rows[0], { [rows[0].id]: { effort: 'none' } }, media).effort, 'none')
  assert.throws(() => configure(rows[0], {}, { effort: 'minimal' }, { chat: { image: [] } }), /不支持该推理设置/)
  const image = discover({ data: [{ id: 'gpt-image-2.6-sunburst' }] })[0]
  assert.equal(image.kind, 'image')
  assert.deepEqual(image.efforts, [])
})

test('groups models by gateway vendor names, never by product or model series', () => {
  const rows = discover({ data: [
    { id: 'gemini-4-carbon (0.5x)' }, { id: 'gemini-helium' }, { id: 'claude-opus-5-5' },
    { id: 'gpt-6.3-astra' }, { id: 'deepseek-v4.1-flash-1214' }, { id: 'glm-5.3-flash' },
    { id: 'moonshotai/kimi-k3.1-pro' }, { id: 'qwen-plus' }, { id: 'minimax-m3.1-flash' },
    { id: 'seed-oss' }, { id: 'mimo-v3' }, { id: 'ernie-6' }, { id: 'step-5-preview' },
    { id: 'custom-model', owned_by: 'Acme Labs' },
  ] }, {
    vendors: [
      { id: -1, name: 'Google' }, { id: -2, name: 'Anthropic' }, { id: -3, name: 'OpenAI' },
      { id: -4, name: 'DeepSeek' }, { id: -5, name: '智谱' }, { id: -6, name: 'Moonshot' },
      { id: -7, name: '阿里巴巴' }, { id: -8, name: 'MiniMax' }, { id: -9, name: '自定义厂商' },
    ],
    data: [
      { model_name: 'gemini-4-carbon', vendor_id: -1 }, { model_name: 'claude-opus-5-5', vendor_id: -2 },
      { model_name: 'gpt-6.3-astra', vendor_id: -3 }, { model_name: 'deepseek-v4.1-flash-1214', vendor_id: -4 },
      { model_name: 'glm-5.3-flash', vendor_id: -5 }, { model_name: 'kimi-k3.1-pro', vendor_id: -6 },
      { model_name: 'qwen-plus', vendor_id: -7 }, { model_name: 'minimax-m3.1-flash', vendor_id: -8 },
      { model_name: 'custom-model', vendor_id: -9 }, { model_name: 'gemini-helium', vendor_id: -1 },
    ],
  })
  const byId = Object.fromEntries(rows.map(row => [row.id, row.family]))
  assert.deepEqual(byId, {
    'gemini-4-carbon (0.5x)': 'Google', 'gemini-helium': 'Google', 'claude-opus-5-5': 'Anthropic',
    'gpt-6.3-astra': 'OpenAI', 'deepseek-v4.1-flash-1214': 'DeepSeek', 'glm-5.3-flash': '智谱',
    'moonshotai/kimi-k3.1-pro': 'Moonshot', 'qwen-plus': '阿里巴巴', 'minimax-m3.1-flash': 'MiniMax',
    'seed-oss': '字节跳动', 'mimo-v3': '小米', 'ernie-6': '百度', 'step-5-preview': '阶跃星辰',
    'custom-model': '自定义厂商',
  })
  // Different models from the same vendor stay in one flat vendor group.
  assert.deepEqual([...new Set(rows.filter(row => row.family === 'Google').map(row => row.id))].sort(),
    ['gemini-4-carbon (0.5x)', 'gemini-helium'])
})

test('image generation models stay out of the chat catalog even when advertised as OpenAI-compatible', () => {
  const imageIds = ['nano-banana-2 (1x)', 'nano-banana-2.1', 'nano-banana-pro', 'nano-banana-3',
    'gpt-image-2.6-sunburst', 'Midjourney v8.2-2K', 'seedream-5.5', 'flux-pro', 'imagen-4', 'gemini-4-neon-image']
  const rows = discover({ data: imageIds.map(id => ({ id, supported_endpoint_types: ['openai'] })) })
  assert.equal(rows.length, imageIds.length)
  assert.ok(rows.every(row => row.kind === 'image'), rows.map(row => [row.id, row.kind]))
  const rowsWithExplicitEditing = discover({ data: [{ id: 'picture-maker', supported_endpoint_types: ['image-edits'] }] })
  assert.equal(rowsWithExplicitEditing[0].kind, 'image')
  const chatRows = discover({ data: [{ id: 'gpt-6.3-astra' }, { id: 'claude-sonnet-5' }, { id: 'deepseek-flash' }] })
  assert.ok(chatRows.every(row => row.kind === 'chat'))
})
