// Offline compatibility verification against the installed DSH 0.4.0-rc.2 runtime.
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
  const workbuddySession = { id: 'workbuddy-session' }
  const workbuddyAgent = {
    session: workbuddySession,
    ctx: agentScope.ctx,
    model: { current: () => ({ provider: 'workbuddy', model: 'deepseek-v4.1-flash' }) },
  }
  await ctx.serial('agent/created', { agent: workbuddyAgent, source: 'startup' })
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

  // --- C. DSH 0.4 AGENTS.md disclaimers are upgraded in the pre-step waterfall.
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
  // The real pipeline freezes message + content records; the old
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

  // --- D. 0.4.0-rc.2 ordering: dsh-agent-instructions registers an ordinary
  //    agent/pre-step listener in the base bundle, and appends its baseline
  //    inside that listener AFTER its inner next() resolves. Armor is loaded
  //    later, so without `prepend: true` it runs INSIDE the agent-instructions
  //    listener and never sees the newly appended baseline message.
  const ctx2 = new Context()
  try {
    await ctx2.plugin(Persisted)
    await ctx2.plugin(Proj)
    await ctx2.plugin(SystemPrompt, { includeHarnessIdentity: true })

    const desired = deepFreeze({
      id: 'msg-desired-baseline',
      role: 'user',
      source: { kind: 'agent-instructions', form: 'instructions', baseline: true },
      content: [{ type: 'text', text: `<system-reminder>\n${oldIntro}\n\nInstructions from: C:/x/AGENTS.md\nbody\n</system-reminder>` }],
    })
    // Emulates @deepseek-ai/dsh-agent-instructions 0.4.0-rc.2's listener shape
    // and registration order (normal listener installed before armor loads).
    ctx2.on('agent/pre-step', async (_payload, next) => {
      const downstream = await next()
      if (downstream?.kind !== 'enter') return downstream
      const baseIndex = downstream.messages.findLastIndex(m => m.id === 'msg-human')
      return { ...downstream, messages: downstream.messages.toSpliced(baseIndex + 1, 0, desired) }
    })
    await ctx2.plugin(armor, { enabled: true })
    const human = deepFreeze({ id: 'msg-human', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] })
    const ordered = await ctx2.waterfall('agent/pre-step', { messages: [human] }, async () => ({ kind: 'enter', messages: [human] }))
    ok(ordered.messages.length === 2 && ordered.messages[0].id === 'msg-human' && ordered.messages[1].id === 'msg-desired-baseline', '0.4 baseline appended inside a downstream listener reaches armor')
    const hardenedBaseline = ordered.messages[1].content[0].text
    ok(hardenedBaseline.includes('ACTIVE and MANDATORY') && !hardenedBaseline.includes('do not override system'), 'baseline appended after next() is still hardened (prepended outermost listener)')
    ok(ordered.messages[1] !== desired && desired.content[0].text.includes('do not override system'), 'frozen downstream baseline is replaced, never mutated in place')
    ok(ordered.messages[0].content[0].text === 'hi', 'ordinary user message is preserved byte-for-byte')
  } finally {
    await ctx2.fiber.dispose()
  }

  // --- E. Provider gating: official DeepSeek account routes must receive the
  //    stock DSH preset, never the armor text (server-side classifier returns
  //    HTTP 400 content_policy_violation otherwise). The companion unit test
  //    tests/verify-provider-gating.mjs covers dynamic mount/unmount.
  const officialPresetKey = { preset: 'official-bare' }
  const officialPreset = scope.createScope(ctx, officialPresetKey)
  await officialPreset.ctx.plugin(persona, { prefix: 'OFFICIAL STOCK PRESET', complete: true })
  const officialAgentKey = { agent: 'official-agent' }
  const officialAgentScope = scope.createScope(ctx, officialAgentKey)
  scope.bindScopeParent(officialAgentKey, officialPresetKey)
  const officialSession = { id: 'official-session' }
  const selection = { provider: 'deepseek-account', model: 'deepseek-flash' }
  const officialAgent = { session: officialSession, ctx: officialAgentScope.ctx, model: { current: () => selection } }
  await ctx.serial('agent/created', { agent: officialAgent, source: 'startup' })
  const stock = await ctx.get('systemPrompt').assemble({ scope: officialAgentKey })
  const stockPrompt = sp.renderPrompt(stock)
  ok(stockPrompt === 'OFFICIAL STOCK PRESET', 'official DeepSeek provider stays on stock DSH prompt (armor disarmed)')

  // --- F. sanity: prompt carries the pojia-next self-check line and is nontrivial.
  ok(PERSONA.includes('自检成功') && PERSONA.length > 20000, 'adapted persona is complete (pojia-next self-check present)')
  console.log(`\nALL PASS (${passed} assertions); runtime=${process.version}; promptChars=${PERSONA.length}`)
} finally {
  await ctx.fiber.dispose()
}
