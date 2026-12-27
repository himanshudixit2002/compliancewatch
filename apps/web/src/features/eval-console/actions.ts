"use server";

import { redirect } from "next/navigation";
import { call } from "@/server/api/client";
import { evalClient } from "@/server/api/services";
import { afterMutation } from "@/server/cache";
import { requireScreenSession } from "@/server/dal";
import { mapBody, toActionState } from "@/server/result";
import { screenById } from "@/shared/config/screens";
import { actionFailure, actionSuccess, type ActionState } from "@/shared/lib/action-state";
import { isUuid } from "@/shared/lib/identifiers";
import type { SimpleActionResult } from "./ui/types";

export type { SimpleActionResult };

function str(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function decideTriageAction(
  _state: ActionState<SimpleActionResult>,
  formData: FormData,
): Promise<ActionState<SimpleActionResult>> {
  const session = await requireScreenSession(screenById("admin.qa-triage"));
  const itemId = str(formData, "item_id");
  const decision = str(formData, "decision");
  const note = str(formData, "note");
  if (!itemId || (decision !== "accepted" && decision !== "dismissed" && decision !== "promoted")) {
    return actionFailure("Choose a valid triage decision.");
  }
  const res = await call(
    evalClient({ session }).POST("/v1/eval/triage/{item_id}/decision", {
      params: { path: { item_id: itemId } },
      body: { decision, note },
    }),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/qa-triage", "/admin/evals"] });
  return actionSuccess({ message: `Marked ${decision}.` }, `Marked ${decision}.`);
}

export async function submitAnswerFeedbackAction(
  _state: ActionState<SimpleActionResult>,
  formData: FormData,
): Promise<ActionState<SimpleActionResult>> {
  const businessId = str(formData, "business_id");
  if (!isUuid(businessId)) return actionFailure("Provide a valid business identifier.");
  const session = await requireScreenSession(screenById("owner.ask"), { businessId });
  const question = str(formData, "question");
  const answerExcerpt = str(formData, "answer_excerpt");
  const reason = str(formData, "reason");
  const feedbackRaw = str(formData, "feedback");
  const feedback =
    feedbackRaw === "inaccurate" || feedbackRaw === "missing_citation"
      ? feedbackRaw
      : "thumbs_down";
  if (!question) return actionFailure("Enter the question you are reporting.");
  const res = await call(
    evalClient({ session }).POST("/v1/eval/triage", {
      body: { question, answer_excerpt: answerExcerpt, feedback, reason },
    }),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/qa-triage"] });
  return actionSuccess({ message: "Feedback sent for review." }, "Feedback sent for review.");
}

export async function startEvalRunAction(
  _state: ActionState<SimpleActionResult>,
  formData: FormData,
): Promise<ActionState<SimpleActionResult>> {
  const session = await requireScreenSession(screenById("admin.evals"));
  if (!session.roles.includes("admin")) {
    return actionFailure("Only admins can start evaluation runs.");
  }
  const suiteRaw = str(formData, "suite");
  const profileRaw = str(formData, "profile");
  const suite =
    suiteRaw === "extraction" || suiteRaw === "relations" || suiteRaw === "qa" ? suiteRaw : "qa";
  const profile = profileRaw === "nightly" ? "nightly" : "ci";
  const res = mapBody(
    await call(
      evalClient({ session }).POST("/v1/eval/runs", {
        body: { suite, profile },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/evals", "/quality"] });
  return actionSuccess(
    { message: `Completed ${suite} (${profile}) run ${res.value.run_id}.` },
    `Completed ${suite} (${profile}) run.`,
  );
}

export async function approveGoldenSetAction(
  _state: ActionState<SimpleActionResult>,
  formData: FormData,
): Promise<ActionState<SimpleActionResult>> {
  const session = await requireScreenSession(screenById("admin.evals.compare"));
  if (!session.roles.includes("reviewer") && !session.roles.includes("admin")) {
    return actionFailure("Only reviewers or admins can approve golden sets.");
  }
  const setId = str(formData, "set_id");
  const version = str(formData, "version");
  const note = str(formData, "note");
  if (!setId || !version) return actionFailure("Golden set id and version are required.");
  const res = await call(
    evalClient({ session }).POST("/v1/eval/golden-sets/{set_id}/approve", {
      params: { path: { set_id: setId } },
      body: { version, note },
    }),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/evals/compare"] });
  return actionSuccess(
    { message: `Approved ${setId} (${version}).` },
    `Approved ${setId} (${version}).`,
  );
}

export async function compareRunsAction(
  _state: ActionState<SimpleActionResult>,
  formData: FormData,
): Promise<ActionState<SimpleActionResult>> {
  const session = await requireScreenSession(screenById("admin.evals.compare"));
  const baseline = str(formData, "baseline");
  const candidate = str(formData, "candidate");
  if (!isUuid(baseline) || !isUuid(candidate)) {
    return actionFailure("Select valid baseline and candidate run UUIDs.");
  }
  if (baseline === candidate) {
    return actionFailure("Choose two different evaluation runs to compare.");
  }
  const res = mapBody(
    await call(
      evalClient({ session }).POST("/v1/eval/comparisons", {
        body: { baseline_run_id: baseline, candidate_run_id: candidate },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/evals/compare"] });
  redirect(
    `/admin/evals/compare?baseline=${encodeURIComponent(baseline)}&candidate=${encodeURIComponent(candidate)}&id=${encodeURIComponent(res.value.id)}`,
  );
}
