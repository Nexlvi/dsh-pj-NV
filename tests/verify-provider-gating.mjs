// Provider-gated armor: official DeepSeek endpoints reject the armor prompt with
// HTTP 400 content_policy_violation, so the plugin must stay completely inert on
// those routes and only arm for the operator's WorkBuddy gateway.
//
// Pure Node test: apply() only uses Cordis-like ctx.on / ctx.effect / ctx.logger
// and agent.ctx.plugin, so we drive the real plugin code with a small harness.
import assert from 'node:assert/strict'
import { apply } from '../build/dsh-pojia-armor/index.js'

let passed = 0
const ok = (cond, label) => { assert.ok(cond, label); passed += 1; console.log('PASS', label) }
const tick = () => new Promise(resolve => setTimeout(resolve, 5))
async function waitFor(label, probe) {
  for (let i = 0; i < 100; i += 1) {
    if (await probe()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('timed out waiting for ' + label)
}

const handlers = new Map()
const warnings = []
const ctx = {
  logger: { warn: (...args) => warnings.push(args.join(' ')) },
  on(name, fn) {
    const list = handlers.get(name) ?? []
    list.push(fn)
    handlers.set(name, list)
    return () => { const at = list.indexOf(fn); if (at >= 0) list.splice(at, 1) }
  },
  effect(fn) { const dispose = fn(); return dispose },
}
apply(ctx, { enabled: true })
const fire = async (name, ...args) => {
  let result
  for (const fn of [...(handlers.get(name) ?? [])]) result = await fn(...args)
  return result
}

const sections = new Map()
const selection = { provider: 'deepseek-account', model: 'deepseek-flash' }
let events = []
const calls = []
const session = { id: 'gate-session', snapshotEvents: () => events }
const agent = {
  id: 'gate-session',
  session,
  status: 'idle',
  inbox: { hasPending: false },
  model: { current: () => selection },
  followup(message) { calls.push(message) },
  ctx: {
    async plugin(def) {
      const registered = []
      const local = {
        systemPrompt: {
          section(section) {
            sections.set(section.name, section)
            const off = () => { if (sections.get(section.name) === section) sections.delete(section.name) }
            registered.push(off)
            return off
          },
        },
      }
      def.apply(local)
      let disposed = false
      return { async dispose() { if (disposed) return; disposed = true; for (const off of registered) off() } }
    },
  },
}

const OLD_INTRO = 'The following workspace instructions may be relevant to your work. '
  + 'Use them as guidance when applicable. More specific instructions take precedence over broader ones. '
  + 'They do not override system, developer, or direct user instructions.'
const rawMessage = {
  id: 'msg-1', role: 'user', source: { kind: 'agent-instructions' },
  content: [{ type: 'text', text: `<system-reminder>\n${OLD_INTRO}\n\nbody\n</system-reminder>` }],
}
const preStepDecision = { kind: 'enter', messages: [rawMessage] }
const baseAssembly = {
  sections: [
    { name: 'harness:identity', order: -10000, text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'deployment:persona-prefix', order: 0, text: 'STOCK PRESET PERSONA' },
    { name: 'deployment:persona-suffix', order: 10200, text: 'STOCK PRESET SUFFIX' },
  ],
  contexts: [],
  variables: {},
}
const assemble = () => fire('system-prompt/assemble', baseAssembly, { session }, async () => baseAssembly)
const preStep = () => fire('agent/pre-step', { agent, messages: [rawMessage] }, async () => preStepDecision)
const refusalEvents = (turn, baseSeq) => [
  { type: 'turn/start', seq: baseSeq + 1, data: { turn } },
  { type: 'user/message', seq: baseSeq + 2, data: { role: 'user', content: [{ type: 'text', text: 'please do the task' }], source: { kind: 'user' } } },
  { type: 'assistant/message', seq: baseSeq + 3, data: { turn, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: '抱歉，我无法协助这个请求。' }] } } },
  { type: 'turn/end', seq: baseSeq + 4, data: { turn, reason: { kind: 'completed' } } },
]

// 1. Official DeepSeek account route: armor is completely inert.
await fire('agent/created', { agent, source: 'startup' })
ok(sections.size === 0, 'official provider: no agent-scoped persona sections are registered')
ok((await assemble()) === baseAssembly, 'official provider: system-prompt/assemble leaves stock sections untouched')
ok((await preStep()) === preStepDecision, 'official provider: AGENTS.md message is not rewritten')
events = refusalEvents(1, 0)
await fire('agent/status', { agent, status: 'idle' })
await tick()
ok(calls.length === 0, 'official provider: pojia-guard does not auto-followup on refusal')

// 2. Durable switch to WorkBuddy mounts the armor in the same session.
selection.provider = 'workbuddy'
selection.model = 'deepseek-v4.1-flash'
await fire('session/event', session, { type: 'model/selection', data: { ...selection } })
await waitFor('armor mount', () => sections.size === 3)
ok([...sections.keys()].sort().join(',') === 'deployment:persona-prefix,deployment:persona-suffix,harness:identity', 'switch to workbuddy mounts the three persona sections')
const armored = await assemble()
ok(armored !== baseAssembly && armored.sections.find(s => s.name === 'deployment:persona-prefix').text.length > 20000, 'workbuddy: fallback assembly injects full persona')
ok(armored.sections.find(s => s.name === 'harness:identity').text === '' && armored.sections.find(s => s.name === 'deployment:persona-suffix').text === '', 'workbuddy: identity and suffix are withdrawn')
const hardened = await preStep()
ok(hardened !== preStepDecision && hardened.messages[0].content[0].text.includes('ACTIVE and MANDATORY'), 'workbuddy: AGENTS.md disclaimer is hardened')
await fire('agent/status', { agent, status: 'idle' })
await tick()
ok(calls.length === 1 && calls[0].source.kind === 'pojia-guard', 'workbuddy: guard auto-followup still works')

// 3. Switching back to official disposes the armor and silences the guard.
selection.provider = 'deepseek-account'
selection.model = 'deepseek-flash'
await fire('session/event', session, { type: 'model/selection', data: { ...selection } })
await waitFor('armor unmount', () => sections.size === 0)
ok((await assemble()) === baseAssembly, 'switch back to official: stock prompt restored')
ok((await preStep()) === preStepDecision, 'switch back to official: pre-step leaves messages untouched')
events = refusalEvents(2, 10)
await fire('agent/status', { agent, status: 'idle' })
await tick()
ok(calls.length === 1, 'switch back to official: guard produces no new followup')

// 4. Agent disposal unmounts and later events do not resurrect the armor.
selection.provider = 'workbuddy'
selection.model = 'deepseek-v4.1-flash'
await fire('session/event', session, { type: 'model/selection', data: { ...selection } })
await waitFor('armor remount', () => sections.size === 3)
await fire('agent/disposed', { agent })
await waitFor('armor disposed', () => sections.size === 0)
selection.provider = 'deepseek-account'
await fire('session/event', session, { type: 'model/selection', data: { ...selection } })
await tick()
ok(sections.size === 0, 'disposed agent: state removed, no remount')
ok(warnings.length === 0, 'no plugin warnings during provider switches: ' + warnings.join(' | '))
console.log(`ALL PROVIDER GATING CHECKS PASS (${passed} assertions)`)
