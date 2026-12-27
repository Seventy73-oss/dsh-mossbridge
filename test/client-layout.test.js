import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

test('plugin root fills flex and block layouts while keeping the 880px cap', () => {
  const match = client.match(/\.msb\{([^}]*)\}/)
  assert.ok(match, 'root .msb rule must exist')
  const rule = match[1]
  assert.match(rule, /container:msb \/ inline-size/)
  assert.match(rule, /(?:^|;)width:100%/)
  assert.match(rule, /max-width:880px/)
  assert.match(rule, /margin-inline:auto/)
})
