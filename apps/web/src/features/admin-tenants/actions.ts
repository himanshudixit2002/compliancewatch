"use server";

import { requireMfa, requireScreenSession } from "@/server/dal";
import { toActionState } from "@/server/result";
import { can } from "@/shared/config/permissions";
import { hrefFor, screenById } from "@/shared/config/screens";
import { t } from "@/shared/i18n";
import { actionSuccess, fieldFailure, type ActionState } from "@/shared/lib/action-state";
import { tenantsGateway } from "./gateway";
import { parseUsersForm, tenantUserRow } from "./model/admin-tenants";
import type { TenantUsersResult } from "./ui/users-shared";

/**
 * Reads a tenant's users for the regulatory team's admin: the tenant page's gate again, the
 * `admin.tenants.read` capability and a verified second factor, the reason's shape (10 to 500
 * characters), then identity's admin route with the reason as the `x-reason` header, which
 * identity writes to the tenant's audit trail as `tenant.users_read` with the admin and the
 * reason. Nothing is cached and nothing is kept here: the users are the action's answer, shown
 * once on the page that asked.
 */
const SCREEN = screenById("admin.tenant");

export async function readTenantUsers(
  _state: ActionState<TenantUsersResult>,
  formData: FormData,
): Promise<ActionState<TenantUsersResult>> {
  const tenantId = String(formData.get("tenant_id") ?? "");
  const session = await requireScreenSession(SCREEN, { tenantId });
  await requireMfa({ next: hrefFor(SCREEN, { tenantId }) });
  if (!can(session, "admin.tenants.read")) {
    throw new Error("admin.tenants.read is not in the screen's roles");
  }
  const parsed = parseUsersForm(formData);
  if (!parsed.ok) return fieldFailure(parsed.fieldErrors);
  const users = await tenantsGateway({ session }).users(parsed.tenantId, parsed.reason);
  if (!users.ok) return toActionState(users);
  return actionSuccess(
    { users: users.value.map(tenantUserRow), reason: parsed.reason },
    t("adminTenants.users.read", { count: users.value.length }),
  );
}
