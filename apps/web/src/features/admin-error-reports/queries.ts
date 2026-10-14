import "server-only";

import type { ClientContext, ClientPrincipal } from "@/server/api/services";
import { rulebookWriteAccess, type WriteAccess } from "@/server/api/rulebook-write";
import { ok, type Result } from "@/server/result";
import { errorReviewGateway, type ErrorReviewPort } from "./gateway";
import {
  correctingVersionsOf,
  groupRow,
  reviewHref,
  reviewRow,
  type CorrectingVersion,
  type GroupRow,
  type ReviewRead,
  type ReviewRow,
} from "./model/error-reports";

export const REVIEW_PAGE_SIZE = 50;

export interface ErrorReviewView {
  read: ReviewRead;
  /** The open reports counted per rule version, whatever the page shows. */
  groups: readonly GroupRow[];
  rows: readonly ReviewRow[];
  nextHref: string | null;
  firstHref: string | null;
  /** Whether the session may decide, or why not (the role, the flag, the token). */
  access: WriteAccess;
}

export interface QueryDeps {
  fetchImpl?: ClientContext["fetchImpl"];
  port?: ErrorReviewPort;
  access?: (session: ClientPrincipal) => Promise<WriteAccess>;
}

/**
 * One page of the queue in the status and for the version the address names, with the open
 * reports counted per version and, for each open report, the versions with a `corrects`
 * relation to its version (read once per version on the page): what a confirmation may name.
 * A failed relations read offers nothing for that version; the decision form says so.
 */
export async function getErrorReview(
  session: ClientPrincipal,
  pathname: string,
  read: ReviewRead,
  deps: QueryDeps = {},
): Promise<Result<ErrorReviewView>> {
  const port = deps.port ?? errorReviewGateway({ fetchImpl: deps.fetchImpl });
  const [page, access] = await Promise.all([
    port.page({
      status: read.status,
      limit: REVIEW_PAGE_SIZE,
      ...(read.ruleVersionId === null ? {} : { ruleVersionId: read.ruleVersionId }),
      ...(read.cursor === null ? {} : { cursor: read.cursor }),
    }),
    (deps.access ?? ((principal: ClientPrincipal) => rulebookWriteAccess({ session: principal })))(
      session,
    ),
  ]);
  if (!page.ok) return page;
  const versions = [
    ...new Set(
      page.value.items.filter((item) => item.status === "open").map((item) => item.ruleVersionId),
    ),
  ];
  const relations = await Promise.all(versions.map((id) => port.correctingRelations(id)));
  const offered = new Map<string, CorrectingVersion[]>();
  versions.forEach((id, index) => {
    const read = relations[index];
    offered.set(id, read?.ok === true ? correctingVersionsOf(read.value, id) : []);
  });
  return ok({
    read,
    groups: page.value.groups.map((group) => groupRow(group, pathname)),
    rows: page.value.items.map((item) => reviewRow(item, offered.get(item.ruleVersionId) ?? [])),
    nextHref:
      page.value.nextCursor === null ? null : reviewHref(pathname, read, page.value.nextCursor),
    firstHref: read.cursor === null ? null : reviewHref(pathname, read),
    access,
  });
}
