import { describe, expect, it } from "vitest";
import {
  CORRECTING_VERSION_ID,
  REPORT_ID,
  errorReportDto,
  errorReviewDto,
  errorReviewGroupDto,
} from "@/test/error-report-fixture";
import {
  errorDecisionToDto,
  errorReportFromDto,
  errorReportPageFromDto,
  errorReviewPageFromDto,
  newErrorReportToDto,
} from "./mappers";

describe("error report mappers", () => {
  it("maps the tenant's report and page", () => {
    const report = errorReportFromDto(
      errorReportDto({ status: "confirmed", correcting_rule_version_id: CORRECTING_VERSION_ID }),
    );
    expect(report.id).toBe(REPORT_ID);
    expect(report.category).toBe("due_date");
    expect(report.correctingRuleVersionId).toBe(CORRECTING_VERSION_ID);
    const page = errorReportPageFromDto({ items: [errorReportDto()], next_cursor: "c2" });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe("c2");
    expect(newErrorReportToDto({ category: "steps", description: "Example" })).toEqual({
      category: "steps",
      description: "Example",
    });
  });

  it("maps the rulebook's review page with its groups, and a decision with the analyst", () => {
    const page = errorReviewPageFromDto({
      items: [errorReviewDto()],
      next_cursor: null,
      groups: [errorReviewGroupDto()],
    });
    expect(page.items[0]?.receivedAt).toBe("2000-01-10T06:31:00Z");
    expect(page.groups[0]).toEqual({
      ruleVersionId: errorReviewGroupDto().rule_version_id,
      ruleKey: "example_return",
      version: 2,
      title: "Example return",
      open: 1,
      oldestReceivedAt: "2000-01-10T06:31:00Z",
    });
    expect(
      errorDecisionToDto(
        { outcome: "confirmed", notes: "Fixed", correctingRuleVersionId: CORRECTING_VERSION_ID },
        "00000000-0000-4000-8000-0000000000ac",
      ),
    ).toEqual({
      actor_id: "00000000-0000-4000-8000-0000000000ac",
      decision: "confirmed",
      notes: "Fixed",
      correcting_rule_version_id: CORRECTING_VERSION_ID,
    });
  });
});
