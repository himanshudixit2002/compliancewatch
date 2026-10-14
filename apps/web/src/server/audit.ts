import "server-only";

import { auditPageFromDto } from "@/entities/audit/mappers";
import type { AuditPage } from "@/entities/audit/types";
import { call } from "./api/client";
import { identityClient, type ClientContext } from "./api/services";
import { uncachedRead } from "./cache";
import { mapBody, type Result } from "./result";

/**
 * One page of the audit trail (`GET /v1/identity/audit`) for the session, in the scope its
 * roles give: a tenant's own entries for its owner, CA admin or compliance lead; the platform's
 * entries (rows of no tenant) and its own tenant's for the regulatory team. Read fresh on every
 * visit, since the trail grows with every change; `limit` is the route's (1 to 200). The
 * regulatory team's audit trail and the tenant's activity page both read through here, so they
 * agree on the query they send.
 */
export interface AuditQuery {
  subjectType?: string;
  subjectId?: string;
  action?: string;
  /** Entries at or after this instant (ISO, with a zone). */
  from?: string;
  /** Entries before this instant (ISO, with a zone). */
  to?: string;
  cursor?: string;
  limit: number;
}

export const AUDIT_PAGE_SIZE = 50;

/** The route's bounds, checked here so a crafted address never reaches identity as a 422. */
export const AUDIT_LIMITS = {
  subjectType: 64,
  subjectId: 200,
  action: 120,
  cursor: 512,
  page: 200,
} as const;

export async function readAuditPage(
  ctx: ClientContext,
  query: AuditQuery,
): Promise<Result<AuditPage>> {
  const result = await call(
    identityClient(ctx).GET("/v1/identity/audit", {
      params: {
        query: {
          limit: Math.min(Math.max(1, query.limit), AUDIT_LIMITS.page),
          ...(query.subjectType === undefined ? {} : { subject_type: query.subjectType }),
          ...(query.subjectId === undefined ? {} : { subject_id: query.subjectId }),
          ...(query.action === undefined ? {} : { action: query.action }),
          ...(query.from === undefined ? {} : { from: query.from }),
          ...(query.to === undefined ? {} : { to: query.to }),
          ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
        },
      },
      ...uncachedRead(),
    }),
  );
  return mapBody(result, auditPageFromDto);
}
