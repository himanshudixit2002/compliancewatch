import type { obligation, rulebook } from "@compliancewatch/contracts/openapi";

/**
 * An error a tenant's member reported in an obligation, and its review by the regulatory team.
 * The obligation service keeps the report as written for the tenant (`ErrorReportOut`) and
 * sends it on masked for personal identifiers; the rulebook queues the masked copy for review
 * (`ErrorReviewOut`), grouped by the rule version it is about, and the team's decision comes
 * back to the report: confirmed, with the version that corrects the reported one, or rejected.
 */
type ObligationSchemas = obligation.components["schemas"];
type RulebookSchemas = rulebook.components["schemas"];

export type ErrorReportDto = ObligationSchemas["ErrorReportOut"];
export type ErrorReportPageDto = ObligationSchemas["Page_ErrorReportOut_"];
export type ErrorReportInDto = ObligationSchemas["ErrorReportIn"];
export type ErrorCategory = ObligationSchemas["ErrorCategory"];
export type ErrorReportStatus = ObligationSchemas["ErrorReportStatus"];

export type ErrorReviewDto = RulebookSchemas["ErrorReviewOut"];
export type ErrorReviewGroupDto = RulebookSchemas["ErrorReviewGroupOut"];
export type ErrorReviewPageDto = RulebookSchemas["ErrorReviewPageOut"];
export type ErrorDecisionInDto = RulebookSchemas["ErrorDecisionIn"];
export type ErrorReviewStatus = RulebookSchemas["ErrorReviewStatus"];
export type ErrorOutcome = RulebookSchemas["ErrorOutcome"];

export const ERROR_CATEGORIES: readonly ErrorCategory[] = [
  "due_date",
  "applicability",
  "steps",
  "citation",
  "other",
];

export const ERROR_REVIEW_STATUSES: readonly ErrorReviewStatus[] = [
  "open",
  "confirmed",
  "rejected",
];

/** The longest description the obligation service keeps, once trimmed. */
export const DESCRIPTION_MAX_LENGTH = 2000;

/** The longest decision notes the rulebook keeps. */
export const NOTES_MAX_LENGTH = 2000;

/** The problem the report route answers while the flag is off for the tenant. */
export const REPORTS_DISABLED = "obligation-error-reports-disabled";

/** The problems the rulebook's decision answers. */
export const CORRECTING_VERSION_REQUIRED = "rulebook-correcting-version-required";
export const REVIEW_CLOSED = "rulebook-error-review-closed";

/** A report as the tenant sees it. */
export interface ErrorReport {
  id: string;
  obligationId: string;
  businessId: string;
  ruleVersionId: string;
  category: ErrorCategory;
  description: string;
  status: ErrorReportStatus;
  submittedBy: string | null;
  submittedAt: string;
  decidedAt: string | null;
  notes: string;
  correctingRuleVersionId: string | null;
}

export interface ErrorReportPage {
  items: readonly ErrorReport[];
  nextCursor: string | null;
}

export interface NewErrorReport {
  category: ErrorCategory;
  description: string;
}

/** A report as the regulatory team reviews it. */
export interface ErrorReview {
  id: string;
  /** Null once the tenant was erased. */
  tenantId: string | null;
  obligationId: string;
  ruleVersionId: string;
  category: ErrorCategory;
  description: string;
  receivedAt: string;
  status: ErrorReviewStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  notes: string;
  correctingRuleVersionId: string | null;
}

/** The open reports about one rule version. */
export interface ErrorReviewGroup {
  ruleVersionId: string;
  ruleKey: string | null;
  version: number | null;
  title: string;
  open: number;
  oldestReceivedAt: string;
}

export interface ErrorReviewPage {
  items: readonly ErrorReview[];
  nextCursor: string | null;
  groups: readonly ErrorReviewGroup[];
}

export interface ErrorDecision {
  outcome: ErrorOutcome;
  notes: string;
  /** For a confirmed report, the version that corrects the reported one. */
  correctingRuleVersionId: string | null;
}
