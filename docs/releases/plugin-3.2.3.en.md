# Plugin 3.2.3 · Shared knowledge service stops promptly when DSH exits

Date: 2026-12-25.

- Explicit release: `runtime.close()` calls the new optional method `service.release` before closing its connection. When no other active connection remains, the service queues its cleanup and exits instead of waiting for `idleMs`. Against an older service that rejects the method, the client ignores the failure and keeps the previous behavior.
- Host disconnect fallback: when the DSH host process exits (tray quit or shutdown before an update install), its `dsh-adapter` connection drops directly. After the last `dsh-adapter` connection closes, the service exits on its own within about 1 second, delayed while other clients are connected or a heavy read is running; a disconnected desktop client keeps the previous 30-second reconnect window. The shared service therefore no longer lingers for about 30 seconds as a `DeepSeek Harness.exe` process after DSH exits, so the DSH update installer is not misled into reporting that the app is still open or unable to replace the main executable.
- Compatibility: `service.release` is optional and negotiated through `supported`, and is excluded from the base contract hash so old and new clients and services can keep sharing one service.
- Companion changes: the desktop companion plugin manifest matches `3.2.3` and the legacy-name `3.1.10` bridge migrates to `3.2.3`; desktop client `2.0.3` is unchanged and does not need reinstalling.

Release artifacts: `local-dsh-knowledge-base-3.2.3.tgz`, `release-manifest-v2.json`, `SHA256SUMS`, the legacy-name bridge archive `dist/local-dsh-knowledge-base-3.1.10.tgz`, `legacy-release-manifest-v2.json` and `bridge-target-manifest.json`, published to GitHub Release (`v3.2.3`) and npm `@kingsleyasher/dsh-knowledge-base@3.2.3`; build ID `fa412a0df33832d2` (see `release-manifest-v2.json`). Desktop client 2.0.3 is unchanged and does not need reinstalling.

**Upgrade entry points:** repository https://github.com/KingsleyAsher/Personal-Knowledge-Base · release archive https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.3/local-dsh-knowledge-base-3.2.3.tgz · npm install command `npm install @kingsleyasher/dsh-knowledge-base@3.2.3` · DSH CLI `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.3` (replace the profile name as needed).
