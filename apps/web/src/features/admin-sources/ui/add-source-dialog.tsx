"use client";

import { useId, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Field,
  Input,
  Label,
  Select,
  Textarea,
  toast,
} from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { fieldErrorOf } from "@/shared/lib/action-state";
import { WriteOutcome, useWriteAction, type WriteAction } from "@/shared/ui/write-outcome";
import {
  ADD_SOURCE_FIELDS,
  ADAPTER_TYPES,
  CADENCE_MAX_SECONDS,
  CADENCE_MIN_SECONDS,
  CHECKED,
  DEFAULT_NEW_CADENCE_SECONDS,
  NAME_MAX_LENGTH,
  REASON_MAX_LENGTH,
  REASON_MIN_LENGTH,
  type AddSourceResult,
} from "./source-shared";

export interface AddSourceDialogProps {
  action: WriteAction<AddSourceResult>;
}

const FIELD_NAMES = Object.values(ADD_SOURCE_FIELDS);

/**
 * Adds a regulator source to the pipeline registry (admin only), posting through the shared
 * write token with the admin's reason recorded in the audit log.
 */
export function AddSourceDialog({ action }: AddSourceDialogProps) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const { attempt, send, pending, outcomeRef } = useWriteAction<AddSourceResult>(
    async (state, formData) => {
      const next = await action(state, formData);
      if (next.status === "ok") {
        setOpen(false);
        if (next.message) toast.success(next.message);
      }
      return next;
    },
  );
  const submit = () => {
    const form = formRef.current;
    if (form === null) return;
    send(new FormData(form));
  };
  const { last } = attempt;
  return (
    <div className="flex flex-col gap-3" data-slot="add-source">
      <div>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          trigger={
            <Button variant="primary" data-slot="add-source-open">
              {t("adminSources.add.open")}
            </Button>
          }
          title={t("adminSources.add.title")}
          description={t("adminSources.add.body")}
          confirmLabel={t("adminSources.add.submit")}
          cancelLabel={t("common.cancel")}
          pending={pending}
          onConfirm={submit}
        >
          <form
            ref={formRef}
            data-slot="add-source-form"
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <Field
              id={`${id}-key`}
              label={t("adminSources.add.key")}
              required
              description={t("adminSources.add.keyHelp")}
              error={fieldErrorOf(last, ADD_SOURCE_FIELDS.key)}
            >
              <Input
                name={ADD_SOURCE_FIELDS.key}
                maxLength={63}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field
              id={`${id}-name`}
              label={t("adminSources.settings.name")}
              required
              error={fieldErrorOf(last, ADD_SOURCE_FIELDS.name)}
            >
              <Input name={ADD_SOURCE_FIELDS.name} maxLength={NAME_MAX_LENGTH} />
            </Field>
            <Field
              id={`${id}-adapter`}
              label={t("adminSources.add.adapter")}
              required
              error={fieldErrorOf(last, ADD_SOURCE_FIELDS.adapterType)}
            >
              <Select
                name={ADD_SOURCE_FIELDS.adapterType}
                defaultValue="cbic"
                options={ADAPTER_TYPES.map((type) => ({ value: type, label: type }))}
              />
            </Field>
            <Field
              id={`${id}-cadence`}
              label={t("adminSources.settings.cadence")}
              required
              description={t("adminSources.settings.cadenceHelp", {
                min: CADENCE_MIN_SECONDS,
                max: CADENCE_MAX_SECONDS,
              })}
              error={fieldErrorOf(last, ADD_SOURCE_FIELDS.cadence)}
            >
              <Input
                name={ADD_SOURCE_FIELDS.cadence}
                type="number"
                min={CADENCE_MIN_SECONDS}
                max={CADENCE_MAX_SECONDS}
                defaultValue={String(DEFAULT_NEW_CADENCE_SECONDS)}
              />
            </Field>
            <div className="flex flex-wrap gap-4">
              <Label className="flex items-center gap-2 text-sm">
                <Checkbox name={ADD_SOURCE_FIELDS.enabled} value={CHECKED} defaultChecked />
                <span>{t("adminSources.settings.enabled")}</span>
              </Label>
              <Label className="flex items-center gap-2 text-sm">
                <Checkbox name={ADD_SOURCE_FIELDS.paused} value={CHECKED} />
                <span>{t("adminSources.settings.paused")}</span>
              </Label>
            </div>
            <Field
              id={`${id}-parameters`}
              label={t("adminSources.settings.parameters")}
              description={t("adminSources.settings.parametersHelp")}
              error={fieldErrorOf(last, ADD_SOURCE_FIELDS.parameters)}
            >
              <Textarea
                name={ADD_SOURCE_FIELDS.parameters}
                defaultValue="{}"
                className="font-mono text-xs"
              />
            </Field>
            <Field
              id={`${id}-reason`}
              label={t("adminSources.add.reason")}
              required
              description={t("adminSources.add.reasonHelp", { min: REASON_MIN_LENGTH })}
              error={fieldErrorOf(last, ADD_SOURCE_FIELDS.reason)}
            >
              <Textarea name={ADD_SOURCE_FIELDS.reason} maxLength={REASON_MAX_LENGTH} />
            </Field>
          </form>
        </ConfirmDialog>
      </div>
      <WriteOutcome
        attempt={attempt}
        pending={pending}
        onResend={send}
        outcomeRef={outcomeRef}
        slot="add-source-outcome"
        fieldNames={FIELD_NAMES}
        renderValue={(value) => <span data-slot="add-source-done">{value.message}</span>}
      />
    </div>
  );
}
