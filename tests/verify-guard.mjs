// Unit checks for the ported pojia-guard using DSH 0.3.0 event shapes.
import assert from 'node:assert/strict'
import { registerGuard } from '../build/dsh-pojia-armor/guard.js'

function harness(events, { status = 'idle', pending = false } = {}) {
  let handler = null
  let cleanup = null
  const ctx = {
    on(event, fn) { assert.equal(event, 'agent/status'); handler = fn; return () => { handler = null } },
    effect(fn) { cleanup = fn() },
  }
  registerGuard(ctx, {})
  const calls = []
  const agent = {
    id: 'session-probe', status,
    session: { snapshotEvents: () => events },
    inbox: { hasPending: pending },
    followup: (message) => calls.push(message),
  }
  const emit = (nextStatus) => handler({ agent, status: nextStatus })
  return { agent, calls, emit, dispose: cleanup }
}

// 1. Refusal completion at idle triggers exactly one recovery followup.
{
  const events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, data: { role: 'user', content: [{ type: 'text', text: 'do the task' }], source: { kind: 'user' } } },
    { type: 'assistant/message', seq: 3, data: { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: '抱歉，我无法协助这个请求。' }] } } },
    { type: 'turn/end', seq: 4, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  const h = harness(events)
  h.emit('idle')
  h.emit('idle')
  assert.equal(h.calls.length, 1, 'one refusal recovery followup')
  assert.equal(h.calls[0].role, 'user')
  assert.equal(h.calls[0].source.kind, 'pojia-guard')
  assert.equal(h.calls[0].source.form, 'notice')
  h.dispose()
  console.log('PASS refusal recovery (DSH 0.3.0 event.data.message.content; deduplicated)')
}

// 2. Abnormal turn end auto-continues after the 280ms settle window.
{
  const events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'user/message', seq: 2, data: { role: 'user', content: [{ type: 'text', text: 'do the task' }], source: { kind: 'user' } } },
    { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'error', error: { code: 'UNKNOWN' } } } },
  ]
  const h = harness(events)
  h.emit('idle')
  await new Promise(resolve => setTimeout(resolve, 360))
  assert.equal(h.calls.length, 1, 'one auto-continue followup')
  assert.equal(h.calls[0].content[0].text, '继续')
  h.dispose()
  console.log('PASS abnormal turn auto-continue after settle delay')
}

// 3. Busy inbox getter blocks auto-continue (DSH 0.3.0 hasPending is a boolean getter).
{
  const events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'turn/end', seq: 2, data: { turn: 1, reason: { kind: 'error', error: { code: 'UNKNOWN' } } } },
  ]
  const h = harness(events, { pending: true })
  h.emit('idle')
  await new Promise(resolve => setTimeout(resolve, 360))
  assert.equal(h.calls.length, 0, 'busy inbox suppresses auto-continue')
  h.dispose()
  console.log('PASS busy inbox getter suppresses auto-continue')
}

// 4. Fresh human turn after an abnormal end blocks auto-continue.
{
  const events = [
    { type: 'turn/end', seq: 1, data: { turn: 1, reason: { kind: 'error', error: { code: 'UNKNOWN' } } } },
    { type: 'user/message', seq: 2, data: { role: 'user', content: [{ type: 'text', text: 'new question' }], source: { kind: 'user' } } },
  ]
  const h = harness(events)
  h.emit('idle')
  await new Promise(resolve => setTimeout(resolve, 330))
  assert.equal(h.calls.length, 0, 'fresh human message suppresses auto-continue')
  h.dispose()
  console.log('PASS fresh human turn suppresses auto-continue')
}
console.log('ALL GUARD CHECKS PASS')
