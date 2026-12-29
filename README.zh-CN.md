<p align="center">
  <img src="src/client/capture-icon-192.png" alt="知识库图标" width="112" height="112">
</p>

<h1 align="center">个人知识库 · 插件与客户端</h1>

<p align="center"><strong>语言 / Language:</strong> <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a></p>

> **[插件 3.4.2](docs/releases/plugin-3.4.2.md)**：适配 DeepSeek Harness 0.4.0-rc.1 与后续 0.4.x，继续兼容 0.4.0-alpha.1 与 0.3.x；子代理的审批与提问监听器通过 Cordis EventOptions 保持在宿主监听器之前注册。普通 DSH 会话即可查库、记笔记，无需切换专用预设。个人画像按需检索，不预先注入。**若已开启「展示隐私内容」，普通检索也可将命中的私密片段发送给当前模型。**

> **当前已发布版本**为插件 3.4.2 和客户端 2.0.3。插件包名已统一为 `@kingsleyasher/dsh-knowledge-base`，兼容 DeepSeek Harness 0.4.0-rc.1、0.4.0-alpha.1 与 0.3.0-rc.5，并每 2 小时检查一次更新。DSH 0.3 上的 3.1.8 与 DSH 0.3/0.4 上的 3.1.9 可通过旧包名 3.1.10 桥接版自动迁移到 3.4.2；3.1.8 在 DSH 0.4 上仍需手动安装一次 3.4.2。客户端安装器未签名，需空目录安装。

> **DSH 0.4 用户请看：** 在 DSH 0.4.0-rc.1 上，插件 3.4.1 及更早版本会被兼容检查拒绝加载，需移除旧插件并手动安装一次 3.4.2。在 0.4.0-alpha.1 上，3.1.8 同样会被拒绝；3.1.9 可运行，并会通过旧包名 3.1.10 桥接版自动迁移到新包名 3.4.2。DSH 0.3 上的 3.1.8 也可通过桥接版自动迁移。资料库与配置保留。完整步骤见 [DeepSeek Harness 0.4 用户升级说明](docs/DSH-0.4-UPGRADE.md)。

> **自动更新修复（3.2.2）：** 下载与准备改为宿主后台任务并由界面轮询，优先使用 npmmirror/npm 包镜像与摘要分片；仍运行 3.2.0/3.2.1 的旧更新器不包含本次修复，若报“Failed to fetch / 自动更新未完成”，重新打开界面或再次点击“安装新版本”即可复用已校验缓存续装，也可手动安装 3.4.2。
>
> **更新恢复补丁：** 修复历史准备事务阻塞；已被旧更新器阻塞时，先按[一次性安全恢复说明](docs/UPDATE-RECOVERY.md)处理，再正常更新。
>
> **快速停服修复（3.2.3）：** DSH 退出或更新重启后，知识库共享服务改为在宿主断开或客户端正常关闭时约 1 秒内主动退出，不再以 `DeepSeek Harness.exe` 进程驻留约 30 秒导致更新安装器提示“应用未关闭”。升级到 3.2.3 的那一次仍由旧版服务收尾，之后不再出现。



> **插件 3.4.2 / 客户端 2.0.3**。输入 `学科:数学 标签:讲义` 列出同时符合两个条件的文件，追加关键词可在范围内搜索。[检索指南](RETRIEVAL.md)。

> **2.4.6 旧更新器限制：** 已卡在待确认的原版安装不能只靠新更新源自愈；[通用恢复入口](docs/LEGACY-246-BOOTSTRAP.md) 是一次性外部恢复，不等同于零操作自动迁移。


> **2.4.3 可直接自动升级。** 仅在升级失败时使用 [手动更新与恢复说明](docs/UPDATE-RECOVERY.md)，正常用户不必先安装过渡包。


**Personal-Knowledge-Base 是知识库插件与独立桌面客户端的唯一维护仓库。** 两个产品共用业务内核、接口与共库服务，分别安装、独立版本，也可以连接同一知识库协同使用。

| 产品 | 已发布版本 | 直接下载 | 发布说明 |
|---|---|---|---|
| **知识库客户端 · Windows x64** | **2.0.3** | **[⬇ 下载客户端安装包（EXE）](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/KnowledgeWorkbench-2.0.3-Setup.exe)** | [客户端 Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3) |
| **DSH 知识库插件** | **3.4.2** | **[⬇ 下载插件包（TGZ）](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz)** | [插件 Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2) |

当前发布入口：[客户端 2.0.3](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3) · [插件 3.4.2](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2)。请按产品选择 Windows 安装包或 TGZ，摘要与构建号以各自清单为准。

## 受影响版本提醒

| 受影响版本 | 情况 | 处理方式 |
|---|---|---|
| 插件 **3.1.8** + DeepSeek Harness **0.4.0-alpha.1** | `engines.dsh` 不包含 0.4，DSH 加载前拒绝插件，内置更新器无法运行 | 移除旧插件，手动安装 3.4.2 一次 |
| 插件 **3.4.1** + DeepSeek Harness **0.4.0-rc.1** | `engines.dsh` 不放行 0.4.0-rc.1，DSH 加载前拒绝插件 | 移除旧插件，手动安装 3.4.2 一次 |
| 插件 **3.1.9** + DeepSeek Harness **0.4.0-alpha.1**（或 0.3.x） | 可加载；旧包名清单提供 3.1.10 桥接版，自动升级后继续迁移到新包名 3.4.2 | 保持联网并等待自动更新或重新检查更新；失败时移除旧插件并手动安装 3.4.2 |
| 插件 **3.1.8** + DeepSeek Harness **0.3.x** | 可加载；同样通过旧包名 3.1.10 桥接版自动迁移到新包名 3.4.2 | 保持联网并等待自动更新或重新检查更新；失败时移除旧插件并手动安装 3.4.2 |

旧包名桥接版 `3.1.10` 由更新清单分发，桥接版启动后会再次自动迁移到 `@kingsleyasher/dsh-knowledge-base@3.4.2`，资料库原文件、profile 配置、凭据与解析状态保留。首次打开知识库时自动检查索引，按需补建或重建。

- 仓库：https://github.com/KingsleyAsher/Personal-Knowledge-Base
- 插件 3.4.2 发布包：https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz
- [npm 3.4.2](https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base/v/3.4.2) 安装命令：`npm install @kingsleyasher/dsh-knowledge-base@3.4.2`
- DSH CLI 安装命令：`dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.4.2`（profile 名按实际环境替换；也可在 DSH 插件管理器中按包名 `@kingsleyasher/dsh-knowledge-base` 安装）
- 详细步骤：[DeepSeek Harness 0.4 用户升级说明](docs/DSH-0.4-UPGRADE.md) · [3.1.8 说明](docs/releases/plugin-3.1.8.md) · [3.1.9 说明](docs/releases/plugin-3.1.9.md)

## 一个知识库，两个入口

- **客户端**：完整文件树和路径定位，最多四个可调预览栏，标签拖放，Markdown、文本和代码编辑，PDF 纵向阅读与选字、图片缩放拖动，以及受限的 DOCX、XLSX 和 CSV 编辑。
- **插件**：在 DSH 中导入资料、检索、解析 OCR/ASR、运行整理流程、浏览关系、管理索引与备份，并保留原有工具和界面入口。
- **共享能力**：全文与向量索引、索引排除、收件箱、关系网络、阅读与摘录、备份与恢复由共享模块支撑；共库通过授权服务统一写入，不手工复制索引数据库。
- **联动能力**：客户端右侧 DSH 对话支持会话、Agent 预设、模型与推理强度和流式回复。用户主动添加文件或选中文字作为上下文；可选记忆插件在线时提供对应联动。
- **独立使用**：客户端本地文件与知识库功能可以独立运行；插件在 DSH 中保留完整入口。聊天、模型整理和宿主提供的全局记忆写入需要相应宿主与服务在线。

## 免预设使用（3.4.0）

安装 3.4.2、绑定知识库后，在支持工具的普通 DSH 会话里直接说「在知识库里查一下项目进度，列出出处」「把这段结论存为知识笔记」或「整理并归档收件箱内的文件」。涉及你的背景、偏好、经历或人际关系时，模型可自行判断是否需要检索，不必特意说“查库”。插件不要求切换角色，也不要求把工作目录设为知识库。新建普通笔记只需标题和正文；修改须核对版本。

「展示隐私内容」默认关闭。开启后，普通对话可直接检索私密分区，命中片段可能发送给当前模型；关闭后，后续检索会隐藏私密资料，已有聊天记录不会删除。`@` 知识库提问仍需单独授权，普通笔记工具不能写入私密分区。若曾手工安装旧预设或将其设为默认，请自行停用旧预设、选回可用的默认配置并新开会话。插件不会清理个人配置。

## 下载与安装

### 客户端 2.0.3 · Windows x64

**[下载 KnowledgeWorkbench-2.0.3-Setup.exe](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/KnowledgeWorkbench-2.0.3-Setup.exe)** · [版本说明与全部附件](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3) · [SHA-256 校验文件](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/client-SHA256SUMS)

下载后运行 EXE 安装。客户端安装包包含运行时的，运行环境随包提供。该文件是独立客户端安装器，不是 DSH 插件。

### 插件 3.4.2 · DSH

**[下载 local-dsh-knowledge-base-3.4.2.tgz](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz)** · [版本说明与全部附件](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2)

通过 DSH 插件管理器安装 TGZ，或直接按包名 `@kingsleyasher/dsh-knowledge-base` 从 npm 安装（推荐，之后可在插件页检查并自动更新）。可加载的 3.1.8/3.1.9 旧用户会通过旧包名 3.1.10 桥接版自动迁移到 3.4.2；3.1.8 在 DSH 0.4 上需先移除旧插件并手动安装一次 3.4.2。DSH 0.4 用户按 [DSH 0.4 升级说明](docs/DSH-0.4-UPGRADE.md) 操作。GitHub 首页只突出显示一个 Latest，但两个产品都有独立 Release；请使用上面的对应入口或查看 [全部 Releases](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases)。

所有后续源码、问题反馈和发布统一放在本仓库。访问 [Releases](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases)，按产品名称选择文件：客户端使用 Windows Setup.exe，插件使用 TGZ。不要将插件包当作客户端安装程序。

已发布插件 3.4.2：[GitHub Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2) · [直接安装包](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz)。浏览器扩展及地区镜像见 [插件使用说明](WORKBENCH.md) 和 [镜像说明](MIRROR-RELEASES.md)。镜像可能延迟，以实际校验结果为准。

客户端现有安装器保留纸页绿界面与动画，要求空的应用安装目录；卸载保留个人资料与设置。客户端已接入在线检查与校验下载；自动覆盖安装和自动激活尚未完成。插件继续使用既有插件更新清单与安装流程。

## 文档导航

| 内容 | 中文 | English |
|---|---|---|
| 统一设计与演进记录 | [项目记录](PROJECT-RECORD.md) | [Project record](PROJECT-RECORD.en.md) |
| 两端安装与使用入口 | [使用说明](WORKBENCH.md) | [Workbench](WORKBENCH.en.md) |
| 统一架构 | [架构](ARCHITECTURE.md) | [Architecture](ARCHITECTURE.en.md) |
| 源码开发与构建 | [开发](DEVELOPMENT.md) | [Development](DEVELOPMENT.en.md) |
| 版本与发布规则 | [版本规则](VERSIONING.md) | [Versioning](VERSIONING.en.md) |
| 更新记录 | [版本说明](RELEASE.md) | [Release notes](RELEASE.en.md) |
| 客户端专题 | [客户端文档](docs/client/README.zh-CN.md) | [Client documentation](docs/client/README.md) |
| 检索、解析与性能边界 | [检索](RETRIEVAL.md) · [解析](PARSING-PREVIEW.md) · [性能](PERFORMANCE.md) | [Retrieval](RETRIEVAL.en.md) · [Parsing](PARSING-PREVIEW.en.md) · [Performance](PERFORMANCE.en.md) |

[产品展示页](https://kingsleyasher.github.io/Personal-Knowledge-Base/) · [仓库与目录规则](MONOREPO.md) · [隐私说明](PRIVACY.md) · [安全报告](SECURITY.md) · [贡献指南](CONTRIBUTING.md)

## 源码结构

```text
apps/desktop/          客户端界面、Electron 主进程与测试
src/                  插件适配与界面入口，保留原路径兼容
packages/             两端共享内核、契约与共库服务
skills/                可选的知识库操作参考，不自动同步到宿主
installer-design-b/   客户端安装器源文件与动画
website/              项目展示网页
docs/client/          客户端专题文档
tools/、tests/         构建、校验及插件测试
```

## 数据、验证与许可

不提交个人知识库、聊天、凭据、索引数据库、运行配置、日志和本机测试输出。打开文件不等于将其发给模型；主动添加上下文或执行云端任务时按实际服务和授权处理。

合仓后客户端生产构建与针对性检查通过；具体功能、历史测试和限制见演进记录。静态检查、模拟服务和虚构资料测试不代表真实模型、云端可用性、完整 Office 保真度或所有 DSH 版本兼容性。

采用 [MIT 许可证](LICENSE)；第三方组件保留原有许可，见 [第三方说明](THIRD-PARTY-NOTICES.md)。

更新策略统一为所选通道内所有新版本自动更新（含跨大版本与预览版）；不再逐次要求手动确认。客户端在线执行链路仍未完成，详见 [版本规则](VERSIONING.md)。

## 2.4.13：2.4.3 直接自动升级与旧服务交接（2026-11-05）

- 恢复正式自动更新入口，正常 2.4.3 可直接安装本版，不要求先手动安装过渡版本。
- 新版通过已发布 2.4.3 的精确运行时指纹识别旧服务；释放探测连接后等待旧服务按原有空闲机制自然退出，核对原进程出生标识和清理回执，再启动新服务。不向缺少停服协议的旧服务发送 shutdown，不终止其他连接或任务；超时显示恢复说明。
- 新版运行中的安装、事务恢复或交接确实报错时，才显示手动更新与恢复说明。2.4.3 若在首次 pnpm 安装阶段就失败，新代码尚未加载，仍使用旧版原错误界面；现有更新说明入口提供同一恢复文档，不能承诺旧界面具有新版弹窗。
- 手动恢复包可从固定摘要的公开 2.4.3 包重建受损代码目录，保留残留目录和原 profile 清单，再使用事务安装器升级；不清空知识库或解析记录。

验证使用真实公开 2.4.3 TGZ、Windows 上的运行服务与真实 pnpm，覆盖直接安装、自然退出后交接、原件保留及受损旧安装恢复；事务失败回退沿用并补验现有检查。验证范围不包含正式用户 profile 安装或完整 Electron 界面操作。旧 2.4.3 首次安装仍由宿主旧安装器执行，不能获得新版事务器在安装前的保护；异常时走恢复入口。旧更新源不能按客户端运行状态筛选，2.4.3 以外的旧版不属于本次定向保证。



### Local update 2.5.1

Flow cards now keep text, execution settings, and actions in separate sections. Save the model and reasoning effort in the card; Run uses that configuration directly. Only missing required task parameters need an extra form.


### 2.5.1 task plan follow-up (2026-11-07)

Task plan disclosure and list symbols now use vectors/CSS rather than font-dependent characters. During long knowledge tasks, bounded pre-step checkpoints request truthful todo_write progress updates instead of waiting until the final response. No step is automatically marked complete from tool count or elapsed time. Install the local update package and fully restart DSH to load host changes; real long-task behavior remains an installed-host verification step.


### Local update 2.5.2 (2026-11-07)

The task plan expands upward above the composer: its arrow now points up when collapsed and down when expanded.
