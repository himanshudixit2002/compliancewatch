import type { Tone } from "@compliancewatch/ui";
import type {
  ErrorCategory,
  ErrorOutcome,
  ErrorReview,
  ErrorReviewGroup,
  ErrorReviewStatus,
} from "@/entities/error-report/types";
import { ERROR_REVIEW_STATUSES, NOTES_MAX_LENGTH } from "@/entities/error-report/types";
import type { RuleRelation } from "@/entities/rulebook/types";
import { t, type MessageKey } from "@/shared/i18n";
import type { FieldErrors } from "@/shared/lib/action-state";
import { formatDateTime } from "@/shared/lib/dates";
import { isUuid } from "@/shared/lib/identifiers";
import { withQuery } from "@/shared/lib/url";
import { REVIEW_FIELDS } from "../ui/decide-shared";

/**
 * The error report review's model: the reports people sent about obligations, as the rulebook
 * queues them for the regulatory team (`GET /v1/rulebook/error-reports`), one status at a time
 * and a page at a time, with the open ones counted per rule version; and a decision's shape
 * check: confirmed names a version that corrects the reported one (offered from the rulebook's
 * `corrects` relations), rejected says why in notes.
 */
export { REVIEW_FIELDS };

export const QUERY_FIELDS = {
  status: "status",
  ruleVersion: "rule_version_id",
  cursor: "cursor",
} as const;

export { ERROR_REVIEW_STATUSES, NOTES_MAX_LENGTH };

export interface ReviewRead {
  status: ErrorReviewStatus;
  /** Only the reports about this version; null for every version. */
  ruleVersionId: string | null;
  cursor: string | null;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one.trim() : "";
}

function isReviewStatus(value: string): value is ErrorReviewStatus {
  return (ERROR_REVIEW_STATUSES as readonly string[]).includes(value);
}

/** The status (open by default), the version and the cursor the address carries. */
export function readReviewQuery(query: Query): ReviewRead {
  const status = first(query[QUERY_FIELDS.status]);
  const version = first(query[QUERY_FIELDS.ruleVersion]).toLowerCase();
  const cursor = first(query[QUERY_FIELDS.cursor]);
  return {
    status: isReviewStatus(status) ? status : "open",
    ruleVersionId: isUuid(version) ? version : null,
    cursor: cursor === "" || cursor.length > 512 ? null : cursor,
  };
}

export function reviewHref(
  pathname: string,
  read: Pick<ReviewRead, "status" | "ruleVersionId">,
  cursor?: string,
): string {
  const query: Record<string, string> = {};
  if (read.status !== "open") query[QUERY_FIELDS.status] = read.status;
  if (read.ruleVersionId !== null) query[QUERY_FIELDS.ruleVersion] = read.ruleVersionId;
  if (cursor !== undefined) query[QUERY_FIELDS.cursor] = cursor;
  return Object.keys(query).length === 0 ? pathname : withQuery(pathname, query);
}

const STATUS_LABEL: Readonly<Record<ErrorReviewStatus, MessageKey>> = {
  open: "adminErrorReports.status.open",
  confirmed: "adminErrorReports.status.confirmed",
  rejected: "adminErrorReports.status.rejected",
};

const STATUS_TONE: Readonly<Record<ErrorReviewStatus, Tone>> = {
  open: "warning",
  confirmed: "success",
  rejected: "neutral",
};

const CATEGORY_LABEL: Readonly<Record<ErrorCategory, MessageKey>> = {
  due_date: "adminErrorReports.category.due_date",
  applicability: "adminErrorReports.category.applicability",
  steps: "adminErrorReports.category.steps",
  citation: "adminErrorReports.category.citation",
  other: "adminErrorReports.category.other",
};

export function statusLabel(status: ErrorReviewStatus): string {
  return t(STATUS_LABEL[status]);
}

export function statusTone(status: ErrorReviewStatus): Tone {
  return STATUS_TONE[status];
}

export function categoryLabel(category: ErrorCategory): string {
  return t(CATEGORY_LABEL[category]);
}

/** A version offered as the one that corrects a reported version. */
export interface CorrectingVersion {
  ruleVersionId: string;
  /** The relation's evidence, as the rulebook keeps it (a clause reference). */
  evidence: string;
}

/** The versions with a `corrects` relation to the reported one, from the rulebook's relations. */
export function correctingVersionsOf(
  relations: readonly RuleRelation[],
  reportedVersionId: string,
): CorrectingVersion[] {
  const seen = new Set<string>();
  const offered: CorrectingVersion[] = [];
  for (const relation of relations) {
    if (relation.relation !== "corrects" || relation.toRuleVersionId !== reportedVersionId)
      continue;
    if (seen.has(relation.fromRuleVersionId)) continue;
    seen.add(relation.fromRuleVersionId);
    offered.push({
      ruleVersionId: relation.fromRuleVersionId,
      evidence: relation.evidenceClauseRef,
    });
  }
  return offered;
}

export interface ReviewRow {
  id: string;
  tenantId: string | null;
  obligationId: string;
  ruleVersionId: string;
  category: ErrorCategory;
  categoryLabel: string;
  description: string;
  received: string;
  status: ErrorReviewStatus;
  statusLabel: string;
  statusTone: Tone;
  decided: string | null;
  decidedBy: string | null;
  notes: string;
  correctingRuleVersionId: string | null;
  /** The versions a confirmation may name; empty while none corrects the reported one. */
  correctingVersions: readonly CorrectingVersion[];
}

export function reviewRow(
  review: ErrorReview,
  correctingVersions: readonly CorrectingVersion[],
): ReviewRow {
  return {
    id: review.id,
    tenantId: review.tenantId,
    obligationId: review.obligationId,
    ruleVersionId: review.ruleVersionId,
    category: review.category,
    categoryLabel: categoryLabel(review.category),
    description: review.description,
    received: formatDateTime(review.receivedAt),
    status: review.status,
    statusLabel: statusLabel(review.status),
    statusTone: statusTone(review.status),
    decided: review.decidedAt === null ? null : formatDateTime(review.decidedAt),
    decidedBy: review.decidedBy,
    notes: review.notes,
    correctingRuleVersionId: review.correctingRuleVersionId,
    correctingVersions,
  };
}

export interface GroupRow {
  ruleVersionId: string;
  /** "example_return v2", or the id when the rulebook no longer lists the version. */
  label: string;
  title: string;
  open: number;
  oldest: string;
  href: string;
}

export function groupRow(group: ErrorReviewGroup, pathname: string): GroupRow {
  return {
    ruleVersionId: group.ruleVersionId,
    label:
      group.ruleKey === null
        ? group.ruleVersionId
        : t("adminErrorReports.group.version", {
            key: group.ruleKey,
            version: group.version ?? "?",
          }),
    title: group.title,
    open: group.open,
    oldest: formatDateTime(group.oldestReceivedAt),
    href: reviewHref(pathname, { status: "open", ruleVersionId: group.ruleVersionId }),
  };
}

/** The rows under their rule version, in the order the page lists them. */
export function groupRows(
  rows: readonly ReviewRow[],
): { ruleVersionId: string; rows: ReviewRow[] }[] {
  const groups = new Map<string, ReviewRow[]>();
  for (const row of rows) {
    const list = groups.get(row.ruleVersionId);
    if (list === undefined) groups.set(row.ruleVersionId, [row]);
    else list.push(row);
  }
  return [...groups.entries()].map(([ruleVersionId, list]) => ({ ruleVersionId, rows: list }));
}

export type ParsedDecisionForm =
  | {
      ok: true;
      reportId: string;
      outcome: ErrorOutcome;
      notes: string;
      correctingRuleVersionId: string | null;
    }
  | { ok: false; fieldErrors: FieldErrors };

/**
 * The decision form: the report, the outcome, notes of at most 2,000 characters, and for a
 * confirmed report the correcting version (one the page offered). The rulebook checks again.
 */
export function parseDecisionForm(formData: FormData): ParsedDecisionForm {
  const errors: Record<string, string[]> = {};
  const reportId = String(formData.get(REVIEW_FIELDS.reportId) ?? "")
    .trim()
    .toLowerCase();
  if (!isUuid(reportId)) errors[REVIEW_FIELDS.reportId] = [t("adminErrorReports.error.report")];
  const outcome = String(formData.get(REVIEW_FIELDS.outcome) ?? "");
  if (outcome !== "confirmed" && outcome !== "rejected") {
    errors[REVIEW_FIELDS.outcome] = [t("adminErrorReports.error.outcome")];
  }
  const rawNotes = formData.get(REVIEW_FIELDS.notes);
  const notes = typeof rawNotes === "string" ? rawNotes.trim() : "";
  if (notes.length > NOTES_MAX_LENGTH) {
    errors[REVIEW_FIELDS.notes] = [
      t("adminErrorReports.error.notesTooLong", { max: NOTES_MAX_LENGTH }),
    ];
  }
  const version = String(formData.get(REVIEW_FIELDS.correctingVersion) ?? "")
    .trim()
    .toLowerCase();
  let correctingRuleVersionId: string | null = null;
  if (outcome === "confirmed") {
    if (!isUuid(version)) {
      errors[REVIEW_FIELDS.correctingVersion] = [t("adminErrorReports.error.correctingRequired")];
    } else {
      correctingRuleVersionId = version;
    }
  } else if (outcome === "rejected" && notes === "") {
    errors[REVIEW_FIELDS.notes] = [t("adminErrorReports.error.notesRequired")];
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return { ok: true, reportId, outcome: outcome as ErrorOutcome, notes, correctingRuleVersionId };
}
