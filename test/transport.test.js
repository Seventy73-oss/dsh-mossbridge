import test from 'node:test'
import assert from 'node:assert/strict'
import { createTransport } from '../src/transport.js'

test('transport uses the host fetch with its dispatcher only for direct origins and falls back for proxied, invalid or broken routes', async () => {
  const calls = []
  let closed = 0
  let loads = 0
  const agent = { destroy: async () => { closed += 1 } }
  const host = {
    agent,
    proxyRouteFor: origin => {
      if (origin === 'https://proxied.example') return { proxied: true, proxy: 'http://proxy.example:8080' }
      if (origin === 'https://broken.example') throw new Error('policy unavailable')
      return { proxied: false }
    },
    fetch: async (input, init) => {
      calls.push({ kind: 'host', input: String(input), dispatcher: init.dispatcher, headers: init.headers })
      return new Response('host')
    },
  }
  const fallback = async (input, init) => {
    calls.push({ kind: 'fallback', input: String(input), dispatcher: init?.dispatcher })
    return new Response('fallback')
  }
  const transport = createTransport({ loadHost: () => { loads += 1; return host }, fallback })
  const init = { method: 'POST', headers: { accept: 'application/json' } }

  assert.equal(await (await transport.fetch('https://direct.example/v1', init)).text(), 'host')
  assert.equal(await (await transport.fetch('https://proxied.example/v1', init)).text(), 'fallback')
  assert.equal(await (await transport.fetch('https://broken.example/v1', init)).text(), 'fallback')
  assert.equal(await (await transport.fetch('not a url', init)).text(), 'fallback')
  const form = new FormData()
  form.append('file', new Blob(['x'], { type: 'text/plain' }), 'x.txt')
  assert.equal(await (await transport.fetch('https://direct.example/upload', { method: 'POST', body: form })).text(), 'fallback')
  assert.deepEqual(calls.map(call => call.kind), ['host', 'fallback', 'fallback', 'fallback', 'fallback'])
  assert.equal(calls[0].dispatcher, agent)
  assert.equal(calls[0].headers, init.headers)
  assert.equal('dispatcher' in init, false)
  assert.equal(loads, 1)

  await transport.close()
  assert.equal(closed, 1)
  await transport.close()
  assert.equal(closed, 1)
})

test('transport falls back when the host transport cannot be loaded or closed', async () => {
  const calls = []
  const transport = createTransport({
    loadHost: () => { throw new Error('host package unavailable') },
    fallback: async input => { calls.push(String(input)); return new Response('fallback') },
  })
  assert.equal(await (await transport.fetch('https://direct.example/v1')).text(), 'fallback')
  assert.deepEqual(calls, ['https://direct.example/v1'])
  await transport.close()
})
