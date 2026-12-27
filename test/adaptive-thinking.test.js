import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeRequest } from '../src/encode.js'

test('anthropic adaptive-thinking models use effort and omit budget_tokens', () => {
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]
  const build = (model, extra) => encodeRequest('anthropic', { model, messages, ...extra }).body

  const high = build('claude-sonnet-5-6 (1.2x)', { reasoningEffort: 'high', maxTokens: 512, temperature: 0.4 })
  assert.equal(high.max_tokens, 512)
  assert.deepEqual(high.thinking, { type: 'adaptive', display: 'summarized' })
  assert.deepEqual(high.output_config, { effort: 'high' })
  assert.equal('temperature' in high, false)
  assert.equal(JSON.stringify(high).includes('budget_tokens'), false)

  const low = build('claude-opus-4-7', { reasoningEffort: 'minimal' })
  assert.deepEqual(low.output_config, { effort: 'low' })
  const xhigh = build('claude-haiku-5-5', { reasoningEffort: 'xhigh' })
  assert.deepEqual(xhigh.output_config, { effort: 'xhigh' })

  const off = build('claude-sonnet-5-6', { reasoningEffort: 'none', maxTokens: 512, temperature: 0.4 })
  assert.equal('thinking' in off, false)
  assert.equal('output_config' in off, false)
  assert.equal('temperature' in off, false)
  assert.equal('budget_tokens' in off, false)

  const legacy = build('claude-sonnet-4-5', { reasoningEffort: 'high' })
  assert.deepEqual(legacy.thinking, { type: 'enabled', budget_tokens: 16384 })
})
