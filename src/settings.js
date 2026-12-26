const route = '/mossbridge/api/settings'

function trustedSource(req) {
  const { origin, host } = req.headers
  if (typeof host !== 'string' || !host || req.headers['sec-fetch-site'] === 'cross-site') return false
  // DSH Desktop removes Origin when forwarding its own app's requests to loopback.
  if (origin === undefined) {
    return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host) &&
      ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress?.toLowerCase())
  }
  try {
    const parsed = new URL(origin)
    return ['https:', 'http:'].includes(parsed.protocol) && parsed.host === host && parsed.origin === origin
  } catch { return false }
}

export function settingsRoute(hub) {
  return { kind: 'exact', path: route, auth: 'required', async handler(req, res, peer) {
    const reply = (code, payload) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
      res.end(JSON.stringify(payload))
    }
    if (peer?.principal?.kind !== 'owner') return reply(403, { error: '仅限当前 DSH 所有者。' })
    if (!trustedSource(req)) return reply(403, { error: '请求来源与 DSH 不匹配，请从当前 DSH 窗口重新打开设置。' })
    if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(405, { error: '请求格式错误。' })
    let text = ''
    try {
      req.setEncoding('utf8')
      for await (const chunk of req) {
        text += chunk
        if (text.length > 16384) return reply(413, { error: '请求过大。' })
      }
      const input = JSON.parse(text)
      if (!input || typeof input.action !== 'string') return reply(400, { error: '无效请求。' })
      reply(200, { value: await hub.action(input) })
    } catch (e) {
      // Never echo raw upstream errors, JSON parse fragments, or submitted credentials.
      const safe = e instanceof Error && /^[\u4e00-\u9fff]/.test(e.message) && !e.message.includes('sk-')
      reply(400, { error: safe ? e.message.slice(0, 170) : '操作未完成，请检查输入和凭据存储。' })
    }
  } }
}
