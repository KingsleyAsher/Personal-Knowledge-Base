# 2026-12-25 · Plugin 3.3.0 · Related files and automatic index upgrades

- On first opening a library after upgrading, the plugin checks full text, links, tags, categories and subjects. Enabled vector search reuses compatible vectors, fills gaps and builds a new generation for incompatible formats or damaged shards. Disabled and paused settings are preserved.
- List visible files by `标签:讲义`, `分类:学习与课程` or `学科:数学`. Combine scopes and add keywords to search within them. Related files show citations, sources, manual links and shared memberships. In-memory membership tables do not duplicate text or vectors.
- Answers include nearby context with fewer repeated chunks and fields. Pagination no longer skips results and search sends fewer duplicate requests. PDFs and images load in chunks, with more image and plain-text formats supported.
- Rebuild local and vector indexes separately or save the embedding API key with explicit feedback. Manual vector rebuilds make new API requests and may incur charges.
- The plugin, capture page and browser extension 1.2.4 adopt the Sunrise over Pages icon. Upgrades from 3.2.x show a dismissible update summary that stays closed once acknowledged.

**Install:** `dsh plugin --profile desktop add @kingsleyasher/dsh-knowledge-base@3.3.0` · [GitHub Release](https://github.com/KingsleyAsher/Personal-Knowledge-Base/releases/tag/v3.3.0) · [npm](https://www.npmjs.com/package/@kingsleyasher/dsh-knowledge-base/v/3.3.0). Desktop installer 2.0.3 is unchanged.
