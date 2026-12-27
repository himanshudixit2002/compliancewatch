"use server";

import { idempotencyHeaders } from "@/server/api/idempotency";
import { afterMutation } from "@/server/cache";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { isProblem, toActionState } from "@/server/result";
import { can } from "@/shared/config/permissions";
import { hrefFor, screenById } from "@/shared/config/screens";
import { t } from "@/shared/i18n";
import {
  actionFailure,
  actionSuccess,
  fieldFailure,
  type ActionState,
} from "@/shared/lib/action-state";
import { isUuid } from "@/shared/lib/identifiers";
import { withQuery } from "@/shared/lib/url";
import { notificationsGateway } from "./gateway";
import { deliveryLabel } from "./model/notifications";
import {
  RESEND_FIELDS,
  RESEND_REASON_MAX_LENGTH,
  RESEND_REASON_MIN_LENGTH,
  RESEND_RECIPIENT_MAX_LENGTH,
  type ResendResult,
} from "./ui/resend-shared";

/**
 * Queues a notification that failed for good again, for the regulatory team's admin: the
 * notification page's gate again, the `admin.notifications.resend` capability and a verified
 * second factor, the form's shape (a reason of 10 to 2,000 characters, an optional recipient
 * that must be the notification's own address), then the hardened route with the Idempotency-Key
 * the dialog carries, naming the tenant in `x-tenant-id` beside the admin's bearer (M3-8). The
 * service writes `notification.resent` to the tenant's trail with the reason. Its refusals are
 * said in words: 409 `notification-resend-not-allowed` (only a failed one is resent), 422
 * `notification-resend-recipient-mismatch` on the recipient field.
 */
const SCREEN = screenById("admin.notification");

const NOT_ALLOWED = "notification-resend-not-allowed";
const RECIPIENT_MISMATCH = "notification-resend-recipient-mismatch";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function resendNotification(
  _state: ActionState<ResendResult>,
  formData: FormData,
): Promise<ActionState<ResendResult>> {
  const notificationId = text(formData, RESEND_FIELDS.notificationId);
  const tenantId = text(formData, RESEND_FIELDS.tenantId).toLowerCase();
  const session = await requireScreenSession(SCREEN, { notificationId });
  await requireMfa({ next: withQuery(hrefFor(SCREEN, { notificationId }), { tenant: tenantId }) });
  if (!can(session, "admin.notifications.resend"))
    return actionFailure(t("adminNotifications.resend.role"));
  if (!isUuid(notificationId) || !isUuid(tenantId)) {
    return fieldFailure({
      [RESEND_FIELDS.notificationId]: [t("adminNotifications.resend.badIds")],
    });
  }
  const errors: Record<string, string[]> = {};
  const reason = text(formData, RESEND_FIELDS.reason).replace(/\s+/g, " ");
  if (reason.length < RESEND_REASON_MIN_LENGTH) {
    errors[RESEND_FIELDS.reason] = [
      t("adminNotifications.resend.reasonTooShort", { min: RESEND_REASON_MIN_LENGTH }),
    ];
  } else if (reason.length > RESEND_REASON_MAX_LENGTH) {
    errors[RESEND_FIELDS.reason] = [
      t("adminNotifications.resend.reasonTooLong", { max: RESEND_REASON_MAX_LENGTH }),
    ];
  }
  const recipient = text(formData, RESEND_FIELDS.recipient);
  if (recipient.length > RESEND_RECIPIENT_MAX_LENGTH) {
    errors[RESEND_FIELDS.recipient] = [
      t("adminNotifications.resend.recipientTooLong", { max: RESEND_RECIPIENT_MAX_LENGTH }),
    ];
  }
  if (Object.keys(errors).length > 0) return fieldFailure(errors);
  const result = await notificationsGateway({ session, tenantId }).resend(
    notificationId,
    { reason, ...(recipient === "" ? {} : { recipient }) },
    idempotencyHeaders(formData, "notification.resend"),
  );
  if (!result.ok) {
    if (isProblem(result.error, NOT_ALLOWED)) {
      return actionFailure(
        result.error.problem?.detail ?? t("adminNotifications.resend.notAllowed"),
      );
    }
    if (isProblem(result.error, RECIPIENT_MISMATCH)) {
      return fieldFailure({
        [RESEND_FIELDS.recipient]: [
          result.error.problem?.detail ?? t("adminNotifications.resend.recipientMismatch"),
        ],
      });
    }
    return toActionState(result);
  }
  afterMutation({ paths: [hrefFor(SCREEN, { notificationId })] });
  const { value, replayed } = result.value;
  const stateLabel = deliveryLabel(value.state);
  const message = replayed
    ? `${t("adminNotifications.resend.done", { state: stateLabel })} ${t("adminNotifications.resend.replayed")}`
    : t("adminNotifications.resend.done", { state: stateLabel });
  return actionSuccess({ message, replayed, state: value.state, stateLabel }, message);
}
