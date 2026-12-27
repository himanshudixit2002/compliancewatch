/**
 * What the resend dialog (a client component, which imports its own directory only) and its
 * server action share: the form's field names, the reason's bounds and the answer's shape.
 */
export const RESEND_FIELDS = {
  tenantId: "tenant_id",
  notificationId: "notification_id",
  reason: "reason",
  recipient: "recipient",
} as const;

export const RESEND_REASON_MIN_LENGTH = 10;
export const RESEND_REASON_MAX_LENGTH = 2000;
export const RESEND_RECIPIENT_MAX_LENGTH = 254;

/** What a resend answered: the notification's state now, and whether it was a replay. */
export interface ResendResult {
  message: string;
  replayed: boolean;
  state: string;
  stateLabel: string;
}
