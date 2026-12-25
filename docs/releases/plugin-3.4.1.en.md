# 2026-12-26 · Plugin 3.4.1 · Save the reranker key independently

- Under hybrid retrieval settings, use **Save reranker settings** to configure the endpoint, model and switch. Use **Save reranker API key** to rotate just the key. Neither action submits embedding edits or restarts indexing.
- When enabled, only the reranker receives sample text for validation. Failed validation keeps the previous settings and key. When disabled, the key is encrypted and saved offline. A blank field reuses credentials only for the same reranker endpoint.
- Hybrid and semantic searches send the query and up to 40 eligible passages to the enabled reranker. Recent retrieval history shows the model used or a fallback warning. Empty responses no longer count as successful reranking. Failures preserve the original order.
- Desktop source includes the same controls. The published 2.0.3 installer is unchanged.
