<p align="center">
  <img src="src/client/capture-icon-192.png" alt="知识库图标" width="112" height="112">
</p>

<h1 align="center">个人知识库 · 插件与客户端</h1>

<p align="center"><strong>语言 / Language:</strong> <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a></p>

**Personal-Knowledge-Base 是知识库插件与独立桌面客户端的唯一维护仓库。** 两个产品共用业务内核、接口与共库服务，分别安装、独立版本，也可以连接同一知识库协同使用。

## 下载与安装

**推荐使用 DSH 插件页升级。** 在「插件 → 添加插件」输入 `@kingsleyasher/dsh-knowledge-base`，安装并启用。发布兼容的新版本后，插件详情会显示升级按钮。旧版 TGZ 需先换装 3.4.3 正式包，链接目录保留原来源。

**3.4.3 正式版** 新增 TGZ 自动迁移。启用后，若 npm 同名同版本包与本地安装记录的 SHA-512 一致，DSH 会改用 npm 管理该版本。否则保留本地安装。详见[升级指南](docs/DSH-0.4-UPGRADE.md)。

<table>
<thead>
<tr><th>产品</th><th>版本与发布说明</th><th>直接下载</th><th>校验文件</th></tr>
</thead>
<tbody>
<tr>
<td>知识库客户端 · Windows x64</td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3">2.0.3</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/KnowledgeWorkbench-2.0.3-Setup.exe">⬇ 安装包 (EXE)</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/client-SHA256SUMS">SHA-256</a></td>
</tr>
<tr>
<td>DSH 知识库插件</td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.3">3.4.3</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.3/local-dsh-knowledge-base-3.4.3.tgz">⬇ 插件包 (TGZ)</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.3/SHA256SUMS">SHA-256</a></td>
</tr>
<tr>
<td><a href="https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base/v/3.4.3">DSH 命令行（desktop 配置）</a></td>
<td colspan="3">

```bash
dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base
```

</td>
</tr>
</tbody>
</table>

客户端安装包未签名，请安装到空目录。插件也可通过 DSH 插件管理器导入 TGZ。

[DSH 0.4 升级指南](docs/DSH-0.4-UPGRADE.md) · [旧版恢复](PROJECT-RECORD.md#升级路径与旧版恢复) · [地区镜像](MIRROR-RELEASES.md)

## 一个知识库，两个入口

- **客户端**：完整文件树和路径定位，最多四个可调预览栏，标签拖放，Markdown、文本和代码编辑，PDF 纵向阅读与选字、图片缩放拖动，以及受限的 DOCX、XLSX 和 CSV 编辑。
- **插件**：在 DSH 中导入资料、检索、解析 OCR/ASR、运行整理流程、浏览关系、管理索引与备份，并保留原有工具和界面入口。
- **共享能力**：全文与向量索引、索引排除、收件箱、关系网络、阅读与摘录、备份与恢复由共享模块支撑；共库通过授权服务统一写入，不手工复制索引数据库。
- **联动能力**：客户端右侧 DSH 对话支持会话、Agent 预设、模型与推理强度和流式回复。用户主动添加文件或选中文字作为上下文；可选记忆插件在线时提供对应联动。
- **独立使用**：客户端本地文件与知识库功能可以独立运行；插件在 DSH 中保留完整入口。聊天、模型整理和宿主提供的全局记忆写入需要相应宿主与服务在线。

## 免预设使用

安装 3.4.3、绑定知识库后，在支持工具的普通 DSH 会话里直接说「在知识库里查一下项目进度，列出出处」「把这段结论存为知识笔记」或「整理并归档收件箱内的文件」。涉及你的背景、偏好、经历或人际关系时，模型可自行判断是否需要检索，不必特意说“查库”。插件不要求切换角色，也不要求把工作目录设为知识库。新建普通笔记只需标题和正文；修改须核对版本。

「展示隐私内容」默认关闭。开启后，普通对话可直接检索私密分区，命中片段可能发送给当前模型；关闭后，后续检索会隐藏私密资料，已有聊天记录不会删除。`@` 知识库提问仍需单独授权，普通笔记工具不能写入私密分区。若曾手工安装旧预设或将其设为默认，请自行停用旧预设、选回可用的默认配置并新开会话。插件不会清理个人配置。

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
