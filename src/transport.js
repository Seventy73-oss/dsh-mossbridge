import { createRequire } from 'node:module'
import { join } from 'node:path'

const PROXY_ENV = [
  'http_proxy', 'HTTP_PROXY', 'https_proxy', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY',
]

function hasProxyEnv(env) {
  return PROXY_ENV.some(name => typeof env[name] === 'string' && env[name].trim() !== '')
}

function defaultHost() {
  if (hasProxyEnv(process.env)) return null
  const install = process.env.DSH_INSTALL_DIR
    || (process.resourcesPath ? join(process.resourcesPath, 'app.asar', 'dsh') : '')
  if (!install) return null
  const hostRequire = createRequire(join(install, 'package.json'))
  const undici = hostRequire('undici')
  const proxy = hostRequire('@deepseek-ai/dsh-http-proxy')
  if (typeof undici.fetch !== 'function' || typeof undici.Agent !== 'function'
    || typeof proxy.proxyRouteFor !== 'function') return null
  return {
    fetch: undici.fetch,
    proxyRouteFor: proxy.proxyRouteFor,
    agent: new undici.Agent({ keepAliveTimeout: 300_000, keepAliveMaxTimeout: 600_000, connections: 16 }),
  }
}

function originOf(input) {
  try {
    const url = typeof input === 'string' ? new URL(input) : input instanceof URL ? input : new URL(input?.url)
    return url.origin
  } catch {
    return ''
  }
}

function canUseHostFetch(input, init) {
  if (!(typeof input === 'string' || input instanceof URL)) return false
  const body = init?.body
  return body == null || typeof body === 'string' || body instanceof Uint8Array || body instanceof ArrayBuffer
}

// Use the host's long-lived direct pool only when it is safe: the DSH proxy
// policy must say this origin is direct, and no proxy environment is present.
// Proxied requests, custom test fetches, and unsupported hosts keep the
// original undici fetch path.
export function createTransport({ loadHost = defaultHost, fallback = (input, init) => globalThis.fetch(input, init) } = {}) {
  let host
  let loaded = false
  function hostFor(input) {
    if (!loaded) {
      loaded = true
      try { host = loadHost() ?? null } catch { host = null }
    }
    if (!host) return null
    if (!originOf(input)) return null
    try {
      if (host.proxyRouteFor(originOf(input)).proxied) return null
    } catch {
      return null
    }
    return host
  }
  async function fetch(input, init) {
    const selected = hostFor(input)
    if (!selected || !canUseHostFetch(input, init)) return fallback(input, init)
    return selected.fetch(input, { ...(init ?? {}), dispatcher: selected.agent })
  }
  async function close() {
    if (!host) return
    const current = host
    host = null
    loaded = false
    try {
      if (typeof current.agent.destroy === 'function') await current.agent.destroy()
      else await current.agent.close()
    } catch {}
  }
  return { fetch, close }
}

const shared = createTransport()
export const routedFetch = (input, init) => shared.fetch(input, init)
export const closeTransport = () => shared.close()
