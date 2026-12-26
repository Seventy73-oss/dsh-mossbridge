import { createHub } from './src/hub.js'
import { createAdapter } from './src/adapter.js'
import { mediaFormats } from './src/encode.js'
import { settingsRoute } from './src/settings.js'
import { registerGenerators } from './src/generators.js'

export const name = 'dsh-mossbridge'
export const inject = ['llm', 'credentials', 'storage', 'storage.backend.json', 'attachments', 'webServer', 'tools', 'fs', 'workingDirectory']

export async function apply(ctx) {
  const hub = await createHub(ctx, mediaFormats)
  ctx.llm.registerAdapter(['mossbridge'], createAdapter(ctx, hub))
  ctx.effect(() => ctx.webServer.register(settingsRoute(hub)))
  registerGenerators(ctx, hub.connection)
}
