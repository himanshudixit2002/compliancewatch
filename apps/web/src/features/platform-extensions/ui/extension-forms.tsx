"use client";

import type { Route } from "next";
import Link from "next/link";
import { useActionState, useId, useRef, useState } from "react";
import {
  Badge,
  Banner,
  Button,
  ConfirmDialog,
  CopyButton,
  Field,
  Input,
  Select,
  Textarea,
} from "@compliancewatch/ui";
import { LLM_FEATURES } from "@/entities/llm/types";
import type { ActionState } from "@/shared/lib/action-state";
import type { ExtensionResult } from "./types";

type ExtAction = (
  state: ActionState<ExtensionResult>,
  formData: FormData,
) => Promise<ActionState<ExtensionResult>>;

const IDLE: ActionState<ExtensionResult> = { status: "idle" };

function errorMessage(state: ActionState<ExtensionResult>): string | null {
  if (state.status !== "error") return null;
  if (state.formErrors?.length) return state.formErrors.join(" ");
  if (state.problem) {
    return state.problem.detail
      ? `${state.problem.title}: ${state.problem.detail}`
      : state.problem.title;
  }
  return null;
}

function StatusBanner({ state }: { state: ActionState<ExtensionResult> }) {
  const errMsg = errorMessage(state);
  if (errMsg) {
    return (
      <Banner tone="danger" title="Request refused">
        {errMsg}
      </Banner>
    );
  }
  if (state.status === "ok" && state.value !== undefined) {
    return (
      <Banner tone="success" title="Done">
        <p>{state.value.message}</p>
        {state.value.secret ? (
          <div className="mt-2 flex items-center gap-2 rounded border border-line bg-surface-raised p-2">
            <code className="min-w-0 flex-1 break-all font-mono text-xs text-fg">
              {state.value.secret}
            </code>
            <CopyButton value={state.value.secret} label="Copy secret" variant="secondary" />
          </div>
        ) : null}
        {state.value.samples?.length ? (
          <ul className="mt-1 list-disc pl-5 text-xs">
            {state.value.samples.map((s) => (
              <li key={s.task_id}>
                <Link href={`/admin/review/${s.task_id}` as Route} className="underline">
                  {`${s.rule_key ?? s.task_id}: ${s.title}`}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {state.value.bulkResults?.length ? (
          <ul className="mt-2 list-disc pl-5 text-xs">
            {state.value.bulkResults.map((r) => (
              <li key={r.obligation_id}>
                <span className="font-mono">{r.obligation_id}</span>:{" "}
                {r.ok ? `updated (${r.status ?? "ok"})` : `failed — ${r.error ?? "error"}`}
              </li>
            ))}
          </ul>
        ) : null}
      </Banner>
    );
  }
  return null;
}

export function SsoExchangeForm({ action }: { action: ExtAction }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <Field id={`${id}-p`} label="Identity provider" required>
        <Input name="provider" required placeholder="okta-example" />
      </Field>
      <Field id={`${id}-t`} label="OIDC ID token" required>
        <Textarea name="id_token" required />
      </Field>
      <StatusBanner state={state} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Signing in" : "Continue with SSO"}
        </Button>
      </div>
    </form>
  );
}

export function EvidenceForm({
  action,
  businessId,
  obligationId,
}: {
  action: ExtAction;
  businessId: string;
  obligationId: string;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [filename, setFilename] = useState("");
  const [contentType, setContentType] = useState("application/pdf");
  const [sizeBytes, setSizeBytes] = useState("");
  const [sha256, setSha256] = useState("");
  const [hashing, setHashing] = useState(false);

  async function onFilePicked(file: File | undefined) {
    if (!file) return;
    setFilename(file.name);
    setContentType(file.type || "application/pdf");
    setSizeBytes(String(file.size));
    setHashing(true);
    try {
      const buf = await file.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buf);
      const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      setSha256(hex);
    } finally {
      setHashing(false);
    }
  }

  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <input type="hidden" name="business_id" value={businessId} />
      <input type="hidden" name="obligation_id" value={obligationId} />
      <div className="flex flex-col gap-2 rounded-md border border-dashed border-line-strong bg-surface p-4">
        <label htmlFor={`${id}-pick`} className="text-sm font-medium text-fg">
          Select filing receipt or document
        </label>
        <p className="text-xs text-fg-muted">
          SHA-256 digest is computed locally in your browser before submitting metadata.
        </p>
        <Input
          id={`${id}-pick`}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.zip,.xlsx,.xls"
          onChange={(e) => {
            void onFilePicked(e.target.files?.[0]);
          }}
        />
        {filename && sha256 ? (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <Badge tone="info">{contentType}</Badge>
            <span className="tabular-nums text-fg-muted">{`${Number(sizeBytes || 0).toLocaleString()} bytes`}</span>
            <code className="rounded border border-line bg-surface-raised px-1.5 py-0.5 font-mono text-fg">
              {`${sha256.slice(0, 12)}…${sha256.slice(-8)}`}
            </code>
          </div>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-fn`} label="Filename" required>
          <Input
            name="filename"
            required
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            placeholder="challan.pdf"
          />
        </Field>
        <Field id={`${id}-ct`} label="Content type">
          <Input
            name="content_type"
            value={contentType}
            onChange={(e) => setContentType(e.target.value)}
          />
        </Field>
        <Field id={`${id}-sz`} label="Size (bytes)" required>
          <Input
            name="size_bytes"
            type="number"
            min={1}
            max={52428800}
            required
            value={sizeBytes}
            onChange={(e) => setSizeBytes(e.target.value)}
          />
        </Field>
        <Field id={`${id}-sha`} label="SHA-256 digest" required>
          <Input
            name="sha256"
            required
            maxLength={64}
            minLength={64}
            value={sha256}
            onChange={(e) => setSha256(e.target.value)}
          />
        </Field>
      </div>
      <Field id={`${id}-note`} label="Note">
        <Textarea name="note" maxLength={2000} />
      </Field>
      <StatusBanner state={state} />
      <div>
        <Button type="submit" disabled={pending || hashing}>
          {hashing ? "Hashing file..." : pending ? "Saving" : "Attach evidence"}
        </Button>
      </div>
    </form>
  );
}

export function DeleteEvidenceButton({
  businessId,
  obligationId,
  evidenceId,
  action,
}: {
  businessId: string;
  obligationId: string;
  evidenceId: string;
  action: ExtAction;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="business_id" value={businessId} />
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="evidence_id" value={evidenceId} />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button type="button" variant="secondary" size="sm" disabled={pending}>
            Remove
          </Button>
        }
        title="Remove evidence record?"
        description="This deletes the evidence metadata entry from this obligation and records an audit event."
        confirmLabel="Remove evidence"
        destructive
        pending={pending}
        onConfirm={() => {
          setOpen(false);
          formRef.current?.requestSubmit();
        }}
      />
      {errorMessage(state) ? (
        <span role="alert" className="text-xs text-danger">
          {errorMessage(state)}
        </span>
      ) : null}
    </form>
  );
}

export interface BulkObligationChoice {
  id: string;
  businessName: string;
  title: string;
  status: string;
  dueAt: string | null;
}

export function BulkStatusForm({
  action,
  obligations = [],
}: {
  action: ExtAction;
  obligations?: readonly BulkObligationChoice[];
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [selected, setSelected] = useState<string[]>([]);
  const [manualIds, setManualIds] = useState("");
  const [filter, setFilter] = useState("");

  const visible = obligations.filter((item) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      item.businessName.toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  });

  function toggle(obligationId: string) {
    setSelected((prev) =>
      prev.includes(obligationId)
        ? prev.filter((item) => item !== obligationId)
        : [...prev, obligationId],
    );
  }

  const combinedIds = [...new Set([...selected, ...manualIds.split(/[\s,]+/).filter(Boolean)])];

  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-fg">Bulk obligation status update</h2>
          <p className="text-xs text-fg-muted">
            Select up to 100 obligations across client businesses to start, complete, or waive.
          </p>
        </div>
        <Badge tone={combinedIds.length > 0 ? "info" : "neutral"}>
          {`${combinedIds.length} selected`}
        </Badge>
      </div>
      {obligations.length > 0 ? (
        <div className="flex flex-col gap-2">
          <input type="hidden" name="obligation_ids" value={combinedIds.join(",")} />
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Filter obligations"
              placeholder="Filter by business or title"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="max-w-xs"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setSelected(visible.map((o) => o.id))}
            >
              Select visible
            </Button>
            {selected.length > 0 ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setSelected([])}>
                Clear
              </Button>
            ) : null}
          </div>
          <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-md border border-line bg-surface">
            {visible.map((item) => {
              const checked = selected.includes(item.id);
              return (
                <li key={item.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    id={`${id}-ob-${item.id}`}
                    checked={checked}
                    onChange={() => toggle(item.id)}
                    className="mt-1 h-4 w-4 accent-primary"
                  />
                  <label
                    htmlFor={`${id}-ob-${item.id}`}
                    className="flex flex-1 cursor-pointer flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      <span className="font-medium text-fg">{item.title}</span>{" "}
                      <span className="text-xs text-fg-muted">{`(${item.businessName})`}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-fg-muted tabular-nums">
                      {item.dueAt ? item.dueAt.slice(0, 10) : "No date"}
                      <Badge tone="neutral">{item.status}</Badge>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <details className="text-xs text-fg-muted">
            <summary className="cursor-pointer font-medium text-primary">
              Add obligation UUIDs manually
            </summary>
            <div className="mt-2">
              <Textarea
                aria-label="Additional obligation UUIDs"
                placeholder="Comma or newline separated UUIDs"
                value={manualIds}
                onChange={(e) => setManualIds(e.target.value)}
              />
            </div>
          </details>
        </div>
      ) : (
        <Field id={`${id}-ids`} label="Obligation UUIDs (comma or newline separated)" required>
          <Textarea name="obligation_ids" required />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-act`} label="Action">
          <Select
            name="action"
            defaultValue="start"
            options={[
              { value: "start", label: "Start" },
              { value: "complete", label: "Complete" },
              { value: "waive", label: "Waive" },
            ]}
          />
        </Field>
        <Field id={`${id}-r`} label="Reason (required for waive, min 10 chars)">
          <Input name="reason" maxLength={2000} />
        </Field>
      </div>
      <StatusBanner state={state} />
      <div>
        <Button
          type="submit"
          disabled={pending || (obligations.length > 0 && combinedIds.length === 0)}
        >
          {pending ? "Updating" : "Update statuses"}
        </Button>
      </div>
    </form>
  );
}

export function WebhookForm({ action }: { action: ExtAction }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Register webhook</h2>
        <p className="text-xs text-fg-muted">
          The signing secret is shown once after creation. Use HTTPS endpoints you control.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-url`} label="HTTPS endpoint URL" required>
          <Input name="url" type="url" required placeholder="https://hooks.example.com/cw" />
        </Field>
        <Field id={`${id}-ev`} label="Events (comma separated)" required>
          <Input name="events" required defaultValue="rule.published,obligation.created" />
        </Field>
      </div>
      <StatusBanner state={state} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving" : "Register webhook"}
        </Button>
      </div>
    </form>
  );
}

export function TestWebhookButton({ webhookId, action }: { webhookId: string; action: ExtAction }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="webhook_id" value={webhookId} />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        {pending ? "Sending" : "Send test"}
      </Button>
      {errorMessage(state) ? (
        <span role="alert" className="text-xs text-danger">
          {errorMessage(state)}
        </span>
      ) : state.status === "ok" && state.value ? (
        <span className="text-xs text-fg-muted">{state.value.message}</span>
      ) : null}
    </form>
  );
}

export function DeleteWebhookButton({
  webhookId,
  action,
}: {
  webhookId: string;
  action: ExtAction;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="webhook_id" value={webhookId} />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button type="button" variant="secondary" size="sm" disabled={pending}>
            Delete
          </Button>
        }
        title="Delete webhook endpoint?"
        description="Outbound deliveries to this endpoint will stop immediately and its delivery history will be removed."
        confirmLabel="Delete webhook"
        destructive
        pending={pending}
        onConfirm={() => {
          setOpen(false);
          formRef.current?.requestSubmit();
        }}
      />
      {errorMessage(state) ? (
        <span role="alert" className="text-xs text-danger">
          {errorMessage(state)}
        </span>
      ) : null}
    </form>
  );
}

export function ApiKeyForm({ action }: { action: ExtAction }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Create API key</h2>
        <p className="text-xs text-fg-muted">
          Store the generated secret immediately; only its prefix is retained for reference.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-l`} label="Label" required>
          <Input name="label" required maxLength={120} placeholder="Reporting sync" />
        </Field>
        <Field id={`${id}-s`} label="Scopes (comma separated)">
          <Input name="scopes" defaultValue="obligations:read" />
        </Field>
      </div>
      <StatusBanner state={state} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating" : "Create key"}
        </Button>
      </div>
    </form>
  );
}

export function RevokeApiKeyButton({ keyId, action }: { keyId: string; action: ExtAction }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="key_id" value={keyId} />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button type="button" variant="secondary" size="sm" disabled={pending}>
            Revoke
          </Button>
        }
        title="Revoke API key?"
        description="Any integration using this key will fail verification immediately. This cannot be undone."
        confirmLabel="Revoke key"
        destructive
        pending={pending}
        onConfirm={() => {
          setOpen(false);
          formRef.current?.requestSubmit();
        }}
      />
      {errorMessage(state) ? (
        <span role="alert" className="text-xs text-danger">
          {errorMessage(state)}
        </span>
      ) : null}
    </form>
  );
}

export function DigestForm({
  action,
  recipients = [],
}: {
  action: ExtAction;
  recipients?: readonly { id: string; label: string }[];
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Delivery cadence</h2>
        <p className="text-xs text-fg-muted">
          Choose whether each recipient gets a daily summary or immediate alerts.
        </p>
      </div>
      {recipients.length > 0 ? (
        <Field id={`${id}-rec`} label="Recipient" required>
          <Select
            name="recipient_id"
            defaultValue={recipients[0]?.id ?? ""}
            options={recipients.map((r) => ({ value: r.id, label: r.label }))}
          />
        </Field>
      ) : (
        <Field id={`${id}-rec`} label="Recipient UUID" required>
          <Input name="recipient_id" required />
        </Field>
      )}
      <Field id={`${id}-mode`} label="Digest mode">
        <Select
          name="digest_mode"
          defaultValue="daily"
          options={[
            { value: "daily", label: "Daily digest" },
            { value: "off", label: "Off (immediate / batched)" },
          ]}
        />
      </Field>
      <StatusBanner state={state} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving" : "Save digest setting"}
        </Button>
      </div>
    </form>
  );
}

export function ImpersonationForm({ tenantId, action }: { tenantId: string; action: ExtAction }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Start support session</h2>
        <p className="text-xs text-fg-muted">
          Every session is time-boxed (5–60 minutes) and logged in the audit trail.
        </p>
      </div>
      <input type="hidden" name="tenant_id" value={tenantId} />
      <Field id={`${id}-dur`} label="Duration (minutes, 5–60)">
        <Input name="duration_minutes" type="number" min={5} max={60} defaultValue="15" />
      </Field>
      <Field id={`${id}-reason`} label="Reason (audited, min 10 chars)" required>
        <Textarea name="reason" required minLength={10} maxLength={2000} />
      </Field>
      <StatusBanner state={state} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Recording" : "Record impersonation session"}
        </Button>
      </div>
    </form>
  );
}

export function RevokeImpersonationButton({
  tenantId,
  impersonationId,
  action,
}: {
  tenantId: string;
  impersonationId: string;
  action: ExtAction;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="tenant_id" value={tenantId} />
      <input type="hidden" name="impersonation_id" value={impersonationId} />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button type="button" variant="secondary" size="sm" disabled={pending}>
            Revoke
          </Button>
        }
        title="Revoke impersonation session?"
        description="Ends this support impersonation record early and logs an audit entry."
        confirmLabel="Revoke session"
        destructive
        pending={pending}
        onConfirm={() => {
          setOpen(false);
          formRef.current?.requestSubmit();
        }}
      />
      {errorMessage(state) ? (
        <span role="alert" className="text-xs text-danger">
          {errorMessage(state)}
        </span>
      ) : null}
    </form>
  );
}

export function BackfillForm({
  action,
  sources = [],
}: {
  action: ExtAction;
  sources?: readonly { key: string; name: string }[];
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Queue backfill</h2>
        <p className="text-xs text-fg-muted">
          Backfills re-fetch documents in the selected date window for auditing and extraction.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {sources.length > 0 ? (
          <Field id={`${id}-src`} label="Source" required>
            <Select
              name="source_key"
              defaultValue={sources[0]?.key ?? ""}
              options={sources.map((s) => ({ value: s.key, label: `${s.name} (${s.key})` }))}
            />
          </Field>
        ) : (
          <Field id={`${id}-src`} label="Source key" required>
            <Input name="source_key" required placeholder="source_key" />
          </Field>
        )}
        <Field id={`${id}-from`} label="From date" required>
          <Input name="date_from" type="date" required />
        </Field>
        <Field id={`${id}-to`} label="To date" required>
          <Input name="date_to" type="date" required />
        </Field>
      </div>
      <Field id={`${id}-reason`} label="Reason (min 10 chars)" required>
        <Textarea name="reason" required minLength={10} maxLength={2000} />
      </Field>
      <StatusBanner state={state} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Queuing" : "Queue backfill"}
        </Button>
      </div>
    </form>
  );
}

export function ReviewSamplingForm({ action }: { action: ExtAction }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">QA review sampling</h2>
        <p className="text-xs text-fg-muted">
          Pull a random batch of published rules into the review queue for spot-checking.
        </p>
      </div>
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <Field id={`${id}-size`} label="Sample size">
          <Input name="sample_size" type="number" min={1} max={50} defaultValue="5" />
        </Field>
        <Field id={`${id}-reg`} label="Regulator (optional)">
          <Input name="regulator" placeholder="gst" />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Sampling" : "Draw sample"}
        </Button>
      </form>
      <StatusBanner state={state} />
    </section>
  );
}

export function LlmEditControlsForm({
  promptAction,
  modelAction,
  resetPromptAction,
  resetModelAction,
}: {
  promptAction: ExtAction;
  modelAction: ExtAction;
  resetPromptAction?: ExtAction;
  resetModelAction?: ExtAction;
}) {
  const id = useId();
  const [pState, pForm, pPending] = useActionState(promptAction, IDLE);
  const [mState, mForm, mPending] = useActionState(modelAction, IDLE);
  const [rpState, rpForm, rpPending] = useActionState(
    resetPromptAction ?? (async () => IDLE),
    IDLE,
  );
  const [rmState, rmForm, rmPending] = useActionState(resetModelAction ?? (async () => IDLE), IDLE);
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <form
          action={pForm}
          className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
        >
          <h2 className="text-base font-semibold text-fg">Register or override prompt</h2>
          <Field id={`${id}-pn`} label="Prompt name (area.purpose)" required>
            <Input name="name" required placeholder="qa.answer" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id={`${id}-pv`} label="Version" required>
              <Input name="version" required defaultValue="1" />
            </Field>
            <Field id={`${id}-po`} label="Owner" required>
              <Input name="owner" required defaultValue="ai-platform" />
            </Field>
            <Field id={`${id}-pe`} label="Eval cases" required>
              <Input name="eval_cases" type="number" min={1} defaultValue="1" />
            </Field>
          </div>
          <Field id={`${id}-pd`} label="Description">
            <Input name="description" />
          </Field>
          <StatusBanner state={pState} />
          <div>
            <Button type="submit" disabled={pPending}>
              Save prompt
            </Button>
          </div>
        </form>
        {resetPromptAction ? (
          <form
            action={rpForm}
            className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4"
          >
            <h3 className="text-sm font-semibold text-fg">Reset prompt override</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${id}-rpn`} label="Prompt name" required>
                <Input name="name" required placeholder="qa.answer" />
              </Field>
              <Field id={`${id}-rpv`} label="Version" required>
                <Input name="version" required defaultValue="1" />
              </Field>
            </div>
            <StatusBanner state={rpState} />
            <div>
              <Button type="submit" variant="secondary" size="sm" disabled={rpPending}>
                Reset prompt
              </Button>
            </div>
          </form>
        ) : null}
      </div>
      <div className="flex flex-col gap-4">
        <form
          action={mForm}
          className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
        >
          <h2 className="text-base font-semibold text-fg">Override model route</h2>
          <Field id={`${id}-mf`} label="Feature">
            <Select
              name="feature"
              defaultValue="qa"
              options={LLM_FEATURES.map((f) => ({ value: f, label: f }))}
            />
          </Field>
          <Field id={`${id}-mp`} label="Primary model (provider/model)" required>
            <Input name="primary" required placeholder="provider/model-name" />
          </Field>
          <Field id={`${id}-mfb`} label="Fallback model (optional)">
            <Input name="fallback" placeholder="provider/fallback-model" />
          </Field>
          <StatusBanner state={mState} />
          <div>
            <Button type="submit" disabled={mPending}>
              Save route
            </Button>
          </div>
        </form>
        {resetModelAction ? (
          <form
            action={rmForm}
            className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4"
          >
            <h3 className="text-sm font-semibold text-fg">Restore default route</h3>
            <Field id={`${id}-rmf`} label="Feature">
              <Select
                name="feature"
                defaultValue="qa"
                options={LLM_FEATURES.map((f) => ({ value: f, label: f }))}
              />
            </Field>
            <StatusBanner state={rmState} />
            <div>
              <Button type="submit" variant="secondary" size="sm" disabled={rmPending}>
                Restore default
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    </section>
  );
}
