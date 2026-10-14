"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { Banner, Button, ErrorState, Field, Textarea, toast } from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { fieldErrorOf, idleAction, type ActionState } from "@/shared/lib/action-state";

export type ExportAction = (state: ActionState, formData: FormData) => Promise<ActionState>;

export interface ExportRequestProps {
  action: ExportAction;
  fields: { kind: string; reason: string };
  reasonMaxLength: number;
}

/**
 * Asks identity for a copy of the tenant's data: an optional reason, kept on the request. The
 * answer is announced and the page lists the request; a refusal is shown under the form.
 */
export function ExportRequest({ action, fields, reasonMaxLength }: ExportRequestProps) {
  const id = useId();
  const [state, formAction, pending] = useActionState(
    async (previous: ActionState, formData: FormData): Promise<ActionState> => {
      const next = await action(previous, formData);
      if (next.status === "ok" && next.message) toast.success(next.message);
      return next;
    },
    idleAction(),
  );
  const outcomeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "error") outcomeRef.current?.focus();
  }, [state]);
  const problem = state.status === "error" ? state.problem : undefined;
  const formErrors = state.status === "error" ? (state.formErrors ?? []) : [];
  return (
    <form action={formAction} data-slot="export-request" className="flex flex-col gap-3">
      <input type="hidden" name={fields.kind} value="export" />
      <div ref={outcomeRef} tabIndex={-1} className="flex flex-col gap-2 outline-none">
        {problem === undefined ? null : (
          <ErrorState
            title={problem.title}
            detail={problem.detail}
            correlationId={problem.correlationId || undefined}
          />
        )}
        {formErrors.length > 0 ? (
          <Banner tone="danger" title={t("dataRights.refused")}>
            <ul>
              {formErrors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </Banner>
        ) : null}
      </div>
      <Field
        id={`${id}-reason`}
        label={t("dataRights.export.reason")}
        description={t("dataRights.export.reasonHelp", { max: reasonMaxLength })}
        error={fieldErrorOf(state, fields.reason)}
      >
        <Textarea name={fields.reason} rows={2} maxLength={reasonMaxLength} />
      </Field>
      <div>
        <Button type="submit" variant="secondary" loading={pending} data-slot="export-submit">
          {t("dataRights.export.submit")}
        </Button>
      </div>
    </form>
  );
}
