import "server-only";

import {
  adminTenantFromDto,
  adminTenantPageFromDto,
  reasonHeaderValue,
  tenantUsersFromDto,
} from "@/entities/tenant/mappers";
import type { AdminTenant, AdminTenantPage, TenantUser } from "@/entities/tenant/types";
import { REASON_MAX_LENGTH } from "@/entities/tenant/types";
import { call } from "@/server/api/client";
import { identityClient, type ClientContext, type IdentityClient } from "@/server/api/services";
import { uncachedRead } from "@/server/cache";
import { mapBody, type Result } from "@/server/result";

export interface TenantsQuery {
  search: string;
  cursor?: string;
  limit: number;
}

/** What the tenants console reads from identity's admin routes. */
export interface TenantsPort {
  page(query: TenantsQuery): Promise<Result<AdminTenantPage>>;
  one(tenantId: string): Promise<Result<AdminTenant>>;
  /** The tenant's users, for a reason sent as the x-reason header and written to its trail. */
  users(tenantId: string, reason: string): Promise<Result<TenantUser[]>>;
}

/**
 * Identity's admin routes over the typed client with the session's bearer: they answer an
 * admin of the internal tenant and nothing else outside header mode, and name no tenant
 * themselves (the admin's own tenant header goes along, as on every call made for a session).
 * Never cached: tenants sign up and ask for deletion outside this server.
 */
export class TenantsGateway implements TenantsPort {
  private readonly identity: IdentityClient;

  constructor(ctx: ClientContext) {
    this.identity = identityClient(ctx);
  }

  async page(query: TenantsQuery): Promise<Result<AdminTenantPage>> {
    const result = await call(
      this.identity.GET("/v1/identity/admin/tenants", {
        params: {
          query: {
            q: query.search,
            limit: query.limit,
            ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
          },
        },
        ...uncachedRead(),
      }),
    );
    return mapBody(result, adminTenantPageFromDto);
  }

  async one(tenantId: string): Promise<Result<AdminTenant>> {
    const result = await call(
      this.identity.GET("/v1/identity/admin/tenants/{tenant_id}", {
        params: { path: { tenant_id: tenantId } },
        ...uncachedRead(),
      }),
    );
    return mapBody(result, adminTenantFromDto);
  }

  async users(tenantId: string, reason: string): Promise<Result<TenantUser[]>> {
    const result = await call(
      this.identity.GET("/v1/identity/admin/tenants/{tenant_id}/users", {
        params: {
          path: { tenant_id: tenantId },
          header: { "x-reason": reasonHeaderValue(reason, REASON_MAX_LENGTH) },
        },
        ...uncachedRead(),
      }),
    );
    return mapBody(result, tenantUsersFromDto);
  }
}

export function tenantsGateway(ctx: ClientContext): TenantsGateway {
  return new TenantsGateway(ctx);
}
