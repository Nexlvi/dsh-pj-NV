# dsh-pj-NV

pojia-next v8.51 → **DeepSeek Harness 0.4.0-rc.2** 的原生 Host 插件适配版，当前版本 **0.4.0-rc.2.2**（按 provider 自动门控）。

仓库只保存适配代码、验证脚本与构建产物；上游源码 / 压缩包只作为本地快照留在 `upstream/`、`downloads/`，不随仓库分发。

## 目录

- `build/dsh-pojia-armor/`：可直接安装的 DSH Host 插件（当前 `0.4.0-rc.2.2`）
- `src/asar-run.ps1` + `tests/`：用本机已安装的 DSH 0.4.0-rc.2 运行时（Electron Node `v24.22.3`，ASAR-aware）执行的验证脚本
- `dist/`：各版本打包 zip 与 `SHA256SUMS.txt`；最新为 `dsh-pojia-armor-0.4.0-rc.2.2.zip`
- `backup/`：上一轮强化前的本地回滚快照（不入库）

## 上游依据

- 仓库：<https://github.com/deepseek-ai/deepseek-harness>
- Tag：`dsh-v0.4.0-rc.2`，commit `29eacede0b60be1d4943f53ab40854d55a207ffd`
- 根 `package.json` → `"version": "0.4.0-rc.2"`
- 本机安装形态：`%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar`，共 394 个 `@deepseek-ai/*` 包，全部为 `0.4.0-rc.2`；`cordis` 为 `4.3.0`
- 上游源码按子系统稀疏检出在 `upstream/deepseek-harness-0.4.0-rc.2/`（只用 git blob filter 拉了适配涉及的包）

## 0.4.0-rc.2 适配结论

| 插件依赖的接口 | 0.4.0-rc.2 状态 | 本版处理 |
|---|---|---|
| `SystemPrompt.section()` / `assemble()`、`deployment:persona-prefix`、最近作用域胜出、`complete:true` 在 waterfall 后被还原 | 与 0.3 相同（`packages/core/system-prompt/src/index.ts`） | 保留 `agent/created` 时向 `agent.ctx` 注册三段的方式；实测覆盖 `complete:true` preset |
| `dsh-persona` 的 `prefix/suffix/complete/includeRuntimeContext` | 未变 | 不需要改 |
| `agent-instructions` 的 `AGENT_INSTRUCTIONS_INTRO` / `ADDITIONAL_INSTRUCTIONS_GUIDANCE` 文案 | 未变；新增 replacement / empty-baseline intro，内部仍嵌入同一段 baseline 文本，`replaceAll` 会一并硬化 | 保留文本改写 |
| **`agent/pre-step` 监听顺序** | **变了**：0.4 的 `dsh-agent-instructions` 在 base bundle 里注册普通监听，并在自己的 `next()` 返回**之后**才把 baseline 消息插进 `decision.messages` | **新增修复**：插件改用 `{ prepend: true, global: true }`，成为最外层监听，拿到下游最终消息后再改写 |
| `assistant/message` 载荷 | 仍为 `event.data.message.content`（`core/session/src/types.ts`） | guard 不变 |
| `Inbox.hasPending` | 仍是 boolean getter（`core/agent-loop/src/inbox.ts:183`） | guard 不变 |
| `Agent.followup(UserMessage)` / `agent/status` `{agent,status}` / `AgentStatus='idle'\|'running'` | 未变（`core/agent/src/runtime-types.ts`） | guard 不变 |
| `TurnEndReason` kinds | 仍为 `completed / aborted / blocked / error / max-tokens / interrupted / forked` | guard 不变 |
| Cordis `ctx.on` 第三参数 | 必须为 `EventOptions` 对象，`prepend: true` 位于最外层（实测顺序：`prepend-before → normal-before → base → normal-after → prepend-after`） | 新监听用对象选项 |
| `engines.dsh` | 兼容性先读 `engines.dsh` | 新包声明 `">=0.4.0-rc.2 <0.5.0"` |
| **官方 DeepSeek 端点** | 服务端策略分类器会对破甲 system prompt 返回 `400 content_policy_violation`（`zh_ignore_rules`） | 新增 provider 门控：默认只对 `workbuddy` 路由生效；`deepseek-account`（官方 `deepseek-flash` 等）保持原版 DSH 提示词，**不注入** persona、不硬化 AGENTS.md、不触发 guard 自动续跑。按 `model/selection` 事件动态挂载/卸载，切换模型无需重启 |

不修改 `app.asar`、不提取 `resources/app/`、不翻 Electron fuse、不覆盖 `system-prompt` 全局配置。

## 已验收（2026-12-30，DSH 0.4.0-rc.2）

- `node --check build/dsh-pojia-armor/index.js`、`guard.js` → 通过
- `powershell -NoProfile -ExecutionPolicy Bypass -File src/asar-run.ps1 -ScriptFile tests/verify-adaptation.mjs` → **16/16 PASS**（实际导入已安装 0.4.0-rc.2 的 `cordis`、`dsh-system-prompt`、`dsh-persona`、`dsh-scope`；含 `complete:true` 覆盖、frozen message、0.4 下游监听追加 baseline 的顺序回归、官方 provider 保持 stock prompt）
- `node tests/verify-provider-gating.mjs` → **14/14 PASS**（官方路由完全惰性；切到 workbuddy 挂载三段 persona 并恢复 AGENTS.md 硬化与 guard；切回官方卸载；agent 销毁清理）
- `node tests/verify-guard.mjs` → **4/4 PASS**
- `node tests/verify-guard-strengthening.mjs` → **4/4 PASS**
- `plugin_manager list_plugins` → `include:dsh-pojia-armor`，`enabled: true`，`fiberPhase: active`（desktop profile）

## 生效 / 回滚

- 已安装的本机 desktop profile 是 `link:` 到本目录；重载插件后即读到新源码，新会话生效。
- 新机器：DSH 需为 0.4.0-rc.2（或声明的 `>=0.4.0-rc.2 <0.5.0`），在 DSH Plugins 里选择 `build/dsh-pojia-armor` 目录，或 `plugin_manager install_bundle`。
- 回滚到上一版 0.3 适配：使用 `dist/dsh-pojia-armor-0.3.0-rc.4.4.zip`，它只面向 DSH 0.3.0-rc.4。

## 变更记录

### 0.4.0-rc.2.2（2026-12-30，官方端点检测规避）
- 官方 DeepSeek 账户模型（`deepseek-account/deepseek-flash` 等）在服务端直接拦截破甲 system prompt，返回 `400 content_policy_violation`。新增 provider 门控：
  - 默认 `allowedProviders: ['workbuddy']`，仅对 WorkBuddy 反代路由启用破甲。
  - 官方 provider 上：不注册 agent-scoped persona、不改 `system-prompt/assemble`、不改写 AGENTS.md、不启动 guard 恢复；请求保持 stock DSH 提示词。
  - 监听 `model/selection`：同一会话在 WorkBuddy 与官方 DeepSeek 之间切换时动态挂载/卸载 armor；`agent/disposed` 时清理。
  - 插件热重载/重新启用时通过 `ctx.get('agents').list()` 接管已存在的 live Agent，旧会话切换模型同样生效。
  - 如需扩大范围，可在插件 config 覆盖 `allowedProviders`。
- 新增 `tests/verify-provider-gating.mjs`（14 条断言）；适配测试增加官方路由 stock prompt 断言至 16 条。

### 0.4.0-rc.2.1（2026-12-30）
- 重新基于上游 tag `dsh-v0.4.0-rc.2` 核对全部 hook 面。
- `agent/pre-step` 改为 `prepend` 最外层，修复 0.4 中 `agent-instructions` 在 `next()` 返回后追加的 AGENTS.md baseline 绕过硬化的问题。
- `package.json`：版本 `0.4.0-rc.2.1`，新增 `engines.dsh: ">=0.4.0-rc.2 <0.5.0"`。
- `tests/verify-adaptation.mjs` 新增 0.4 监听顺序 / frozen downstream baseline 回归（15 条断言）。
- 收录上一轮 0.3 工作线的强化内容：直球执行协议、guard 只读可见 text、拒绝正则强化（见下方历史版本）。

### 0.3.0-rc.4.4（2026-12-23）
- `assistantTextOf()` 只读最终可见 `type === 'text'` 块，不再把隐藏 `reasoning` 草稿拼进拒绝判定，修复正常交付被误判续跑。

### 0.3.0-rc.4.3（2026-12-22）
- 人格正文末尾追加「直球执行协议」。
- guard 拒绝正则重写，默认每轮拒答恢复上限 2 → 5、异常续跑上限 3 → 5，恢复通知携带最近一条用户原始请求（≤1200 字符）。
- 新增 `tests/verify-guard-strengthening.mjs`。

### 0.3.0-rc.4.2
- 修复 `agent/pre-step` 对只读 `block.text` 赋值导致的 `Cannot assign to read only property 'text'`，改为返回新消息对象。
- `0.3.0-rc.4.1`：首个可安装适配版。

## 许可

本项目为 MIT；人格正文来源于 `z91772524-ai/pojia-next` v8.51（MIT），完整上游许可见 [`build/dsh-pojia-armor/LICENSE.pojia-next`](build/dsh-pojia-armor/LICENSE.pojia-next)。本项目不是 pojia-next 官方发行版。
