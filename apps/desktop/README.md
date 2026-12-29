# Desktop application

Client 2.0.3 remains the published unsigned installer. The current desktop source pairs with plugin 3.4.1 and defaults to the host preset for new chats; these source changes are not in that installer. The shared source unifies the plugin package name to `@kingsleyasher/dsh-knowledge-base` and keeps DeepSeek Harness 0.4.0-alpha.1, 0.4.0-rc.1 and 0.3.0-rc.5 compatibility (the rc.1 adaptation is in the shared source and awaits a new plugin release); the client caches the parsed catalog, exclusion policy and directory listings, and skips unchanged catalog patrol scans. See [Windows signing](../../docs/WINDOWS-SIGNING.md).

Published stable client: 2.0.3. Includes cached catalog/policy/listing reads, incremental tree expansion, and unchanged-patrol reuse. See [repository README](../../README.md), [development guide](../../docs/client/DEVELOPMENT.en.md) and [architecture](../../docs/client/ARCHITECTURE.en.md).

Published stable paired plugin: 3.4.1. Release notes: [client 2.0.3](../../docs/releases/client-2.0.3.en.md), [plugin 3.4.1](../../docs/releases/plugin-3.4.1.en.md). Use the client-v2.0.3 GitHub Release for the installer asset; publication does not modify production installations.

Release order: prepare the paired plugin (`python tools/prepare-desktop-release.py`), build the desktop (`npm run build --prefix apps/desktop`), package it, then build the installer. Preparation refreshes the real-library companion identity; packaging rejects stale identity or build proofs.
