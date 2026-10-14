/**
 * What the decision dialog (a client component, which imports its own directory only) and the
 * server action share: the form's field names.
 */
export const REVIEW_FIELDS = {
  reportId: "report_id",
  outcome: "outcome",
  notes: "notes",
  correctingVersion: "correcting_rule_version_id",
} as const;

/** A version the dialog offers as the one that corrects the reported version. */
export interface OfferedVersion {
  ruleVersionId: string;
  evidence: string;
}

export interface DecisionResult {
  reportId: string;
  outcome: "confirmed" | "rejected";
}
