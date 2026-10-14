/**
 * What the users panel (a client component, which imports its own directory only) and the
 * server action share: the form's field names, the reason's bounds and the action's answer.
 */
export const USERS_FIELDS = { tenantId: "tenant_id", reason: "reason" } as const;

export const USERS_REASON_MIN_LENGTH = 10;
export const USERS_REASON_MAX_LENGTH = 500;

export interface TenantUserRow {
  id: string;
  name: string;
  roles: string;
  status: string;
  statusTone: "success" | "neutral";
  contact: string;
  created: string;
}

export interface TenantUsersResult {
  users: readonly TenantUserRow[];
  /** The reason as sent, so the page can say what the trail now holds. */
  reason: string;
}
