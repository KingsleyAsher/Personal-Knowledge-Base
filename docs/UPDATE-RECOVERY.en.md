# Recover an interrupted automatic update

Current release: plugin **3.4.2**, client **2.0.3**. [简体中文](UPDATE-RECOVERY.md).

> **DeepSeek Harness 0.4 users:** DSH 0.4.0-alpha.1 rejects `3.1.8` at its compatibility check, so remove the old plugin and install 3.4.2 once manually; on DSH 0.4.0-rc.1, `3.4.1` and earlier are also rejected, so remove the old plugin and install 3.4.2 once manually. `3.1.9` and `3.1.8` on DSH 0.3 auto-migrate to 3.4.2 through the legacy-name 3.1.10 bridge. Follow the [DeepSeek Harness 0.4 upgrade guide](DSH-0.4-UPGRADE.en.md). This page covers interrupted update transactions and leftover prepared receipts.

The updater fix introduced in 3.0.1 is included in 3.4.2, but an older installed updater cannot run it before installation. If an abandoned prepared receipt already blocks it, save work and exit DSH and connected clients. Download `local-dsh-knowledge-base-3.4.2.tgz` and `SHA256SUMS` from the [3.4.2 release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.4.2), verify the TGZ with `Get-FileHash -Algorithm SHA256`, and extract it into a new temporary directory.

In PowerShell at the extracted directory, choose the actual DSH profile (the example is desktop; do not apply to multiple profiles):

```powershell
$kbProfile = Join-Path $env:USERPROFILE '.dsh\profiles\desktop'
.\package\runtime\python\python.exe -I -X utf8 .\package\tools\kb-transactional-update.py cancel-prepared --profile $kbProfile
```

Continue only on `ok: true` and phase `aborted` or `none`. Reopen DSH, check for updates, install, then reload as instructed and verify version 3.4.2 and the release build ID.

The command archives the complete receipt under `.kb-safe-updates/superseded-*.json` and cancels only preparation. Candidates remain. It does not install, roll back or rebuild a library. Active writer locks, publishing/unknown phases and existing publication backups stop the operation. Preserve these states for diagnosis; never delete locks or commit an old receipt to force progress.

## Automatic update reports “Failed to fetch / 自动更新未完成”

From 3.2.2, download and preparation run as a Host background job that the UI polls once per second, retrying transient disconnects; downloads prefer the npmmirror/npm package mirror and digest-addressed parts, and a verified archive is kept in the cache after failure.

Older updaters in `3.2.0`/`3.2.1` do not include the background-job fix and can show this message when a slow mirror takes too long. Save work and reopen the knowledge-base UI, or click “Install new version” again; the updater reuses the downloaded and verified cached archive to finish preparation and installation. If it still fails, install `3.4.2` manually. If the profile keeps a `phase: prepared` receipt, clicking “Install new version” again archives the old preparation inside the write lock and reuses the cache; do not hand-edit the transaction state or commit the old receipt.

This does not fix download/network errors. The desktop client still requires its installer and an empty destination. Historical 2.4.x recovery bundles retain their historical targets; they are not current patch installers.
