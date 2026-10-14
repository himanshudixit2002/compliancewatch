import { describe, expect, it } from "vitest";
import { adminTenantFromDto, tenantUserFromDto } from "@/entities/tenant/mappers";
import { ADMIN_TENANT_ID, adminTenantDto, tenantUserDto } from "@/test/tenant-fixture";
import {
  parseUsersForm,
  readTenantsQuery,
  tenantRow,
  tenantUserRow,
  tenantsHref,
} from "./admin-tenants";

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

describe("readTenantsQuery and tenantsHref", () => {
  it("reads the search (cut to 200 characters) and the cursor, and builds the addresses", () => {
    expect(readTenantsQuery({})).toEqual({ search: "", cursor: null });
    expect(readTenantsQuery({ q: "  Example ", cursor: "c1" })).toEqual({
      search: "Example",
      cursor: "c1",
    });
    expect(readTenantsQuery({ q: "x".repeat(250) }).search).toHaveLength(200);
    expect(tenantsHref("/admin/tenants", "")).toBe("/admin/tenants");
    expect(tenantsHref("/admin/tenants", "Example firm", "c2")).toBe(
      "/admin/tenants?q=Example+firm&cursor=c2",
    );
  });
});

describe("the rows", () => {
  it("words a tenant with its plan, subscription and counts", () => {
    const row = tenantRow(adminTenantFromDto(adminTenantDto()), (id) => `/admin/tenants/${id}`);
    expect(row.href).toBe(`/admin/tenants/${ADMIN_TENANT_ID}`);
    expect(row.kindLabel).toBe("Business");
    expect(row.statusLabel).toBe("Active");
    expect(row.planKey).toBe("owner_monthly");
    expect(row.subscriptionLabel).toBe("Active");
    expect(row.subscriptionTone).toBe("success");
    expect(row.created).toBe("5 Jan 2000");
    const free = tenantRow(
      adminTenantFromDto(
        adminTenantDto({ plan_key: null, subscription_status: null, status: "deletion_requested" }),
      ),
      () => "",
    );
    expect(free.planKey).toBeNull();
    expect(free.subscriptionLabel).toBe("None");
    expect(free.statusTone).toBe("warning");
  });

  it("words a user with their roles, status and contact", () => {
    const user = tenantUserRow(
      tenantUserFromDto(tenantUserDto({ roles: ["owner", "staff"], phone: "" })),
    );
    expect(user.roles).toBe("Owner, Staff");
    expect(user.status).toBe("Active");
    expect(user.contact).toBe("owner@example.com");
    expect(tenantUserRow(tenantUserFromDto(tenantUserDto({ status: "disabled" }))).statusTone).toBe(
      "neutral",
    );
  });
});

describe("parseUsersForm", () => {
  it("needs the tenant and a reason of 10 to 500 characters, flattened", () => {
    expect(
      parseUsersForm(
        form({ tenant_id: ADMIN_TENANT_ID.toUpperCase(), reason: " Support\ncase  12 " }),
      ),
    ).toEqual({
      ok: true,
      tenantId: ADMIN_TENANT_ID,
      reason: "Support case 12",
    });
    const refused = parseUsersForm(form({ tenant_id: "nope", reason: "short" }));
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.fieldErrors.tenant_id?.[0]).toBe("The form named no tenant.");
      expect(refused.fieldErrors.reason?.[0]).toBe("Enter at least 10 characters.");
    }
    const long = parseUsersForm(form({ tenant_id: ADMIN_TENANT_ID, reason: "x".repeat(501) }));
    expect(long.ok).toBe(false);
  });
});
