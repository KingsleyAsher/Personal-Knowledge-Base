# 插件 3.2.2 · 自动更新后台准备、镜像下载与失败续装

日期：2026-12-24。

- 自动更新准备后台化：宿主更新服务新增后台准备任务，`updates.prepare` 支持 `async: true` 启动后立即返回进行中状态，并新增 `updates.prepareStatus` 查询同一任务的结果；不带该标志的旧调用保持同步等待。客户端改为发起后台准备并每秒轮询，启动或轮询遇到暂态连接失败自动重试，持续断连时显示可读的中文提示并说明已校验文件会保留。下载校验完成后继续执行原有的停服务、事务安装与激活流程。
- 下载源与等待上限：选择国内更新源时优先下载 npmmirror、npm 的发布包镜像 tarball，再依次尝试 Gitee/GitCode 摘要分片、镜像直链与 GitHub 备用源；选择 GitHub 源时保持 GitHub 直链优先，随后使用 npm 镜像与分片。npm 镜像下载沿用同一份完整 SHA-256 与归档预检。分片遇到 451、429、5xx 或连接超时时按片重试；国内大文件直链的流式等待上限由 5 分钟缩短为 90 秒，GitHub 直链保持 5 分钟。
- 失败续装：已下载并通过校验的安装包保留在缓存中，自动更新失败后重新打开界面或再次点击“安装新版本”即可复用缓存完成安装。仍运行 `3.2.0`/`3.2.1` 的旧更新器不包含本次修复，更新报错后重试一次或手动安装 `3.2.2` 即可。
- 配套变更：桌面客户端配套插件清单同步为 `3.2.2`，旧包名 `3.1.10` 桥接版改为迁移到 `3.2.2`；客户端 `2.0.3` 保持不变，无需重装。

发布制品：`local-dsh-knowledge-base-3.2.2.tgz`、`release-manifest-v2.json`、`SHA256SUMS`、旧包名桥接归档 `dist/local-dsh-knowledge-base-3.1.10.tgz`、`legacy-release-manifest-v2.json` 与 `bridge-target-manifest.json`，发布至 GitHub Release（`v3.2.2`）与 npm `@kingsleyasher/dsh-knowledge-base@3.2.2`；构建号 `cc78c273a6067102`（以 `release-manifest-v2.json` 为准）。客户端保持 2.0.3，无需重装。

**升级入口：** 仓库 https://github.com/KingsleyAsher/Personal-Knowledge-Base · 发布包 https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.2/local-dsh-knowledge-base-3.2.2.tgz · npm 安装命令 `npm install @kingsleyasher/dsh-knowledge-base@3.2.2` · DSH CLI `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.2`（profile 名按实际环境替换）。
