import type {
  ErrorReportDto,
  ErrorReviewDto,
  ErrorReviewGroupDto,
} from "@/entities/error-report/types";

/** Obligation and rulebook error report bodies for unit tests, synthetic and dated in 2000. */
export const REPORT_ID = "00000000-0000-4000-8000-00000000e001";
export const REPORT_OBLIGATION_ID = "00000000-0000-4000-8000-0000000000b1";
export const REPORT_BUSINESS_ID = "00000000-0000-4000-8000-0000000000e1";
export const REPORT_RULE_VERSION_ID = "00000000-0000-4000-8000-0000000000d1";
export const CORRECTING_VERSION_ID = "00000000-0000-4000-8000-0000000000d2";

export function errorReportDto(overrides: Partial<ErrorReportDto> = {}): ErrorReportDto {
  return {
    report_id: REPORT_ID,
    obligation_id: REPORT_OBLIGATION_ID,
    business_id: REPORT_BUSINESS_ID,
    rule_version_id: REPORT_RULE_VERSION_ID,
    category: "due_date",
    description: "Example: the due date shown is a day early.",
    status: "submitted",
    submitted_by: "00000000-0000-4000-8000-0000000000ab",
    submitted_at: "2000-01-10T06:30:00Z",
    decided_at: null,
    notes: "",
    correcting_rule_version_id: null,
    ...overrides,
  };
}

export function errorReviewDto(overrides: Partial<ErrorReviewDto> = {}): ErrorReviewDto {
  return {
    report_id: REPORT_ID,
    tenant_id: "00000000-0000-4000-8000-0000000000aa",
    obligation_id: REPORT_OBLIGATION_ID,
    rule_version_id: REPORT_RULE_VERSION_ID,
    category: "due_date",
    description: "Example: the due date shown is a day early for [PAN].",
    received_at: "2000-01-10T06:31:00Z",
    status: "open",
    decided_by: null,
    decided_at: null,
    notes: "",
    correcting_rule_version_id: null,
    ...overrides,
  };
}

export function errorReviewGroupDto(
  overrides: Partial<ErrorReviewGroupDto> = {},
): ErrorReviewGroupDto {
  return {
    rule_version_id: REPORT_RULE_VERSION_ID,
    rule_key: "example_return",
    version: 2,
    title: "Example return",
    open: 1,
    oldest_received_at: "2000-01-10T06:31:00Z",
    ...overrides,
  };
}
