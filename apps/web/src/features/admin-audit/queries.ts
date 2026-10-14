import "server-only";

import { AUDIT_PAGE_SIZE } from "@/server/audit";
import type { ClientContext, ClientPrincipal } from "@/server/api/services";
import { ok, type Result } from "@/server/result";
import { auditGateway, type AuditPort } from "./gateway";
import {
  auditEntryView,
  auditHref,
  auditQueryOf,
  hasAuditErrors,
  type AuditEntryView,
  type AuditRead,
} from "./model/audit";

export interface AuditTrailView {
  read: AuditRead;
  entries: readonly AuditEntryView[];
  /** True when the trail was asked; false while the address holds a filter the route refuses. */
  asked: boolean;
  nextHref: string | null;
  firstHref: string | null;
}

/**
 * One page of the trail for the regulatory team, newest first, under the filter the address
 * carries. A filter the route would refuse is shown on its field and nothing is asked for.
 */
export async function getAuditTrail(
  session: ClientPrincipal,
  pathname: string,
  read: AuditRead,
  deps: { fetchImpl?: ClientContext["fetchImpl"]; port?: AuditPort } = {},
): Promise<Result<AuditTrailView>> {
  const firstHref = read.cursor === null ? null : auditHref(pathname, read.filter);
  if (hasAuditErrors(read))
    return ok({ read, entries: [], asked: false, nextHref: null, firstHref });
  const port = deps.port ?? auditGateway({ session, fetchImpl: deps.fetchImpl });
  const page = await port.page(auditQueryOf(read.filter, read.cursor, AUDIT_PAGE_SIZE));
  if (!page.ok) return page;
  return ok({
    read,
    entries: page.value.items.map(auditEntryView),
    asked: true,
    nextHref:
      page.value.nextCursor === null
        ? null
        : auditHref(pathname, read.filter, page.value.nextCursor),
    firstHref,
  });
}
