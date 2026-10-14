import type { identity } from "@compliancewatch/contracts/openapi";

/**
 * Tenants as the regulatory team's admin reads them on identity's admin routes: every tenant
 * with its kind, status, the plan and status of its newest subscription and its user counts
 * (`AdminTenantOut`), and one tenant's users with their roles, read for a reason the trail
 * keeps (`UsersOut`, the same shape the team page reads).
 */
type Schemas = identity.components["schemas"];

export type AdminTenantDto = Schemas["AdminTenantOut"];
export type AdminTenantPageDto = Schemas["Page_AdminTenantOut_"];
export type TenantUserDto = Schemas["UserOut"];
export type TenantUsersDto = Schemas["UsersOut"];
export type TenantKind = Schemas["TenantKind"];
export type TenantStatus = Schemas["TenantStatus"];
export type SubscriptionStatus = Schemas["SubscriptionStatus"];
export type TenantUserStatus = Schemas["UserStatus"];

export interface AdminTenant {
  id: string;
  kind: TenantKind;
  name: string;
  status: TenantStatus;
  createdAt: string;
  /** The newest subscription's plan; null without one. */
  planKey: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  /** Every user, disabled ones included, and the active ones. */
  users: number;
  activeUsers: number;
}

export interface AdminTenantPage {
  items: readonly AdminTenant[];
  nextCursor: string | null;
}

export interface TenantUser {
  id: string;
  displayName: string;
  email: string;
  phone: string;
  roles: readonly string[];
  status: TenantUserStatus;
  createdAt: string;
}

/** The header a read of a tenant's users carries, and its bounds (1 to 500 characters trimmed). */
export const REASON_HEADER = "x-reason";
export const REASON_MAX_LENGTH = 500;
