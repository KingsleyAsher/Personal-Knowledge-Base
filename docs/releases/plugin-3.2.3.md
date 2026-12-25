# 插件 3.2.3 · 知识库共享服务随 DSH 退出快速停服

日期：2026-12-25。

- 主动释放：`runtime.close()` 在关闭连接前调用新增的可选方法 `service.release`；服务收到后若已无其他活跃连接，便排队完成清理并退出，不再等待 `idleMs` 到期。旧版服务不接受该方法时，客户端忽略失败并保持原有行为。
- 宿主断开兜底：DSH 宿主进程退出（托盘退出或更新安装前关闭）时，`dsh-adapter` 连接会直接断开。服务端在最后一个 `dsh-adapter` 连接断开后约 1 秒内自行退出；仍有其他客户端连接或正在进行的重读取时相应延后，桌面客户端掉线仍保留原有的 30 秒重连等待。共享服务不再在 DSH 退出后继续以 `DeepSeek Harness.exe` 进程驻留约 30 秒，DSH 更新安装器不会因此提示应用未关闭或无法覆盖主程序文件。
- 兼容性：`service.release` 为可选方法，经 `supported` 协商，不计入基础契约哈希，新旧客户端与服务端可继续共用同一服务。
- 配套变更：桌面客户端配套插件清单同步为 `3.2.3`，旧包名 `3.1.10` 桥接版改为迁移到 `3.2.3`；客户端 `2.0.3` 保持不变，无需重装。

发布制品：`local-dsh-knowledge-base-3.2.3.tgz`、`release-manifest-v2.json`、`SHA256SUMS`、旧包名桥接归档 `dist/local-dsh-knowledge-base-3.1.10.tgz`、`legacy-release-manifest-v2.json` 与 `bridge-target-manifest.json`，发布至 GitHub Release（`v3.2.3`）与 npm `@kingsleyasher/dsh-knowledge-base@3.2.3`；构建号 `fa412a0df33832d2`（以 `release-manifest-v2.json` 为准）。客户端保持 2.0.3，无需重装。

**升级入口：** 仓库 https://github.com/KingsleyAsher/Personal-Knowledge-Base · 发布包 https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.3/local-dsh-knowledge-base-3.2.3.tgz · npm 安装命令 `npm install @kingsleyasher/dsh-knowledge-base@3.2.3` · DSH CLI `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.3`（profile 名按实际环境替换）。
