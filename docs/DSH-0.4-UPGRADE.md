# DeepSeek Harness 0.4 用户升级说明

[English](DSH-0.4-UPGRADE.en.md) · [简体中文](DSH-0.4-UPGRADE.md)

适用版本：DeepSeek Harness `0.4.0-alpha.1`；知识库插件 `3.1.8`、`3.1.9`、`3.2.0`。客户端 `2.0.3` 无需重装。

> **受影响版本提醒：** 插件 `3.1.8` 在 DSH 0.4.0-alpha.1 上会被兼容检查拒绝加载；插件 `3.1.9` 能加载但无法自动跨包名升级；两者都需要移除旧插件后手动安装一次 `3.2.0`。仍在 DSH 0.3 上的 `3.1.8`/`3.1.9` 也不能自动跨包名升级。资料库、配置、凭据与解析状态保留。
>
> **仓库与安装入口：**
> - 仓库：https://github.com/KingsleyAsher/Personal-Knowledge-Base
> - GitHub Release：https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.2.0
> - 发布包下载：https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.0/local-dsh-knowledge-base-3.2.0.tgz
> - npm 包：https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base
> - npm 安装命令：`npm install @kingsleyasher/dsh-knowledge-base@3.2.0`
> - DSH CLI 安装命令：`dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.0`（profile 名按实际环境替换；也可在 DSH 插件管理器中按包名 `@kingsleyasher/dsh-knowledge-base` 安装）

## 兼容与更新状态

| DeepSeek Harness | 知识库插件 | 加载与升级状态 |
|---|---|---|
| `0.4.0-alpha.1` | `3.1.8` | **不兼容。** `3.1.8` 的 `engines.dsh` 不包含 0.4，DSH 会在加载前拒绝插件；插件不会运行，内置更新器也无法启动。 |
| `0.4.0-alpha.1` | `3.1.9` | **可加载，但不能自动升级到 3.2.0。** `3.1.9` 的内置更新器按旧包名 `@local/dsh-knowledge-base` 校验更新清单与归档；当前发布使用新包名 `@kingsleyasher/dsh-knowledge-base`，因此会拒绝。 |
| `0.4.0-alpha.1` | `3.2.0` 或更高 | **推荐。** 同时兼容 `0.4.0-alpha.1` 与 `0.3.0-rc.5`；使用 npm 包名 `@kingsleyasher/dsh-knowledge-base`，后续自动更新恢复。 |
| `0.3.0-rc.5`、`0.3.0-rc.4` | `3.2.0` 或更高 | 兼容。`3.1.8`/`3.1.9` 在 0.3 上同样无法跨包名自动升级，仍需手动安装一次。 |

结论：`3.1.8` 与 `3.1.9` 用户都需要**手动安装一次 3.2.0**。升级不会重建或清空知识库；本地资料库、profile 中的知识库配置、凭据与解析状态保持不变。后续版本恢复自动更新。

## 升级前准备

1. 保存当前工作，结束正在运行的解析、导入或整理任务。
2. 完全退出 DSH（包括托盘进程）；如桌面客户端连接同一资料库，也请先退出客户端。
3. 记下原资料库文件夹路径，便于升级后核对。**不要删除资料库目录、profile 中的 `kb-state` 或 `.kb-safe-updates` 目录。**
4. 如果旧版更新曾报“事务未完成”或“需要恢复”，先按[自动升级失败后的手动更新与恢复](UPDATE-RECOVERY.md)处理，不要手工改 profile 的 `package.json` 或 `pnpm-lock.yaml`。

## 升级步骤

### 1. 移除旧插件

在 DSH 的插件管理页移除旧的知识库插件（旧包名 `@local/dsh-knowledge-base`）。

此步骤只移除插件代码，不删除资料库、`kb-state`、共享服务状态或浏览器设置。移除旧插件是为了避免旧包名与新包名同时被加载。

### 2. 安装 3.2.0 或更高版本

任选一种方式：

- **推荐：按 npm 包名安装。** 在 DSH 插件管理器中按包名 `@kingsleyasher/dsh-knowledge-base` 安装。该包名与 npm 发布包一致，DSH 插件页可以查询后续版本并自动更新。
- **离线安装 TGZ。** 从 [v3.2.0 Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.2.0) 下载 `local-dsh-knowledge-base-3.2.0.tgz` 与 `SHA256SUMS`，用 `Get-FileHash -Algorithm SHA256` 核对摘要后，将 TGZ 作为本地包安装。当前 3.2.0 归档的 SHA-256 为 `f61fe8b0ec4789c630d119381d6fee8450e4af79f00b32f545c91c2980361442`，构建号为 `eaaf78692508e06c`。

### 3. 重新打开并核对

1. 完全重新打开 DSH（托管模式包含托盘进程）。
2. 打开“设置 → 个人知识库”，确认插件版本为 `3.2.0`（或更高），构建号与发布清单一致。
3. 确认原资料库能正常打开，文件、索引与解析记录仍在。
4. 在知识库更新入口重新检查一次更新。之后 3.2.0 及以上版本按正常通道自动检查与安装更新。

## 常见问题

**升级后仍显示 3.1.8 或 3.1.9。**
通常是旧插件没有移除、DSH 没有完全重启，或插件列表中仍保留旧包名。请完全退出 DSH，移除旧插件后重新安装 3.2.0，再重新打开。

**安装后提示宿主不兼容。**
确认 DSH 版本是 `0.4.0-alpha.1`，插件版本是 `3.2.0` 或更高。`3.1.8` 不支持 0.4；不要通过修改版本号或关闭校验绕过宿主兼容检查。

**自动更新仍然报错。**
先确认能访问 GitHub、Gitee、GitCode 更新源。若提示历史准备事务或恢复记录，按[自动升级失败后的手动更新与恢复](UPDATE-RECOVERY.md)处理；不要清空资料库、`kb-state` 或浏览器全部存储。

**升级会丢资料吗？**
移除和安装插件只改插件代码；资料库原文件、索引、配置、凭据与解析状态保存在资料库目录及 DSH profile 的其他位置，不会因换包名被重建。升级前仍建议保存工作并保留自己的资料库备份。

**为什么 3.1.8 不能像以前一样自动升级？**
DSH 0.4 在加载插件前按 `engines.dsh` 做兼容检查，`3.1.8` 不满足条件，插件代码不会运行。自动更新器属于插件自身代码，因此无法在被宿主拒绝加载时自我修复。`3.1.9` 能运行，但其内置更新器只信任旧包名的清单与归档，无法跨包名自动切换。
