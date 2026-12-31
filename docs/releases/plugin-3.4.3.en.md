# 2026-12-31 · Plugin 3.4.3 · Automatic TGZ migration to npm and DSH plugin updates

- Enabling the official 3.4.3 TGZ in DSH automatically switches the active profile to npm when the package name, version and SHA-512 match. The plugin keeps the same version, settings and library. Offline, unpublished or mismatched archives stay local and retry every two hours.
- Open plugin details from the workbench to check for compatible upgrades. DSH manages npm updates, including when an older plugin cannot load. Git and linked folders keep their source.
- Supports DSH 0.4.0-rc.2 and 0.4.1-alpha.1. The plugin uses the active DSH profile for its state directory and respects explicit absolute paths. Embedded mode now reports startup status to the update screen.
- The 3.4.3 release archive and npm package share the same SHA-512. The published 2.0.3 desktop installer is unchanged.
