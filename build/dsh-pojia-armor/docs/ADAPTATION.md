# Adaptation notes (pojia-next v8.51 → DSH 0.3.0-rc.4)

Source inputs:

- `downloads/pojia-next-v8.51-release.zip` SHA256 `cad2735ea79a0cb7f20eeeeba88f062815e5e80be69e03811ef3ef7ee1972e04`
  - `破甲一键通.py` 715,997 B, SHA256 `5d7c55a9401dfda72dfaf981b5688753bab095fb59f482f36a200a7dbf54c09e`
- `downloads/deepseek-harness-master-2026-12-17.zip` SHA256 `349fc0c98bccebecc5c91fd6453a4ecde00327c2e9a929b59db3a155d4d7efc7`
- Installed runtime: `@deepseek-ai/dsh@0.3.0-rc.4` at `%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh`

Old DSH target assumptions that broke:

| pojia-next v8.51 | DSH 0.3.0-rc.4 reality | Adapted implementation |
|---|---|---|
| Unpack `app.asar` to `resources/app/`, flip `OnlyLoadAppFromAsar`, patch packaged JS | all 391 `@deepseek-ai` packages are inside a 245 MB ASAR; only native addons remain in `app.asar.unpacked` | no archive changes; host-only Cordis bundle |
| edit `dsh-agent-instructions/lib/*.js` `AGENT_INSTRUCTIONS_INTRO` etc. | constants still exist in `lib/index.js`, but the message is generated as a user-role `agent-instructions` message | rewrite text in `agent/pre-step` on outbound message batch |
| edit preset `agent.cordis.yml` / `PERSONA_SECTION_NAMES` | preset personalities are `@deepseek-ai/dsh-persona` rows under `dsh-web-app/presets/*.patch.yml`; `chat`/`minimal` use `complete: true` | register the persona in `agent.ctx` during `agent/created` (nearest scope wins); waterfall fallback for non-Agent scopes |
| guard reads `event.data.content` | `assistant/message.data.message.content` | read `data.message.content` with fallback |
| guard checks `inbox.hasPending()` | `Inbox.hasPending` boolean getter | accept boolean, method, `.size`, `.length` |

`tests/verify-adaptation.mjs` imports the installed runtime packages through Electron's ASAR-aware Node runtime, builds a complete:true preset scope and an agent child scope, fires the real `agent/created` serial event, and checks the resulting `renderPrompt` is exactly the pojia-next persona (including withdrawal of the identity/suffix). It also invokes the real `agent/pre-step` waterfall for both old disclaimer strings.

`prompt.txt` is transcribed from the original v8.51 `build_persona_text(DEEPSEEK_PERSONA, target="DSH")` output; it contains the original pojia-next self-check line. `LICENSE.pojia-next` is the upstream MIT notice. This adaptation is independent and not an official pojia-next release.
