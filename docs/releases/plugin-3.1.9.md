# 插件 3.1.9 · DeepSeek Harness 0.4.0-alpha.1 与 0.3.0-rc.5 兼容

> **受影响版本提醒：** 3.1.9 可在 DeepSeek Harness 0.4.0-alpha.1 上加载，但内置更新器仍按旧包名 `@local/dsh-knowledge-base` 校验更新清单与归档；当前 3.2.0 发布清单和归档使用新包名 `@kingsleyasher/dsh-knowledge-base`，因此 3.1.9 **不能自动升级到 3.2.0**（在 DSH 0.3 上同样如此）。请先移除旧插件，再手动安装一次 3.2.0（资料库、配置与解析状态保留）。
>
> 仓库：[KingsleyAsher/Personal-Knowledge-Base](https://github.com/KingsleyAsher/Personal-Knowledge-Base) · 发布包：[local-dsh-knowledge-base-3.2.0.tgz](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.0/local-dsh-knowledge-base-3.2.0.tgz) · npm 包：[`@kingsleyasher/dsh-knowledge-base@3.2.0`](https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base)
>
> npm 安装命令：`npm install @kingsleyasher/dsh-knowledge-base@3.2.0` · DSH CLI 安装到 `desktop` profile：`dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.0`（profile 名按实际环境替换）。完整步骤见 [DeepSeek Harness 0.4 用户升级说明](../DSH-0.4-UPGRADE.md)。

日期：2026-12-24。

- 兼容 DeepSeek Harness 0.4.0-alpha.1：宿主请求鉴权与客户端远程服务注入同时支持冒号子服务名（`connection:authentication`、`remote:session`、`remote:pluginManager`）与 0.3 的点号形式；`sessionController.page()` 移除后历史分页回退到 `events()`；`Workspace.path` 移除后流程工作区通过 `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)` 解析目录。
- 知识库预设移除 DSH 0.4 已删除的 `dsh-workflow-ptc`、`dsh-tool-workflow`、`dsh-tool-ralph` 行及 `workflowEngine` 隔离组，平铺子代理委派工具，同时兼容 0.3 与 0.4。
- 声明 `engines.dsh: ">=0.1.1-0 <0.4.0-0 || 0.4.0-alpha.1"`，继续覆盖 0.1.1 至 0.3.x 预发布版本并仅放行 0.4.0-alpha.1；0.3.0-rc.5 与 0.3.0-rc.4 保持兼容。

发布制品：`local-dsh-knowledge-base-3.1.9.tgz`、`release-manifest-v2.json`、`SHA256SUMS`，已发布至 GitHub Release 与 npm `@kingsleyasher/dsh-knowledge-base@3.1.9`；构建号 `c2e02e3b7d6a7eb6`。客户端保持 2.0.3，无需重装。
