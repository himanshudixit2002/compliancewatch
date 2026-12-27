"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Banner, Button, Field, Input, Select, Textarea } from "@compliancewatch/ui";
import type { ActionState } from "@/shared/lib/action-state";
import type { SimpleActionResult } from "./types";

const IDLE: ActionState<SimpleActionResult> = { status: "idle" };

function errorText(state: ActionState<SimpleActionResult>): string | null {
  if (state.status !== "error") return null;
  if (state.formErrors?.length) return state.formErrors.join(" ");
  if (state.problem) {
    return state.problem.detail
      ? `${state.problem.title}: ${state.problem.detail}`
      : state.problem.title;
  }
  return null;
}

export function AnswerFeedbackForm({
  action,
  businessId,
}: {
  action: (
    state: ActionState<SimpleActionResult>,
    formData: FormData,
  ) => Promise<ActionState<SimpleActionResult>>;
  businessId?: string;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [question, setQuestion] = useState("");
  const [answerExcerpt, setAnswerExcerpt] = useState("");
  useEffect(() => {
    function onAnswer(event: Event) {
      const detail = (event as CustomEvent<{ question?: string; answer?: string }>).detail;
      if (typeof detail?.question === "string") setQuestion(detail.question.slice(0, 2000));
      if (typeof detail?.answer === "string") setAnswerExcerpt(detail.answer.slice(0, 4000));
    }
    window.addEventListener("cw:ask-answer", onAnswer);
    return () => window.removeEventListener("cw:ask-answer", onAnswer);
  }, []);
  return (
    <section
      aria-labelledby={`${id}-h`}
      className="mt-6 rounded-lg border border-line bg-surface-raised p-5"
    >
      <h2 id={`${id}-h`} className="text-base font-semibold text-fg">
        Answer feedback
      </h2>
      <p className="mt-1 text-sm text-fg-muted">
        Flag an unhelpful or inaccurate answer for the regulatory team. Personal identifiers are
        masked before storage.
      </p>
      <form action={formAction} className="mt-3 flex flex-col gap-3">
        {businessId ? <input type="hidden" name="business_id" value={businessId} /> : null}
        <Field id={`${id}-q`} label="Question" required>
          <Input
            name="question"
            required
            maxLength={2000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </Field>
        <Field id={`${id}-a`} label="Answer excerpt">
          <Textarea
            name="answer_excerpt"
            maxLength={4000}
            value={answerExcerpt}
            onChange={(e) => setAnswerExcerpt(e.target.value)}
          />
        </Field>
        <Field id={`${id}-f`} label="Feedback">
          <Select
            name="feedback"
            defaultValue="thumbs_down"
            options={[
              { value: "thumbs_down", label: "Not helpful" },
              { value: "inaccurate", label: "Inaccurate" },
              { value: "missing_citation", label: "Missing citation" },
            ]}
          />
        </Field>
        <Field id={`${id}-r`} label="Reason">
          <Textarea name="reason" maxLength={2000} />
        </Field>
        {errorText(state) ? (
          <Banner tone="danger" title="Feedback was not sent">
            {errorText(state)}
          </Banner>
        ) : null}
        {state.status === "ok" && state.value !== undefined ? (
          <Banner tone="success" title="Feedback sent">
            {state.value.message}
          </Banner>
        ) : null}
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Sending" : "Send feedback"}
          </Button>
        </div>
      </form>
    </section>
  );
}

export function RunEvalForm({
  action,
}: {
  action: (
    state: ActionState<SimpleActionResult>,
    formData: FormData,
  ) => Promise<ActionState<SimpleActionResult>>;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Start evaluation run</h2>
        <p className="text-xs text-fg-muted">
          CI runs use deterministic fixtures; nightly runs execute against live model routes.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field id={`${id}-suite`} label="Suite">
          <Select
            name="suite"
            defaultValue="qa"
            options={[
              { value: "extraction", label: "Extraction" },
              { value: "relations", label: "Relations" },
              { value: "qa", label: "Q&A" },
            ]}
          />
        </Field>
        <Field id={`${id}-profile`} label="Profile">
          <Select
            name="profile"
            defaultValue="ci"
            options={[
              { value: "ci", label: "CI (scripted)" },
              { value: "nightly", label: "Nightly (live model)" },
            ]}
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Running" : "Start run"}
        </Button>
      </div>
      {errorText(state) ? (
        <Banner tone="danger" title="Run failed">
          {errorText(state)}
        </Banner>
      ) : null}
      {state.status === "ok" && state.value !== undefined ? (
        <Banner tone="success" title="Run completed">
          {state.value.message}
        </Banner>
      ) : null}
    </form>
  );
}

export function ApproveGoldenSetForm({
  action,
}: {
  action: (
    state: ActionState<SimpleActionResult>,
    formData: FormData,
  ) => Promise<ActionState<SimpleActionResult>>;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Approve golden set version</h2>
        <p className="text-xs text-fg-muted">
          Record reviewer sign-off for a versioned evaluation dataset.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-set`} label="Golden set id" required>
          <Input name="set_id" required placeholder="qa-kag" />
        </Field>
        <Field id={`${id}-ver`} label="Version" required>
          <Input name="version" required placeholder="v1" />
        </Field>
      </div>
      <Field id={`${id}-note`} label="Review note">
        <Textarea name="note" maxLength={2000} />
      </Field>
      {errorText(state) ? (
        <Banner tone="danger" title="Approval refused">
          {errorText(state)}
        </Banner>
      ) : null}
      {state.status === "ok" && state.value !== undefined ? (
        <Banner tone="success" title="Approved">
          {state.value.message}
        </Banner>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving" : "Approve golden set"}
        </Button>
      </div>
    </form>
  );
}

export function CompareRunsForm({
  action,
  runs,
  defaultBaseline,
  defaultCandidate,
}: {
  action: (
    state: ActionState<SimpleActionResult>,
    formData: FormData,
  ) => Promise<ActionState<SimpleActionResult>>;
  runs: readonly { value: string; label: string }[];
  defaultBaseline: string;
  defaultCandidate: string;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-fg">Compare two runs</h2>
        <p className="text-xs text-fg-muted">
          Select two runs from the same suite to inspect gate deltas and regressions.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {runs.length > 0 ? (
          <>
            <Field id={`${id}-baseline`} label="Baseline run">
              <Select
                name="baseline"
                defaultValue={defaultBaseline || runs[1]?.value || runs[0]?.value || ""}
                options={runs}
              />
            </Field>
            <Field id={`${id}-candidate`} label="Candidate run">
              <Select
                name="candidate"
                defaultValue={defaultCandidate || runs[0]?.value || ""}
                options={runs}
              />
            </Field>
          </>
        ) : (
          <>
            <Field id={`${id}-baseline`} label="Baseline run id">
              <Input name="baseline" defaultValue={defaultBaseline} placeholder="UUID" />
            </Field>
            <Field id={`${id}-candidate`} label="Candidate run id">
              <Input name="candidate" defaultValue={defaultCandidate} placeholder="UUID" />
            </Field>
          </>
        )}
        <div className="flex items-end">
          <Button type="submit" disabled={pending}>
            {pending ? "Comparing" : "Compare"}
          </Button>
        </div>
      </div>
      {errorText(state) ? (
        <Banner tone="danger" title="Comparison failed">
          {errorText(state)}
        </Banner>
      ) : null}
    </form>
  );
}

export function TriageDecisionForm({
  itemId,
  action,
}: {
  itemId: string;
  action: (
    state: ActionState<SimpleActionResult>,
    formData: FormData,
  ) => Promise<ActionState<SimpleActionResult>>;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="item_id" value={itemId} />
      <Select
        name="decision"
        defaultValue="accepted"
        aria-label="Decision"
        options={[
          { value: "accepted", label: "Accept" },
          { value: "promoted", label: "Promote to golden" },
          { value: "dismissed", label: "Dismiss" },
        ]}
      />
      <Input name="note" aria-label="Decision note" placeholder="Note" className="max-w-xs" />
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        Save
      </Button>
      {state.status === "ok" && state.value !== undefined ? (
        <span className="text-xs text-success">{state.value.message}</span>
      ) : null}
      {errorText(state) ? <span className="text-xs text-danger">{errorText(state)}</span> : null}
    </form>
  );
}
