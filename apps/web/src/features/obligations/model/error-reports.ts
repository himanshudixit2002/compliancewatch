import type { Tone } from "@compliancewatch/ui";
import type { ErrorCategory, ErrorReport, ErrorReportStatus } from "@/entities/error-report/types";
import { DESCRIPTION_MAX_LENGTH, ERROR_CATEGORIES } from "@/entities/error-report/types";
import { t, type MessageKey } from "@/shared/i18n";
import type { FieldErrors } from "@/shared/lib/action-state";
import { formatDateTime } from "@/shared/lib/dates";

/**
 * The tenant's error reports as the obligation pages show them, and the shape check of a new
 * one: a category the contract names and a description of 1 to 2,000 characters once trimmed.
 */
const CATEGORY_LABEL: Readonly<Record<ErrorCategory, MessageKey>> = {
  due_date: "reportError.category.due_date",
  applicability: "reportError.category.applicability",
  steps: "reportError.category.steps",
  citation: "reportError.category.citation",
  other: "reportError.category.other",
};

const STATUS_LABEL: Readonly<Record<ErrorReportStatus, MessageKey>> = {
  submitted: "reportError.status.submitted",
  confirmed: "reportError.status.confirmed",
  rejected: "reportError.status.rejected",
};

const STATUS_TONE: Readonly<Record<ErrorReportStatus, Tone>> = {
  submitted: "info",
  confirmed: "success",
  rejected: "neutral",
};

export function categoryLabel(category: ErrorCategory): string {
  return t(CATEGORY_LABEL[category]);
}

export function categoryOptions(): { value: ErrorCategory; label: string }[] {
  return ERROR_CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }));
}

export function isErrorCategory(value: string): value is ErrorCategory {
  return (ERROR_CATEGORIES as readonly string[]).includes(value);
}

export interface ErrorReportRow {
  id: string;
  obligationId: string;
  businessId: string;
  category: ErrorCategory;
  categoryLabel: string;
  description: string;
  status: ErrorReportStatus;
  statusLabel: string;
  statusTone: Tone;
  submitted: string;
  decided: string | null;
  notes: string;
  correctingRuleVersionId: string | null;
}

export function errorReportRow(report: ErrorReport): ErrorReportRow {
  return {
    id: report.id,
    obligationId: report.obligationId,
    businessId: report.businessId,
    category: report.category,
    categoryLabel: categoryLabel(report.category),
    description: report.description,
    status: report.status,
    statusLabel: t(STATUS_LABEL[report.status]),
    statusTone: STATUS_TONE[report.status],
    submitted: formatDateTime(report.submittedAt),
    decided: report.decidedAt === null ? null : formatDateTime(report.decidedAt),
    notes: report.notes,
    correctingRuleVersionId: report.correctingRuleVersionId,
  };
}

export type ParsedReportForm =
  | { ok: true; category: ErrorCategory; description: string }
  | { ok: false; fieldErrors: FieldErrors };

export function parseReportForm(
  formData: FormData,
  fields: { category: string; description: string },
): ParsedReportForm {
  const errors: Record<string, string[]> = {};
  const category = String(formData.get(fields.category) ?? "");
  if (!isErrorCategory(category)) errors[fields.category] = [t("reportError.error.category")];
  const raw = formData.get(fields.description);
  const description = typeof raw === "string" ? raw.trim() : "";
  if (description === "") errors[fields.description] = [t("reportError.error.empty")];
  else if (description.length > DESCRIPTION_MAX_LENGTH) {
    errors[fields.description] = [t("reportError.error.tooLong", { max: DESCRIPTION_MAX_LENGTH })];
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return { ok: true, category: category as ErrorCategory, description };
}
