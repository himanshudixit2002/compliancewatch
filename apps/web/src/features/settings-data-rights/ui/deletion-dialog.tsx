"use client";

import { startTransition, useActionState, useId, useRef, useState } from "react";
import {
  Banner,
  ConfirmDialog,
  Button,
  ErrorState,
  Field,
  Input,
  Textarea,
  toast,
} from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { fieldErrorOf, idleAction, type ActionState } from "@/shared/lib/action-state";
import type { DeletionNotice } from "./deletion-shared";

export type DeletionAction = (
  state: ActionState<DeletionNotice>,
  formData: FormData,
) => Promise<ActionState<DeletionNotice>>;

export interface DeletionDialogProps {
  action: DeletionAction;
  fields: { kind: string; reason: string; confirmName: string };
  /** What the person types back: the tenant's name, or its id where identity could not say. */
  confirmation: { kind: "name" | "id"; value: string };
  reasonMinLength: number;
  reasonMaxLength: number;
}

/**
 * Asks identity to delete the tenant's data. The dialog says what follows (sign-in refused at
 * once, every service erasing the tenant within 30 days, consent records pseudonymised, the
 * audit trail kept), and sends only once the tenant's name is typed back as shown and a reason
 * of ten characters or more is given; the action checks both again. A refusal keeps the dialog
 * open with identity's words; a success closes it and the page shows the request.
 */
export function DeletionDialog({
  action,
  fields,
  confirmation,
  reasonMinLength,
  reasonMaxLength,
}: DeletionDialogProps) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [state, dispatch, pending] = useActionState(
    async (
      previous: ActionState<DeletionNotice>,
      formData: FormData,
    ): Promise<ActionState<DeletionNotice>> => {
      const next = await action(previous, formData);
      if (next.status === "ok") {
        setOpen(false);
        if (next.message) toast.success(next.message);
      }
      return next;
    },
    idleAction<DeletionNotice>(),
  );
  const nameMatches =
    typed.trim().toLocaleLowerCase() === confirmation.value.trim().toLocaleLowerCase();
  const reasonReady = reason.trim().length >= reasonMinLength;
  const submit = () => {
    const form = formRef.current;
    if (form === null) return;
    const data = new FormData(form);
    data.set(fields.reason, reason.trim());
    startTransition(() => dispatch(data));
  };
  const problem = state.status === "error" ? state.problem : undefined;
  const formErrors = state.status === "error" ? (state.formErrors ?? []) : [];
  const confirmLabel =
    confirmation.kind === "name"
      ? t("dataRights.deletion.typeName", { name: confirmation.value })
      : t("dataRights.deletion.typeId", { id: confirmation.value });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setTyped("");
          setReason("");
        }
      }}
      trigger={
        <Button variant="danger" data-slot="deletion-open">
          {t("dataRights.deletion.submit")}
        </Button>
      }
      title={t("dataRights.deletion.title")}
      description={t("dataRights.deletion.dialogBody")}
      confirmLabel={t("dataRights.deletion.confirm")}
      cancelLabel={t("common.cancel")}
      destructive
      pending={pending}
      confirmDisabled={!nameMatches || !reasonReady}
      onConfirm={submit}
    >
      <form
        ref={formRef}
        data-slot="deletion-form"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (nameMatches && reasonReady) submit();
        }}
      >
        <input type="hidden" name={fields.kind} value="deletion" />
        <ul className="list-disc pl-5 text-sm text-fg" data-slot="deletion-consequences">
          <li>{t("dataRights.deletion.follows.signIn")}</li>
          <li>{t("dataRights.deletion.follows.erasure")}</li>
          <li>{t("dataRights.deletion.follows.consents")}</li>
          <li>{t("dataRights.deletion.follows.audit")}</li>
        </ul>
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
        <Field
          id={`${id}-name`}
          label={confirmLabel}
          required
          error={fieldErrorOf(state, fields.confirmName)}
        >
          <Input
            name={fields.confirmName}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            data-slot="deletion-name"
          />
        </Field>
        <Field
          id={`${id}-reason`}
          label={t("dataRights.deletion.reason")}
          required
          description={t("dataRights.deletion.reasonHelp", {
            min: reasonMinLength,
            max: reasonMaxLength,
          })}
          error={fieldErrorOf(state, fields.reason)}
        >
          <Textarea
            name={fields.reason}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={reasonMaxLength}
            data-slot="deletion-reason"
          />
        </Field>
      </form>
    </ConfirmDialog>
  );
}
