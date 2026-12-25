# Plugin 3.1.8 · DeepSeek Harness 0.3 compatibility and shared-service startup recovery

> **Affected-version notice:** 3.1.8 **does not support DeepSeek Harness 0.4.0-alpha.1**. DSH 0.4 rejects this version at load time through `engines.dsh`, so neither the plugin code nor its built-in updater runs and it cannot auto-update; remove the old plugin and install 3.2.3 once manually. On DSH 0.3, 3.1.8 loads and automatically migrates through the legacy-name 3.1.10 bridge to the new package name `@kingsleyasher/dsh-knowledge-base` at 3.2.3 (libraries, configuration, and parsing state are preserved).
>
> Repository: [KingsleyAsher/Personal-Knowledge-Base](https://github.com/KingsleyAsher/Personal-Knowledge-Base) · Release archive: [local-dsh-knowledge-base-3.2.3.tgz](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.3/local-dsh-knowledge-base-3.2.3.tgz) · npm package: [`@kingsleyasher/dsh-knowledge-base@3.2.3`](https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base)
>
> npm install command: `npm install @kingsleyasher/dsh-knowledge-base@3.2.3` · DSH CLI install into the `desktop` profile: `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.3` (replace the profile name as needed). See the [DeepSeek Harness 0.4 upgrade guide](../DSH-0.4-UPGRADE.en.md) for full steps.

Date: 2026-12-20.

- DeepSeek Harness 0.3 compatibility: rule prompts register once `systemPrompt` is ready; Host request authentication calls `connection.admit()` through the injected `connection.authentication`; capture pages, static assets, PDF.js, and clip routes declare anonymous access under the new default authentication, while the plugin still validates clip origin and pairing tokens.
- The shared host bridge falls back to `modelController.catalog()` and `desktopFiles.open()` when legacy APIs are absent; the knowledge preset drops the removed subagent-list tool row and enables subagent model selection.
- Declares `engines.dsh: ">=0.1.1-0 <0.4.0-0"` and removes duplicate config-loaded log lines caused by status polling.
- Fixes the `ready.json` rename race during shared-service startup: retries with exponential backoff on `EPERM` / `EACCES` / `EBUSY` / `ENOTEMPTY` when a concurrent reader holds the destination; on final failure closes the service and releases its owner record and clip port; the clipper falls back to an ephemeral loopback port when its recorded port is unavailable; the launcher relaunches a detached service that exits before becoming ready.
- The release archive, release manifest, `SHA256SUMS`, update parts, website download, and npm package `@kingsleyasher/dsh-knowledge-base@3.1.8` all build from the same 3.1.8 source.

Release artifacts: `local-dsh-knowledge-base-3.1.8.tgz`, `release-manifest-v2.json`, `SHA256SUMS`; build ID `b9dcb025a0074876`. Desktop client 2.0.3 is unchanged and does not need reinstalling.
