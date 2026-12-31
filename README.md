<p align="center">
  <img src="src/client/capture-icon-192.png" alt="Knowledge Base icon" width="112" height="112">
</p>

<h1 align="center">Personal Knowledge Base · Plugin and Desktop Client</h1>

<p align="center"><strong>语言 / Language:</strong> <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a></p>

**Personal-Knowledge-Base is the single maintained repository for the DSH knowledge-base plugin and standalone desktop client.** They share a core, contracts and library service while retaining independent installations and versions.

## Download and installation

**For in-app updates**, open Plugins → Add plugin in DSH and enter `@kingsleyasher/dsh-knowledge-base`. Install and enable it. DSH offers an upgrade on the plugin page when a compatible newer release is available. Older TGZ installations need the official 3.4.3 package first. Linked folders keep their existing source.

**Version 3.4.3** adds automatic TGZ migration. Once enabled, the plugin switches to npm management if npm lists the same package and version with the SHA-512 recorded at installation. Otherwise the installation stays local. See the [upgrade guide](docs/DSH-0.4-UPGRADE.en.md).

<table>
<thead>
<tr><th>Product</th><th>Release notes</th><th>Download</th><th>Checksums</th></tr>
</thead>
<tbody>
<tr>
<td>Desktop client · Windows x64</td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/client-v2.0.3">2.0.3</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/KnowledgeWorkbench-2.0.3-Setup.exe">⬇ Installer (EXE)</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/client-v2.0.3/client-SHA256SUMS">SHA-256</a></td>
</tr>
<tr>
<td>DSH knowledge-base plugin</td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.3">3.4.3</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.3/local-dsh-knowledge-base-3.4.3.tgz">⬇ Plugin (TGZ)</a></td>
<td><a href="https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.3/SHA256SUMS">SHA-256</a></td>
</tr>
<tr>
<td><a href="https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base/v/3.4.3">DSH CLI (desktop profile)</a></td>
<td colspan="3">

```bash
dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base
```

</td>
</tr>
</tbody>
</table>

Install the unsigned client in an empty folder. You can also import the TGZ in the DSH plugin manager.

[DSH 0.4 upgrade guide](docs/DSH-0.4-UPGRADE.en.md) · [Older version recovery](PROJECT-RECORD.en.md#upgrade-paths-and-recovery) · [Regional mirrors](MIRROR-RELEASES.md)

## One library, two entry points

- **Client:** full file tree and path navigation, up to four resizable panes, draggable tabs, Markdown/text/code editing, vertically scrolling selectable PDF, image zoom/pan and limited DOCX/XLSX/CSV editing.
- **Plugin:** DSH import, retrieval, OCR/ASR, organization workflows, relationships, indexing, backup and existing tool/UI entry points.
- **Shared modules:** text/vector indexing, exclusions, inbox, relationships, reading/annotations and backup. Authorized shared services coordinate writes; do not manually duplicate index databases.
- **Connected workspace:** the DSH sidebar provides sessions, Agent presets, model/reasoning controls and streamed replies. Users explicitly attach files or selected text. Optional memory integration depends on its corresponding host service.
- **Independent operation:** local client file/library functions remain available independently. The plugin retains its DSH entry points. Chat, model organization and host-provided global-memory writes require their services to be online.

## Use without a dedicated preset

After installing 3.4.3 and binding a library, use a regular tool-enabled DSH conversation. Try “Find project updates in my library and cite the sources,” “Save this conclusion as a note,” or “Organize and archive the inbox.” When personal context matters, the model can search for relevant preferences, experiences or relationships without an explicit search request. There is no need to change roles or work in the library directory. A new ordinary note needs only a title and body; edits require the current revision.

Private display is off by default. Enabling it lets regular conversations search private sections and send matching excerpts to the current model. Disabling it hides them from future searches without deleting chat history. Private `@` questions still require separate authorization. Ordinary note tools cannot write to private sections. If you installed the old preset manually or made it the default, disable it, choose a working host default and open a new conversation. The plugin leaves personal configuration intact.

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
