# ADR-010: OpenSearch added in Phase 3 for keyword search at scale

- **Status:** Proposed
- **Source:** Project Foundation guide, section 21 decision log
- **Rationale (one line):** Postgres full-text is sufficient until 200 sources and multilingual search

## Context

ComplianceWatch's `rulebook` and `qa` services rely on hybrid retrieval combining lexical matching and pgvector embeddings fused with Reciprocal Rank Fusion (ADR-003, ADR-012). During Phase 1 and Phase 2 (GST launch across a focused set of CBIC, GST Council, GSTN, and state sources), the clause corpus fits comfortably within Postgres 16 with `tsvector` full-text search and pgvector.

Adding OpenSearch early would introduce another stateful cluster to size, back up, monitor, secure, and synchronize from the rulebook outbox before query latency, recall, or corpus size justifies the cost.

## Decision

Defer **OpenSearch** to Phase 3. Use **Postgres full-text search + pgvector** until at least one of the following thresholds is crossed:

1. Source count approaches **~200 regulatory sources** or clause indexing exceeds Postgres vacuum/IO budgets.
2. Multilingual lexical search (e.g., Hindi/regional-language analyzers beyond Postgres's built-in English stemmer) fails retrieval recall gates in `evals`.
3. P99 hybrid search latency cannot stay within SLO targets after standard Postgres indexing and query tuning.

When adopted, OpenSearch will act strictly as a derived read projection populated via `rulebook` domain events/outbox so Postgres remains the system of record.

## Consequences

- **Pros:** Minimal operational footprint and transactional consistency between clauses, embeddings, and rule versions through Phases 1–2.
- **Cons:** English-only stemming and limited fuzzy/synonym handling until OpenSearch (or an equivalent analyzer) arrives in Phase 3.
- **Risk mitigation:** Keep retrieval behind the repository/search protocol in `rulebook` and track recall/latency via `evals` so swapping or adding an OpenSearch backend changes only infrastructure adapters.
