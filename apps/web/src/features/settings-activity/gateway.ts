import "server-only";

import type { AuditPage } from "@/entities/audit/types";
import { readAuditPage, type AuditQuery } from "@/server/audit";
import type { ClientContext } from "@/server/api/services";
import type { Result } from "@/server/result";

/** What the activity page reads: one page of the tenant's own trail. */
export interface ActivityPort {
  page(query: AuditQuery): Promise<Result<AuditPage>>;
}

/** The tenant's trail over the shared identity read (server/audit.ts), with the session's bearer. */
export function activityGateway(ctx: ClientContext): ActivityPort {
  return { page: (query) => readAuditPage(ctx, query) };
}
