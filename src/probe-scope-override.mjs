// Probe whether an agent-scope persona registration shadows a preset's complete persona.
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const nm = path.dirname(path.dirname(process.env.DSH_INSTALL_DIR))
const U = p => pathToFileURL(p).href
const { Context } = await import(U(path.join(nm, '@deepseek-ai/cordis/lib/index.js')))
const sp = await import(U(path.join(nm, '@deepseek-ai/dsh-system-prompt/lib/index.js')))
const persona = await import(U(path.join(nm, '@deepseek-ai/dsh-persona/lib/index.js')))
const scopeMod = await import(U(path.join(nm, '@deepseek-ai/dsh-scope/lib/index.js')))
const Persisted = (await import(U(path.join(nm, '@deepseek-ai/dsh-session-data-persisted/lib/index.js')))).default
const Proj = (await import(U(path.join(nm, '@deepseek-ai/dsh-session-projection/lib/index.js')))).default
const ctx = new Context()
await ctx.plugin(Persisted); await ctx.plugin(Proj)
await ctx.plugin(sp.default, { includeHarnessIdentity: false, personaPrefix: 'GLOBAL FALLBACK' })
const presetKey = { preset: 'complete-one' }
const preset = scopeMod.createScope(ctx, presetKey)
await preset.ctx.plugin(persona, { prefix: 'COMPLETE PRESET', complete: true, includeRuntimeContext: false })
const agentKey = { agent: 'agent-a' }
const agentScope = scopeMod.createScope(ctx, agentKey)
scopeMod.bindScopeParent(agentKey, presetKey)
console.log('before agent override:', JSON.stringify(sp.renderPrompt(await ctx.get('systemPrompt').assemble({ scope: agentKey }))))
await agentScope.ctx.plugin({ name: 'probe-agent-persona', inject: ['systemPrompt'], apply(sc) { sc.systemPrompt.section({ name: 'deployment:persona-prefix', order: 0, text: 'AGENT SCOPE OVERRIDE', interpolate: false }) } })
const after = await ctx.get('systemPrompt').assemble({ scope: agentKey })
console.log('after agent override:', JSON.stringify(sp.renderPrompt(after)))
console.log('sections:', after.sections.map(s => `${s.name}:${s.complete === true}`).join(','))
await ctx.fiber.dispose()
