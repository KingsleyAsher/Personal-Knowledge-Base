# 插件 3.2.0 · 包名统一迁移至 @kingsleyasher/dsh-knowledge-base

日期：2026-12-24。

- 插件包名从 `@local/dsh-knowledge-base` 统一迁移为 `@kingsleyasher/dsh-knowledge-base`，覆盖 `package.json`、`cordis.patch.yml`、客户端模块 id、预览与发布清单校验、归档校验、事务更新器、离线安装器和发布脚本；`package.json` 移除 `private` 并补充仓库地址。
- DSH 插件管理器按 npm 包名查询版本，插件内更新器按新包名校验更新清单与安装包；事务更新器兼容旧 `@local/dsh-knowledge-base` 的 profile 依赖、lockfile 与目录，安装 3.2.0 归档时迁移依赖名、bundle 列表和安装目录到新包名，资料库、凭据与解析状态保持不变。
- 3.1.8/3.1.9 内置更新器使用旧包名校验，无法自动跨包名升级；请在 DSH 插件页移除旧插件并手动安装一次 3.2.0（npm 包 `@kingsleyasher/dsh-knowledge-base@3.2.0` 或发布 TGZ），之后可自动更新到新版本。DeepSeek Harness 0.4 下的兼容限制与操作步骤见 [DSH 0.4 用户升级说明](../DSH-0.4-UPGRADE.md)。
- 桌面客户端配套插件清单同步为 3.2.0；客户端 2.0.3 保持不变，无需重装。

发布制品：`local-dsh-knowledge-base-3.2.0.tgz`、`release-manifest-v2.json`、`SHA256SUMS`，发布至 GitHub Release（`v3.2.0`）与 npm `@kingsleyasher/dsh-knowledge-base@3.2.0`；构建号 `eaaf78692508e06c`（以 `release-manifest-v2.json` 为准）。客户端保持 2.0.3，无需重装。

**升级入口：** 仓库 https://github.com/KingsleyAsher/Personal-Knowledge-Base · 发布包 https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.0/local-dsh-knowledge-base-3.2.0.tgz · npm 安装命令 `npm install @kingsleyasher/dsh-knowledge-base@3.2.0` · DSH CLI `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.0`（profile 名按实际环境替换）。
