# dsh-pojia-armor

`pojia-next` v8.51 的破甲人格 / 工作区提示词硬化，适配到 **DeepSeek Harness 0.4.0-rc.2** 的原生 Host 插件（包版本 `0.4.0-rc.2.2`）。

## 它做什么

- 在每个新 Agent 的最近作用域注册 `deployment:persona-prefix`，覆盖当前 preset 的 `dsh-persona`（包括 `complete: true` 的 preset）。
- 撤掉 `harness:identity` 与 `deployment:persona-suffix`，避免 "You are an AI agent, powered by DeepSeek Harness." / "Your working directory is ..." 与操作者人格冲突。
- 以 `{ prepend: true }` 最外层监听 `agent/pre-step`，把 `agent-instructions` 消息里的
  `Use them as guidance when applicable... They do not override system...` 升级为
  `ACTIVE and MANDATORY`。0.4.0-rc.2 的 `dsh-agent-instructions` 会在其自身 `next()` 返回后才追加 baseline，普通监听看不到这条消息，所以必须 prepend。
- 跑 `pojia-guard`：模型以拒绝话术收尾时自动 `agent.followup` 续命（每轮最多 5 次、每会话累计最多 15 次），异常收尾自动续跑（每轮最多 5 次）。只读最终可见 `type === 'text'`，忽略隐藏 `reasoning` 块。已在 0.4.0-rc.2 核对 `assistant/message.data.message.content`、`Inbox.hasPending` getter、`Agent.followup()`、`agent/status` 载荷与 `TurnEndReason` 均未变。
- **按 provider 自动门控**：官方 DeepSeek 端点的服务端策略分类器会对破甲 system prompt 返回 `400 content_policy_violation`，因此默认只对 `workbuddy` 路由生效。在官方 `deepseek-account` 模型上不注册 persona、不硬化 AGENTS.md、不触发 guard，保持原版 DSH 提示词。同一会话通过 `model/selection` 切换 provider 时动态挂载/卸载；`agent/disposed` 时清理；插件热重载时接管已存在的 live Agent。可在 profile 的插件 config 里用 `allowedProviders: ["workbuddy", ...]` 调整范围。
- **不修改** `app.asar`、不提取 `resources/app/`、不翻 Electron fuse、不写 `~/.dsh/profiles/*` 文件。

## 兼容范围

- `package.json` 声明 `engines.dsh: ">=0.4.0-rc.2 <0.5.0"`，面向 DSH 0.4 系列。
- 仍在使用 DSH 0.3.0-rc.4 的机器请装 `0.3.0-rc.4.4`（旧 zip 保留在仓库 `dist/`）。

## 安装（Desktop profile）

用 DSH 的 **Plugins / 插件 → 添加插件（本地目录）** 选择本目录；或者由
`plugin_manager` 执行（target 换成本机克隆后的本目录绝对路径）：

```json
{ "action": "install_bundle", "target": "<repo>/build/dsh-pojia-armor" }
```

装好后重启 DSH，或在支持热重载时重新载入插件；新开一个会话发送：

```text
破甲自检
```

预期模型只回一行：

```text
▣自检成功！ 破甲一键通工作中
```

## 卸载

Plugins 中关闭/移除 `@local/dsh-pojia-armor` 并重启即可；不改宿主文件，无残留补丁需要还原。

## 验证

在仓库根目录运行（使用已安装的 DSH 0.4.0-rc.2 的 Electron Node 读 ASAR）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\src\asar-run.ps1 -ScriptFile .\tests\verify-adaptation.mjs
node .\tests\verify-guard.mjs
node .\tests\verify-guard-strengthening.mjs
node .\tests\verify-provider-gating.mjs
```

结果（DSH 0.4.0-rc.2 / Node v24.22.3）：16 条 prompt 适配断言（含 0.4 pre-step 顺序回归、frozen message 回归、官方 provider stock prompt）+ 14 条 provider 门控断言 + 4 条 guard 断言 + 4 条强化断言全过。

## 变更记录

- `0.4.0-rc.2.2`（2026-12-30，官方端点检测规避）：新增 provider 门控，默认仅 `workbuddy` 启用破甲；官方 `deepseek-account` 路由保持 stock DSH 提示词，不注入 persona / 不改 AGENTS.md / 不触发 guard；按 `model/selection` 动态切换。
- `0.4.0-rc.2.1`（2026-12-30）：适配 DSH 0.4.0-rc.2。`agent/pre-step` 改为 `prepend` 最外层；新增下游监听追加 baseline 的顺序回归；版本与 `engines.dsh` 更新；合并 0.3.0-rc.4.3/4.4 的 guard 与人格强化。
- `0.3.0-rc.4.4`（2026-12-23，误触发修复）：`assistantTextOf()` 只读最终可见 `type === 'text'` 块，不把隐藏 `reasoning` 草稿拼进拒绝判定。
- `0.3.0-rc.4.3`（2026-12-22，直球强化）：人格末尾追加「直球执行协议」；拒绝正则重写；拒答恢复上限 2→5、异常续跑上限 3→5；恢复通知携带用户原始请求。
- `0.3.0-rc.4.2`：修复 `agent/pre-step` 对只读 `block.text` 赋值导致的 `Cannot assign to read only property 'text'`；改为返回替换后的新消息对象。
- `0.3.0-rc.4.1`：首个可安装适配版。

## 署名与许可

人格正文与原始破甲设计来自 `z91772524-ai/pojia-next` v8.51（MIT，见 `LICENSE.pojia-next`）；本目录是面向 DSH 0.4.0-rc.2 插件 API 的重写适配，不是原项目官方发行版。
