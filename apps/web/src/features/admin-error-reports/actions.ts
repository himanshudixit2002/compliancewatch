"use server";

import { CORRECTING_VERSION_REQUIRED, REVIEW_CLOSED } from "@/entities/error-report/types";
import { rulebookWrites } from "@/server/api/rulebook-write";
import { afterMutation } from "@/server/cache";
import { requireScreenSession } from "@/server/dal";
import { isProblem, toActionState } from "@/server/result";
import { hrefFor, screenById } from "@/shared/config/screens";
import { t } from "@/shared/i18n";
import {
  actionFailure,
  actionSuccess,
  fieldFailure,
  type ActionState,
} from "@/shared/lib/action-state";
import { REVIEW_FIELDS, parseDecisionForm } from "./model/error-reports";
import type { DecisionResult } from "./ui/decide-shared";

/**
 * The regulatory team's decision on a report: the tool's gate again, the form's shape, then the
 * rulebook's decision route through `rulebookWrites` (the role, the flag
 * `web.admin_rulebook_writes` and the review token, checked there), with the session's user as
 * the analyst. The rulebook's 422 `rulebook-correcting-version-required` lands on the version
 * field and its 409 `rulebook-error-review-closed` on the form, in words.
 */
const SCREEN = screenById("admin.error-reports");

export async function decideErrorReport(
  _state: ActionState<DecisionResult>,
  formData: FormData,
): Promise<ActionState<DecisionResult>> {
  const session = await requireScreenSession(SCREEN);
  const parsed = parseDecisionForm(formData);
  if (!parsed.ok) return fieldFailure(parsed.fieldErrors);
  const port = await rulebookWrites({ session });
  const decided = await port.decideErrorReport(parsed.reportId, {
    outcome: parsed.outcome,
    notes: parsed.notes,
    correctingRuleVersionId: parsed.correctingRuleVersionId,
  });
  if (!decided.ok) {
    if (isProblem(decided.error, CORRECTING_VERSION_REQUIRED)) {
      return fieldFailure({
        [REVIEW_FIELDS.correctingVersion]: [
          decided.error.problem?.detail ?? t("adminErrorReports.error.correctingRequired"),
        ],
      });
    }
    if (isProblem(decided.error, REVIEW_CLOSED)) {
      return actionFailure(t("adminErrorReports.error.closed"));
    }
    return toActionState(decided);
  }
  afterMutation({ paths: [hrefFor(SCREEN)] });
  return actionSuccess(
    { reportId: decided.value.id, outcome: parsed.outcome },
    parsed.outcome === "confirmed"
      ? t("adminErrorReports.decided.confirmed")
      : t("adminErrorReports.decided.rejected"),
  );
}
