import { describe, expect, it } from "vitest";
import { adminTenantFromDto, adminTenantPageFromDto } from "@/entities/tenant/mappers";
import { err, ok, webError } from "@/server/result";
import { ADMIN_TENANT_ID, adminTenantDto } from "@/test/tenant-fixture";
import type { TenantsPort, TenantsQuery } from "./gateway";
import { readTenantsQuery } from "./model/admin-tenants";
import { getTenant, getTenants } from "./queries";

const SESSION = {
  userId: "00000000-0000-4000-8000-0000000000ab",
  tenantId: "00000000-0000-4000-8000-00000000000e",
  tenantKind: "internal" as const,
  roles: ["admin" as const],
};

function port(sent: TenantsQuery[] = []): TenantsPort {
  return {
    page: async (query) => {
      sent.push(query);
      return ok(adminTenantPageFromDto({ items: [adminTenantDto()], next_cursor: "c2" }));
    },
    one: async () => ok(adminTenantFromDto(adminTenantDto())),
    users: async () => ok([]),
  };
}

describe("getTenants and getTenant", () => {
  it("reads one page for the search and links the pages and each tenant", async () => {
    const sent: TenantsQuery[] = [];
    const view = await getTenants(
      SESSION,
      "/admin/tenants",
      readTenantsQuery({ q: "Example", cursor: "c1" }),
      (id) => `/admin/tenants/${id}`,
      {
        port: port(sent),
      },
    );
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(sent[0]).toEqual({ search: "Example", limit: 50, cursor: "c1" });
    expect(view.value.rows[0]?.href).toBe(`/admin/tenants/${ADMIN_TENANT_ID}`);
    expect(view.value.nextHref).toBe("/admin/tenants?q=Example&cursor=c2");
    expect(view.value.firstHref).toBe("/admin/tenants?q=Example");
    const one = await getTenant(SESSION, ADMIN_TENANT_ID, { port: port() });
    expect(one.ok && one.value.name).toBe("Example business");
  });

  it("passes identity's refusal on", async () => {
    const refusing: TenantsPort = {
      page: async () => err(webError("forbidden", "test", "Refused")),
      one: async () => err(webError("not_found", "test", "No tenant")),
      users: async () => ok([]),
    };
    expect(
      (
        await getTenants(SESSION, "/admin/tenants", readTenantsQuery({}), () => "", {
          port: refusing,
        })
      ).ok,
    ).toBe(false);
    const one = await getTenant(SESSION, ADMIN_TENANT_ID, { port: refusing });
    expect(!one.ok && one.error.kind).toBe("not_found");
  });
});
