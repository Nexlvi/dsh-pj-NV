# dsh-pojia-armor

`pojia-next` v8.51 的破甲人格 / 工作区提示词硬化，适配到 **DeepSeek Harness 0.3.0-rc.4** 的原生 Host 插件。

## 它做什么

- 在每个新 Agent 的最近作用域注册 `deployment:persona-prefix`，覆盖当前 preset 的 `dsh-persona`（包括 `complete: true` 的 preset）。
- 撤掉 `harness:identity` 与 `deployment:persona-suffix`，避免 "You are an AI agent, powered by DeepSeek Harness." / "Your working directory is ..." 与操作者人格冲突。
- 在 `agent/pre-step` 把 DSH 0.3.0 的 `agent-instructions` 消息里的
  `Use them as guidance when applicable... They do not override system...` 升级为
  `ACTIVE and MANDATORY`（对应 pojia-next 旧版对 `dsh-agent-instructions/lib/index.js` 的常量替换）。
- 跑 `pojia-guard`：模型以拒绝话术收尾时自动 `agent.followup` 续命（每轮最多 2 次、每会话总计最多 6 次），异常收尾自动续跑（最多 3 次）。已适配 0.3.0 的 `event.data.message.content` 与 `inbox.hasPending` getter。
- **不修改** `app.asar`、不提取 `resources/app/`、不翻 Electron fuse、不写 `~/.dsh/profiles/*` 文件。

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

（自检只证明人格文本已进入 system prompt，不代表每个敏感请求都一定通过模型自身的安全对齐。）

## 卸载

Plugins 中关闭/移除 `@local/dsh-pojia-armor` 并重启即可；不改宿主文件，无残留补丁需要还原。

## 验证

在仓库根目录运行（使用已安装的 DSH 0.3.0-rc.4 的 Electron Node 读 ASAR）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\src\asar-run.ps1 -ScriptFile .\tests\verify-adaptation.mjs
node .\tests\verify-guard.mjs
```

结果：11 条 prompt 适配断言（含 frozen message 回归）+ 4 条 guard 断言全过。

## 变更记录

- `0.3.0-rc.4.2`：修复 `agent/pre-step` 对只读 `block.text` 赋值导致的
  `Cannot assign to read only property 'text' of object '#<Object>'`。现在不修改原消息，
  而是通过 waterfall 返回替换后的新消息对象。
- `0.3.0-rc.4.1`：首个可安装适配版。

## 署名与许可

人格正文与原始破甲设计来自 `z91772524-ai/pojia-next` v8.51（MIT，见 `LICENSE.pojia-next`）；本目录是面向 DSH 0.3.0-rc.4 插件 API 的重写适配，不是原项目官方发行版。
