import "server-only";

import { AUDIT_PAGE_SIZE } from "@/server/audit";
import type { ClientContext, ClientPrincipal } from "@/server/api/services";
import { ok, type Result } from "@/server/result";
import { activityGateway, type ActivityPort } from "./gateway";
import {
  activityEntry,
  activityHref,
  activityQueryOf,
  type ActivityEntry,
  type ActivityRead,
} from "./model/activity";

export interface ActivityView {
  read: ActivityRead;
  entries: readonly ActivityEntry[];
  nextHref: string | null;
  firstHref: string | null;
}

/** One page of the tenant's trail, newest first, for the kind of record the address names. */
export async function getActivity(
  session: ClientPrincipal,
  pathname: string,
  read: ActivityRead,
  deps: { fetchImpl?: ClientContext["fetchImpl"]; port?: ActivityPort } = {},
): Promise<Result<ActivityView>> {
  const port = deps.port ?? activityGateway({ session, fetchImpl: deps.fetchImpl });
  const page = await port.page(activityQueryOf(read, AUDIT_PAGE_SIZE));
  if (!page.ok) return page;
  return ok({
    read,
    entries: page.value.items.map(activityEntry),
    nextHref:
      page.value.nextCursor === null
        ? null
        : activityHref(pathname, read.subjectType, page.value.nextCursor),
    firstHref: read.cursor === null ? null : activityHref(pathname, read.subjectType),
  });
}
