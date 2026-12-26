// Run using Desktop's ELECTRON_RUN_AS_NODE=1 runtime. No user storage is opened.
import { createRequire } from 'node:module'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { createHub } from '../src/hub.js'
import { createAdapter } from '../src/adapter.js'
import { mediaFormats } from '../src/encode.js'
import { describe, discover } from '../src/catalog.js'
const req = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
const load = name => import(pathToFileURL(req.resolve('@deepseek-ai/' + name)))
const { JsonStorageBackend } = await load('dsh-storage-json')
const { credentialKey } = await load('dsh-credentials')
const { Context } = await load('cordis')
const folder = await mkdtemp(join(tmpdir(), 'dsh-mossbridge-check-'))
const store = new JsonStorageBackend(folder)
const storageApp = new Context()
storageApp.provide('storage', { backend: { get: () => store } })
let hub
const plugin = { name: 'test-mossbridge-storage', inject: ['storage'], async apply(ctx) { hub = await createHub(ctx, {}) } }
const fiber = await storageApp.plugin(plugin)
await hub.action({ action: 'origin', origin: 'https://z1rry.cyou' })
const first = hub
await fiber.restart()
await assert.rejects(first.action({ action: 'status' }), { name: 'AbortError' })
assert.equal((await hub.action({ action: 'status' })).origin, 'https://z1rry.cyou')
await fiber.dispose()
const reinstalled = await storageApp.plugin(plugin)
assert.equal((await hub.action({ action: 'status' })).origin, 'https://z1rry.cyou')
await reinstalled.dispose()
await store.close()
assert.equal(credentialKey('dsh-mossbridge', 'key-1234-56'), 'dsh-mossbridge/key-1234-56')
console.log('PASS Desktop Cordis restart, unload/reinstall, saved settings and credential naming', folder)

const { LlmRuntime, AssistantStreamAccumulator } = await load('dsh-llm')
const app = new Context()
const llm = new LlmRuntime(app)
const data = Buffer.from('0000ftypisom0000')
app.provide('attachments', { async *readFileStream() { yield data }, fileHostPath() { return undefined } })
const [model] = discover({ data: [{ id: 'gemini-4-neon' }] })
const item = describe(model, { [model.id]: { protocol: 'gemini', inputs: { gemini: ['video'] } } }, mediaFormats)
const directory = {
  list: async () => [item],
  connection: async () => ({ origin: 'https://mossbridge.top', key: 'dummy', signal: new AbortController().signal, models: [item] }),
}
let sent
const adapter = createAdapter(app, directory, async (url, opts) => {
  sent = { url, body: JSON.parse(opts.body) }
  return Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: 'motion' }] }, finishReason: 'STOP' }] })
})
const unregister = llm.registerAdapter(['mossbridge'], adapter)
const call = await llm.prepareCall({ provider: 'mossbridge', model: model.id })
const message = { role: 'user', id: 'u1', source: { kind: 'user' }, content: [{ type: 'text', text: 'Describe' },
  { type: 'file', attachment: { attachmentId: '0123456789abcdef'.repeat(4), name: 'clip.mp4', bytes: data.length } }] }
const chunks = await Array.fromAsync(call.stream({ ...call.config, messages: [message] }))
assert.equal(chunks.at(-1)?.reason?.kind, 'stop', JSON.stringify(chunks.at(-1)))
assert.ok(sent.url.includes('streamGenerateContent'))
assert.ok(JSON.stringify(sent.body).includes(data.toString('base64')))
assert.ok(!JSON.stringify(sent.body).includes('clip.mp4'))
const accumulator = new AssistantStreamAccumulator()
for (const chunk of chunks) accumulator.push({ time: Date.now(), chunk })
unregister()
console.log('PASS real Cordis LlmRuntime → file projection → video bytes → Gemini → DSH stream accumulator')
