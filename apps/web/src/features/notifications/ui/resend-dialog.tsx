"use client";

import { useId, useRef, useState } from "react";
import { Banner, Button, ConfirmDialog, Field, Input, Textarea, toast } from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { fieldErrorOf } from "@/shared/lib/action-state";
import { IDEMPOTENCY_KEY_FIELD } from "@/shared/lib/idempotency";
import {
  WriteOutcome,
  idempotencyKeyFor,
  useWriteAction,
  type WriteAction,
} from "@/shared/ui/write-outcome";
import {
  RESEND_FIELDS,
  RESEND_REASON_MIN_LENGTH,
  RESEND_RECIPIENT_MAX_LENGTH,
  type ResendResult,
} from "./resend-shared";

export interface ResendDialogProps {
  action: WriteAction<ResendResult>;
  tenantId: string;
  notificationId: string;
  /** The notification's masked address, so the admin knows which one a recipient must match. */
  maskedAddress: string;
  /** The Idempotency-Key this render minted; the dialog keeps the one it first sent. */
  idempotencyKey: string;
}

/**
 * Queues a failed notification again: a reason (ten characters or more, written to the
 * tenant's audit trail as notification.resent) and, when the admin wants to be sure of the
 * address, the recipient it must match. The request carries the Idempotency-Key the page minted
 * and keeps it for a retry after a lost answer, so a double submit queues one send; the answer
 * (the notification's state now, a replay said in words) shows under the record.
 */
export function ResendDialog({
  action,
  tenantId,
  notificationId,
  maskedAddress,
  idempotencyKey,
}: ResendDialogProps) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { attempt, send, pending, outcomeRef } = useWriteAction<ResendResult>(
    async (state, formData) => {
      const next = await action(state, formData);
      if (next.status === "ok") {
        setOpen(false);
        setReason("");
        if (next.message) toast.success(next.message);
      }
      return next;
    },
  );
  const key = idempotencyKeyFor(attempt, idempotencyKey, () => false);
  const ready = reason.trim().length >= RESEND_REASON_MIN_LENGTH;
  const submit = () => {
    const form = formRef.current;
    if (form === null || !ready) return;
    send(new FormData(form));
  };
  const { last } = attempt;
  return (
    <div className="flex flex-col gap-3" data-slot="resend">
      <p className="text-sm text-fg-muted">{t("adminNotifications.resend.intro")}</p>
      <div>
        <ConfirmDialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setReason("");
          }}
          trigger={
            <Button variant="secondary" data-slot="resend-open">
              {t("adminNotifications.resend.open")}
            </Button>
          }
          title={t("adminNotifications.resend.title")}
          description={t("adminNotifications.resend.body", { address: maskedAddress })}
          confirmLabel={t("adminNotifications.resend.confirm")}
          cancelLabel={t("common.cancel")}
          pending={pending}
          confirmDisabled={!ready}
          onConfirm={submit}
        >
          <form
            ref={formRef}
            data-slot="resend-form"
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <input type="hidden" name={RESEND_FIELDS.tenantId} value={tenantId} />
            <input type="hidden" name={RESEND_FIELDS.notificationId} value={notificationId} />
            <input type="hidden" name={IDEMPOTENCY_KEY_FIELD} value={key} />
            <Field
              id={`${id}-reason`}
              label={t("adminNotifications.resend.reason")}
              required
              description={t("adminNotifications.resend.reasonHelp", {
                min: RESEND_REASON_MIN_LENGTH,
              })}
              error={fieldErrorOf(last, RESEND_FIELDS.reason)}
            >
              <Textarea
                name={RESEND_FIELDS.reason}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                data-slot="resend-reason"
              />
            </Field>
            <Field
              id={`${id}-recipient`}
              label={t("adminNotifications.resend.recipient")}
              description={t("adminNotifications.resend.recipientHelp")}
              error={fieldErrorOf(last, RESEND_FIELDS.recipient)}
            >
              <Input
                name={RESEND_FIELDS.recipient}
                maxLength={RESEND_RECIPIENT_MAX_LENGTH}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Banner tone="info" title={t("adminNotifications.resend.auditTitle")}>
              {t("adminNotifications.resend.auditBody")}
            </Banner>
          </form>
        </ConfirmDialog>
      </div>
      <WriteOutcome
        attempt={attempt}
        pending={pending}
        onResend={send}
        outcomeRef={outcomeRef}
        slot="resend-outcome"
        fieldNames={[RESEND_FIELDS.reason, RESEND_FIELDS.recipient]}
        renderValue={(value) => (
          <span data-slot="resend-done" data-state={value.state}>
            {value.message} {t("adminNotifications.resend.auditNote")}
          </span>
        )}
      />
    </div>
  );
}
