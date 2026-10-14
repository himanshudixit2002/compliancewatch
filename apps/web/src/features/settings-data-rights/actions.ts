"use server";

import { TENANT_DELETING } from "@/entities/data-request/types";
import { afterMutation } from "@/server/cache";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { toActionState } from "@/server/result";
import { can } from "@/shared/config/permissions";
import { hrefFor, screenById } from "@/shared/config/screens";
import { t } from "@/shared/i18n";
import { actionSuccess, fieldFailure, type ActionState } from "@/shared/lib/action-state";
import { dataRightsGateway } from "./gateway";
import {
  deletionNotice,
  parseDeletionForm,
  parseExportForm,
  type DeletionNotice,
} from "./model/data-rights";

/**
 * The data rights page's writes: ask for a copy of the tenant's data, or for its deletion.
 * Each runs the screen's gate again (the proxy is not on an action's path), needs the
 * `data_rights.manage` capability and a verified second factor, and sends the session's bearer
 * to identity, which decides. A deletion is asked for only with the tenant's name typed back
 * (compared with what identity says, or with the tenant id where /me cannot be read) and a
 * reason, since nothing undoes it: identity shuts the tenant out of sign-in at once, and the
 * next render of the app shell shows the deletion's notice. A tenant already being deleted is
 * refused by identity (403 identity-tenant-deleting), which the form says in words.
 */
const SCREEN = screenById("owner.settings.data-rights");

async function gate() {
  const next = hrefFor(SCREEN);
  const session = await requireScreenSession(SCREEN);
  await requireMfa({ next });
  if (!can(session, "data_rights.manage")) {
    throw new Error("data_rights.manage is not in the screen's roles");
  }
  return session;
}

function refresh(): void {
  afterMutation({ paths: [hrefFor(SCREEN)] });
}

function withDeleting<T>(state: ActionState<T>): ActionState<T> {
  if (state.status === "error" && state.problem?.type.endsWith(`:${TENANT_DELETING}`)) {
    return { ...state, formErrors: [t("dataRights.error.deleting")] };
  }
  return state;
}

export async function requestExport(_state: ActionState, formData: FormData): Promise<ActionState> {
  const session = await gate();
  const parsed = parseExportForm(formData);
  if (!parsed.ok) return fieldFailure(parsed.fieldErrors);
  const made = await dataRightsGateway({ session }).create({
    kind: "export",
    reason: parsed.reason,
  });
  if (!made.ok) return withDeleting(toActionState<undefined>({ ok: false, error: made.error }));
  refresh();
  return actionSuccess(undefined, t("dataRights.export.requested"));
}

export async function requestDeletion(
  _state: ActionState<DeletionNotice>,
  formData: FormData,
): Promise<ActionState<DeletionNotice>> {
  const session = await gate();
  const gateway = dataRightsGateway({ session });
  // The name is read again here: the form's own copy of it is never trusted.
  const name = await gateway.tenantName();
  const expected = name.ok ? name.value : session.tenantId;
  const parsed = parseDeletionForm(formData, expected);
  if (!parsed.ok) return fieldFailure(parsed.fieldErrors);
  const made = await gateway.create({ kind: "deletion", reason: parsed.reason });
  if (!made.ok)
    return withDeleting(toActionState<DeletionNotice>({ ok: false, error: made.error }));
  refresh();
  return actionSuccess(deletionNotice(made.value), t("dataRights.deletion.requested"));
}
