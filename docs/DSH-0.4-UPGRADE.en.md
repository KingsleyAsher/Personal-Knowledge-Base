# DeepSeek Harness 0.4 Upgrade Guide

[English](DSH-0.4-UPGRADE.en.md) · [简体中文](DSH-0.4-UPGRADE.md)

Applies to: DeepSeek Harness `0.4.0-alpha.1`; knowledge-base plugin `3.1.8`, `3.1.9`, and `3.2.0`. Desktop client `2.0.3` does not need reinstalling.

> **Affected-version notice:** On DeepSeek Harness 0.4.0-alpha.1, plugin `3.1.8` is rejected by the compatibility check before loading; plugin `3.1.9` loads but cannot auto-update across the package rename. Both require removing the old plugin and installing `3.2.0` once manually. On DSH 0.3, `3.1.8`/`3.1.9` also cannot cross the rename automatically. Libraries, configuration, credentials, and parsing state are preserved.
>
> **Repository and installation entry points:**
> - Repository: https://github.com/KingsleyAsher/Personal-Knowledge-Base
> - GitHub Release: https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.2.0
> - Release archive: https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.0/local-dsh-knowledge-base-3.2.0.tgz
> - npm package: https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base
> - npm install command: `npm install @kingsleyasher/dsh-knowledge-base@3.2.0`
> - DSH CLI install command: `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.0` (replace the profile name as needed; DSH plugin management can also install by package name `@kingsleyasher/dsh-knowledge-base`)

## Compatibility and update status

| DeepSeek Harness | Knowledge-base plugin | Load and update status |
|---|---|---|
| `0.4.0-alpha.1` | `3.1.8` | **Incompatible.** The `3.1.8` `engines.dsh` range does not include 0.4, so DSH rejects the plugin before loading it. The plugin does not run and its built-in updater cannot start. |
| `0.4.0-alpha.1` | `3.1.9` | **Loads, but cannot auto-update to 3.2.0.** The `3.1.9` updater checks manifests and archives against the old package name `@local/dsh-knowledge-base`; the current release uses `@kingsleyasher/dsh-knowledge-base`, so it rejects the update. |
| `0.4.0-alpha.1` | `3.2.0` or later | **Recommended.** Works with `0.4.0-alpha.1` and `0.3.0-rc.5`; uses the npm package name `@kingsleyasher/dsh-knowledge-base`, and automatic updates resume. |
| `0.3.0-rc.5`, `0.3.0-rc.4` | `3.2.0` or later | Compatible. On 0.3, `3.1.8`/`3.1.9` still cannot cross the package rename automatically and need one manual install. |

In short, users on `3.1.8` or `3.1.9` must **install 3.2.0 manually once**. Upgrading does not rebuild or clear the library: local library files, knowledge-base profile configuration, credentials, and parsing state are preserved. Later versions receive automatic updates again.

## Before upgrading

1. Save work and let running parsing, import, or organization tasks finish.
2. Fully exit DSH, including its tray process; if the desktop client uses the same library, exit it as well.
3. Note the library folder path so you can verify it after upgrading. **Do not delete the library folder, `kb-state` in the profile, or `.kb-safe-updates`.**
4. If an older update reported an unfinished transaction or a required recovery, follow [Recover an interrupted automatic update](UPDATE-RECOVERY.en.md) first. Do not hand-edit the profile `package.json` or `pnpm-lock.yaml`.

## Upgrade steps

### 1. Remove the old plugin

Remove the old knowledge-base plugin (old package name `@local/dsh-knowledge-base`) in DSH plugin management.

This removes plugin code only; it does not delete the library, `kb-state`, shared-service state, or browser settings. Removing the old plugin prevents the old and new package names from loading together.

### 2. Install 3.2.0 or later

Choose one path:

- **Recommended: install by npm package name.** Install `@kingsleyasher/dsh-knowledge-base` in DSH plugin management. The name matches the npm package, so the DSH plugin page can query later versions and update automatically.
- **Offline TGZ install.** Download `local-dsh-knowledge-base-3.2.0.tgz` and `SHA256SUMS` from the [v3.2.0 Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.2.0), verify the digest with `Get-FileHash -Algorithm SHA256`, then install the TGZ as a local package. The current 3.2.0 archive has SHA-256 `f61fe8b0ec4789c630d119381d6fee8450e4af79f00b32f545c91c2980361442` and build ID `eaaf78692508e06c`.

### 3. Reopen and verify

1. Fully reopen DSH (including the tray process in managed mode).
2. Open “Settings → Personal Knowledge Base” and confirm the plugin version is `3.2.0` (or later) with a build ID matching the release manifest.
3. Confirm the original library opens and that files, index entries, and parsing records remain present.
4. Check for updates once in the knowledge-base update entry. From 3.2.0 onward, normal automatic update checks and installs resume.

## Frequently asked questions

**It still shows 3.1.8 or 3.1.9 after upgrading.**
The old plugin was usually not removed, DSH was not fully restarted, or the old package name remains in the plugin list. Fully exit DSH, remove the old plugin, install 3.2.0 again, and reopen.

**The host reports incompatibility after installation.**
Confirm DSH is `0.4.0-alpha.1` and the plugin is `3.2.0` or later. `3.1.8` does not support 0.4; do not bypass host compatibility checks by editing version numbers or disabling validation.

**Automatic updates still report an error.**
Check access to the GitHub, Gitee, and GitCode update sources first. For an unfinished transaction or recovery record, follow [Recover an interrupted automatic update](UPDATE-RECOVERY.en.md). Do not clear the library, `kb-state`, or all browser storage.

**Will upgrading lose data?**
Removing and installing the plugin changes plugin code only. Original library files, index data, configuration, credentials, and parsing state live in the library folder and elsewhere in the DSH profile, and are not rebuilt because the package name changed. Saving work and keeping your own library backup before upgrading is still recommended.

**Why can't 3.1.8 auto-update as before?**
DSH 0.4 checks `engines.dsh` before loading a plugin. `3.1.8` does not satisfy the range, so its code never runs. The automatic updater is part of the plugin itself and cannot repair a plugin that the host refused to load. `3.1.9` runs, but its updater trusts only manifests and archives under the old package name and cannot cross the rename automatically.
