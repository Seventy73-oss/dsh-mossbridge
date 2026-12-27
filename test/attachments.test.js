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

test('image files arriving as file blocks are sent as image bytes after DSH projection', async () => {
  const cases = [
    ['photo.png', Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), 'image/png'],
    ['photo.jpg', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), 'image/jpeg'],
    ['photo.webp', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(4)]), 'image/webp'],
    ['photo.gif', Buffer.from('GIF89a0000'), 'image/gif'],
  ]
  for (const [name, bytes, mediaType] of cases) {
    const bridge = createMediaBridge({
      async *readFileStream(ref) {
        assert.equal(ref.name, name)
        yield bytes
      },
    })
    const attachment = { attachmentId: 'image-file', name, bytes: bytes.length }
    const original = {
      provider: 'mossbridge',
      messages: [{ id: 'u', role: 'user', content: [{ type: 'text', text: '看图片' }, { type: 'file', attachment }] }],
    }
    const projected = {
      ...original,
      messages: [{ id: 'u', role: 'user', content: [{ type: 'text', text: '看图片' }, { type: 'text', text: 'file path' }] }],
    }
    async function* dispatch() {
      const messages = await bridge.prepare(projected, ['image'], { image: [mediaType] })
      yield messages[0]
    }
    const [message] = await Array.fromAsync(bridge.capture(original, dispatch))
    assert.deepEqual(message.content[1], { type: 'image', mediaType, data: bytes.toString('base64') })
  }
})
