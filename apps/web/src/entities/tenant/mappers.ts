import type {
  AdminTenant,
  AdminTenantDto,
  AdminTenantPage,
  AdminTenantPageDto,
  TenantUser,
  TenantUserDto,
  TenantUsersDto,
} from "./types";

export function adminTenantFromDto(dto: AdminTenantDto): AdminTenant {
  return {
    id: dto.id,
    kind: dto.kind,
    name: dto.name,
    status: dto.status,
    createdAt: dto.created_at,
    planKey: dto.plan_key,
    subscriptionStatus: dto.subscription_status,
    users: dto.users,
    activeUsers: dto.active_users,
  };
}

export function adminTenantPageFromDto(dto: AdminTenantPageDto): AdminTenantPage {
  return { items: dto.items.map(adminTenantFromDto), nextCursor: dto.next_cursor };
}

export function tenantUserFromDto(dto: TenantUserDto): TenantUser {
  return {
    id: dto.id,
    displayName: dto.display_name,
    email: dto.email,
    phone: dto.phone,
    roles: [...dto.roles],
    status: dto.status,
    createdAt: dto.created_at,
  };
}

export function tenantUsersFromDto(dto: TenantUsersDto): TenantUser[] {
  return dto.items.map(tenantUserFromDto);
}

/**
 * A reason as a header value: trimmed, every line break and control character a space, cut to
 * the route's limit by code point. The route trims again and refuses a blank one.
 */
export function reasonHeaderValue(reason: string, maxLength: number): string {
  const flat = reason
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(flat).slice(0, maxLength).join("");
}
