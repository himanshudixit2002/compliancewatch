import type { identity } from "@compliancewatch/contracts/openapi";

/**
 * The audit trail as identity serves it (`GET /v1/identity/audit`): every service's
 * `audit.event` rows, insert-only, read in the caller's scope (a tenant's own for its owner, CA
 * admin or compliance lead; the platform's and its own tenant's for the regulatory team).
 * Personal identifiers in the reason and in `before` and `after` reach the trail masked
 * ([PAN], [GSTIN], [PHONE], [EMAIL], [AADHAAR]) and are shown as stored.
 */
type Schemas = identity.components["schemas"];

export type AuditEntryDto = Schemas["AuditEntryOut"];
export type AuditPageDto = Schemas["Page_AuditEntryOut_"];
export type AuditActorKind = Schemas["AuditActorOut"]["kind"];

export interface AuditActor {
  kind: AuditActorKind;
  /** A user id, a service client id, or the service that acted. */
  id: string;
  /** A user's roles, `service:<client>` or `system:<service>`; never a name. */
  label: string;
}

export interface AuditSubject {
  /** A snake_case noun: user, rule_version. */
  type: string;
  id: string;
}

export interface AuditEntry {
  id: string;
  /** `<subject_type>.<verb>`, such as user.roles_changed. */
  action: string;
  /** The tenant whose data it touched; null for the platform's own records. */
  tenantId: string | null;
  subject: AuditSubject;
  actor: AuditActor;
  /** Why, as the person said; empty when none was asked. */
  reason: string;
  before: Readonly<Record<string, unknown>> | null;
  after: Readonly<Record<string, unknown>> | null;
  /** An ISO instant. */
  occurredAt: string;
  correlationId: string | null;
}

export interface AuditPage {
  items: readonly AuditEntry[];
  /** Send as the cursor for the next page; null on the last page. */
  nextCursor: string | null;
}

/** One field the action changed, with each side as the trail keeps it. */
export type AuditChange =
  | { field: string; kind: "set"; after: unknown }
  | { field: string; kind: "cleared"; before: unknown }
  | { field: string; kind: "updated"; before: unknown; after: unknown };
