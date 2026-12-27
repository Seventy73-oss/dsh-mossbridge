import { createHub } from './src/hub.js'
import { createAdapter } from './src/adapter.js'
import { mediaFormats } from './src/encode.js'
import { settingsRoute } from './src/settings.js'
import { registerGenerators } from './src/generators.js'
import { closeTransport, routedFetch } from './src/transport.js'

export const name = 'dsh-mossbridge'
export const inject = ['llm', 'credentials', 'storage', 'storage.backend.json', 'attachments', 'webServer', 'tools', 'fs', 'workingDirectory']

export async function apply(ctx) {
  ctx.effect(() => () => closeTransport(), 'MOSSBRIDGE HTTP transport')
  const hub = await createHub(ctx, mediaFormats, routedFetch)
  ctx.llm.registerAdapter(['mossbridge'], createAdapter(ctx, hub, routedFetch))
  ctx.effect(() => ctx.webServer.register(settingsRoute(hub)))
  registerGenerators(ctx, hub.connection, { fetchFn: routedFetch })
}
