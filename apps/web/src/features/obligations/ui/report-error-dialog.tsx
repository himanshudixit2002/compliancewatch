"use client";

import { useId, useState } from "react";
import {
  Banner,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  Select,
  Textarea,
  toast,
} from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { fieldErrorOf } from "@/shared/lib/action-state";
import { IDEMPOTENCY_KEY_FIELD } from "@/shared/lib/idempotency";
import {
  WriteOutcome,
  idempotencyKeyFor,
  useWriteAction,
  type WriteAction,
} from "@/shared/ui/write-outcome";
import { DESCRIPTION_MAX_LENGTH, REPORT_FIELDS, type ReportResult } from "./report-error-shared";

export interface ReportErrorDialogProps {
  action: WriteAction<ReportResult>;
  businessId: string;
  obligationId: string;
  /** The Idempotency-Key this render minted; the dialog keeps the one it first sent. */
  idempotencyKey: string;
  categories: readonly { value: string; label: string }[];
}

/**
 * Reports an error in the obligation to the regulatory team: a category from the contract's
 * list and a description of up to 2,000 characters, with the warning that the description
 * leaves the service masked for personal identifiers but is kept as written for the tenant.
 * The request carries the Idempotency-Key the page minted and keeps it for a retry after a lost
 * answer, so a double submit records one report; the answer (a replay said in words) shows
 * under the form, and a success closes the dialog.
 */
export function ReportErrorDialog({
  action,
  businessId,
  obligationId,
  idempotencyKey,
  categories,
}: ReportErrorDialogProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const { attempt, send, pending, outcomeRef } = useWriteAction<ReportResult>(
    async (state, formData) => {
      const next = await action(state, formData);
      if (next.status === "ok") {
        setOpen(false);
        setDescription("");
        if (next.message) toast.success(next.message);
      }
      return next;
    },
  );
  const key = idempotencyKeyFor(attempt, idempotencyKey, () => false);
  const { last } = attempt;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" data-slot="report-error-open">
          {t("reportError.open")}
        </Button>
      </DialogTrigger>
      <DialogContent data-slot="report-error-dialog">
        <form
          action={send}
          data-slot="report-error-form"
          className="flex flex-col gap-4"
          aria-label={t("reportError.formLabel")}
        >
          <DialogHeader>
            <DialogTitle>{t("reportError.title")}</DialogTitle>
            <DialogDescription>{t("reportError.body")}</DialogDescription>
          </DialogHeader>
          <input type="hidden" name={REPORT_FIELDS.businessId} value={businessId} />
          <input type="hidden" name={REPORT_FIELDS.obligationId} value={obligationId} />
          <input type="hidden" name={IDEMPOTENCY_KEY_FIELD} value={key} />
          <Field
            id={`${id}-category`}
            label={t("reportError.category")}
            required
            error={fieldErrorOf(last, REPORT_FIELDS.category)}
          >
            <Select
              name={REPORT_FIELDS.category}
              options={categories}
              defaultValue={categories[0]?.value}
            />
          </Field>
          <Field
            id={`${id}-description`}
            label={t("reportError.description")}
            required
            description={t("reportError.descriptionHelp", {
              count: description.trim().length,
              max: DESCRIPTION_MAX_LENGTH,
            })}
            error={fieldErrorOf(last, REPORT_FIELDS.description)}
          >
            <Textarea
              name={REPORT_FIELDS.description}
              rows={5}
              maxLength={DESCRIPTION_MAX_LENGTH}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              data-slot="report-description"
            />
          </Field>
          <Banner tone="warning" title={t("reportError.piiTitle")} data-slot="report-pii">
            {t("reportError.piiBody")}
          </Banner>
          <WriteOutcome
            attempt={attempt}
            pending={pending}
            onResend={send}
            outcomeRef={outcomeRef}
            slot="report-error-outcome"
            fieldNames={[REPORT_FIELDS.category, REPORT_FIELDS.description]}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              loading={pending}
              disabled={description.trim().length === 0}
              data-slot="report-error-submit"
            >
              {t("reportError.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
