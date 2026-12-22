# dsh-pj-NV

pojia-next v8.51 → DeepSeek Harness 0.3.0-rc.4 的破甲插件适配重建。

仓库只保存自己编写的适配代码、验证脚本与构建产物；上游源码/压缩包只作为本地快照留在 `upstream/`、`downloads/`，不随仓库分发。

## 目录

- `build/dsh-pojia-armor/`：适配后的可安装 DSH Host 插件（当前 0.3.0-rc.4.2）
- `src/asar-run.ps1` + `tests/`：用本机已安装的 DSH 0.3.0-rc.4 运行时验证的脚本
- `dist/`：插件打包 zip（当前 0.3.0-rc.4.2）与 SHA256

## 本版适配点

旧 `pojia-next` v8.51 的 DSH 目标按 0.2.x 的文件布局写：解包 `app.asar`、翻转 fuse、改 `dsh-agent-instructions/lib/*.js` 常量、找 `dsh-agent-presets/presets/*/agent.cordis.yml` 并改 `PERSONA_SECTION_NAMES`。在 0.3.0-rc.4：

1. 人格配置改由 `@deepseek-ai/dsh-persona` 在 **每个 Agent 的 preset 作用域**注册 `deployment:persona-prefix`，`standard`/`cordis`/`ptc` 等是 `complete:false`，`chat`/`minimal` 是 `complete:true`。旧脚本找不到这些入口。
2. `complete:true` 的完整提示词段会在 `system-prompt/assemble` 返回后被 `SystemPrompt` 强制还原，普通 waterfall 改写无效。本插件在 `agent/created` 时向 `agent.ctx`（最近的子作用域）注册同名段，用作用域优先级覆盖它（已用本机实际 `dsh-system-prompt` / `dsh-persona` / `dsh-scope` 验证）。
3. `agent-instructions` 现在把 AGENTS.md 作为带 `source.kind='agent-instructions'` 的 user 消息注入，而不是旧的 system 常量。本插件在 `agent/pre-step` 逐条改写其免责声明，原文对象不动非指令消息。
4. 运行时守卫按 0.3.0 修了两处 API 变化：`assistant/message` 文本在 `event.data.message.content`；`Inbox.hasPending` 是 boolean getter 而非方法。
5. 不再改 ASAR / fuse：避开 245 MB `app.asar` 提取、升级覆盖和 Electron 加载顺序问题。

## 已验收

- `node --check build/dsh-pojia-armor/index.js`
- `node --check build/dsh-pojia-armor/guard.js`
- `node tests/verify-guard.mjs` → 4/4 PASS
- `powershell -File src/asar-run.ps1 -ScriptFile tests/verify-adaptation.mjs` → 11/11 PASS（实际导入 installed DSH 0.3.0-rc.4 的 `cordis`、`dsh-system-prompt`、`dsh-persona`、`dsh-scope`；含 frozen message 回归）
- 临时 `DSH_HOME` 的隔离 `pjtest` profile 用 `dsh plugin add link:...` 安装成功，`--dump-config` 可见 `dsh-pojia-armor`，web 启动无 stderr 报错。

## 生效方式

用 `plugin_manager install_bundle` 安装本包的 `build/dsh-pojia-armor`，或通过 DSH Plugins 页面选择该本地目录。
`0.3.0-rc.4.2` 修复了 frozen message 赋值错误，安装/重载后新会话生效。

## 许可

本项目为 MIT；人格正文来源于 `z91772524-ai/pojia-next` v8.51（MIT），
完整上游许可见 [`build/dsh-pojia-armor/LICENSE.pojia-next`](build/dsh-pojia-armor/LICENSE.pojia-next)。
本项目不是 pojia-next 官方发行版。
