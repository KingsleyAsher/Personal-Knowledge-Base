# Plugin 3.1.9 · DeepSeek Harness 0.4.0-alpha.1 and 0.3.0-rc.5 compatibility

> **Affected-version notice:** 3.1.9 loads on DeepSeek Harness 0.4.0-alpha.1 and 0.3.x. The update feed serves the legacy-name 3.1.10 bridge, so 3.1.9 automatically upgrades to the bridge and then migrates to the new package name `@kingsleyasher/dsh-knowledge-base` at 3.2.2 (libraries, configuration, and parsing state are preserved). If automatic bridging fails, remove the old plugin and install 3.2.2 once manually.
>
> Repository: [KingsleyAsher/Personal-Knowledge-Base](https://github.com/KingsleyAsher/Personal-Knowledge-Base) · Release archive: [local-dsh-knowledge-base-3.2.2.tgz](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/download/v3.2.2/local-dsh-knowledge-base-3.2.2.tgz) · npm package: [`@kingsleyasher/dsh-knowledge-base@3.2.2`](https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base)
>
> npm install command: `npm install @kingsleyasher/dsh-knowledge-base@3.2.2` · DSH CLI install into the `desktop` profile: `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.2.2` (replace the profile name as needed). See the [DeepSeek Harness 0.4 upgrade guide](../DSH-0.4-UPGRADE.en.md) for full steps.

Date: 2026-12-24.

- DeepSeek Harness 0.4.0-alpha.1 compatibility: host request admission and client remote-service injection accept both colon-form sub-services (`connection:authentication`, `remote:session`, `remote:pluginManager`) and the 0.3 dotted forms; history pagination falls back from the removed `sessionController.page()` to `events()`; flow workspaces resolve their directory through `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)` after `Workspace.path` was removed.
- The knowledge preset drops the DSH 0.4-removed `dsh-workflow-ptc`, `dsh-tool-workflow`, and `dsh-tool-ralph` rows and the `workflowEngine` isolation group, flattening the subagent delegation tools for compatibility with both 0.3 and 0.4.
- Declares `engines.dsh: ">=0.1.1-0 <0.4.0-0 || 0.4.0-alpha.1"`, keeping coverage for 0.1.1 through 0.3.x prereleases while admitting only 0.4.0-alpha.1; 0.3.0-rc.5 and 0.3.0-rc.4 remain compatible.

Release artifacts: `local-dsh-knowledge-base-3.1.9.tgz`, `release-manifest-v2.json`, `SHA256SUMS`, published to GitHub Release and npm `@kingsleyasher/dsh-knowledge-base@3.1.9`; build ID `c2e02e3b7d6a7eb6`. Desktop client 2.0.3 is unchanged and does not need reinstalling.
