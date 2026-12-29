# 2026-12-29 · Plugin 3.4.2 · DeepSeek Harness 0.4.0-rc.1 compatibility

- Supports DeepSeek Harness `0.4.0-rc.1` and later `0.4.x` while retaining `0.4.0-alpha.1` and `0.3.0-rc.5` support: `engines.dsh` is declared as `>=0.1.1-0 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`.
- Per-agent approval and question listeners now pass the Cordis `EventOptions` object `{ prepend: true }` instead of the removed boolean third argument, keeping them registered ahead of host listeners.
- On DSH `0.4.0-rc.1`, published `3.4.1` is rejected by the `engines.dsh` compatibility check; remove the old plugin and install `3.4.2` once manually, preserving libraries, configuration, credentials and parsing state.
- Desktop client `2.0.3` is unchanged and does not need reinstalling.
