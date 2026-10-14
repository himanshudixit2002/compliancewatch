import "server-only";

import type { ClientContext, ClientPrincipal } from "@/server/api/services";
import { ok, type Result } from "@/server/result";
import { tenantsGateway, type TenantsPort } from "./gateway";
import { tenantRow, tenantsHref, type TenantRow, type TenantsRead } from "./model/admin-tenants";

export const TENANTS_PAGE_SIZE = 50;

export interface TenantsView {
  read: TenantsRead;
  rows: readonly TenantRow[];
  nextHref: string | null;
  firstHref: string | null;
}

export interface QueryDeps {
  fetchImpl?: ClientContext["fetchImpl"];
  port?: TenantsPort;
}

/** One page of tenants for the search the address carries, each linked to its own page. */
export async function getTenants(
  session: ClientPrincipal,
  pathname: string,
  read: TenantsRead,
  href: (tenantId: string) => string,
  deps: QueryDeps = {},
): Promise<Result<TenantsView>> {
  const port = deps.port ?? tenantsGateway({ session, fetchImpl: deps.fetchImpl });
  const page = await port.page({
    search: read.search,
    limit: TENANTS_PAGE_SIZE,
    ...(read.cursor === null ? {} : { cursor: read.cursor }),
  });
  if (!page.ok) return page;
  return ok({
    read,
    rows: page.value.items.map((tenant) => tenantRow(tenant, href)),
    nextHref:
      page.value.nextCursor === null
        ? null
        : tenantsHref(pathname, read.search, page.value.nextCursor),
    firstHref: read.cursor === null ? null : tenantsHref(pathname, read.search),
  });
}

/** One tenant's summary; its users are read by the page's action, for a reason. */
export async function getTenant(
  session: ClientPrincipal,
  tenantId: string,
  deps: QueryDeps = {},
): Promise<Result<TenantRow>> {
  const port = deps.port ?? tenantsGateway({ session, fetchImpl: deps.fetchImpl });
  const tenant = await port.one(tenantId);
  if (!tenant.ok) return tenant;
  return ok(tenantRow(tenant.value, () => ""));
}
