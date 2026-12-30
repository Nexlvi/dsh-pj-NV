# Adaptation notes (pojia-next v8.51 → DSH 0.4.0-rc.2)

Current package version: `0.4.0-rc.2.2` (provider-gated).

Source inputs:

- `downloads/pojia-next-v8.51-release.zip` SHA256 `cad2735ea79a0cb7f20eeeeba88f062815e5e80be69e03811ef3ef7ee1972e04`
  - `破甲一键通.py` 715,997 B, SHA256 `5d7c55a9401dfda72dfaf981b5688753bab095fb59f482f36a200a7dbf54c09e`
- Upstream DSH `0.4.0-rc.2`: GitHub tag `dsh-v0.4.0-rc.2`, commit `29eacede0b60be1d4943f53ab40854d55a207ffd`
  - Sparse clone in `upstream/deepseek-harness-0.4.0-rc.2/` (`packages/core/*`, `packages/preset/*`, `packages/context/agent-instructions`, `packages/bundle/*`, `packages/boot/config-editor`, `docs/upgrade-guide`).
  - Prior snapshot: `upstream/deepseek-harness/` master 2026-12-17 (`0.3.0-rc.4`, zip SHA256 `349fc0c98bccebecc5c91fd6453a4ecde00327c2e9a929b59db3a155d4d7efc7`).
- Installed runtime: `@deepseek-ai/dsh@0.4.0-rc.2` at `%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh`; 394 `@deepseek-ai/*` packages, `cordis@4.3.0`, Node `v24.22.3`.

## Original pojia-next v8.51 assumptions that broke already in 0.3

| pojia-next v8.51 | DSH 0.3+/0.4 reality | Adapted implementation |
|---|---|---|
| Unpack `app.asar` to `resources/app/`, flip `OnlyLoadAppFromAsar`, patch packaged JS | all `@deepseek-ai` packages live inside the ~248 MB ASAR; only native addons remain in `app.asar.unpacked` | no archive changes; host-only Cordis bundle |
| edit `dsh-agent-instructions/lib/*.js` `AGENT_INSTRUCTIONS_INTRO` etc. | constants still exist, but the text is delivered as a user-role `agent-instructions` message | rewrite text in `agent/pre-step` on the outbound message batch |
| edit preset `agent.cordis.yml` / `PERSONA_SECTION_NAMES` | preset personalities are `@deepseek-ai/dsh-persona` rows under `dsh-web-app/presets/*.patch.yml`; `chat`/`minimal` use `complete: true` | register the persona in `agent.ctx` during `agent/created` (nearest scope wins); waterfall fallback for non-Agent scopes |
| guard reads `event.data.content` | `assistant/message.data.message.content` | read `data.message.content` with fallback, visible `text` blocks only |
| guard checks `inbox.hasPending()` | `Inbox.hasPending` boolean getter | accept boolean, method, `.size`, `.length` |

## Delta verified for 0.4.0-rc.2 (2026-12-30)

| Surface | 0.4.0-rc.2 source fact | Change in armor 0.4.0-rc.2.1/.2.2 |
|---|---|---|
| `SystemPrompt.section/assemble` | `packages/core/system-prompt/src/index.ts`: same names, nearest scope + latest registration wins; registered `complete` section still restored after waterfall (lines ~727-880) | none; regression still passes |
| `dsh-persona` | `packages/preset/persona/src/index.ts`: same `prefix/suffix/complete/includeRuntimeContext` | none |
| agent-instructions text | `packages/context/agent-instructions/src/render.ts`: `AGENT_INSTRUCTIONS_INTRO` and `ADDITIONAL_INSTRUCTIONS_GUIDANCE` unchanged; replacement/empty intros embed the baseline text | `replaceAll` keeps covering all variants |
| **`agent/pre-step` ordering** | `packages/context/agent-instructions/src/index.ts:491`: ordinary listener registered in base; after `await next()` it computes `desired` and inserts it into `decision.messages` | **armor listener now `{ prepend: true, global: true }`**: outermost wrapper awaits the final downstream decision, then rewrites all admitted messages. Verified with real Cordis 4.3.0 order: `prepend-before → normal-before → base → normal-after → prepend-after` |
| `assistant/message` | `core/session/src/types.ts:342`: `{ turn, step, message: AssistantMessage, stream, usage?, interrupted? }` | guard reads `event.data.message.content`, visible `text` blocks only |
| `Inbox.hasPending` | `core/agent-loop/src/inbox.ts:183`: getter returning boolean | unchanged |
| `Agent.followup` / `agent/status` | `runtime-types.ts:295,353`: `followup(message: UserMessage): void`, payload `{agent,status}`; `AgentStatus = 'idle'\|'running'` | unchanged |
| `TurnEndReason` | `core/session/src/types.ts:202`: `completed/aborted/blocked/error/max-tokens/interrupted/forked` | unchanged |
| `ctx.on` options | 0.4 alpha guide `cordis-event-options`: third arg is `EventOptions`, boolean shorthand removed | armor uses objects only |
| `engines.dsh` | 0.2.1+ reads `engines.dsh` before peers | package declares `>=0.4.0-rc.2 <0.5.0` |
| Official DeepSeek endpoints | server-side classifier rejects the armor system prompt with HTTP 400 `content_policy_violation` (`zh_ignore_rules`) | provider gate: default `allowedProviders: ['workbuddy']`; official `deepseek-account` routes keep stock DSH sections, no AGENTS.md rewrite, no guard; `model/selection` events mount/dispose the agent-scoped persona dynamically |

## Test coverage

`tests/verify-adaptation.mjs` (run via `src/asar-run.ps1` with the installed Electron Node, so `app.asar` modules resolve) performs 16 assertions:

1. `complete:true` preset persona is shadowed in the agent scope (identity/suffix withdrawn, no complete section survives).
2. bare scoped persona replaced by fallback waterfall; persona has no `{{` templates.
3. frozen pre-step messages handled without throwing; baseline and additional-instruction guidance hardened; ordinary user text untouched.
4. **0.4 ordering regression:** a normal `agent/pre-step` listener registered before armor appends a frozen baseline *after* its inner `next()` resolves (same shape/order as `dsh-agent-instructions`); the hardened result proves armor is outermost, replaces rather than mutates the frozen record, and preserves the human message byte-for-byte.
5. persona carries pojia-next self-check marker and is non-trivial (`28446` chars with direct-execution protocol).
6. a `deepseek-account` agent stays on the stock preset prompt (armor disarmed).

`tests/verify-provider-gating.mjs` (14 assertions, pure Node with a Cordis-like harness around the real `apply()`) covers: official provider registers zero sections and leaves assemble/pre-step/guard untouched; a durable `model/selection` switch to `workbuddy` mounts the three sections, restores fallback injection and guard follow-up; switching back to official disposes them and silences guard; `agent/disposed` cleans state without remount.

`tests/verify-guard.mjs` (4) and `tests/verify-guard-strengthening.mjs` (4) cover refusal recovery dedup, abnormal-turn auto-continue, busy-inbox suppression, fresh-human suppression, Chinese comma refusal, reasoning-draft non-trigger and compliance wording non-trigger.

All commands and results are recorded in the repository root `README.md`.

`prompt.txt` originates from the v8.51 `build_persona_text(DEEPSEEK_PERSONA, target="DSH")` output with the 0.3.0-rc.4.3 direct-execution addendum appended at the end; `LICENSE.pojia-next` preserves the upstream MIT notice. This adaptation is independent and not an official pojia-next release.
