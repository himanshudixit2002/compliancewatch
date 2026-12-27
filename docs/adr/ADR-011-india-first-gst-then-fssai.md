# ADR-011: India-first with GST as the launch regulator and FSSAI second

- **Status:** Proposed
- **Source:** Project Foundation guide, section 21 decision log
- **Rationale (one line):** Largest reachable SMB base and public, well-structured sources; awaiting confirmation

## Context

Regulatory compliance platforms fail quickly when they launch too broadly across jurisdictions or agencies before achieving trustworthy precision and recall on one vertical. ComplianceWatch needs an initial regulator that maximizes SMB urgency, reaches CA firms who manage many businesses at once, and publishes machine-readable primary sources suitable for deterministic rule extraction and verification.

## Decision

Target **India-first**, launching with **GST** (CBIC notifications and circulars, GST Council press releases, GSTN advisories, and representative state GST notifications) as the sole launch vertical, and sequence **FSSAI** as the second regulator once GST quality gates, analyst review workflows, and customer retention targets are met.

Keep regulator-agnostic seams in the domain kernel (`domain_kernel`), ontology (`packages/ontology`), pipeline adapter registry (`services/pipeline`), rulebook (`services/rulebook`), applicability engine, and obligation calendar so FSSAI can be added through a new ontology attribute set and source adapters rather than architectural rewrites.

## Consequences

- **Pros:** Highest SMB density and frequent deadline/rate changes, clear PAN → GSTIN → Location hierarchy (ADR-016), active CA firm distribution channel, and public primary PDFs/HTML listings.
- **Cons:** Delays non-GST obligations (food licensing, labour, MCA/ROC, income tax) and concentrates early revenue risk on GST-heavy businesses until FSSAI launches.
- **Confirmation gate:** Move from Proposed to Accepted once stakeholder sign-off confirms the launch ICP and the 50-document GST extraction golden set passes analyst review and nightly eval thresholds.
