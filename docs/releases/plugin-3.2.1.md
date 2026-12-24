# 插件 3.2.1 · 旧包名 3.1.10 桥接与启动升级提示

日期：2026-12-24。

- 新增旧包名桥接版本 `3.1.10`：旧版 `3.1.8`/`3.1.9` 内置更新器可从旧包名清单发现并自动安装 `3.1.10`，桥接版同时识别旧包名与新包名清单，随后自动下载并安装 `@kingsleyasher/dsh-knowledge-base@3.2.1`，事务更新器同步迁移 profile 依赖名、lockfile 与安装目录；资料库、配置、凭据与解析状态保留。
- 桥接覆盖仍能加载旧插件的环境：DSH 0.3 上的 `3.1.8`/`3.1.9` 与 DSH 0.4 上的 `3.1.9`；`3.1.8` 在 DSH 0.4 上会被 `engines.dsh` 在加载前拒绝，仍需移除旧插件后手动安装一次 `3.2.1`。`3.2.0` 用户按新包名清单自动更新到 `3.2.1`。
- 更新检查间隔从每 6 小时调整为每 2 小时；3.2.1 启动后强制弹出升级说明窗口，展示受影响版本、仓库与发布包地址、npm/DSH CLI 安装命令及完整升级文档入口，关闭后不再重复弹出。`3.1.10` 桥接版同样包含该启动提示。
- 更新源区分旧包名与新包名：Gitee 镜像主分支提供旧包名 `3.1.10` 清单与桥接分片，同时保留新包名目标清单 `bridge-target-manifest.json`；GitHub 与 GitCode 保留新包名 `3.2.1` 清单与归档。桥接版通过目标清单发现 `3.2.1`，可直接从 Gitee 分片完成迁移，GitHub 与 GitCode 作为备用源；发布同步脚本为 Gitee 生成仅覆盖 `release-manifest-v2.json` 与 `preview-manifest.json` 的桥接提交。
- 旧包名 `3.1.10` 桥接归档仅由更新源分发，不发布到 npm；npm 发布包与 DSH 插件页继续使用 `@kingsleyasher/dsh-knowledge-base`。桌面客户端配套插件清单同步为 `3.2.1`，客户端 `2.0.3` 保持不变。

发布制品：`local-dsh-knowledge-base-3.2.1.tgz`、`release-manifest-v2.json`、`SHA256SUMS`、旧包名桥接归档 `dist/local-dsh-knowledge-base-3.1.10.tgz`、`legacy-release-manifest-v2.json` 与 `bridge-target-manifest.json`，发布至 GitHub Release（`v3.2.1`）与 npm `@kingsleyasher/dsh-knowledge-base@3.2.1`；构建号 `2c91f5e90151a6de`（以 `release-manifest-v2.json` 为准）。客户端保持 2.0.3，无需重装。

**升级入口：** 仓库 https://github.com/KingsleyAsher/Personal-Knowledge-Base · 发布包 https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.1/local-dsh-knowledge-base-3.2.1.tgz · npm 安装命令 `npm install @kingsleyasher/dsh-knowledge-base@3.2.1` · DSH CLI `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.1`（profile 名按实际环境替换）。
