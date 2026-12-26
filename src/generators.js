import { randomBytes } from 'node:crypto'
import { lookup as dnsLookup } from 'node:dns/promises'
import { promises as fsp } from 'node:fs'
import { isIP } from 'node:net'
import path from 'node:path'

export const IMAGE_TOOL_NAME = 'mossbridge_generate_image'
export const VIDEO_TOOL_NAME = 'mossbridge_generate_video'

const USER_AGENT = 'dsh-mossbridge/0.0.1'
const MAX_REFERENCES = 5
const MAX_REFERENCE_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_BYTES = 25 * 1024 * 1024
const MAX_VIDEO_BYTES = 200 * 1024 * 1024
const MAX_IMAGES = 8
const MAX_REDIRECTS = 3
const MAX_PROMPT_CHARS = 32_000
const IMAGE_DIR = 'mossbridge-images'
const VIDEO_DIR = 'mossbridge-videos'
const DONE_STATES = new Set(['completed', 'complete', 'succeeded', 'success', 'done'])
const FAILED_STATES = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled'])
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308])
const VIDEO_NESTED_KEYS = ['data', 'result', 'output', 'task', 'artifact', 'video', 'response']
const EXTENSIONS = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif',
  'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm',
}
const REFERENCE_EXTENSIONS = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }

export class MossbridgeError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'MossbridgeError'
    this.code = code
  }
}

function fail(code, message, cause) {
  throw new MossbridgeError(code, message, cause === undefined ? undefined : { cause })
}

const text = value => typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
const record = value => typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null
const errorMessage = error => error instanceof Error ? error.message : String(error)

function sanitize(value, key, limit = 600) {
  let out = value instanceof Error ? errorMessage(value) : String(value ?? '')
  if (typeof key === 'string' && key !== '') out = out.split(key).join('[REDACTED]')
  out = out.replace(/\s+/g, ' ').trim()
  return out.length > limit ? out.slice(0, limit) + '…' : out
}

function cancelled(what) {
  return new MossbridgeError('MOSSBRIDGE_CANCELLED', `MOSSBRIDGE ${what}已取消；生成任务未重新提交。`)
}

function throwIfAborted(signal, what) {
  if (signal?.aborted) throw cancelled(what)
}

function sleep(ms, signal, what) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(cancelled(what)); return }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
    function onAbort() { clearTimeout(timer); reject(cancelled(what)) }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function makeRuntime(options) {
  const number = (value, fallback, name) => {
    if (value === undefined) return fallback
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new TypeError(`registerGenerators: ${name} must be a non-negative finite number`)
    return value
  }
  const budget = number(options.generationBudgetMs, 600_000, 'generationBudgetMs')
  if (budget <= 0) throw new TypeError('registerGenerators: generationBudgetMs must be positive')
  return {
    fetchFn: typeof options.fetchFn === 'function' ? options.fetchFn : globalThis.fetch,
    now: typeof options.now === 'function' ? options.now : Date.now,
    lookupHost: typeof options.lookupHost === 'function' ? options.lookupHost : (host, opts) => dnsLookup(host, opts),
    imagePollIntervalMs: number(options.imagePollIntervalMs ?? options.pollIntervalMs, 3000, 'pollIntervalMs'),
    videoPollIntervalMs: number(options.videoPollIntervalMs ?? options.pollIntervalMs, 5000, 'pollIntervalMs'),
    generationBudgetMs: budget,
  }
}

function optionalService(ctx, name) {
  if (ctx === null || typeof ctx !== 'object') return undefined
  try {
    if (typeof ctx.get === 'function') return ctx.get(name)
  } catch { /* service absent */ }
  return undefined
}

function serviceFs(ctx) {
  const fs = ctx?.fs ?? optionalService(ctx, 'fs')
  if (!fs || typeof fs.resolve !== 'function' || typeof fs.writeBytes !== 'function') {
    fail('MOSSBRIDGE_FS_UNAVAILABLE', 'MOSSBRIDGE 媒体工具需要 DSH 的 fs 服务才能保存生成结果。')
  }
  return fs
}

function normalizeOrigin(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') fail('MOSSBRIDGE_ORIGIN_INVALID', 'MOSSBRIDGE 线路地址缺失。')
  let url
  try { url = new URL(raw.trim()) } catch (error) { fail('MOSSBRIDGE_ORIGIN_INVALID', 'MOSSBRIDGE 线路地址不是有效的 URL。', error) }
  if (url.protocol !== 'https:') fail('MOSSBRIDGE_ORIGIN_INVALID', 'MOSSBRIDGE 线路地址必须使用 https。')
  if (url.username !== '' || url.password !== '') fail('MOSSBRIDGE_ORIGIN_INVALID', 'MOSSBRIDGE 线路地址不得包含凭据。')
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') fail('MOSSBRIDGE_ORIGIN_INVALID', 'MOSSBRIDGE 线路地址必须是不带路径、查询和片段的 origin。')
  return url.origin
}

function apiUrl(origin, pathname) {
  const url = new URL(pathname, origin + '/')
  if (url.origin !== origin) fail('MOSSBRIDGE_ORIGIN_INVALID', 'MOSSBRIDGE 请求地址越出了已固定的线路。')
  return url.href
}

function authHeaders(key, json) {
  return {
    authorization: `Bearer ${key}`,
    accept: 'application/json',
    ...(json ? { 'content-type': 'application/json' } : {}),
    'user-agent': USER_AGENT,
  }
}

async function resolveModel(getConnection, kind, requested) {
  let connection
  try {
    connection = await getConnection()
  } catch (error) {
    if (error instanceof MossbridgeError) throw error
    fail('MOSSBRIDGE_NOT_CONFIGURED', `无法读取 MOSSBRIDGE 连接设置: ${sanitize(errorMessage(error), undefined, 300)}`, error)
  }
  if (!record(connection)) fail('MOSSBRIDGE_NOT_CONFIGURED', 'MOSSBRIDGE 连接设置不可用。')
  const origin = normalizeOrigin(connection.origin)
  if (typeof connection.key !== 'string' || connection.key.trim() === '') fail('MOSSBRIDGE_NOT_CONFIGURED', 'MOSSBRIDGE 未配置 API Key。')
  const key = connection.key.trim()
  if (!Array.isArray(connection.models)) fail('MOSSBRIDGE_MODELS_INVALID', 'MOSSBRIDGE 模型清单不可用。')
  const kindName = kind === 'image' ? '图片' : '视频'
  const available = [...new Set(connection.models.flatMap(entry => {
    const model = record(entry)
    return model && model.kind === kind && model.enabled === true && text(model.id) !== undefined ? [model.id.trim()] : []
  }))]
  const configured = kind === 'image' ? connection.imageModel : connection.videoModel
  if (typeof configured !== 'string' || configured.trim() === '') {
    fail(`MOSSBRIDGE_${kind.toUpperCase()}_DISABLED`, `MOSSBRIDGE ${kindName}生成未开启（未配置默认${kindName}模型）。`)
  }
  const defaultId = configured.trim()
  if (!available.includes(defaultId)) {
    fail('MOSSBRIDGE_MEDIA_MODEL_UNAVAILABLE', `MOSSBRIDGE 默认${kindName}模型 "${defaultId}" 不是当前 Key 已启用的${kindName}模型，请检查模型设置。`)
  }
  if (requested !== undefined && !available.includes(requested)) {
    fail('MOSSBRIDGE_MEDIA_MODEL_UNAVAILABLE', `模型 "${requested}" 不是当前 Key 已启用的${kindName}模型。${available.length > 0 ? '可用模型: ' + available.join(', ') : `当前没有已启用的${kindName}模型。`}`)
  }
  return { origin, key, model: requested ?? defaultId }
}

function parseBase(args, allowedKeys) {
  if (!record(args)) fail('MOSSBRIDGE_ARGS_INVALID', '工具参数必须是 JSON 对象。')
  for (const key of Object.keys(args)) {
    if (!allowedKeys.includes(key)) fail('MOSSBRIDGE_ARGS_INVALID', `不支持的参数 "${key}"。`)
  }
  if (typeof args.prompt !== 'string' || args.prompt.trim() === '') fail('MOSSBRIDGE_PROMPT_EMPTY', 'prompt 不能为空。')
  const prompt = args.prompt.trim()
  if (prompt.length > MAX_PROMPT_CHARS) fail('MOSSBRIDGE_PROMPT_TOO_LONG', `prompt 过长（最多 ${MAX_PROMPT_CHARS} 个字符）。`)
  let model
  if (args.model !== undefined) {
    if (typeof args.model !== 'string' || args.model.trim() === '') fail('MOSSBRIDGE_MODEL_INVALID', 'model 必须是非空字符串。')
    model = args.model.trim()
    if (model.length > 200) fail('MOSSBRIDGE_MODEL_INVALID', 'model 过长。')
  }
  const optionalText = (value, name) => {
    if (value === undefined) return undefined
    if (typeof value !== 'string') fail(`MOSSBRIDGE_${name.toUpperCase()}_INVALID`, `${name} 必须是字符串。`)
    const out = value.trim()
    if (out.length > 200) fail(`MOSSBRIDGE_${name.toUpperCase()}_INVALID`, `${name} 过长。`)
    return out === '' ? undefined : out
  }
  return { prompt, model, size: optionalText(args.size, 'size'), quality: optionalText(args.quality, 'quality') }
}

function parseOptions(value, reserved) {
  if (value === undefined) return {}
  if (!record(value)) fail('MOSSBRIDGE_OPTIONS_INVALID', 'options 必须是 JSON 对象。')
  for (const key of reserved) {
    if (Object.hasOwn(value, key)) fail('MOSSBRIDGE_OPTIONS_RESERVED', `options 不能覆盖专用参数 "${key}"。`)
  }
  let cloned
  try { cloned = JSON.parse(JSON.stringify(value)) } catch (error) { fail('MOSSBRIDGE_OPTIONS_INVALID', 'options 必须可无损序列化为 JSON。', error) }
  if (!record(cloned)) fail('MOSSBRIDGE_OPTIONS_INVALID', 'options 必须是 JSON 对象。')
  return cloned
}

function parseImageArgs(args) {
  const base = parseBase(args, ['prompt', 'model', 'size', 'quality', 'n', 'referenceImagePaths', 'options'])
  const n = args.n === undefined ? 1 : args.n
  if (!Number.isInteger(n) || n < 1 || n > 4) fail('MOSSBRIDGE_IMAGE_N_INVALID', 'n 必须是 1 到 4 的整数。')
  let references = []
  if (args.referenceImagePaths !== undefined) {
    if (!Array.isArray(args.referenceImagePaths) || args.referenceImagePaths.some(value => typeof value !== 'string' || value.trim() === '')) {
      fail('MOSSBRIDGE_IMAGE_REFERENCES_INVALID', 'referenceImagePaths 必须是最多 5 个非空字符串路径的数组。')
    }
    if (args.referenceImagePaths.length > MAX_REFERENCES) fail('MOSSBRIDGE_IMAGE_REFERENCES_TOO_MANY', `最多只能提供 ${MAX_REFERENCES} 张参考图片。`)
    references = args.referenceImagePaths.map(value => value.trim())
  }
  const options = parseOptions(args.options, ['model', 'prompt', 'size', 'quality', 'n', 'image'])
  return { ...base, n, referenceImagePaths: references, options }
}

function parseVideoArgs(args) {
  const base = parseBase(args, ['prompt', 'model', 'durationSeconds', 'size', 'options'])
  let durationSeconds
  if (args.durationSeconds !== undefined) {
    if (!Number.isInteger(args.durationSeconds) || args.durationSeconds < 1 || args.durationSeconds > 3600) {
      fail('MOSSBRIDGE_VIDEO_DURATION_INVALID', 'durationSeconds 必须是 1 到 3600 的整数。')
    }
    durationSeconds = args.durationSeconds
  }
  const options = parseOptions(args.options, ['model', 'prompt', 'duration', 'size'])
  return { prompt: base.prompt, model: base.model, size: base.size, durationSeconds, options }
}

function currentPolicy(ctx, exec) {
  const service = optionalService(ctx, 'sandboxPolicy')
  if (!service || typeof service.resolve !== 'function') return undefined
  return service.resolve(exec.agent ? { session: exec.agent.session } : {})
}

async function workspaceRoot(ctx, exec) {
  throwIfAborted(exec.signal, '读取工作区')
  let root
  const service = ctx?.workingDirectory ?? optionalService(ctx, 'workingDirectory')
  if (service && typeof service.ensure === 'function' && exec.agent !== undefined) {
    try { root = await service.ensure(exec.agent, exec.signal) } catch (error) {
      if (exec.signal?.aborted) throw cancelled('读取工作区')
    }
  }
  if ((typeof root !== 'string' || root.trim() === '') && typeof exec.agent?.session?.header?.cwd === 'string') root = exec.agent.session.header.cwd
  if (typeof root !== 'string' || root.trim() === '') {
    fail('MOSSBRIDGE_NO_WORKSPACE', 'MOSSBRIDGE 媒体工具需要会话工作目录，才能读取参考图并保存生成结果。')
  }
  return path.resolve(root)
}

async function prepareWorkspace(ctx, exec) {
  const fs = serviceFs(ctx)
  const workspace = await workspaceRoot(ctx, exec)
  const policy = currentPolicy(ctx, exec)
  if ((policy?.mode ?? fs.sandboxMode) === 'read-only') {
    fail('MOSSBRIDGE_WRITE_DENIED', '当前会话是只读模式（read-only），生成结果无法保存到工作区；已停止，未提交任何生成任务。')
  }
  return workspace
}

function inside(root, target) {
  const rel = path.relative(path.resolve(root), path.resolve(target))
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

async function readBoundedFile(realPath, size, signal) {
  const handle = await fsp.open(realPath, 'r')
  try {
    const capacity = Math.min(size + 1, MAX_REFERENCE_BYTES + 1)
    const buffer = Buffer.alloc(capacity)
    let total = 0
    while (total < capacity) {
      throwIfAborted(signal, '读取参考图片')
      const { bytesRead } = await handle.read(buffer, total, capacity - total, total)
      if (bytesRead === 0) break
      total += bytesRead
    }
    if (total > MAX_REFERENCE_BYTES) fail('MOSSBRIDGE_IMAGE_REFERENCE_TOO_LARGE', '参考图片超过 10 MiB 上限。')
    if (total > size) fail('MOSSBRIDGE_IMAGE_REFERENCE_CHANGED', '参考图片在读取期间发生变化，请重试。')
    return buffer.subarray(0, total)
  } finally {
    await handle.close().catch(() => {})
  }
}

async function readReferenceImages(workspace, inputs, signal) {
  let rootReal
  try { rootReal = await fsp.realpath(workspace) } catch (error) { fail('MOSSBRIDGE_NO_WORKSPACE', '会话工作目录不可用，无法读取参考图片。', error) }
  const result = []
  for (const input of inputs) {
    throwIfAborted(signal, '读取参考图片')
    const candidate = path.resolve(workspace, input)
    if (!inside(workspace, candidate)) fail('MOSSBRIDGE_IMAGE_REFERENCE_OUTSIDE', `参考图片必须位于当前会话工作区内: ${input}`)
    let real
    try { real = await fsp.realpath(candidate) } catch { fail('MOSSBRIDGE_IMAGE_REFERENCE_NOT_FOUND', `参考图片不存在: ${input}`) }
    if (!inside(rootReal, real)) fail('MOSSBRIDGE_IMAGE_REFERENCE_OUTSIDE', `参考图片（含符号链接目标）必须位于当前会话工作区内: ${input}`)
    const extensionType = REFERENCE_EXTENSIONS[path.extname(real).toLowerCase()]
    if (extensionType === undefined) fail('MOSSBRIDGE_IMAGE_REFERENCE_TYPE', `参考图片仅支持 PNG、JPEG、WebP: ${input}`)
    let stat
    try { stat = await fsp.stat(real) } catch { fail('MOSSBRIDGE_IMAGE_REFERENCE_NOT_FOUND', `参考图片不存在: ${input}`) }
    if (!stat.isFile()) fail('MOSSBRIDGE_IMAGE_REFERENCE_NOT_FILE', `参考图片不是普通文件: ${input}`)
    if (stat.size > MAX_REFERENCE_BYTES) fail('MOSSBRIDGE_IMAGE_REFERENCE_TOO_LARGE', `参考图片超过 10 MiB 上限: ${input}`)
    const data = await readBoundedFile(real, stat.size, signal)
    const actual = sniffImage(data)
    if (actual === undefined || actual !== extensionType || actual === 'image/gif') {
      fail('MOSSBRIDGE_IMAGE_REFERENCE_TYPE', `参考图片内容必须是 PNG、JPEG 或 WebP，且与扩展名一致: ${input}`)
    }
    result.push({ data, mediaType: actual, name: path.basename(real) })
  }
  return result
}

function timeoutCopy(what, ambiguous) {
  return `MOSSBRIDGE ${what}超时${ambiguous ? '（结果未知，未自动重试）' : '（未重新提交生成任务）'}`
}

async function fetchWithinBudget(runtime, signal, deadline, url, init, what, key, ambiguous) {
  throwIfAborted(signal, what)
  const remaining = deadline - runtime.now()
  if (remaining <= 0) fail('MOSSBRIDGE_MEDIA_TIMEOUT', timeoutCopy(what, ambiguous))
  const timeoutSignal = AbortSignal.timeout(Math.max(1, remaining))
  const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal
  try {
    return await runtime.fetchFn(url, { ...init, signal: combined })
  } catch (error) {
    if (signal?.aborted) throw cancelled(what)
    if (timeoutSignal.aborted) fail('MOSSBRIDGE_MEDIA_TIMEOUT', timeoutCopy(what, ambiguous), error)
    fail('MOSSBRIDGE_MEDIA_NETWORK', `MOSSBRIDGE ${what}失败${ambiguous ? '（结果未知，未自动重试）' : '（未重新提交生成任务）'}: ${sanitize(error, key, 300)}`, error)
  }
}

async function cancelBody(response) {
  try { await response.body?.cancel?.() } catch { /* best effort */ }
}

async function httpError(response, what, key) {
  let detail = ''
  try { detail = sanitize(await response.text(), key, 600) } catch { /* body unavailable */ }
  return new MossbridgeError(`MOSSBRIDGE_MEDIA_HTTP_${response.status}`, `MOSSBRIDGE ${what}失败 (HTTP ${response.status})${detail === '' ? '' : ': ' + detail}`)
}

async function apiFetch(runtime, signal, deadline, url, init, key, what, ambiguous) {
  const response = await fetchWithinBudget(runtime, signal, deadline, url, { ...init, redirect: 'manual' }, what, key, ambiguous)
  if (REDIRECT_STATUS.has(response.status)) {
    await cancelBody(response)
    fail('MOSSBRIDGE_API_REDIRECT_REFUSED', `MOSSBRIDGE ${what}收到重定向；为避免把 API Key 发往其他地址，已拒绝跟随。`)
  }
  if (!response.ok) throw await httpError(response, what, key)
  return response
}

async function readJsonResponse(response, signal, what, invalidCode) {
  try { return await response.json() } catch (error) {
    if (signal?.aborted) throw cancelled(what)
    fail(invalidCode, `MOSSBRIDGE ${what}返回了无法解析的 JSON。`, error)
  }
}

function sniffImage(data) {
  if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47 && data[4] === 0x0d && data[5] === 0x0a && data[6] === 0x1a && data[7] === 0x0a) return 'image/png'
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg'
  const head = Buffer.from(data.subarray(0, 12)).toString('latin1')
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'image/gif'
  if (data.length >= 12 && head.slice(0, 4) === 'RIFF' && head.slice(8, 12) === 'WEBP') return 'image/webp'
  return undefined
}

function sniffVideo(data) {
  if (data.length >= 4 && data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3) return 'video/webm'
  if (data.length >= 12) {
    const head = Buffer.from(data.subarray(0, 12)).toString('latin1')
    if (head.slice(4, 8) === 'ftyp') {
      const brand = head.slice(8, 12)
      if (/^(heic|heix|mif1|msf1|avif|avis)$/i.test(brand)) return undefined
      return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4'
    }
  }
  return undefined
}

function ipv4IsPublic(address) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false
  const [a, b, c] = parts
  if (a === 0 || a === 10 || a === 127) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false
  if (a === 192 && b === 88 && c === 99) return false
  if (a === 192 && b === 168) return false
  if (a === 198 && (b === 18 || b === 19)) return false
  if (a === 198 && b === 51 && c === 100) return false
  if (a === 203 && b === 0 && c === 113) return false
  if (a >= 224) return false
  return true
}

function ipv6Hextets(address) {
  let input = address.toLowerCase().split('%')[0]
  if (input.includes('.')) {
    const lastColon = input.lastIndexOf(':')
    const v4 = input.slice(lastColon + 1).split('.').map(Number)
    if (v4.length !== 4 || v4.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return undefined
    const high = ((v4[0] << 8) | v4[1]).toString(16)
    const low = ((v4[2] << 8) | v4[3]).toString(16)
    input = input.slice(0, lastColon + 1) + high + ':' + low
  }
  const halves = input.split('::')
  if (halves.length > 2) return undefined
  const left = halves[0] === '' ? [] : halves[0].split(':')
  const right = halves.length === 2 && halves[1] !== '' ? halves[1].split(':') : []
  const missing = 8 - left.length - right.length
  if (halves.length === 2 ? missing < 0 : missing !== 0) return undefined
  const all = [...left, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...right]
  if (all.length !== 8) return undefined
  const hextets = all.map(part => /^[0-9a-f]{1,4}$/.test(part) ? parseInt(part, 16) : NaN)
  return hextets.some(Number.isNaN) ? undefined : hextets
}

function ipv6IsPublic(address) {
  const h = ipv6Hextets(address)
  if (h === undefined) return false
  // IPv4-mapped ::ffff:a.b.c.d — judge the embedded IPv4 address.
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff) {
    return ipv4IsPublic(`${h[6] >> 8}.${h[6] & 255}.${h[7] >> 8}.${h[7] & 255}`)
  }
  if (h[0] === 0 || h[0] === 0x64 || h[0] === 0x100 || h[0] === 0x2002) return false
  if (h[0] === 0x2001 && (h[1] < 0x0200 || h[1] === 0x0db8)) return false
  if ((h[0] & 0xfe00) === 0xfc00) return false
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) return false
  if ((h[0] & 0xff00) === 0xff00) return false
  return true
}

function isPublicAddress(address) {
  const family = isIP(address)
  if (family === 4) return ipv4IsPublic(address)
  if (family === 6) return ipv6IsPublic(address)
  return false
}

async function assertPublicHost(hostname, runtime) {
  let host = hostname.toLowerCase()
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  if (isIP(host) !== 0) {
    if (!isPublicAddress(host)) fail('MOSSBRIDGE_DOWNLOAD_HOST_BLOCKED', '生成结果的下载地址必须是公网 HTTP(S) 地址。')
    return
  }
  let addresses
  try { addresses = await runtime.lookupHost(host, { all: true }) } catch (error) { fail('MOSSBRIDGE_DOWNLOAD_HOST_INVALID', '生成结果的下载地址无法解析。', error) }
  const list = (Array.isArray(addresses) ? addresses : [addresses])
    .map(item => typeof item === 'string' ? item : item?.address)
    .filter(address => typeof address === 'string' && address !== '')
  if (list.length === 0) fail('MOSSBRIDGE_DOWNLOAD_HOST_INVALID', '生成结果的下载地址无法解析。')
  if (list.some(address => !isPublicAddress(address))) fail('MOSSBRIDGE_DOWNLOAD_HOST_BLOCKED', '生成结果的下载地址解析到非公网地址，已拒绝下载。')
}

async function readBodyLimited(response, maxBytes, signal, label) {
  if (response.body === null || response.body === undefined) {
    let buffer
    try { buffer = new Uint8Array(await response.arrayBuffer()) } catch (error) {
      if (signal?.aborted) throw cancelled(`${label}结果下载`)
      fail('MOSSBRIDGE_DOWNLOAD_NETWORK', `MOSSBRIDGE ${label}结果下载中断。`, error)
    }
    if (buffer.byteLength > maxBytes) fail('MOSSBRIDGE_DOWNLOAD_TOO_LARGE', `MOSSBRIDGE ${label}结果超过大小上限。`)
    return buffer
  }
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      throwIfAborted(signal, `${label}结果下载`)
      const { done, value } = await reader.read()
      if (done) break
      if (value === undefined) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        fail('MOSSBRIDGE_DOWNLOAD_TOO_LARGE', `MOSSBRIDGE ${label}结果超过大小上限。`)
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof MossbridgeError) throw error
    await reader.cancel().catch(() => {})
    if (signal?.aborted) throw cancelled(`${label}结果下载`)
    fail('MOSSBRIDGE_DOWNLOAD_NETWORK', `MOSSBRIDGE ${label}结果下载中断。`, error)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength }
  return out
}

async function downloadMedia(rawUrl, kind, runtime, signal, deadline) {
  const label = kind === 'image' ? '图片' : '视频'
  let current
  try { current = new URL(rawUrl) } catch (error) { fail('MOSSBRIDGE_DOWNLOAD_URL_INVALID', `MOSSBRIDGE ${label}结果的下载地址无效。`, error) }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    throwIfAborted(signal, `${label}结果下载`)
    if (current.protocol !== 'https:' && current.protocol !== 'http:') fail('MOSSBRIDGE_DOWNLOAD_URL_INVALID', `MOSSBRIDGE ${label}结果的下载地址必须使用 HTTP(S)。`)
    if (current.username !== '' || current.password !== '') fail('MOSSBRIDGE_DOWNLOAD_URL_INVALID', `MOSSBRIDGE ${label}结果的下载地址不得包含凭据。`)
    await assertPublicHost(current.hostname, runtime)
    const what = `${label}结果下载`
    const response = await fetchWithinBudget(runtime, signal, deadline, current.href, {
      method: 'GET', redirect: 'manual', headers: { accept: '*/*', 'user-agent': USER_AGENT },
    }, what, undefined, false)
    if (REDIRECT_STATUS.has(response.status)) {
      const location = response.headers.get('location')
      await cancelBody(response)
      if (location === null || location === '') fail('MOSSBRIDGE_DOWNLOAD_REDIRECT_INVALID', `MOSSBRIDGE ${label}结果下载返回了缺少 Location 的重定向。`)
      try { current = new URL(location, current) } catch (error) { fail('MOSSBRIDGE_DOWNLOAD_REDIRECT_INVALID', `MOSSBRIDGE ${label}结果下载返回了无效的重定向地址。`, error) }
      continue
    }
    if (!response.ok) {
      await cancelBody(response)
      fail(`MOSSBRIDGE_DOWNLOAD_HTTP_${response.status}`, `MOSSBRIDGE ${label}结果下载失败 (HTTP ${response.status})。`)
    }
    const maxBytes = kind === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES
    const declared = Number(response.headers.get('content-length') ?? '')
    if (Number.isFinite(declared) && declared > maxBytes) {
      await cancelBody(response)
      fail('MOSSBRIDGE_DOWNLOAD_TOO_LARGE', `MOSSBRIDGE ${label}结果超过 ${kind === 'image' ? '25 MB' : '200 MB'} 上限。`)
    }
    const data = await readBodyLimited(response, maxBytes, signal, label)
    if (data.byteLength === 0) fail('MOSSBRIDGE_DOWNLOAD_EMPTY', `MOSSBRIDGE ${label}结果为空。`)
    const mediaType = kind === 'image' ? sniffImage(data) : sniffVideo(data)
    if (mediaType === undefined) {
      fail(`MOSSBRIDGE_${kind.toUpperCase()}_RESPONSE_TYPE`, kind === 'image' ? '下载到的图片不是受支持的 PNG/JPEG/WebP/GIF。' : '下载到的视频不是受支持的 MP4/MOV/WebM。')
    }
    return { data, mediaType }
  }
  fail('MOSSBRIDGE_DOWNLOAD_REDIRECT_LIMIT', `MOSSBRIDGE ${label}结果下载重定向次数超过上限。`)
}

async function saveGeneratedFile(ctx, exec, workspace, kind, data, mediaType) {
  const fs = serviceFs(ctx)
  const folder = kind === 'image' ? IMAGE_DIR : VIDEO_DIR
  const extension = EXTENSIONS[mediaType]
  if (extension === undefined) fail('MOSSBRIDGE_MEDIA_TYPE', `不支持的生成结果类型: ${mediaType}`)
  let lastError
  for (let attempt = 0; attempt < 3; attempt += 1) {
    throwIfAborted(exec.signal, '保存生成结果')
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const name = `mossbridge-${stamp}-${randomBytes(4).toString('hex')}${extension}`
    const targetPath = path.join(workspace, folder, name)
    try {
      const target = await fs.resolve(targetPath, { cwd: workspace, signal: exec.signal })
      const policy = currentPolicy(ctx, exec)
      await fs.writeBytes(target, data, { kind: 'createIfAbsent' }, exec.signal, policy)
      return { path: `${folder}/${name}`, mediaType, bytes: data.byteLength }
    } catch (error) {
      if (exec.signal?.aborted) throw cancelled('保存生成结果')
      if (error?.code === 'FS_NOT_OBSERVED' && attempt < 2) { lastError = error; continue }
      if (error?.code === 'FS_SANDBOX_DENIED') {
        fail('MOSSBRIDGE_WRITE_DENIED', '生成已完成，但结果无法写入工作区：当前会话的沙盒策略拒绝了写入。请调整会话权限，或在 MOSSBRIDGE 控制台查看已生成结果。', error)
      }
      fail('MOSSBRIDGE_WRITE_FAILED', `生成已完成，但结果无法写入工作区: ${sanitize(errorMessage(error), undefined, 300)}`, error)
    }
  }
  fail('MOSSBRIDGE_WRITE_FAILED', '生成已完成，但无法在工作区创建唯一的结果文件。', lastError)
}

function imageTaskId(payload, header) {
  const root = record(payload)
  const data = record(root?.data)
  const first = Array.isArray(root?.data) ? record(root.data[0]) : undefined
  return text(first?.task_id) ?? text(data?.task_id) ?? text(root?.task_id) ?? text(header) ?? undefined
}

function imageTaskState(payload) {
  const root = record(payload)
  const data = record(root?.data) ?? root
  return (text(data?.status) ?? text(root?.status) ?? '').toLowerCase()
}

function imageUrlsFromTask(payload) {
  const root = record(payload)
  const data = record(root?.data) ?? root
  const result = record(data?.result)
  const resultData = record(result?.data)
  const urls = [resultData?.image_urls, result?.image_urls, data?.image_urls]
    .flatMap(value => Array.isArray(value) ? value : [])
    .filter(value => typeof value === 'string' && /^https?:\/\//.test(value))
  const grid = text(resultData?.grid_image_url) ?? text(result?.grid_image_url)
  if (urls.length === 0 && grid !== undefined) urls.push(grid)
  return [...new Set(urls)]
}

function collectRecords(value, depth = 0) {
  const root = record(value)
  if (root === null || depth > 7) return []
  const result = [root]
  for (const [key, child] of Object.entries(root)) {
    if (!VIDEO_NESTED_KEYS.includes(key)) continue
    if (Array.isArray(child)) for (const item of child) result.push(...collectRecords(item, depth + 1))
    else result.push(...collectRecords(child, depth + 1))
  }
  if (Array.isArray(root.artifacts) && depth < 7) for (const item of root.artifacts) result.push(...collectRecords(item, depth + 1))
  return result
}

function videoTaskId(payload, records, header) {
  for (const entry of records) {
    const id = text(entry.task_id) ?? text(entry.taskId)
    if (id !== undefined) return id
  }
  const root = record(payload)
  const data = record(root?.data)
  if (data !== null && text(data.status) !== undefined) return text(data.id)
  return text(header) ?? undefined
}

function videoUrl(records) {
  for (const key of ['video_url', 'videoUrl', 'download_url', 'downloadUrl', 'url']) {
    for (const entry of records) {
      const value = text(entry[key])
      if (value !== undefined && /^https?:\/\//.test(value)) return value
    }
  }
  return undefined
}

function videoState(records) {
  for (const entry of records) {
    const state = text(entry.status) ?? text(entry.state)
    if (state !== undefined) return state.toLowerCase()
  }
  return ''
}

function videoFailure(records) {
  for (const entry of records) {
    const nested = record(entry.error)
    const message = text(entry.error_message) ?? text(entry.errorMessage) ?? text(entry.error) ?? text(nested?.message) ?? text(entry.message)
    if (message !== undefined) return message
  }
  return undefined
}

async function pollImageTask(media, taskId, runtime, signal, deadline) {
  const url = apiUrl(media.origin, '/v1/tasks/' + encodeURIComponent(taskId))
  const timeoutMessage = `MOSSBRIDGE 图片任务轮询超时（未重新提交任务；taskId=${taskId}）。`
  for (;;) {
    throwIfAborted(signal, '图片任务轮询')
    if (runtime.now() > deadline) fail('MOSSBRIDGE_IMAGE_TASK_TIMEOUT', timeoutMessage)
    const response = await apiFetch(runtime, signal, deadline, url, { method: 'GET', headers: authHeaders(media.key, false) }, media.key, '图片任务查询', false)
    const payload = await readJsonResponse(response, signal, '图片任务查询', 'MOSSBRIDGE_IMAGE_TASK_INVALID')
    const state = imageTaskState(payload)
    if (DONE_STATES.has(state)) {
      const urls = imageUrlsFromTask(payload)
      if (urls.length === 0) fail('MOSSBRIDGE_IMAGE_TASK_EMPTY', 'MOSSBRIDGE 图片任务已完成，但没有返回图片地址。')
      return urls
    }
    if (FAILED_STATES.has(state)) throw new MossbridgeError('MOSSBRIDGE_IMAGE_TASK_FAILED', `MOSSBRIDGE 图片任务失败: ${sanitize(videoFailure(collectRecords(payload)) ?? '上游未给出原因', media.key, 600)}`)
    throwIfAborted(signal, '图片任务轮询')
    if (runtime.now() + runtime.imagePollIntervalMs > deadline) fail('MOSSBRIDGE_IMAGE_TASK_TIMEOUT', timeoutMessage)
    await sleep(runtime.imagePollIntervalMs, signal, '图片任务轮询')
  }
}

async function pollVideoTask(media, submitUrl, taskId, runtime, signal, deadline) {
  const url = `${submitUrl}/${encodeURIComponent(taskId)}`
  const timeoutMessage = `MOSSBRIDGE 视频任务轮询超时（未重新提交任务；taskId=${taskId}）。`
  for (;;) {
    throwIfAborted(signal, '视频任务轮询')
    if (runtime.now() > deadline) fail('MOSSBRIDGE_VIDEO_TASK_TIMEOUT', timeoutMessage)
    const response = await apiFetch(runtime, signal, deadline, url, { method: 'GET', headers: authHeaders(media.key, false) }, media.key, '视频任务查询', false)
    const payload = await readJsonResponse(response, signal, '视频任务查询', 'MOSSBRIDGE_VIDEO_TASK_INVALID')
    const records = collectRecords(payload, 0)
    const state = videoState(records)
    if (DONE_STATES.has(state)) {
      const found = videoUrl(records)
      if (found === undefined) fail('MOSSBRIDGE_VIDEO_TASK_EMPTY', 'MOSSBRIDGE 视频任务已完成，但没有返回视频地址。')
      return found
    }
    if (FAILED_STATES.has(state)) throw new MossbridgeError('MOSSBRIDGE_VIDEO_TASK_FAILED', `MOSSBRIDGE 视频任务失败: ${sanitize(videoFailure(records) ?? '上游未给出原因', media.key, 600)}`)
    throwIfAborted(signal, '视频任务轮询')
    if (runtime.now() + runtime.videoPollIntervalMs > deadline) fail('MOSSBRIDGE_VIDEO_TASK_TIMEOUT', timeoutMessage)
    await sleep(runtime.videoPollIntervalMs, signal, '视频任务轮询')
  }
}

async function collectGeneratedImages(payload, headerTaskId, media, runtime, signal, deadline) {
  const root = record(payload)
  const rows = Array.isArray(root?.data) ? root.data : []
  const taskId = imageTaskId(payload, headerTaskId)
  const sources = []
  for (const raw of rows) {
    const item = record(raw)
    if (item === null) continue
    const base64 = text(item.b64_json)
    if (base64 !== undefined) {
      const data = new Uint8Array(Buffer.from(base64, 'base64'))
      const mediaType = sniffImage(data)
      if (mediaType === undefined) fail('MOSSBRIDGE_IMAGE_RESPONSE_TYPE', 'MOSSBRIDGE 返回的 base64 图片数据格式无效（仅支持 PNG/JPEG/WebP/GIF）。')
      sources.push({ data, mediaType })
    }
    const url = text(item.url)
    if (url !== undefined) sources.push({ url })
  }
  if (sources.length === 0 && taskId !== undefined) {
    for (const url of await pollImageTask(media, taskId, runtime, signal, deadline)) sources.push({ url })
  }
  if (sources.length === 0) fail('MOSSBRIDGE_IMAGE_RESPONSE_EMPTY', 'MOSSBRIDGE 图片生成既未返回图片数据，也没有可查询的任务 ID。')
  if (sources.length > MAX_IMAGES) fail('MOSSBRIDGE_IMAGE_TOO_MANY', `MOSSBRIDGE 返回的图片数量超过上限（${MAX_IMAGES} 张）。`)
  const images = []
  for (const source of sources) {
    images.push(source.url !== undefined ? await downloadMedia(source.url, 'image', runtime, signal, deadline) : source)
  }
  return images
}

const IMAGE_PARAMETERS = {
  type: 'object',
  properties: {
    prompt: { type: 'string', description: '图片描述或编辑指令，不能为空。' },
    model: { type: 'string', description: '可选。必须是当前 Key 已启用的图片模型；省略时使用设置中的默认图片模型。' },
    size: { type: 'string', description: '可选。所选模型接受的尺寸或比例，例如 1024x1024、16:9。' },
    quality: { type: 'string', description: '可选。模型特定的质量参数，原样发送。' },
    n: { type: 'integer', description: '图片数量，1 到 4，默认 1；部分模型会返回拼图。' },
    referenceImagePaths: {
      type: 'array', items: { type: 'string' },
      description: '可选。0 到 5 个位于当前会话工作区内的 PNG/JPEG/WebP 文件（每张不超过 10 MiB）；提供后走图片编辑接口。不会从 prompt 中解析或读取路径。',
    },
    options: { type: 'object', additionalProperties: true, description: '额外模型参数对象；不能覆盖 model、prompt、size、quality、n、image。' },
  },
  required: ['prompt'],
  additionalProperties: false,
}

const VIDEO_PARAMETERS = {
  type: 'object',
  properties: {
    prompt: { type: 'string', description: '视频描述，包括主体、动作、镜头和风格，不能为空。' },
    model: { type: 'string', description: '可选。必须是当前 Key 已启用的视频模型；省略时使用设置中的默认视频模型。' },
    durationSeconds: { type: 'integer', description: '可选。请求的视频秒数，由上游模型校验。' },
    size: { type: 'string', description: '可选。所选模型接受的分辨率或比例，例如 1280x720、16:9。' },
    options: { type: 'object', additionalProperties: true, description: '额外模型参数对象；不能覆盖 model、prompt、duration、size。' },
  },
  required: ['prompt'],
  additionalProperties: false,
}

const IMAGE_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    prompt: { type: 'string' },
    model: { type: 'string' },
    images: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          path: { type: 'string' }, mediaType: { type: 'string' },
          bytes: { type: 'integer' },
        },
        required: ['path', 'mediaType', 'bytes'],
      },
    },
  },
  required: ['prompt', 'model', 'images'],
}

const VIDEO_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    videoPath: { type: 'string' }, mediaType: { type: 'string' }, bytes: { type: 'integer' },
    model: { type: 'string' }, taskId: { type: 'string' }, durationSeconds: { type: 'integer' },
  },
  required: ['videoPath', 'mediaType', 'bytes', 'model', 'taskId'],
}

function createImageTool(ctx, getConnection, runtime) {
  return {
    name: IMAGE_TOOL_NAME,
    description: '使用 MOSSBRIDGE 已启用的图片模型生成或编辑图片（需在设置中开启图片生成）。省略 model 时使用默认图片模型；提供 referenceImagePaths 时以工作区内的 PNG/JPEG/WebP 图片走编辑接口。结果保存到工作区 mossbridge-images/ 并返回相对路径。异步任务会轮询到完成；提交只发送一次，不会自动重试或重新提交。',
    parameters: IMAGE_PARAMETERS,
    output: {
      schema: IMAGE_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `MOSSBRIDGE 图片已保存到工作区（模型 ${value.model}）：\n` + value.images.map(image => `- ${image.path} (${image.mediaType}, ${image.bytes} bytes)`).join('\n'),
      }],
    },
    timeoutMs: 15 * 60_000,
    isConcurrencySafe: () => true,
    presentCall: args => ({ card: 'generic', kind: 'other', title: 'Generate image with MOSSBRIDGE', rawInput: args }),
    presentResult: (_args, result) => ({ card: 'generic', title: result.isError ? 'MOSSBRIDGE image generation failed' : 'MOSSBRIDGE image generated', content: result.content }),
    async execute(rawArgs, exec) {
      const args = parseImageArgs(rawArgs)
      const signal = exec?.signal
      const media = await resolveModel(getConnection, 'image', args.model)
      const workspace = await prepareWorkspace(ctx, exec)
      const references = args.referenceImagePaths.length > 0 ? await readReferenceImages(workspace, args.referenceImagePaths, signal) : []
      const deadline = runtime.now() + runtime.generationBudgetMs
      const body = {
        ...args.options, model: media.model, prompt: args.prompt, n: args.n,
        ...(args.size === undefined ? {} : { size: args.size }),
        ...(args.quality === undefined ? {} : { quality: args.quality }),
      }
      let response
      if (references.length > 0) {
        const form = new FormData()
        for (const [key, value] of Object.entries(body)) {
          form.append(key, ['string', 'number', 'boolean'].includes(typeof value) ? String(value) : JSON.stringify(value))
        }
        for (const reference of references) form.append('image', new Blob([reference.data], { type: reference.mediaType }), reference.name)
        response = await apiFetch(runtime, signal, deadline, apiUrl(media.origin, '/v1/images/edits'), {
          method: 'POST', headers: authHeaders(media.key, false), body: form,
        }, media.key, '图片生成提交', true)
      } else {
        response = await apiFetch(runtime, signal, deadline, apiUrl(media.origin, '/v1/images/generations'), {
          method: 'POST', headers: authHeaders(media.key, true), body: JSON.stringify(body),
        }, media.key, '图片生成提交', true)
      }
      const payload = await readJsonResponse(response, signal, '图片生成提交', 'MOSSBRIDGE_IMAGE_RESPONSE_INVALID')
      const generated = await collectGeneratedImages(payload, response.headers.get('x-newapi-task-id'), media, runtime, signal, deadline)
      const images = []
      for (const item of generated) images.push(await saveGeneratedFile(ctx, exec, workspace, 'image', item.data, item.mediaType))
      return { prompt: args.prompt, model: media.model, images }
    },
  }
}

function createVideoTool(ctx, getConnection, runtime) {
  return {
    name: VIDEO_TOOL_NAME,
    description: '使用 MOSSBRIDGE 已启用的视频模型生成视频（需在设置中开启视频生成）。省略 model 时使用默认视频模型。提交一次后轮询异步任务直到完成，再把视频保存到工作区 mossbridge-videos/ 并返回相对路径；不会自动重试或重复提交。',
    parameters: VIDEO_PARAMETERS,
    output: {
      schema: VIDEO_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `MOSSBRIDGE 视频已保存到工作区（模型 ${value.model}，taskId ${value.taskId}）：${value.videoPath} (${value.mediaType}, ${value.bytes} bytes)`,
      }],
    },
    timeoutMs: 15 * 60_000,
    isConcurrencySafe: () => true,
    presentCall: args => ({ card: 'generic', kind: 'other', title: 'Generate video with MOSSBRIDGE', rawInput: args }),
    presentResult: (_args, result) => ({ card: 'generic', title: result.isError ? 'MOSSBRIDGE video generation failed' : 'MOSSBRIDGE video generated', content: result.content }),
    async execute(rawArgs, exec) {
      const args = parseVideoArgs(rawArgs)
      const signal = exec?.signal
      const media = await resolveModel(getConnection, 'video', args.model)
      const workspace = await prepareWorkspace(ctx, exec)
      const deadline = runtime.now() + runtime.generationBudgetMs
      const submitUrl = apiUrl(media.origin, '/v1/video/generations')
      const body = {
        ...args.options, model: media.model, prompt: args.prompt,
        ...(args.durationSeconds === undefined ? {} : { duration: args.durationSeconds }),
        ...(args.size === undefined ? {} : { size: args.size }),
      }
      const response = await apiFetch(runtime, signal, deadline, submitUrl, {
        method: 'POST', headers: authHeaders(media.key, true), body: JSON.stringify(body),
      }, media.key, '视频生成提交', true)
      const payload = await readJsonResponse(response, signal, '视频生成提交', 'MOSSBRIDGE_VIDEO_RESPONSE_INVALID')
      const records = collectRecords(payload, 0)
      const taskId = videoTaskId(payload, records, response.headers.get('x-newapi-task-id'))
      let url = videoUrl(records)
      if (url === undefined) {
        if (taskId === undefined) fail('MOSSBRIDGE_VIDEO_RESPONSE_EMPTY', 'MOSSBRIDGE 视频生成既未返回视频地址，也没有返回任务 ID。')
        url = await pollVideoTask(media, submitUrl, taskId, runtime, signal, deadline)
      }
      const downloaded = await downloadMedia(url, 'video', runtime, signal, deadline)
      const saved = await saveGeneratedFile(ctx, exec, workspace, 'video', downloaded.data, downloaded.mediaType)
      return {
        videoPath: saved.path, mediaType: saved.mediaType, bytes: saved.bytes, model: media.model,
        taskId: taskId ?? 'direct',
        ...(args.durationSeconds === undefined ? {} : { durationSeconds: args.durationSeconds }),
      }
    },
  }
}

export function registerGenerators(ctx, getConnection, options = {}) {
  if (ctx === null || typeof ctx !== 'object' || !ctx.tools || typeof ctx.tools.register !== 'function') {
    throw new TypeError('registerGenerators 需要 ctx.tools.register 服务。')
  }
  if (typeof getConnection !== 'function') throw new TypeError('registerGenerators 需要 getConnection 函数。')
  serviceFs(ctx)
  const runtime = makeRuntime(options)
  const disposeImage = ctx.tools.register(createImageTool(ctx, getConnection, runtime))
  let disposeVideo
  try {
    disposeVideo = ctx.tools.register(createVideoTool(ctx, getConnection, runtime))
  } catch (error) {
    if (typeof disposeImage === 'function') disposeImage()
    throw error
  }
  return () => {
    if (typeof disposeVideo === 'function') disposeVideo()
    if (typeof disposeImage === 'function') disposeImage()
  }
}
