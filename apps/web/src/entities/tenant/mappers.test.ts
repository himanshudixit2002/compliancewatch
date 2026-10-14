import { describe, expect, it } from "vitest";
import { adminTenantDto, tenantUserDto } from "@/test/tenant-fixture";
import {
  adminTenantFromDto,
  adminTenantPageFromDto,
  reasonHeaderValue,
  tenantUsersFromDto,
} from "./mappers";

describe("tenant mappers", () => {
  it("maps a tenant, a page and the users", () => {
    const tenant = adminTenantFromDto(
      adminTenantDto({ plan_key: null, subscription_status: null }),
    );
    expect(tenant.name).toBe("Example business");
    expect(tenant.planKey).toBeNull();
    expect(tenant.activeUsers).toBe(2);
    const page = adminTenantPageFromDto({ items: [adminTenantDto()], next_cursor: "c2" });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe("c2");
    const users = tenantUsersFromDto({ items: [tenantUserDto()] });
    expect(users[0]).toMatchObject({
      displayName: "Example owner",
      roles: ["owner"],
      status: "active",
    });
  });

  it("flattens a reason into one header line within the route's limit", () => {
    expect(reasonHeaderValue("  Support case\n#12  \r\n(review) ", 500)).toBe(
      "Support case #12 (review)",
    );
    expect(reasonHeaderValue("x".repeat(600), 500)).toHaveLength(500);
    expect(reasonHeaderValue("\n\t", 500)).toBe("");
  });
});
