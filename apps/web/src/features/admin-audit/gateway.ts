import "server-only";

import type { AuditPage } from "@/entities/audit/types";
import { readAuditPage, type AuditQuery } from "@/server/audit";
import type { ClientContext } from "@/server/api/services";
import type { Result } from "@/server/result";

/** What the audit trail reads: one page of identity's trail for the session's scope. */
export interface AuditPort {
  page(query: AuditQuery): Promise<Result<AuditPage>>;
}

/** The trail over the shared identity read (server/audit.ts), with the session's bearer. */
export function auditGateway(ctx: ClientContext): AuditPort {
  return { page: (query) => readAuditPage(ctx, query) };
}
