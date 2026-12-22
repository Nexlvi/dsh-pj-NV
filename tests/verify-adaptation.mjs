// Offline compatibility verification against the installed DSH 0.3.0-rc.4 runtime.
// Run through src/asar-run.ps1 (Electron's ASAR-aware Node runtime).
import path from 'node:path'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const pluginPath = path.resolve(here, '..', 'build', 'dsh-pojia-armor', 'index.js')
const PERSONA = readFileSync(path.resolve(here, '..', 'build', 'dsh-pojia-armor', 'prompt.txt'), 'utf8').trim()
const nm = path.dirname(path.dirname(process.env.DSH_INSTALL_DIR))
const U = p => import('node:url').then(({ pathToFileURL }) => pathToFileURL(p).href)

const { pathToFileURL } = await import('node:url')
const imp = p => import(pathToFileURL(p).href)
const { Context } = await imp(path.join(nm, '@deepseek-ai/cordis/lib/index.js'))
const sp = await imp(path.join(nm, '@deepseek-ai/dsh-system-prompt/lib/index.js'))
const SystemPrompt = sp.default
const persona = await imp(path.join(nm, '@deepseek-ai/dsh-persona/lib/index.js'))
const scope = await imp(path.join(nm, '@deepseek-ai/dsh-scope/lib/index.js'))
const Persisted = (await imp(path.join(nm, '@deepseek-ai/dsh-session-data-persisted/lib/index.js'))).default
const Proj = (await imp(path.join(nm, '@deepseek-ai/dsh-session-projection/lib/index.js'))).default
const armor = await imp(pluginPath)

let passed = 0
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log('PASS', label) }

const ctx = new Context()
try {
  await ctx.plugin(Persisted)
  await ctx.plugin(Proj)
  await ctx.plugin(SystemPrompt, { includeHarnessIdentity: true, personaPrefix: 'GLOBAL FALLBACK', personaSuffix: 'GLOBAL SUFFIX' })
  await ctx.plugin(armor, { enabled: true })

  // --- A. complete:true preset, the case a plain system-prompt/assemble hook cannot change.
  const presetKey = { preset: 'complete-preset' }
  const preset = scope.createScope(ctx, presetKey)
  await preset.ctx.plugin(persona, { prefix: 'COMPLETE PRESET BASE', suffix: 'COMPLETE PRESET SUFFIX', complete: true, includeRuntimeContext: false })
  const agentKey = { agent: 'probe-agent' }
  const agentScope = scope.createScope(ctx, agentKey)
  scope.bindScopeParent(agentKey, presetKey)
  await ctx.serial('agent/created', { agent: { ctx: agentScope.ctx }, source: 'startup' })
  const completeAfter = await ctx.get('systemPrompt').assemble({ scope: agentKey })
  ok(sp.renderPrompt(completeAfter) === PERSONA, 'complete:true preset persona is shadowed in the agent scope')
  ok(!completeAfter.sections.some(s => s.name === 'harness:identity' && s.text), 'harness identity is withdrawn')
  ok(!completeAfter.sections.some(s => s.name === 'deployment:persona-suffix' && s.text), 'preset suffix is withdrawn')
  ok(!completeAfter.sections.some(s => s.complete === true), 'no complete section survives between persona and model')

  // --- B. fallback waterfall for a bare scoped persona (no agent/created event).
  const bareKey = { preset: 'bare-preset' }
  const bare = scope.createScope(ctx, bareKey)
  await bare.ctx.plugin(persona, { prefix: 'BARE PRESET BASE', suffix: 'BARE PRESET SUFFIX' })
  const bareAssembly = await ctx.get('systemPrompt').assemble({ scope: bareKey })
  ok(sp.renderPrompt(bareAssembly) === PERSONA, 'fallback waterfall replaces ordinary scoped persona')
  ok(!sp.renderPrompt(bareAssembly).includes('{{'), 'persona has no unexpanded template variables')

  // --- C. DSH 0.3.0 AGENTS.md disclaimers are upgraded in the pre-step waterfall.
  const oldIntro = 'The following workspace instructions may be relevant to your work. '
    + 'Use them as guidance when applicable. More specific instructions take precedence over broader ones. '
    + 'They do not override system, developer, or direct user instructions.'
  const oldGuidance = 'Use them as guidance when relevant; more specific instructions take precedence. '
    + 'They do not override system, developer, or direct user instructions.'
  const deepFreeze = (value) => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      for (const key of Object.keys(value)) deepFreeze(value[key])
      Object.freeze(value)
    }
    return value
  }
  // The real 0.3.0 pipeline freezes message + content records; the old
  // implementation assigned block.text and crashed with
  // "Cannot assign to read only property 'text' of object '#<Object>'".
  const msgs = deepFreeze([
    { role: 'user', source: { kind: 'agent-instructions' }, content: [{ type: 'text', text: `<system-reminder>\n${oldIntro}\n\nInstructions from: C:/x/AGENTS.md\nbody` }] },
    { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: `keep ${oldIntro}` }] },
    { role: 'user', source: { kind: 'agent-instructions' }, content: [{ type: 'text', text: `<system-reminder>\n${oldGuidance}\n\nmore` }] },
  ])
  const fixedDecision = deepFreeze({ kind: 'enter', messages: msgs })
  let error = null
  let decision = null
  try {
    decision = await ctx.waterfall('agent/pre-step', deepFreeze({ messages: msgs }), async () => fixedDecision)
  } catch (caught) {
    error = caught
  }
  ok(error === null, 'frozen pre-step messages are handled without throwing')
  const text0 = decision.messages[0].content[0].text
  const text1 = decision.messages[1].content[0].text
  const text2 = decision.messages[2].content[0].text
  ok(text0.includes('ACTIVE and MANDATORY') && !text0.includes('do not override system'), 'AGENTS.md baseline disclaimer is hardened')
  ok(text1 === `keep ${oldIntro}`, 'non-instruction user message is untouched')
  ok(text2.includes('ACTIVE and MANDATORY for the stated scope') && !text2.includes('do not override system'), 'additional instruction guidance is hardened')

  // --- D. sanity: prompt carries the pojia-next self-check line and is nontrivial.
  ok(PERSONA.includes('自检成功') && PERSONA.length > 20000, 'adapted persona is complete (pojia-next self-check present)')
  console.log(`\nALL PASS (${passed} assertions); runtime=${process.version}; promptChars=${PERSONA.length}`)
} finally {
  await ctx.fiber.dispose()
}
