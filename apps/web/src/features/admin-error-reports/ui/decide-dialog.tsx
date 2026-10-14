"use client";

import { useActionState, useId, useState } from "react";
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
  ErrorState,
  Field,
  Label,
  RadioGroup,
  RadioGroupItem,
  Select,
  Textarea,
  describedBy,
  toast,
} from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { fieldErrorOf, idleAction, type ActionState } from "@/shared/lib/action-state";
import { REVIEW_FIELDS, type DecisionResult, type OfferedVersion } from "./decide-shared";

export type DecideAction = (
  state: ActionState<DecisionResult>,
  formData: FormData,
) => Promise<ActionState<DecisionResult>>;

export interface DecideDialogProps {
  action: DecideAction;
  reportId: string;
  /** Names the report in the trigger's accessible name. */
  reportLabel: string;
  offered: readonly OfferedVersion[];
  notesMaxLength: number;
}

/**
 * Decides one report: confirmed, naming the version that corrects the reported one (offered
 * from the rulebook's `corrects` relations; without one the confirmation says what is missing
 * and the rulebook would refuse it anyway), or rejected, with the notes that say why. A refusal
 * keeps the dialog open with the rulebook's words; a success closes it and the page lists the
 * report under its new status.
 */
export function DecideDialog({
  action,
  reportId,
  reportLabel,
  offered,
  notesMaxLength,
}: DecideDialogProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<"confirmed" | "rejected">(
    offered.length > 0 ? "confirmed" : "rejected",
  );
  const [state, formAction, pending] = useActionState(
    async (previous: ActionState<DecisionResult>, formData: FormData) => {
      const next = await action(previous, formData);
      if (next.status === "ok") {
        setOpen(false);
        if (next.message) toast.success(next.message);
      }
      return next;
    },
    idleAction<DecisionResult>(),
  );
  const problem = state.status === "error" ? state.problem : undefined;
  const formErrors = state.status === "error" ? (state.formErrors ?? []) : [];
  const outcomeError = fieldErrorOf(state, REVIEW_FIELDS.outcome);
  const outcomeLabel = `${id}-outcome-label`;
  const outcomeErrorId = `${id}-outcome-error`;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          aria-label={t("adminErrorReports.decideLabel", { report: reportLabel })}
        >
          {t("adminErrorReports.decide")}
        </Button>
      </DialogTrigger>
      <DialogContent data-slot="decide-dialog">
        <form action={formAction} className="flex flex-col gap-4" data-slot="decide-form">
          <DialogHeader>
            <DialogTitle>{t("adminErrorReports.decideTitle")}</DialogTitle>
            <DialogDescription>{t("adminErrorReports.decideBody")}</DialogDescription>
          </DialogHeader>
          <input type="hidden" name={REVIEW_FIELDS.reportId} value={reportId} />
          {problem === undefined ? null : (
            <ErrorState
              title={problem.title}
              detail={problem.detail}
              correlationId={problem.correlationId || undefined}
            />
          )}
          {formErrors.length > 0 ? (
            <Banner tone="danger" title={t("adminErrorReports.refused")}>
              <ul>
                {formErrors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </Banner>
          ) : null}
          <div className="grid gap-2">
            <span id={outcomeLabel} className="text-sm font-medium text-fg">
              {t("adminErrorReports.outcome")}
            </span>
            <RadioGroup
              name={REVIEW_FIELDS.outcome}
              value={outcome}
              onValueChange={(value) =>
                setOutcome(value === "confirmed" ? "confirmed" : "rejected")
              }
              aria-labelledby={outcomeLabel}
              aria-describedby={describedBy(outcomeError ? outcomeErrorId : undefined)}
              aria-invalid={outcomeError ? true : undefined}
              className="gap-2"
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem id={`${id}-confirmed`} value="confirmed" />
                <Label htmlFor={`${id}-confirmed`}>
                  {t("adminErrorReports.outcome.confirmed")}
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem id={`${id}-rejected`} value="rejected" />
                <Label htmlFor={`${id}-rejected`}>{t("adminErrorReports.outcome.rejected")}</Label>
              </div>
            </RadioGroup>
            {outcomeError ? (
              <p id={outcomeErrorId} data-slot="field-error" className="text-sm text-danger">
                {outcomeError}
              </p>
            ) : null}
          </div>
          {outcome === "confirmed" ? (
            offered.length === 0 ? (
              <Banner
                tone="warning"
                title={t("adminErrorReports.noCorrectingTitle")}
                data-slot="no-correcting"
              >
                {t("adminErrorReports.noCorrectingBody")}
              </Banner>
            ) : (
              <Field
                id={`${id}-version`}
                label={t("adminErrorReports.correctingVersion")}
                description={t("adminErrorReports.correctingHelp")}
                required
                error={fieldErrorOf(state, REVIEW_FIELDS.correctingVersion)}
              >
                <Select
                  name={REVIEW_FIELDS.correctingVersion}
                  defaultValue={offered[0]?.ruleVersionId}
                  options={offered.map((version) => ({
                    value: version.ruleVersionId,
                    label: t("adminErrorReports.offeredVersion", {
                      id: version.ruleVersionId,
                      evidence: version.evidence,
                    }),
                  }))}
                />
              </Field>
            )
          ) : null}
          <Field
            id={`${id}-notes`}
            label={t("adminErrorReports.notes")}
            description={t("adminErrorReports.notesHelp", { max: notesMaxLength })}
            required={outcome === "rejected"}
            error={fieldErrorOf(state, REVIEW_FIELDS.notes)}
          >
            <Textarea
              name={REVIEW_FIELDS.notes}
              rows={4}
              maxLength={notesMaxLength}
              data-slot="decide-notes"
            />
          </Field>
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
              disabled={outcome === "confirmed" && offered.length === 0}
              data-slot="decide-submit"
            >
              {t("adminErrorReports.decideSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
