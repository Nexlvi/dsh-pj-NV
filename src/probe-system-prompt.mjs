// Minimal live-API probe: mount installed DSH system-prompt, a scoped persona, and a root waterfall listener.
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const nm = path.dirname(path.dirname(process.env.DSH_INSTALL_DIR))
const U = p => pathToFileURL(p).href
const { Context } = await import(U(path.join(nm, '@deepseek-ai/cordis/lib/index.js')))
const sp = await import(U(path.join(nm, '@deepseek-ai/dsh-system-prompt/lib/index.js')))
const SystemPrompt = sp.default
const persona = await import(U(path.join(nm, '@deepseek-ai/dsh-persona/lib/index.js')))
const scopeMod = await import(U(path.join(nm, '@deepseek-ai/dsh-scope/lib/index.js')))
const Persisted = (await import(U(path.join(nm, '@deepseek-ai/dsh-session-data-persisted/lib/index.js')))).default
const Proj = (await import(U(path.join(nm, '@deepseek-ai/dsh-session-projection/lib/index.js')))).default
const ctx = new Context()
await ctx.plugin(Persisted)
await ctx.plugin(Proj)
await ctx.plugin(SystemPrompt, { includeHarnessIdentity: true, personaPrefix: 'GLOBAL FALLBACK' })
console.log('has systemPrompt?', typeof ctx.systemPrompt, typeof ctx.get('systemPrompt'))
const key = { agent: 'probe' }
const scope = scopeMod.createScope(ctx, key)
await scope.ctx.plugin(persona, { prefix: 'SCOPED BASE PERSONA', suffix: 'SCOPED SUFFIX' })
console.log('before:', JSON.stringify(sp.renderPrompt(await ctx.get('systemPrompt').assemble({ scope: key }))))
ctx.on('system-prompt/assemble', async (assembly, _context, next) => {
  const result = await next()
  return { ...result, sections: result.sections.map(section => section.name === 'deployment:persona-prefix' ? { ...section, text: 'REPLACED BY WATERFALL', interpolate: false } : section) }
}, { global: true })
console.log('after:', JSON.stringify(sp.renderPrompt(await ctx.get('systemPrompt').assemble({ scope: key }))))
await ctx.fiber.dispose()
