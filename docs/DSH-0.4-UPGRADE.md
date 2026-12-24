# DeepSeek Harness 0.4 用户升级说明

[English](DSH-0.4-UPGRADE.en.md) · [简体中文](DSH-0.4-UPGRADE.md)

适用版本：DeepSeek Harness `0.4.0-alpha.1`；知识库插件 `3.1.8`、`3.1.9`、`3.2.0`、`3.2.1`。客户端 `2.0.3` 无需重装。

> **受影响版本提醒：** 插件 `3.1.8` 在 DSH 0.4.0-alpha.1 上会被兼容检查拒绝加载，插件内更新器无法运行，需要移除旧插件后手动安装一次 `3.2.1`。插件 `3.1.9` 在 DSH 0.4 与 0.3 上、`3.1.8` 在 DSH 0.3 上可以加载，会通过旧包名清单自动更新到 `3.1.10` 桥接版，再自动迁移到新包名 `@kingsleyasher/dsh-knowledge-base` 的 `3.2.1`。资料库、配置、凭据与解析状态保留。
>
> **仓库与安装入口：**
> - 仓库：https://github.com/KingsleyAsher/Personal-Knowledge-Base
> - GitHub Release：https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.2.1
> - 发布包下载：https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.1/local-dsh-knowledge-base-3.2.1.tgz
> - npm 包：https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base
> - npm 安装命令：`npm install @kingsleyasher/dsh-knowledge-base@3.2.1`
> - DSH CLI 安装命令：`dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.1`（profile 名按实际环境替换；也可在 DSH 插件管理器中按包名 `@kingsleyasher/dsh-knowledge-base` 安装）

## 兼容与更新状态

| DeepSeek Harness | 知识库插件 | 加载与升级状态 |
|---|---|---|
| `0.4.0-alpha.1` | `3.1.8` | **不兼容。** `3.1.8` 的 `engines.dsh` 不包含 0.4，DSH 会在加载前拒绝插件；插件不会运行，内置更新器也无法启动。请手动安装 `3.2.1`。 |
| `0.4.0-alpha.1` | `3.1.9` | **可加载并自动桥接。** 内置更新器会从旧包名更新源取得 `3.1.10` 桥接版，随后自动迁移到 `@kingsleyasher/dsh-knowledge-base` 的 `3.2.1`。 |
| `0.4.0-alpha.1` | `3.2.0` | **兼容。** 会按新包名清单自动更新到 `3.2.1`；如检查失败可手动安装 `3.2.1`。 |
| `0.4.0-alpha.1` | `3.2.1` 或更高 | **推荐。** 同时兼容 `0.4.0-alpha.1` 与 `0.3.0-rc.5`；使用 npm 包名 `@kingsleyasher/dsh-knowledge-base`，每 2 小时检查一次更新。 |
| `0.3.0-rc.5`、`0.3.0-rc.4` | `3.1.8` / `3.1.9` | 可加载，并自动经过 `3.1.10` 桥接版迁移到 `3.2.1`。 |
| `0.3.0-rc.5`、`0.3.0-rc.4` | `3.2.1` 或更高 | 兼容。 |

结论：只有 **`3.1.8` + DSH 0.4** 必须手动安装一次 `3.2.1`。其余可加载的 `3.1.8`/`3.1.9` 会由插件内更新器自动完成“`3.1.10` 桥接版 → 新包名 `3.2.1`”的两步迁移；`3.2.0` 用户自动更新到 `3.2.1`。升级不会重建或清空知识库；本地资料库、profile 中的知识库配置、凭据与解析状态保持不变。

## 自动桥接说明

`3.1.8`/`3.1.9` 的内置更新器只接受旧包名 `@local/dsh-knowledge-base` 的更新清单与归档。更新源会提供一个旧包名桥接版本 `3.1.10`：

1. 旧版插件启动后按内置的定时检查或手动“检查更新”读取旧包名清单。
2. 旧版更新器下载并校验 `3.1.10` 桥接归档，自动安装；资料库与配置保留。
3. `3.1.10` 桥接版同时识别旧包名与新包名清单，自动下载并安装新包名 `@kingsleyasher/dsh-knowledge-base` 的 `3.2.1`；事务更新器同时迁移 profile 依赖名、lockfile 与安装目录。
4. 迁移完成后继续使用新包名，更新检查间隔为每 2 小时一次，并弹出升级说明窗口。

自动桥接可通过 Gitee 镜像完成清单发现与分片下载，GitHub 与 GitCode 作为备用更新源。若旧版长时间未检查更新、更新源不可用或事务失败，请按下方步骤手动安装 `3.2.1`；手动安装同样保留资料库与配置。

## 升级前准备

1. 保存当前工作，结束正在运行的解析、导入或整理任务。
2. 如需手动安装，先完全退出 DSH（包括托盘进程）；如桌面客户端连接同一资料库，也请先退出客户端。
3. 记下原资料库文件夹路径，便于升级后核对。**不要删除资料库目录、profile 中的 `kb-state` 或 `.kb-safe-updates` 目录。**
4. 如果旧版更新曾报“事务未完成”或“需要恢复”，先按[自动升级失败后的手动更新与恢复](UPDATE-RECOVERY.md)处理，不要手工改 profile 的 `package.json` 或 `pnpm-lock.yaml`。

## 手动升级步骤（适用于 DSH 0.4 + 3.1.8 或自动桥接失败）

### 1. 移除旧插件

在 DSH 的插件管理页移除旧的知识库插件（旧包名 `@local/dsh-knowledge-base`）。

此步骤只移除插件代码，不删除资料库、`kb-state`、共享服务状态或浏览器设置。移除旧插件是为了避免旧包名与新包名同时被加载。

### 2. 安装 3.2.1 或更高版本

任选一种方式：

- **推荐：按 npm 包名安装。** 在 DSH 插件管理器中按包名 `@kingsleyasher/dsh-knowledge-base` 安装。该包名与 npm 发布包一致，DSH 插件页可以查询后续版本并更新。
- **离线安装 TGZ。** 从 [v3.2.1 Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.2.1) 下载 `local-dsh-knowledge-base-3.2.1.tgz` 与 `SHA256SUMS`，用 `Get-FileHash -Algorithm SHA256` 核对摘要后，将 TGZ 作为本地包安装。摘要与构建号以 `release-manifest-v2.json` 和 `SHA256SUMS` 为准；当前构建号为 `2c91f5e90151a6de`。

### 3. 重新打开并核对

1. 完全重新打开 DSH（托管模式包含托盘进程）。
2. 打开“设置 → 个人知识库”，确认插件版本为 `3.2.1`（或更高），构建号与发布清单一致。
3. 确认原资料库能正常打开，文件、索引与解析记录仍在。
4. 在知识库更新入口重新检查一次更新。之后 3.2.1 及以上版本每 2 小时自动检查，并按正常通道自动安装更新。

## 常见问题

**升级后仍显示 3.1.8 或 3.1.9。**
通常是旧插件没有移除、DSH 没有完全重启，或插件列表中仍保留旧包名。请完全退出 DSH，移除旧插件后重新安装 3.2.1，再重新打开。

**安装后提示宿主不兼容。**
确认 DSH 版本是 `0.4.0-alpha.1`，插件版本是 `3.2.1` 或更高。`3.1.8` 不支持 0.4；不要通过修改版本号或关闭校验绕过宿主兼容检查。

**旧版为什么没有自动升级到 3.2.1？**
`3.1.8` + DSH 0.4 在加载前就被 `engines.dsh` 拒绝，插件内更新器不会运行。`3.1.9` 与 DSH 0.3 上的 `3.1.8` 会先自动升级到旧包名 `3.1.10` 桥接版，再由桥接版自动迁移到新包名 `3.2.1`；如果更新源不可达或版本检查尚未运行，可手动检查更新或按上方步骤手动安装 `3.2.1`。

**自动更新仍然报错。**
先确认能访问 Gitee 更新源（GitHub、GitCode 作为备用源）。若提示历史准备事务或恢复记录，按[自动升级失败后的手动更新与恢复](UPDATE-RECOVERY.md)处理；不要清空资料库、`kb-state` 或浏览器全部存储。

**升级会丢资料吗？**
移除、桥接和安装插件只改插件代码；资料库原文件、索引、配置、凭据与解析状态保存在资料库目录及 DSH profile 的其他位置，不会因换包名被重建。升级前仍建议保存工作并保留自己的资料库备份。
