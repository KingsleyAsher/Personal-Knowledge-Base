# Plugin 3.2.0 · Unified package name @kingsleyasher/dsh-knowledge-base

Date: 2026-12-24.

- The plugin package name moves from `@local/dsh-knowledge-base` to `@kingsleyasher/dsh-knowledge-base` across `package.json`, `cordis.patch.yml`, the client module id, preview and release manifest checks, archive validation, the transactional updater, offline installer and release tools; `package.json` drops `private` and adds the repository URL.
- DSH plugin management queries npm versions by package name, while the in-plugin updater validates update manifests and archives under the new name. The transactional updater accepts legacy `@local/dsh-knowledge-base` profile dependencies, lockfile entries and directories and, when installing a 3.2.0 archive, migrates the dependency key, bundle list and install directory to the new name while preserving libraries, credentials and parsing state.
- The 3.1.8/3.1.9 bundled updater validates the old package name and cannot cross the rename automatically. Remove the old plugin in DSH and install 3.2.0 once (npm `@kingsleyasher/dsh-knowledge-base@3.2.0` or the release TGZ); automatic updates resume for later versions. See the [DeepSeek Harness 0.4 upgrade guide](../DSH-0.4-UPGRADE.en.md) for compatibility limits and detailed steps.
- The desktop companion plugin identity matches 3.2.0; desktop client 2.0.3 is unchanged and does not need reinstalling.

Release artifacts: `local-dsh-knowledge-base-3.2.0.tgz`, `release-manifest-v2.json`, `SHA256SUMS`, published to GitHub Release (`v3.2.0`) and npm `@kingsleyasher/dsh-knowledge-base@3.2.0`; build ID `eaaf78692508e06c` (recorded in `release-manifest-v2.json`). Desktop client 2.0.3 is unchanged and does not need reinstalling.

**Upgrade entry points:** Repository https://github.com/KingsleyAsher/Personal-Knowledge-Base · release archive https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.0/local-dsh-knowledge-base-3.2.0.tgz · npm install command `npm install @kingsleyasher/dsh-knowledge-base@3.2.0` · DSH CLI `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.0` (replace the profile name as needed).
