<p align="center">
  <img src="src/client/capture-icon-192.png" alt="Knowledge Base icon" width="112" height="112">
</p>

<h1 align="center">Personal Knowledge Base · Plugin and Desktop Client</h1>

<p align="center"><strong>语言 / Language:</strong> <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a></p>

> **[Plugin 3.4.2](docs/releases/plugin-3.4.2.en.md)** supports DeepSeek Harness 0.4.0-rc.1 and later 0.4.x while retaining 0.4.0-alpha.1 and 0.3.x compatibility, keeping per-agent approval and question listeners ahead of host listeners through Cordis EventOptions. As before, regular DSH chats can search and save notes without a dedicated preset; profiles are retrieved on demand, never preloaded. **If private display is already on, ordinary searches can send matching private excerpts to the current model.**

> **Published plugin 3.4.2** uses the unified npm package name `@kingsleyasher/dsh-knowledge-base`, supports DeepSeek Harness 0.4.0-rc.1, 0.4.0-alpha.1 and 0.3.0-rc.5, and checks for updates every 2 hours. On DSH 0.3, 3.1.8 and 3.1.9 auto-migrate through the legacy-name 3.1.10 bridge to 3.4.2; 3.1.9 on DSH 0.4 also migrates automatically. 3.1.8 on DSH 0.4 still needs one manual 3.4.2 install. Desktop client 2.0.3 is available as an unsigned installer.

> **DeepSeek Harness 0.4 users:** On DSH 0.4.0-rc.1, plugin 3.4.1 and earlier are rejected at the compatibility check and need the old plugin removed plus one manual 3.4.2 install. On 0.4.0-alpha.1, 3.1.8 is also rejected; 3.1.9 loads and migrates automatically through the legacy-name 3.1.10 bridge to 3.4.2. On DSH 0.3, 3.1.8 also migrates automatically through the bridge. Libraries and configuration are preserved. See the [DeepSeek Harness 0.4 upgrade guide](docs/DSH-0.4-UPGRADE.en.md).

> **Automatic-update fix (3.2.2):** download and preparation now run as a Host background job that the UI polls, preferring the npmmirror/npm package mirror and digest-addressed parts. Older updaters in 3.2.0/3.2.1 do not include this fix; if they report “Failed to fetch / 自动更新未完成”, reopen the UI or click “Install new version” again to reuse the verified cache, or install 3.4.2 manually.
>
> **Update recovery patch:** fixes abandoned prepared receipts. An already blocked older updater needs the [one-time safe recovery](docs/UPDATE-RECOVERY.en.md) before a normal update.
>
> **Prompt service exit (3.2.3):** after DSH exits or restarts for an update, the knowledge-base shared service now exits on its own within about 1 second when the host disconnects or the client closes normally, instead of lingering for about 30 seconds as a `DeepSeek Harness.exe` process and making the update installer report that the app is still open. The update that installs 3.2.3 is still finished by the older service; it no longer happens afterwards.



> **Plugin 3.4.2 / client 2.0.3.** Try `学科:数学 标签:讲义` to list matching files, or add a keyword to search within the list. [Search guide](RETRIEVAL.en.md).

> **2.4.6 updater limitation:** a pristine installation stuck on a pending receipt cannot self-repair from the feed alone. The [general recovery entry](docs/LEGACY-246-BOOTSTRAP.md) is a one-time external migration, not a zero-intervention update.


> **2.4.3 can update directly.** Use [manual recovery instructions](docs/UPDATE-RECOVERY.md) only after an upgrade error; no preliminary transition package is required for the normal path.


**Personal-Knowledge-Base is the single maintained repository for the DSH knowledge-base plugin and standalone desktop client.** They share a core, contracts and library service while retaining independent installations and versions.

| Product | Published version | Direct download | Release notes |
|---|---|---|---|
| **Desktop client · Windows x64** | **2.0.3** | **[⬇ Download client installer (EXE)](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/KnowledgeWorkbench-2.0.3-Setup.exe)** | [Client Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3) |
| **DSH knowledge-base plugin** | **3.4.2** | **[⬇ Download plugin (TGZ)](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz)** | [Plugin Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2) |

Release entries: [client 2.0.3](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3) · [plugin 3.4.2](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2). Choose the correct installer/TGZ and verify its product-specific manifest and digest.

## Affected-version notice

| Affected version | Status | Action |
|---|---|---|
| Plugin **3.1.8** + DeepSeek Harness **0.4.0-alpha.1** | `engines.dsh` excludes 0.4; DSH rejects the plugin before loading and its built-in updater cannot run | Remove the old plugin and install 3.4.2 once manually |
| Plugin **3.4.1** + DeepSeek Harness **0.4.0-rc.1** | `engines.dsh` does not admit 0.4.0-rc.1; DSH rejects the plugin before loading | Remove the old plugin and install 3.4.2 once manually |
| Plugin **3.1.9** + DeepSeek Harness **0.4.0-alpha.1** (or 0.3.x) | Loads; the legacy-name feed serves the 3.1.10 bridge, which then migrates to the new package name 3.4.2 | Stay online and wait for the automatic update or recheck for updates; if that fails, remove the old plugin and install 3.4.2 manually |
| Plugin **3.1.8** + DeepSeek Harness **0.3.x** | Loads; also migrates automatically through the legacy-name 3.1.10 bridge to the new package name 3.4.2 | Stay online and wait for the automatic update or recheck for updates; if that fails, remove the old plugin and install 3.4.2 manually |

The legacy-name bridge `3.1.10` is distributed by the update feed; after starting, it automatically migrates again to `@kingsleyasher/dsh-knowledge-base@3.4.2`. Library files, profile configuration, credentials and parsing state are preserved. Indexes are checked on first open and repaired or rebuilt as needed.

- Repository: https://github.com/KingsleyAsher/Personal-Knowledge-Base
- Plugin 3.4.2 release archive: https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz
- [npm 3.4.2](https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base/v/3.4.2) install command: `npm install @kingsleyasher/dsh-knowledge-base@3.4.2`
- DSH CLI install command: `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.4.2` (replace the profile name as needed; DSH plugin management can also install by package name `@kingsleyasher/dsh-knowledge-base`)
- Detailed steps: [DeepSeek Harness 0.4 upgrade guide](docs/DSH-0.4-UPGRADE.en.md) · [3.1.8 notes](docs/releases/plugin-3.1.8.en.md) · [3.1.9 notes](docs/releases/plugin-3.1.9.en.md)

## One library, two entry points

- **Client:** full file tree and path navigation, up to four resizable panes, draggable tabs, Markdown/text/code editing, vertically scrolling selectable PDF, image zoom/pan and limited DOCX/XLSX/CSV editing.
- **Plugin:** DSH import, retrieval, OCR/ASR, organization workflows, relationships, indexing, backup and existing tool/UI entry points.
- **Shared modules:** text/vector indexing, exclusions, inbox, relationships, reading/annotations and backup. Authorized shared services coordinate writes; do not manually duplicate index databases.
- **Connected workspace:** the DSH sidebar provides sessions, Agent presets, model/reasoning controls and streamed replies. Users explicitly attach files or selected text. Optional memory integration depends on its corresponding host service.
- **Independent operation:** local client file/library functions remain available independently. The plugin retains its DSH entry points. Chat, model organization and host-provided global-memory writes require their services to be online.

## Use without a dedicated preset (3.4.0)

After installing 3.4.2 and binding a library, use a regular tool-enabled DSH conversation. Try “Find project updates in my library and cite the sources,” “Save this conclusion as a note,” or “Organize and archive the inbox.” When personal context matters, the model can search for relevant preferences, experiences or relationships without an explicit search request. There is no need to change roles or work in the library directory. A new ordinary note needs only a title and body; edits require the current revision.

Private display is off by default. Enabling it lets regular conversations search private sections and send matching excerpts to the current model. Disabling it hides them from future searches without deleting chat history. Private `@` questions still require separate authorization. Ordinary note tools cannot write to private sections. If you installed the old preset manually or made it the default, disable it, choose a working host default and open a new conversation. The plugin leaves personal configuration intact.

## Download and installation

### Desktop client 2.0.3 · Windows x64

**[Download KnowledgeWorkbench-2.0.3-Setup.exe](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/KnowledgeWorkbench-2.0.3-Setup.exe)** · [Release notes and assets](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3) · [SHA-256 checksums](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/client-SHA256SUMS)

Run the EXE to install. The bundled-runtime package includes its runtime. This is the standalone client installer, not a DSH plugin bundle.

### DSH plugin 3.4.2

**[Download local-dsh-knowledge-base-3.4.2.tgz](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz)** · [Release notes and assets](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2)

Install the TGZ through DSH plugin management, or install directly by package name `@kingsleyasher/dsh-knowledge-base` from npm (recommended; DSH can then check and auto-update it from the plugin page). Loadable 3.1.8/3.1.9 installations migrate automatically through the legacy-name 3.1.10 bridge to 3.4.2; 3.1.8 on DSH 0.4 needs the old plugin removed plus one manual 3.4.2 install. DeepSeek Harness 0.4 users should follow the [DSH 0.4 upgrade guide](docs/DSH-0.4-UPGRADE.en.md). GitHub highlights only one Latest release, but both products have independent releases. Use the product links above or browse [all Releases](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases).

Source, issues and future releases are maintained here. In [Releases](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases), choose the correct product: Windows Setup.exe for the client, TGZ for the plugin.

Published plugin 3.4.2: [Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2) · [TGZ](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz). See [plugin usage](WORKBENCH.en.md) and [mirror information](MIRROR-RELEASES.md) for extensions and regional sources. Mirror availability can vary.

The existing client installer retains its paper-green interface and animations, requires an empty application directory and preserves personal data on uninstall. Client online checks and verified downloads are implemented; automatic in-place installation and activation remain unfinished. The plugin keeps its existing update manifests and installation flow.

## Documentation

| Topic | English | 中文 |
|---|---|---|
| Unified design and evolution | [Project record](PROJECT-RECORD.en.md) | [设计与演进](PROJECT-RECORD.md) |
| Installation and usage | [Workbench](WORKBENCH.en.md) | [使用说明](WORKBENCH.md) |
| Shared architecture | [Architecture](ARCHITECTURE.en.md) | [架构](ARCHITECTURE.md) |
| Source development | [Development](DEVELOPMENT.en.md) | [开发与构建](DEVELOPMENT.md) |
| Release policy | [Versioning](VERSIONING.en.md) | [版本规则](VERSIONING.md) |
| Changes | [Release notes](RELEASE.en.md) | [版本说明](RELEASE.md) |
| Client details | [Client docs](docs/client/README.md) | [客户端文档](docs/client/README.zh-CN.md) |
| Retrieval, parsing and performance | [Retrieval](RETRIEVAL.en.md) · [Parsing](PARSING-PREVIEW.en.md) · [Performance](PERFORMANCE.en.md) | [检索](RETRIEVAL.md) · [解析](PARSING-PREVIEW.md) · [性能](PERFORMANCE.md) |

[Product showcase](https://kingsleyasher.github.io/Personal-Knowledge-Base/) · [Repository structure](MONOREPO.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

## Source layout

`apps/desktop` contains the client. `src` retains plugin adapters and UI paths for compatibility. `packages` owns the shared core, contracts and service. `skills` contains optional reference material that is not synced into the host; `installer-design-b` owns installer design/implementation; `website` is the showcase; `docs/client` contains client guides; `tools` and `tests` provide build and verification utilities.

## Privacy, evidence and licensing

No personal libraries, conversations, credentials, index databases, runtime configurations, logs or local test outputs belong in Git. Opening a file does not automatically send it to a model; explicit attachments and cloud tasks follow provider configuration and authorization.

The merged client passed a production build and focused checks. See the project record for historical evidence and limits. Static checks and synthetic services do not establish live-model performance, cloud availability, full Office fidelity or every DSH-version compatibility.

[MIT licensed](LICENSE). Third-party components retain their licenses; see [notices](THIRD-PARTY-NOTICES.md).

Update policy: every eligible version in the selected channel updates automatically, including majors and previews. The client online executor remains unfinished; see [version policy](VERSIONING.en.md).

## 2.4.13: direct 2.4.3 updates and legacy service handoff (2026-11-05)

Restore the stable feed for direct updates from normal 2.4.3 installations. Identify the published legacy runtime by its exact fingerprint, release the probe connection and wait for its existing idle lifecycle to finish. Require matching process identity and a clean receipt before starting the new service. Never send legacy shutdown or terminate other clients/tasks; timeout offers recovery guidance.

The new client shows recovery help only after an installation or handoff error. A 2.4.3 pnpm failure before new code loads retains the old error UI; its existing release-notes link leads to recovery instructions. Do not claim the new popup exists in that old client. The recovery bundle can reconstruct damaged 2.4.3 code from the pinned public archive, preserving residual files and profile metadata before a transactional upgrade.

Windows evidence uses the actual public 2.4.3 archive, a live service and real pnpm. Initial legacy installation still runs through the old Host installer and cannot retroactively acquire transaction protection. Recovery is the fallback on failure. No live user profile installation or complete Electron UI automation is claimed; other legacy versions are outside this targeted verification.



### Local update 2.5.1

Flow cards now keep text, execution settings, and actions in separate sections. Save the model and reasoning effort in the card; Run uses that configuration directly. Only missing required task parameters need an extra form.


### 2.5.1 task plan follow-up (2026-11-07)

Task plan disclosure and list symbols now use vectors/CSS rather than font-dependent characters. During long knowledge tasks, bounded pre-step checkpoints request truthful todo_write progress updates instead of waiting until the final response. No step is automatically marked complete from tool count or elapsed time. Install the local update package and fully restart DSH to load host changes; real long-task behavior remains an installed-host verification step.


### Local update 2.5.2 (2026-11-07)

The task plan expands upward above the composer: its arrow now points up when collapsed and down when expanded.
