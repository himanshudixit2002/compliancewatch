# ADR-009: Keycloak self-hosted for identity

- **Status:** Proposed
- **Source:** Project Foundation guide, section 21 decision log
- **Rationale (one line):** Residency and no per-user cost; revisit if operations burden grows
- **Related:** ADR-014 chooses Supabase Auth for the managed MVP profile; this record stays the option for the Kubernetes profile

## Context

ComplianceWatch serves Indian SMBs, CA firms, and internal regulatory operators under strict data-residency expectations and per-tenant RBAC (owner, staff, ca_admin, ca_staff, compliance_lead, analyst, reviewer, admin). In the Phase 2/3 Kubernetes profile (EKS), authentication must support:

- India-region data residency with no tenant or user PII leaving the region.
- Predictable cost structure without escalating per-MAU fees across SMB seats.
- Standards-based OIDC/OAuth2 flows, MFA enforcement for privileged roles, and SSO federation for enterprise compliance leads.

At the same time, running and patching Keycloak adds operational overhead during the earliest MVP stage, where speed to validate the product matters most.

## Decision

Keep **self-hosted Keycloak** as the proposed identity provider for the Kubernetes deployment profile, deployed in-region with Postgres-backed state and automated backup/restore, while keeping **Supabase Auth** (ADR-014) for the managed MVP profile.

The `identity` service remains the sole token-issuing and RBAC authority behind an explicit provider adapter port (`CW_AUTH_PROVIDER`). Downstream services verify ComplianceWatch ES256 access tokens against `identity`'s JWKS endpoint regardless of which upstream provider authenticated the user.

## Consequences

- **Pros:** Full India data residency, no per-user vendor lock-in or MAU billing surprises, native enterprise SSO/OIDC/SAML brokering, and clean separation behind `identity`'s provider port.
- **Cons:** Self-hosting requires managing upgrades, realm export/import, key rotation, HA clustering, and incident response for Keycloak itself.
- **Trigger to adopt or revisit:** Move from Proposed to Accepted when deploying the EKS profile or when managed-auth MAU costs / residency terms exceed the cost of operating Keycloak.
