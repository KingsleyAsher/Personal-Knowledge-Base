# DeepSeek Harness 0.4 Upgrade Guide

[English](DSH-0.4-UPGRADE.en.md) · [简体中文](DSH-0.4-UPGRADE.md)

## Updating on DSH 0.4.0-rc.2 and 0.4.1-alpha.1

Open Plugins → @kingsleyasher/dsh-knowledge-base → Version information and check the source.

- **npm package name** — Choose Recheck. If DSH offers an upgrade, use it even if the installed version is incompatible. The published 3.4.1 plugin only accepted 0.4.0-alpha.1 in the 0.4 line. Version 3.4.2 accepts both hosts.
- **Automatic TGZ migration in 3.4.3** — When enabled, a stable TGZ checks the official npm registry for the same name and version and compares its SHA-512 with the pnpm lockfile. A match switches the active profile dependency and lockfile to that npm version without removal or restart. Use the plugin page to install future compatible upgrades. Migration keeps the installed version.
- **Pending migration** — Offline, unpublished or mismatched archives stay local. The plugin retries on reload and every two hours. Plugin details and the workbench show the reason. Directories, Git, local trials and unverifiable installations stay unchanged.
- **Older published TGZ or a plugin that cannot load** — These cannot run the new migration logic. Install a stable release containing migration or first confirm a compatible npm version at least as new as your local copy. Save your work, remove only the plugin, then enter `@kingsleyasher/dsh-knowledge-base` in Add plugin and enable it. Keep your library and `kb-state`.
- **Missing entry** — Install by package name in the active DSH profile. An up-to-date installation only shows Recheck.

## Older releases and migration paths

> **0.4.0-rc.1 note:** Plugin `3.4.2` and later support `0.4.0-rc.1` and subsequent `0.4.x`; published `3.4.1` supports only `0.4.0-alpha.1` and is rejected by the host compatibility check on `0.4.0-rc.1`, so remove the old plugin and install `3.4.2` once manually.

> **Upgrading from 3.3.0?** Check private display before upgrading: if enabled, regular chats can retrieve private excerpts. If the old knowledge preset was your default, select a working host preset and open a new conversation. [Details](releases/plugin-3.4.0.en.md).

> **Affected-version notice:** On DeepSeek Harness 0.4.0-alpha.1, plugin `3.1.8` is rejected by the compatibility check before loading, so its built-in updater cannot run; remove the old plugin and install `3.4.2` once manually. On DSH `0.4.0-rc.1`, `3.4.1` and earlier are rejected by the compatibility check and also need the old plugin removed plus one manual `3.4.2` install. Plugin `3.1.9` on DSH 0.4.0-alpha.1 or 0.3 and `3.1.8` on DSH 0.3 load and auto-update through the legacy-name `3.1.10` bridge, then automatically migrate to the new package name `@kingsleyasher/dsh-knowledge-base` at `3.4.2`. Libraries, configuration, credentials, and parsing state are preserved. If `3.2.0`/`3.2.1` reports “Failed to fetch / 自动更新未完成” during automatic update, reopen the UI or click “Install new version” again to retry from the verified cache, or install `3.4.2` manually; from `3.2.2` update preparation runs as a background job and prefers the npm package mirror and digest-addressed parts.
>
> **Repository and installation entry points:**
> - Repository: https://github.com/KingsleyAsher/Personal-Knowledge-Base
> - GitHub Release: https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2
> - Release archive: https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.4.2/local-dsh-knowledge-base-3.4.2.tgz
> - npm package: https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base
> - npm install command: `npm install @kingsleyasher/dsh-knowledge-base@3.4.2`
> - DSH CLI install command: `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.4.2` (replace the profile name as needed; DSH plugin management can also install by package name `@kingsleyasher/dsh-knowledge-base`)

## Compatibility and update status

| DeepSeek Harness | Knowledge-base plugin | Load and update status |
|---|---|---|
| `0.4.0-alpha.1` | `3.1.8` | **Incompatible.** The `3.1.8` `engines.dsh` range does not include 0.4, so DSH rejects the plugin before loading it. The plugin and its built-in updater do not run. Install `3.4.2` manually. |
| `0.4.0-alpha.1` | `3.1.9` | **Loads and bridges automatically.** The built-in updater obtains the `3.1.10` bridge from the legacy-name feed, then automatically migrates to `@kingsleyasher/dsh-knowledge-base` `3.4.2`. |
| `0.4.0-alpha.1` | `3.2.0`–`3.3.0` | **Compatible.** Auto-updates to `3.4.2` from the new-name feed; install `3.4.2` manually if the check fails. |
| `0.4.0-alpha.1` | `3.4.2` or later | **Recommended.** Works with `0.4.0-alpha.1` and `0.3.0-rc.5`; uses the npm package name `@kingsleyasher/dsh-knowledge-base` and checks for updates every 2 hours. |
| `0.4.0-rc.1` | `3.4.1` and earlier | **Incompatible.** `engines.dsh` does not admit `0.4.0-rc.1`, so DSH rejects the plugin before loading it and its built-in updater cannot run. Remove the old plugin and install `3.4.2` manually. |
| `0.4.0-rc.1` | `3.4.2` or later | **Recommended.** `3.4.2` supports `0.4.0-rc.1` and subsequent `0.4.x` while retaining `0.4.0-alpha.1` and `0.3.0-rc.5` support. |
| `0.3.0-rc.5`, `0.3.0-rc.4` | `3.1.8` / `3.1.9` | Load and automatically migrate through the `3.1.10` bridge to `3.4.2`. |
| `0.3.0-rc.5`, `0.3.0-rc.4` | `3.4.2` or later | Compatible. |

In short, **`3.1.8` on DSH 0.4.0-alpha.1** and **`3.4.1` or earlier on DSH 0.4.0-rc.1** must install `3.4.2` manually once. Other loadable `3.1.8`/`3.1.9` installations use the in-plugin updater to complete the two-step migration “`3.1.10` bridge → new package name `3.4.2`”; `3.2.0` installations auto-update to `3.4.2`. Upgrading does not rebuild or clear the library: local library files, knowledge-base profile configuration, credentials, and parsing state are preserved.

## Automatic bridge

The `3.1.8`/`3.1.9` built-in updater accepts only manifests and archives under the old package name `@local/dsh-knowledge-base`. The update sources publish a legacy-name bridge version, `3.1.10`:

1. When the old plugin starts, its scheduled check or manual “Check for updates” reads the legacy-name manifest.
2. The old updater downloads and verifies the `3.1.10` bridge archive and installs it automatically while preserving the library and configuration.
3. The `3.1.10` bridge accepts both legacy-name and new-name manifests, downloads and installs `@kingsleyasher/dsh-knowledge-base` `3.4.2`, and the transactional updater migrates the profile dependency name, lockfile, and install directory.
4. After migration, the plugin continues under the new package name, checks for updates every 2 hours, and shows the upgrade notice popup.

Automatic bridging can discover manifests and download parts through the Gitee mirror, with GitHub and GitCode as fallback update sources. If the old plugin has not checked for updates, the sources are unavailable, or the transaction fails, install `3.4.2` manually using the steps below; manual installation also preserves the library and configuration.

## Before upgrading

1. Save work and let running parsing, import, or organization tasks finish.
2. For a manual install, fully exit DSH, including its tray process; if the desktop client uses the same library, exit it as well.
3. Note the library folder path so you can verify it after upgrading. **Do not delete the library folder, `kb-state` in the profile, or `.kb-safe-updates`.**
4. If an older update reported an unfinished transaction or a required recovery, follow [Recover an interrupted automatic update](UPDATE-RECOVERY.en.md) first. Do not hand-edit the profile `package.json` or `pnpm-lock.yaml`.

## Manual upgrade steps (DSH 0.4 + 3.1.8, DSH 0.4.0-rc.1 + 3.4.1, or failed automatic bridge)

### 1. Remove the old plugin

Remove the old knowledge-base plugin (old package name `@local/dsh-knowledge-base`) in DSH plugin management.

This removes plugin code only; it does not delete the library, `kb-state`, shared-service state, or browser settings. Removing the old plugin prevents the old and new package names from loading together.

### 2. Install 3.4.2 or later

Choose one path:

- **Recommended: install by npm package name.** Install `@kingsleyasher/dsh-knowledge-base` in DSH plugin management. The name matches the npm package, so the DSH plugin page can query later versions and update.
- **Offline TGZ install.** Download `local-dsh-knowledge-base-3.4.2.tgz` and `SHA256SUMS` from the [v3.4.2 Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2), verify the digest with `Get-FileHash -Algorithm SHA256`, then install the TGZ as a local package. Take the digest and build ID from `release-manifest-v2.json` and `SHA256SUMS`.

### 3. Reopen and verify

1. Fully reopen DSH (including the tray process in managed mode).
2. Open “Settings → Personal Knowledge Base” and confirm the plugin version is `3.4.2` (or later) with a build ID matching the release manifest.
3. Confirm the original library opens and that files, index entries, and parsing records remain present.
4. Recheck on the DSH plugin page for npm installations. The plugin also checks release notices every two hours.

## Frequently asked questions

**It still shows 3.1.8 or 3.1.9 after upgrading.**
The old plugin was usually not removed, DSH was not fully restarted, or the old package name remains in the plugin list. Fully exit DSH, remove the old plugin, install 3.4.2, and reopen.

**The host reports incompatibility after installation.**
Check the plugin version and the requirements shown by DSH. On 0.4.0-rc.1, 0.4.0-rc.2 and 0.4.1-alpha.1, use 3.4.2 or a later compatible release. Keep host compatibility checks enabled.

**Why did an older version not update straight to 3.4.2?**
`3.1.8` + DSH 0.4 is rejected by `engines.dsh` before loading, so its built-in updater never runs. `3.1.9` and `3.1.8` on DSH 0.3 first auto-update to the legacy-name `3.1.10` bridge, which then automatically migrates to the new package name `3.4.2`. If update sources are unreachable or the version check has not run, check for updates manually or follow the manual `3.4.2` steps above.

**Automatic updates still report an error.**
Check access to the Gitee update source first (GitHub and GitCode are fallback sources). For an unfinished transaction or recovery record, follow [Recover an interrupted automatic update](UPDATE-RECOVERY.en.md). Do not clear the library, `kb-state`, or all browser storage.

**Will upgrading lose data?**
Removing, bridging, and installing the plugin changes plugin code only. Original library files, index data, configuration, credentials, and parsing state live in the library folder and elsewhere in the DSH profile, and are not rebuilt because the package name changed. Saving work and keeping your own library backup before upgrading is still recommended.
