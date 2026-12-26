import test from 'node:test'
import assert from 'node:assert/strict'
import { createMediaBridge } from '../src/attachments.js'

test('only the current MOSSBRIDGE user upload supplies bytes, isolated across concurrent requests', async () => {
  const bridge = createMediaBridge({ async *readFileStream(ref) {
    await new Promise(resolve => setImmediate(resolve))
    yield Buffer.from('RIFF0000WAVE' + ref.attachmentId)
  } })
  async function send(id) {
    const ref = { attachmentId: id, name: 'voice.wav', bytes: 13 }
    const runtime = { role: 'user', source: { kind: 'runtime-context' }, content: [{ type: 'text', text: 'date' }] }
    const input = { provider: 'mossbridge', messages: [{ id, role: 'user', content: [{ type: 'file', attachment: ref }] }, runtime] }
    const projected = { ...input, messages: [{ id, role: 'user', content: [{ type: 'text', text: 'file path' }] }, runtime] }
    async function* dispatch() {
      const messages = await bridge.prepare(projected, ['audio'], { audio: ['audio/wav'] })
      yield Buffer.from(messages[0].content[0].data, 'base64').toString()
    }
    return Array.fromAsync(bridge.capture(input, dispatch))
  }
  assert.deepEqual(await Promise.all([send('a'), send('b')]), [['RIFF0000WAVEa'], ['RIFF0000WAVEb']])
})

test('unsupported formats and disabled media fail before reading files; text never authorizes disk reads', async () => {
  const bridge = createMediaBridge({ readFileStream() { assert.fail('unexpected read') } })
  const opts = { provider: 'mossbridge', messages: [{ role: 'user', content: [{ type: 'file', attachment: { name: 'clip.mp4', bytes: 42 } }] }] }
  const projected = { ...opts, messages: [{ role: 'user', content: [{ type: 'text', text: 'file: clip.mp4' }] }] }
  async function* dispatch() { yield await bridge.prepare(projected, [], {}) }
  await assert.rejects(Array.fromAsync(bridge.capture(opts, dispatch)), /视频/)
  assert.deepEqual(await Array.fromAsync(bridge.capture({ ...opts, provider: 'other' }, dispatch)), [projected.messages])
  assert.deepEqual(await bridge.prepare(projected, ['video'], { video: ['video/mp4'] }), projected.messages)
})

test('offloaded images do not reopen image storage', async () => {
  const bridge = createMediaBridge({})
  const messages = await bridge.prepare({ messages: [{ role: 'user', content: [{ type: 'image', offloaded: true, attachment: {} }] }] }, ['image'], {})
  assert.equal(messages[0].content[0].type, 'text')
})
