# 插件 3.1.8 · DeepSeek Harness 0.3 兼容与共享服务启动恢复

> **受影响版本提醒：** 3.1.8 **不支持 DeepSeek Harness 0.4.0-alpha.1**。DSH 0.4 会在加载前按 `engines.dsh` 拒绝本版本，插件代码与内置更新器都不会运行，因此无法自动升级；请移除旧插件后手动安装一次 3.2.2。仍在 DSH 0.3 上的 3.1.8 可以加载，并会通过旧包名 3.1.10 桥接版自动迁移到新包名 `@kingsleyasher/dsh-knowledge-base` 的 3.2.2（资料库、配置与解析状态保留）。
>
> 仓库：[KingsleyAsher/Personal-Knowledge-Base](https://github.com/KingsleyAsher/Personal-Knowledge-Base) · 发布包：[local-dsh-knowledge-base-3.2.2.tgz](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.2/local-dsh-knowledge-base-3.2.2.tgz) · npm 包：[`@kingsleyasher/dsh-knowledge-base@3.2.2`](https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base)
>
> npm 安装命令：`npm install @kingsleyasher/dsh-knowledge-base@3.2.2` · DSH CLI 安装到 `desktop` profile：`dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.2`（profile 名按实际环境替换）。完整步骤见 [DeepSeek Harness 0.4 用户升级说明](../DSH-0.4-UPGRADE.md)。

日期：2026-12-20。

- 兼容 DeepSeek Harness 0.3：规则提示延迟到 `systemPrompt` 就绪后注册；宿主请求鉴权通过注入的 `connection.authentication` 调用 `connection.admit()`；收集页面、静态资源、PDF.js 与剪藏路由按新默认鉴权声明匿名访问，剪藏仍由插件校验来源与配对令牌。
- 共享宿主桥接在缺少旧接口时回退到 `modelController.catalog()` 与 `desktopFiles.open()`；知识库预设移除已删除的子代理列表工具行并启用子代理模型选择。
- 声明 `engines.dsh: ">=0.1.1-0 <0.4.0-0"`，并去除状态轮询导致的重复配置载入日志。
- 修复共享服务启动时的 `ready.json` 重命名竞争：目标文件被并发读取造成 `EPERM` / `EACCES` / `EBUSY` / `ENOTEMPTY` 时按指数退避重试；最终失败时关闭服务并释放所有者记录与剪藏端口；剪藏端口不可用时回退临时回环端口；服务未就绪即退出时由启动器自动重新拉起。
- 发布包、发布清单、`SHA256SUMS`、更新分片、官网下载与 npm 包 `@kingsleyasher/dsh-knowledge-base@3.1.8` 均从同一份 3.1.8 源码构建。

发布制品：`local-dsh-knowledge-base-3.1.8.tgz`、`release-manifest-v2.json`、`SHA256SUMS`；构建号 `b9dcb025a0074876`。客户端保持 2.0.3，无需重装。
