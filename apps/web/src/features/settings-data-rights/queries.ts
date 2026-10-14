import "server-only";

import { cache } from "react";
import type { DataRequest } from "@/entities/data-request/types";
import type { ClientContext, ClientPrincipal } from "@/server/api/services";
import { ok, type Result } from "@/server/result";
import { dataRightsGateway, type DataRightsPort } from "./gateway";
import {
  dataRequestRow,
  deletionNotice,
  newestFirst,
  openRequestOf,
  type DataRequestRow,
  type DeletionNotice,
} from "./model/data-rights";

export interface DataRightsView {
  rows: readonly DataRequestRow[];
  /** The open deletion, when there is one: the forms give way to its notice. */
  openDeletion: DeletionNotice | null;
  /** An export still owed, when there is one; a second is not asked for meanwhile. */
  openExport: DataRequestRow | null;
  /**
   * The tenant's name the deletion dialog asks for, or the tenant id when identity could not say
   * (header mode has no /me): the dialog names which.
   */
  confirmation: { kind: "name" | "id"; value: string };
}

export interface QueryDeps {
  fetchImpl?: ClientContext["fetchImpl"];
  port?: DataRightsPort;
}

/**
 * The tenant's requests, read once per request whoever asks (the page and the app shell both
 * do on a data rights visit): React's cache keys on the session object the request holds.
 */
const listRequests = cache(
  async (session: ClientPrincipal, deps: QueryDeps): Promise<Result<DataRequest[]>> =>
    (deps.port ?? dataRightsGateway({ session, fetchImpl: deps.fetchImpl })).list(),
);

export async function getDataRights(
  session: ClientPrincipal,
  exportHref: (requestId: string) => string,
  deps: QueryDeps = {},
): Promise<Result<DataRightsView>> {
  const port = deps.port ?? dataRightsGateway({ session, fetchImpl: deps.fetchImpl });
  const [requests, name] = await Promise.all([listRequests(session, deps), port.tenantName()]);
  if (!requests.ok) return requests;
  const openDeletion = openRequestOf(requests.value, "deletion");
  const openExport = openRequestOf(requests.value, "export");
  return ok({
    rows: newestFirst(requests.value).map((request) => dataRequestRow(request, exportHref)),
    openDeletion: openDeletion === undefined ? null : deletionNotice(openDeletion),
    openExport: openExport === undefined ? null : dataRequestRow(openExport, exportHref),
    confirmation: name.ok
      ? { kind: "name", value: name.value }
      : { kind: "id", value: session.tenantId },
  });
}

/**
 * The deletion the tenant asked for and still owes, for the app shell's banner; null when there
 * is none, and null too when identity could not be read (the shell shows pages, not failures).
 */
export async function getOpenDeletion(
  session: ClientPrincipal,
  deps: QueryDeps = {},
): Promise<DeletionNotice | null> {
  const requests = await listRequests(session, deps);
  if (!requests.ok) return null;
  const open = openRequestOf(requests.value, "deletion");
  return open === undefined ? null : deletionNotice(open);
}
