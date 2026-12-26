import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fsp } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { registerGenerators, IMAGE_TOOL_NAME, VIDEO_TOOL_NAME, MossbridgeError } from '../src/generators.js'

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const WEBM = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(8)])
const MP4 = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypisom'), Buffer.alloc(8)])
const KEY = 'sk-test-secret'
const ORIGIN = 'https://mossbridge.top'
const MODELS = [
  { id: 'img-default', kind: 'image', enabled: true },
  { id: 'img-alt', kind: 'image', enabled: true },
  { id: 'img-off', kind: 'image', enabled: false },
  { id: 'vid-default', kind: 'video', enabled: true },
  { id: 'vid-alt', kind: 'video', enabled: true },
  { id: 'vid-off', kind: 'video', enabled: false },
  { id: 'gpt-chat', kind: 'chat', enabled: true },
]

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}
function textResponse(value, { status = 200 } = {}) {
  return new Response(value, { status, headers: { 'content-type': 'text/plain' } })
}
function bytesResponse(bytes, type) {
  return new Response(bytes, { status: 200, headers: { 'content-type': type } })
}

async function setup(t, { handler, connection = {}, connectionError, sandboxMode = 'workspace-write', policyMode, writeError, lookupHost, options = {} } = {}) {
  const workspace = await fsp.mkdtemp(path.join(os.tmpdir(), 'mossbridge-gen-'))
  t.after(() => fsp.rm(workspace, { recursive: true, force: true }))
  const effectivePolicyMode = policyMode ?? sandboxMode
  const registered = []
  const disposed = []
  const writes = []
  const ctx = {
    tools: {
      register(tool) {
        registered.push(tool)
        return () => { disposed.push(tool.name) }
      },
    },
    workingDirectory: {
      async ensure(_agent, signal) {
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
        return workspace
      },
    },
    fs: {
      sandboxMode,
      async resolve(targetPath, opts = {}) {
        const absolute = path.resolve(opts.cwd ?? workspace, targetPath)
        return { targetKey: absolute, displayPath: absolute }
      },
      async writeBytes(target, data, intent, signal, policy) {
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
        writes.push({ target, bytes: Buffer.from(data), intent, policy })
        if (writeError) throw writeError
        if (policy?.mode === 'read-only' || sandboxMode === 'read-only') {
          const error = new Error('[sandbox: file access denied under read-only mode]')
          error.code = 'FS_SANDBOX_DENIED'
          throw error
        }
        await fsp.mkdir(path.dirname(target.displayPath), { recursive: true })
        await fsp.writeFile(target.displayPath, data, intent?.kind === 'createIfAbsent' ? { flag: 'wx' } : undefined)
        return { operation: 'create', version: 'v1' }
      },
    },
    get(name) {
      if (name === 'sandboxPolicy') return { resolve: () => ({ mode: effectivePolicyMode, workspaceRoot: workspace }) }
      return undefined
    },
  }
  const conn = { origin: ORIGIN, key: KEY, imageModel: 'img-default', videoModel: 'vid-default', models: MODELS, ...connection }
  let connectionCalls = 0
  const getConnection = async () => {
    connectionCalls += 1
    if (connectionError) throw connectionError
    return conn
  }
  const calls = []
  const fetchFn = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url
    calls.push({ url, method: init.method ?? 'GET', headers: new Headers(init.headers ?? {}), body: init.body, redirect: init.redirect })
    if (!handler) throw new Error(`unexpected fetch ${url}`)
    return handler(url, init, calls.length)
  }
  const dispose = registerGenerators(ctx, getConnection, {
    fetchFn,
    lookupHost: lookupHost ?? (async () => [{ address: '93.184.216.34', family: 4 }]),
    pollIntervalMs: 1,
    generationBudgetMs: 5000,
    ...options,
  })
  const tool = name => registered.find(candidate => candidate.name === name)
  const exec = signal => ({ agent: { session: { header: { cwd: workspace } } }, signal: signal ?? new AbortController().signal })
  return { workspace, ctx, registered, disposed, writes, calls, dispose, tool, exec, conn, connectionCount: () => connectionCalls }
}

test('registers two independent raw-schema tools, pins the origin, and saves image bytes', async t => {
  const h = await setup(t, {
    handler: url => {
      if (url === `${ORIGIN}/v1/images/generations`) return jsonResponse({ data: [{ b64_json: PNG.toString('base64') }, { url: 'https://cdn.example.com/out.png' }] })
      if (url === 'https://cdn.example.com/out.png') return bytesResponse(PNG, 'image/png')
      throw new Error('unexpected ' + url)
    },
  })
  assert.deepEqual(h.registered.map(tool => tool.name), [IMAGE_TOOL_NAME, VIDEO_TOOL_NAME])
  const imageTool = h.tool(IMAGE_TOOL_NAME)
  assert.deepEqual(imageTool.parameters.required, ['prompt'])
  assert.equal(imageTool.parameters.additionalProperties, false)
  assert.deepEqual(imageTool.output.schema.required, ['prompt', 'model', 'images'])
  assert.equal(imageTool.isConcurrencySafe({ prompt: 'x' }), true)

  const result = await imageTool.execute({ prompt: '  a red kite over the sea  ', size: '1024x1024', n: 2, quality: 'hd', options: { seed: 7 } }, h.exec())
  assert.equal(result.prompt, 'a red kite over the sea')
  assert.equal(result.model, 'img-default')
  assert.equal(result.images.length, 2)
  assert.equal(h.calls.length, 2)
  assert.equal(h.calls[0].url, `${ORIGIN}/v1/images/generations`)
  assert.equal(h.calls[0].method, 'POST')
  assert.equal(h.calls[0].headers.get('authorization'), `Bearer ${KEY}`)
  assert.equal(h.calls[0].redirect, 'manual')
  assert.deepEqual(JSON.parse(h.calls[0].body), { seed: 7, model: 'img-default', prompt: 'a red kite over the sea', n: 2, size: '1024x1024', quality: 'hd' })
  assert.equal(h.calls[1].headers.has('authorization'), false)
  assert.equal(h.calls[1].method, 'GET')
  assert.equal(h.connectionCount(), 1)

  for (const image of result.images) {
    assert.match(image.path, /^mossbridge-images\/mossbridge-.*\.png$/)
    assert.equal(image.mediaType, 'image/png')
    assert.equal(image.bytes, PNG.length)
    assert.deepEqual(await fsp.readFile(path.join(h.workspace, image.path)), PNG)
  }
  assert.equal(h.writes.length, 2)
  assert.deepEqual(h.writes[0].intent, { kind: 'createIfAbsent' })
  assert.equal(h.writes[0].policy.mode, 'workspace-write')
  const content = imageTool.output.render({}, result)
  assert.match(content[0].text, /mossbridge-images/)
  assert.match(content[0].text, /img-default/)
  h.dispose()
  assert.deepEqual(h.disposed.sort(), [IMAGE_TOOL_NAME, VIDEO_TOOL_NAME].sort())
})

test('image edits send workspace reference images as multipart with an explicit enabled model', async t => {
  const h = await setup(t, {
    handler: async (url, init) => {
      if (url === `${ORIGIN}/v1/images/edits`) {
        assert.equal(init.headers['content-type'], undefined)
        return jsonResponse({ data: [{ b64_json: PNG.toString('base64') }] })
      }
      throw new Error('unexpected ' + url)
    },
  })
  await fsp.mkdir(path.join(h.workspace, 'ref'))
  await fsp.writeFile(path.join(h.workspace, 'ref', 'pixel.png'), PNG)
  const result = await h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'add a hat', model: 'img-alt', referenceImagePaths: ['ref/pixel.png'], n: 1 }, h.exec())
  assert.equal(result.model, 'img-alt')
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].url, `${ORIGIN}/v1/images/edits`)
  assert.equal(h.calls[0].headers.get('authorization'), `Bearer ${KEY}`)
  const form = h.calls[0].body
  assert.ok(form instanceof FormData)
  assert.equal(form.get('model'), 'img-alt')
  assert.equal(form.get('prompt'), 'add a hat')
  assert.equal(form.get('n'), '1')
  const file = form.get('image')
  assert.equal(file.name, 'pixel.png')
  assert.equal(file.type, 'image/png')
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), PNG)
})

test('only explicit workspace reference paths are read; prompt paths and outside files are never attachments', async t => {
  const outsideDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'mossbridge-outside-'))
  t.after(() => fsp.rm(outsideDir, { recursive: true, force: true }))
  const outsideFile = path.join(outsideDir, 'secret.png')
  await fsp.writeFile(outsideFile, PNG)
  const h = await setup(t, { handler: () => jsonResponse({ data: [{ b64_json: PNG.toString('base64') }] }) })

  const prompt = `replace the pixel using ${outsideFile} and ref/placeholder.png`
  await h.tool(IMAGE_TOOL_NAME).execute({ prompt }, h.exec())
  assert.equal(h.calls[0].url, `${ORIGIN}/v1/images/generations`)
  assert.equal(typeof h.calls[0].body, 'string')
  assert.equal(JSON.parse(h.calls[0].body).prompt, prompt)

  const before = h.calls.length
  for (const referenceImagePaths of [['../' + path.basename(outsideFile)], [outsideFile]]) {
    await assert.rejects(h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'edit', referenceImagePaths }, h.exec()), /工作区内/)
  }
  await fsp.writeFile(path.join(h.workspace, 'fake.png'), 'not an image')
  await assert.rejects(h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'edit', referenceImagePaths: ['fake.png'] }, h.exec()), /参考图片/)
  assert.equal(h.calls.length, before)
})

test('image and video models are restricted to enabled models of the right kind and empty defaults disable the tool', async t => {
  const h = await setup(t, { handler: () => { throw new Error('must not fetch') } })
  const image = h.tool(IMAGE_TOOL_NAME)
  for (const model of ['img-off', 'gpt-chat', 'missing']) {
    await assert.rejects(image.execute({ prompt: 'x', model }, h.exec()), /不是当前 Key 已启用的图片模型/)
  }
  assert.equal(h.calls.length, 0)

  const h2 = await setup(t, { connection: { imageModel: '' }, handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(h2.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x', model: 'img-alt' }, h2.exec()), /未开启/)
  const h3 = await setup(t, { connection: { videoModel: '' }, handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(h3.tool(VIDEO_TOOL_NAME).execute({ prompt: 'x', model: 'vid-alt' }, h3.exec()), /未开启/)
  const h4 = await setup(t, { connection: { imageModel: 'img-off' }, handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(h4.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h4.exec()), /默认图片模型/)
  const h5 = await setup(t, { handler: () => { throw new Error('must not fetch') } })
  for (const model of ['vid-off', 'gpt-chat']) {
    await assert.rejects(h5.tool(VIDEO_TOOL_NAME).execute({ prompt: 'x', model }, h5.exec()), /不是当前 Key 已启用的视频模型/)
  }
  for (const harness of [h, h2, h3, h4, h5]) assert.equal(harness.calls.length, 0)
})

test('async image tasks poll the pinned origin and downloads follow only revalidated public redirects without the key', async t => {
  let polls = 0
  const h = await setup(t, {
    handler: url => {
      if (url === `${ORIGIN}/v1/images/generations`) return jsonResponse({ data: [{ task_id: 'task-1' }] })
      if (url === `${ORIGIN}/v1/tasks/task-1`) {
        polls += 1
        return polls === 1
          ? jsonResponse({ data: { status: 'pending' } })
          : jsonResponse({ data: { status: 'completed', result: { data: { image_urls: ['https://cdn.example.com/a.png'] } } } })
      }
      if (url === 'https://cdn.example.com/a.png') return new Response(null, { status: 302, headers: { location: 'https://cdn2.example.com/b.png' } })
      if (url === 'https://cdn2.example.com/b.png') return bytesResponse(PNG, 'image/png')
      throw new Error('unexpected ' + url)
    },
  })
  const result = await h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h.exec())
  assert.equal(result.images.length, 1)
  assert.deepEqual(h.calls.map(call => call.url), [
    `${ORIGIN}/v1/images/generations`,
    `${ORIGIN}/v1/tasks/task-1`,
    `${ORIGIN}/v1/tasks/task-1`,
    'https://cdn.example.com/a.png',
    'https://cdn2.example.com/b.png',
  ])
  assert.equal(h.connectionCount(), 1)
  for (const call of h.calls.slice(3)) {
    assert.equal(call.headers.has('authorization'), false)
    assert.equal(call.redirect, 'manual')
  }
  for (const call of h.calls.slice(0, 3)) assert.equal(call.headers.get('authorization'), `Bearer ${KEY}`)
  assert.deepEqual(await fsp.readFile(path.join(h.workspace, result.images[0].path)), PNG)
})

test('cancelling during polling rejects promptly and never resubmits', async t => {
  const controller = new AbortController()
  let polls = 0
  const h = await setup(t, {
    options: { pollIntervalMs: 60_000, generationBudgetMs: 60_000 },
    handler: (_url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ task_id: 'task-cancel' }] })
      polls += 1
      controller.abort()
      return jsonResponse({ data: { status: 'pending' } })
    },
  })
  await assert.rejects(h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h.exec(controller.signal)), error => {
    assert.equal(error.code, 'MOSSBRIDGE_CANCELLED')
    assert.match(error.message, /取消/)
    return true
  })
  assert.equal(polls, 1)
  assert.equal(h.calls.filter(call => call.method === 'POST').length, 1)
  assert.equal(h.connectionCount(), 1)
})

test('poll deadline times out without resubmitting the billable submit', async t => {
  let polls = 0
  const h = await setup(t, {
    options: { pollIntervalMs: 5, generationBudgetMs: 40 },
    handler: (_url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ task_id: 'task-slow' }] })
      polls += 1
      return jsonResponse({ data: { status: 'pending' } })
    },
  })
  await assert.rejects(h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h.exec()), error => {
    assert.equal(error.code, 'MOSSBRIDGE_IMAGE_TASK_TIMEOUT')
    assert.match(error.message, /task-slow/)
    assert.match(error.message, /未重新提交/)
    return true
  })
  assert.equal(h.calls.filter(call => call.method === 'POST').length, 1)
  assert.ok(polls >= 1)
  assert.equal(h.writes.length, 0)
})

test('submission failures are explicit, sanitized, and never retried', async t => {
  const h1 = await setup(t, { handler: () => { throw new TypeError('connect ECONNREFUSED 127.0.0.1') } })
  await assert.rejects(h1.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h1.exec()), /未自动重试/)
  assert.equal(h1.calls.length, 1)
  assert.equal(h1.connectionCount(), 1)

  const h2 = await setup(t, { handler: () => textResponse(`upstream said ${KEY} is invalid`, { status: 500 }) })
  await assert.rejects(h2.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h2.exec()), error => {
    assert.equal(error.code, 'MOSSBRIDGE_MEDIA_HTTP_500')
    assert.match(error.message, /HTTP 500/)
    assert.match(error.message, /\[REDACTED\]/)
    assert.equal(error.message.includes(KEY), false)
    return true
  })
  assert.equal(h2.calls.length, 1)

  const h3 = await setup(t, { handler: () => new Response(null, { status: 302, headers: { location: 'https://evil.example/steal' } }) })
  await assert.rejects(h3.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h3.exec()), /重定向/)
  assert.equal(h3.calls.length, 1)
  assert.equal(h3.calls.some(call => call.url.startsWith('https://evil.example')), false)

  const h4 = await setup(t, { handler: () => jsonResponse({}) })
  await assert.rejects(h4.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h4.exec()), error => {
    assert.equal(error.code, 'MOSSBRIDGE_IMAGE_RESPONSE_EMPTY')
    return true
  })
  assert.equal(h4.calls.length, 1)
  assert.equal(h4.writes.length, 0)
})

test('video generation submits once, polls the pinned origin, and saves an MP4 into the workspace', async t => {
  let polls = 0
  const h = await setup(t, {
    handler: (url, init) => {
      if (url === `${ORIGIN}/v1/video/generations` && init.method === 'POST') return jsonResponse({ task_id: 'vid-1' })
      if (url === `${ORIGIN}/v1/video/generations/vid-1`) {
        polls += 1
        return polls === 1
          ? jsonResponse({ status: 'running' })
          : jsonResponse({ data: { status: 'completed', output: { video_url: 'https://cdn.example.com/clip.mp4' } } })
      }
      if (url === 'https://cdn.example.com/clip.mp4') return bytesResponse(MP4, 'video/mp4')
      throw new Error('unexpected ' + url)
    },
  })
  const result = await h.tool(VIDEO_TOOL_NAME).execute({ prompt: 'waves at dusk', model: 'vid-alt', durationSeconds: 6, size: '1280x720', options: { seed: 11 } }, h.exec())
  assert.deepEqual(result, { videoPath: result.videoPath, mediaType: 'video/mp4', bytes: MP4.length, model: 'vid-alt', taskId: 'vid-1', durationSeconds: 6 })
  assert.match(result.videoPath, /^mossbridge-videos\/mossbridge-.*\.mp4$/)
  assert.deepEqual(await fsp.readFile(path.join(h.workspace, result.videoPath)), MP4)
  assert.equal(h.calls[0].url, `${ORIGIN}/v1/video/generations`)
  assert.deepEqual(JSON.parse(h.calls[0].body), { seed: 11, model: 'vid-alt', prompt: 'waves at dusk', duration: 6, size: '1280x720' })
  assert.equal(h.calls[1].url, `${ORIGIN}/v1/video/generations/vid-1`)
  assert.equal(h.calls[2].url, `${ORIGIN}/v1/video/generations/vid-1`)
  assert.equal(h.calls[3].url, 'https://cdn.example.com/clip.mp4')
  assert.equal(h.calls[3].headers.has('authorization'), false)
  assert.equal(h.calls.filter(call => call.method === 'POST').length, 1)
  assert.equal(h.connectionCount(), 1)
  assert.equal(h.writes[0].intent.kind, 'createIfAbsent')
})

test('video direct results skip polling; upstream task failures are sanitized and never downloaded', async t => {
  const h = await setup(t, {
    handler: (url, init) => {
      if (url === `${ORIGIN}/v1/video/generations` && init.method === 'POST') return jsonResponse({ video_url: 'https://cdn.example.com/clip.webm' })
      if (url === 'https://cdn.example.com/clip.webm') return bytesResponse(WEBM, 'video/webm')
      throw new Error('unexpected ' + url)
    },
  })
  const direct = await h.tool(VIDEO_TOOL_NAME).execute({ prompt: 'x' }, h.exec())
  assert.equal(direct.taskId, 'direct')
  assert.equal(direct.mediaType, 'video/webm')
  assert.match(direct.videoPath, /\.webm$/)
  assert.equal(h.calls.length, 2)

  const h2 = await setup(t, {
    handler: (url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: { task_id: 'vid-fail' } })
      if (url === `${ORIGIN}/v1/video/generations/vid-fail`) return jsonResponse({ status: 'failed', error_message: `no quota for ${KEY}` })
      throw new Error('unexpected ' + url)
    },
  })
  await assert.rejects(h2.tool(VIDEO_TOOL_NAME).execute({ prompt: 'x' }, h2.exec()), error => {
    assert.equal(error.code, 'MOSSBRIDGE_VIDEO_TASK_FAILED')
    assert.match(error.message, /no quota/)
    assert.match(error.message, /\[REDACTED\]/)
    assert.equal(error.message.includes(KEY), false)
    return true
  })
  assert.equal(h2.calls.length, 2)
  assert.equal(h2.writes.length, 0)
})

test('downloads refuse loopback, private, link-local, credentialed and non-HTTP destinations', async t => {
  const cases = [
    { url: 'http://127.0.0.1/a.png' },
    { url: 'http://[::1]/a.png' },
    { url: 'file:///etc/passwd' },
    { url: 'https://cdn.example.com/a.png', lookup: async () => [{ address: '10.0.0.7', family: 4 }] },
    { url: 'https://user:pass@cdn.example.com/a.png', lookup: async () => [{ address: '93.184.216.34', family: 4 }] },
  ]
  for (const [index, entry] of cases.entries()) {
    const h = await setup(t, {
      lookupHost: entry.lookup,
      handler: (url, init) => {
        if (init.method === 'POST') return jsonResponse({ data: [{ url: entry.url }] })
        throw new Error('download should have been blocked: ' + url)
      },
    })
    await assert.rejects(h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h.exec()), MossbridgeError, `blocked case ${index}`)
    assert.equal(h.calls.length, 1, `no download call for case ${index}`)
    assert.equal(h.calls[0].method, 'POST')
  }

  const h = await setup(t, {
    handler: (url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ url: 'https://cdn.example.com/redirect.png' }] })
      if (url === 'https://cdn.example.com/redirect.png') return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } })
      throw new Error('redirect must not be followed: ' + url)
    },
  })
  await assert.rejects(h.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h.exec()), /公网 HTTP/)
  assert.equal(h.calls.length, 2)
  assert.equal(h.calls.some(call => call.url.includes('169.254.169.254')), false)
  assert.equal(h.calls[1].headers.has('authorization'), false)
})

test('oversized or non-media download responses are rejected before saving', async t => {
  const h1 = await setup(t, {
    handler: (_url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ url: 'https://cdn.example.com/huge.png' }] })
      return { ok: true, status: 200, headers: new Headers({ 'content-length': String(25 * 1024 * 1024 + 1) }), body: null }
    },
  })
  await assert.rejects(h1.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h1.exec()), /上限|25 MB/)
  assert.equal(h1.writes.length, 0)
  assert.equal(h1.calls.length, 2)

  const h2 = await setup(t, {
    handler: (_url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ url: 'https://cdn.example.com/not-image.png' }] })
      return bytesResponse(Buffer.from('<html>not an image</html>'), 'text/html')
    },
  })
  await assert.rejects(h2.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h2.exec()), /不是受支持的图片|不是受支持的 PNG/)
  assert.equal(h2.writes.length, 0)

  let sent = 0
  const h3 = await setup(t, {
    handler: (_url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ url: 'https://cdn.example.com/huge-stream.png' }] })
      const body = new ReadableStream({
        pull(controller) {
          if (sent >= 26) { controller.close(); return }
          sent += 1
          controller.enqueue(new Uint8Array(1024 * 1024))
        },
      })
      return new Response(body, { status: 200, headers: { 'content-type': 'image/png' } })
    },
  })
  await assert.rejects(h3.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h3.exec()), /上限|25 MB/)
  assert.equal(h3.writes.length, 0)

  const h4 = await setup(t, {
    handler: (_url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ b64_json: Buffer.from('not an image').toString('base64') }] })
      throw new Error('unexpected download')
    },
  })
  await assert.rejects(h4.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h4.exec()), /格式无效/)
  assert.equal(h4.writes.length, 0)
})

test('read-only sessions refuse before submitting, and sandbox write failures are reported after completion', async t => {
  const hReadOnly = await setup(t, { sandboxMode: 'read-only', handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(hReadOnly.tool(VIDEO_TOOL_NAME).execute({ prompt: 'x' }, hReadOnly.exec()), /只读/)
  await assert.rejects(hReadOnly.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, hReadOnly.exec()), /只读/)
  assert.equal(hReadOnly.calls.length, 0)
  assert.equal(hReadOnly.writes.length, 0)

  const denied = new Error('[sandbox: file access denied under workspace-write mode]')
  denied.code = 'FS_SANDBOX_DENIED'
  const hWrite = await setup(t, {
    writeError: denied,
    handler: (_url, init) => {
      if (init.method === 'POST') return jsonResponse({ data: [{ b64_json: PNG.toString('base64') }] })
      throw new Error('unexpected ' + _url)
    },
  })
  await assert.rejects(hWrite.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, hWrite.exec()), error => {
    assert.equal(error.code, 'MOSSBRIDGE_WRITE_DENIED')
    assert.match(error.message, /生成已完成/)
    return true
  })
  assert.equal(hWrite.calls.length, 1)
  assert.equal(hWrite.writes.length, 1)
  const files = await fsp.readdir(path.join(hWrite.workspace, 'mossbridge-images')).catch(() => [])
  assert.deepEqual(files, [])
})

test('invalid arguments are rejected locally before connection, file or network access', async t => {
  const h = await setup(t, { handler: () => { throw new Error('must not fetch') } })
  const image = h.tool(IMAGE_TOOL_NAME)
  const video = h.tool(VIDEO_TOOL_NAME)
  const bad = [
    [image, {}],
    [image, { prompt: '   ' }],
    [image, { prompt: 7 }],
    [image, { prompt: 'x', n: 0 }],
    [image, { prompt: 'x', n: 5 }],
    [image, { prompt: 'x', n: 1.5 }],
    [image, { prompt: 'x', extra: true }],
    [image, { prompt: 'x', options: [] }],
    [image, { prompt: 'x', options: { model: 'img-alt' } }],
    [image, { prompt: 'x', options: { image: 'x' } }],
    [image, { prompt: 'x', referenceImagePaths: 'ref.png' }],
    [image, { prompt: 'x', referenceImagePaths: Array.from({ length: 6 }, (_, index) => `ref${index}.png`) }],
    [video, { prompt: 'x', durationSeconds: 0 }],
    [video, { prompt: 'x', durationSeconds: 1.5 }],
    [video, { prompt: 'x', options: { duration: 4 } }],
    [video, { prompt: 'x', size: 1280 }],
  ]
  for (const [tool, args] of bad) await assert.rejects(tool.execute(args, h.exec()), MossbridgeError)
  const cyclic = { prompt: 'x', options: {} }
  cyclic.options.self = cyclic.options
  await assert.rejects(image.execute(cyclic, h.exec()), /options/)
  assert.equal(h.connectionCount(), 0)
  assert.equal(h.calls.length, 0)
})

test('connection failures and malformed origins surface clearly without network access', async t => {
  const h1 = await setup(t, { connectionError: new Error('MOSSBRIDGE 未配置 Key'), handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(h1.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h1.exec()), /无法读取 MOSSBRIDGE 连接设置: MOSSBRIDGE 未配置 Key/)
  assert.equal(h1.calls.length, 0)

  const h2 = await setup(t, { connection: { origin: 'http://mossbridge.top' }, handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(h2.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h2.exec()), /https/)
  assert.equal(h2.calls.length, 0)

  const h3 = await setup(t, { connection: { origin: 'https://mossbridge.top/v1' }, handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(h3.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h3.exec()), /origin/)
  assert.equal(h3.calls.length, 0)

  const h4 = await setup(t, { connection: { key: '' }, handler: () => { throw new Error('must not fetch') } })
  await assert.rejects(h4.tool(IMAGE_TOOL_NAME).execute({ prompt: 'x' }, h4.exec()), /API Key/)
  assert.equal(h4.calls.length, 0)
})
