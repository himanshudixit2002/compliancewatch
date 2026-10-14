import type { AdminTenantDto, TenantUserDto } from "@/entities/tenant/types";

/** Identity admin tenant bodies for unit tests, synthetic and dated in 2000. */
export const ADMIN_TENANT_ID = "00000000-0000-4000-8000-0000000000aa";

export function adminTenantDto(overrides: Partial<AdminTenantDto> = {}): AdminTenantDto {
  return {
    id: ADMIN_TENANT_ID,
    kind: "business",
    name: "Example business",
    status: "active",
    created_at: "2000-01-05T06:30:00Z",
    plan_key: "owner_monthly",
    subscription_status: "active",
    users: 3,
    active_users: 2,
    ...overrides,
  };
}

export function tenantUserDto(overrides: Partial<TenantUserDto> = {}): TenantUserDto {
  return {
    id: "00000000-0000-4000-8000-0000000000ab",
    tenant_id: ADMIN_TENANT_ID,
    email: "owner@example.com",
    phone: "+910000000001",
    display_name: "Example owner",
    roles: ["owner"],
    status: "active",
    session_version: 1,
    created_at: "2000-01-05T06:30:00Z",
    updated_at: "2000-01-05T06:30:00Z",
    ...overrides,
  };
}
