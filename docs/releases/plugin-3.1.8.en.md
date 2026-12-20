# Plugin 3.1.8 · DeepSeek Harness 0.3 compatibility and shared-service startup recovery

Date: 2026-12-20.

- DeepSeek Harness 0.3 compatibility: rule prompts register once `systemPrompt` is ready; Host request authentication calls `connection.admit()` through the injected `connection.authentication`; capture pages, static assets, PDF.js, and clip routes declare anonymous access under the new default authentication, while the plugin still validates clip origin and pairing tokens.
- The shared host bridge falls back to `modelController.catalog()` and `desktopFiles.open()` when legacy APIs are absent; the knowledge preset drops the removed subagent-list tool row and enables subagent model selection.
- Declares `engines.dsh: ">=0.1.1-0 <0.4.0-0"` and removes duplicate config-loaded log lines caused by status polling.
- Fixes the `ready.json` rename race during shared-service startup: retries with exponential backoff on `EPERM` / `EACCES` / `EBUSY` / `ENOTEMPTY` when a concurrent reader holds the destination; on final failure closes the service and releases its owner record and clip port; the clipper falls back to an ephemeral loopback port when its recorded port is unavailable; the launcher relaunches a detached service that exits before becoming ready.
- The release archive, release manifest, `SHA256SUMS`, update parts, website download, and npm package `@kingsleyasher/dsh-knowledge-base@3.1.8` all build from the same 3.1.8 source.

Release artifacts: `local-dsh-knowledge-base-3.1.8.tgz`, `release-manifest-v2.json`, `SHA256SUMS`; build ID `b9dcb025a0074876`. Desktop client 2.0.3 is unchanged and does not need reinstalling.
