import type { ErrorCategory } from "@/entities/error-report/types";
import { DESCRIPTION_MAX_LENGTH, ERROR_CATEGORIES } from "@/entities/error-report/types";

/**
 * What the report-an-error dialog and its server action share, in the ui directory so the
 * client dialog may import it: the field names, the categories the contract names, and the
 * description's limit (checked again in the action; the obligation service owns the rules).
 */
export const REPORT_FIELDS = {
  businessId: "business_id",
  obligationId: "obligation_id",
  category: "category",
  description: "description",
} as const;

export { DESCRIPTION_MAX_LENGTH, ERROR_CATEGORIES };
export type { ErrorCategory };

/** What a sent report answered: the sentence to announce, and whether it was a replay. */
export interface ReportResult {
  message: string;
  replayed: boolean;
  reportId: string;
}
