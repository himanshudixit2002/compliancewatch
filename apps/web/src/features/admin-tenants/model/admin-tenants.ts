import type { Tone } from "@compliancewatch/ui";
import type {
  AdminTenant,
  SubscriptionStatus,
  TenantKind,
  TenantStatus,
  TenantUser,
} from "@/entities/tenant/types";
import { REASON_MAX_LENGTH } from "@/entities/tenant/types";
import { roleLabel } from "@/entities/screen/mappers";
import { t, type MessageKey } from "@/shared/i18n";
import type { FieldErrors } from "@/shared/lib/action-state";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { humanise } from "@/shared/lib/humanise";
import { isUuid } from "@/shared/lib/identifiers";
import { withQuery } from "@/shared/lib/url";
import { USERS_FIELDS, USERS_REASON_MIN_LENGTH, type TenantUserRow } from "../ui/users-shared";

/**
 * The tenants console's model: every tenant as identity's admin listing serves it (its kind,
 * status, newest subscription and user counts), searched by name or id and read a page at a
 * time by the route's cursor; one tenant's summary; and its users, read only for a reason the
 * trail keeps (`tenant.users_read`).
 */
export const TENANT_QUERY = { search: "q", cursor: "cursor" } as const;

export { REASON_MAX_LENGTH, USERS_FIELDS, USERS_REASON_MIN_LENGTH };
export type { TenantUserRow };

export interface TenantsRead {
  search: string;
  cursor: string | null;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one.trim() : "";
}

/** The search (at most the route's 200 characters) and the cursor the address carries. */
export function readTenantsQuery(query: Query): TenantsRead {
  const cursor = first(query[TENANT_QUERY.cursor]);
  return {
    search: first(query[TENANT_QUERY.search]).slice(0, 200),
    cursor: cursor === "" || cursor.length > 512 ? null : cursor,
  };
}

export function tenantsHref(pathname: string, search: string, cursor?: string): string {
  const query: Record<string, string> = {};
  if (search !== "") query[TENANT_QUERY.search] = search;
  if (cursor !== undefined) query[TENANT_QUERY.cursor] = cursor;
  return Object.keys(query).length === 0 ? pathname : withQuery(pathname, query);
}

const KIND_LABEL: Readonly<Record<TenantKind, MessageKey>> = {
  business: "tenantKind.business",
  ca_firm: "tenantKind.ca_firm",
  internal: "tenantKind.internal",
};

const STATUS_LABEL: Readonly<Record<TenantStatus, MessageKey>> = {
  active: "adminTenants.status.active",
  deletion_requested: "adminTenants.status.deletionRequested",
  erased: "adminTenants.status.erased",
};

const STATUS_TONE: Readonly<Record<TenantStatus, Tone>> = {
  active: "success",
  deletion_requested: "warning",
  erased: "neutral",
};

const SUBSCRIPTION_TONE: Readonly<Record<SubscriptionStatus, Tone>> = {
  created: "info",
  active: "success",
  past_due: "danger",
  cancelled: "neutral",
};

export function tenantKindLabel(kind: TenantKind): string {
  return t(KIND_LABEL[kind]);
}

export function tenantStatusLabel(status: TenantStatus): string {
  return t(STATUS_LABEL[status]);
}

export function tenantStatusTone(status: TenantStatus): Tone {
  return STATUS_TONE[status];
}

export interface TenantRow {
  id: string;
  name: string;
  href: string;
  kind: TenantKind;
  kindLabel: string;
  status: TenantStatus;
  statusLabel: string;
  statusTone: Tone;
  /** The newest subscription's plan key, or null; shown as the service states it. */
  planKey: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  subscriptionLabel: string;
  subscriptionTone: Tone;
  users: number;
  activeUsers: number;
  created: string;
}

export function tenantRow(tenant: AdminTenant, href: (tenantId: string) => string): TenantRow {
  return {
    id: tenant.id,
    name: tenant.name,
    href: href(tenant.id),
    kind: tenant.kind,
    kindLabel: tenantKindLabel(tenant.kind),
    status: tenant.status,
    statusLabel: tenantStatusLabel(tenant.status),
    statusTone: tenantStatusTone(tenant.status),
    planKey: tenant.planKey,
    subscriptionStatus: tenant.subscriptionStatus,
    subscriptionLabel:
      tenant.subscriptionStatus === null
        ? t("adminTenants.noSubscription")
        : humanise(tenant.subscriptionStatus),
    subscriptionTone:
      tenant.subscriptionStatus === null ? "neutral" : SUBSCRIPTION_TONE[tenant.subscriptionStatus],
    users: tenant.users,
    activeUsers: tenant.activeUsers,
    created: formatDate(tenant.createdAt),
  };
}

/** A user as the panel shows it; the contact is identity's, shown to the admin who gave a reason. */
export function tenantUserRow(user: TenantUser): TenantUserRow {
  return {
    id: user.id,
    name: user.displayName,
    roles: user.roles.map(roleLabel).join(", "),
    status:
      user.status === "active" ? t("adminTenants.user.active") : t("adminTenants.user.disabled"),
    statusTone: user.status === "active" ? "success" : "neutral",
    contact: [user.email, user.phone].filter((value) => value !== "").join(" · "),
    created: formatDateTime(user.createdAt),
  };
}

export type ParsedUsersForm =
  { ok: true; tenantId: string; reason: string } | { ok: false; fieldErrors: FieldErrors };

/** The users read's form: the tenant, and a reason of 10 to 500 characters once trimmed. */
export function parseUsersForm(formData: FormData): ParsedUsersForm {
  const errors: Record<string, string[]> = {};
  const tenantId = String(formData.get(USERS_FIELDS.tenantId) ?? "")
    .trim()
    .toLowerCase();
  if (!isUuid(tenantId)) errors[USERS_FIELDS.tenantId] = [t("adminTenants.error.tenant")];
  const raw = formData.get(USERS_FIELDS.reason);
  const reason = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (reason.length < USERS_REASON_MIN_LENGTH) {
    errors[USERS_FIELDS.reason] = [
      t("adminTenants.error.reasonTooShort", { min: USERS_REASON_MIN_LENGTH }),
    ];
  } else if (reason.length > REASON_MAX_LENGTH) {
    errors[USERS_FIELDS.reason] = [
      t("adminTenants.error.reasonTooLong", { max: REASON_MAX_LENGTH }),
    ];
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return { ok: true, tenantId, reason };
}
