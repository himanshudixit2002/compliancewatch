import { describe, expect, it } from "vitest";
import { errorReviewFromDto, errorReviewGroupFromDto } from "@/entities/error-report/mappers";
import { relationFromDto } from "@/entities/rulebook/mappers";
import {
  CORRECTING_VERSION_ID,
  REPORT_RULE_VERSION_ID,
  errorReviewDto,
  errorReviewGroupDto,
} from "@/test/error-report-fixture";
import { relationDto } from "@/test/rulebook-fixture";
import {
  correctingVersionsOf,
  groupRow,
  groupRows,
  parseDecisionForm,
  readReviewQuery,
  reviewHref,
  reviewRow,
} from "./error-reports";

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

describe("readReviewQuery and reviewHref", () => {
  it("reads the status (open by default), a version and the cursor", () => {
    expect(readReviewQuery({})).toEqual({ status: "open", ruleVersionId: null, cursor: null });
    expect(
      readReviewQuery({
        status: "rejected",
        rule_version_id: REPORT_RULE_VERSION_ID.toUpperCase(),
        cursor: "c1",
      }),
    ).toEqual({ status: "rejected", ruleVersionId: REPORT_RULE_VERSION_ID, cursor: "c1" });
    expect(readReviewQuery({ status: "nope", rule_version_id: "not-an-id" })).toEqual({
      status: "open",
      ruleVersionId: null,
      cursor: null,
    });
    expect(reviewHref("/admin/error-reports", { status: "open", ruleVersionId: null })).toBe(
      "/admin/error-reports",
    );
    expect(
      reviewHref("/admin/error-reports", { status: "confirmed", ruleVersionId: "v1" }, "c2"),
    ).toBe("/admin/error-reports?status=confirmed&rule_version_id=v1&cursor=c2");
  });
});

describe("the rows", () => {
  it("offers the versions with a corrects relation to the reported one, once each", () => {
    const relations = [
      relationDto({
        relation: "corrects",
        from_rule_version_id: CORRECTING_VERSION_ID,
        to_rule_version_id: REPORT_RULE_VERSION_ID,
        to_kind: "rule_version",
        to_ref: REPORT_RULE_VERSION_ID,
      }),
      relationDto({
        relation_id: "00000000-0000-4000-8000-0000000000b2",
        relation: "corrects",
        from_rule_version_id: CORRECTING_VERSION_ID,
        to_rule_version_id: REPORT_RULE_VERSION_ID,
      }),
      relationDto({
        relation_id: "00000000-0000-4000-8000-0000000000b3",
        relation: "amends",
        from_rule_version_id: "00000000-0000-4000-8000-0000000000d3",
        to_rule_version_id: REPORT_RULE_VERSION_ID,
      }),
    ].map(relationFromDto);
    expect(correctingVersionsOf(relations, REPORT_RULE_VERSION_ID)).toEqual([
      { ruleVersionId: CORRECTING_VERSION_ID, evidence: "en.p1" },
    ]);
    expect(correctingVersionsOf(relations, "other")).toEqual([]);
  });

  it("words a report and a group, and keeps the rows under their version", () => {
    const row = reviewRow(errorReviewFromDto(errorReviewDto()), [
      { ruleVersionId: CORRECTING_VERSION_ID, evidence: "en.p1" },
    ]);
    expect(row.categoryLabel).toBe("Due date");
    expect(row.statusLabel).toBe("Open");
    expect(row.description).toContain("[PAN]");
    expect(row.correctingVersions).toHaveLength(1);
    const decided = reviewRow(
      errorReviewFromDto(
        errorReviewDto({
          status: "confirmed",
          decided_at: "2000-01-12T06:30:00Z",
          correcting_rule_version_id: CORRECTING_VERSION_ID,
        }),
      ),
      [],
    );
    expect(decided.decided).toMatch(/12 Jan 2000/);
    const group = groupRow(errorReviewGroupFromDto(errorReviewGroupDto()), "/admin/error-reports");
    expect(group.label).toBe("example_return v2");
    expect(group.href).toBe(`/admin/error-reports?rule_version_id=${REPORT_RULE_VERSION_ID}`);
    expect(
      groupRow(
        errorReviewGroupFromDto(errorReviewGroupDto({ rule_key: null, version: null })),
        "/x",
      ).label,
    ).toBe(REPORT_RULE_VERSION_ID);
    const other = reviewRow(
      errorReviewFromDto(
        errorReviewDto({
          report_id: "00000000-0000-4000-8000-00000000e002",
          rule_version_id: CORRECTING_VERSION_ID,
        }),
      ),
      [],
    );
    expect(groupRows([row, decided, other]).map((group) => group.rows.length)).toEqual([2, 1]);
  });
});

describe("parseDecisionForm", () => {
  it("needs the report, the outcome, a version for a confirmation and notes for a rejection", () => {
    const confirmed = parseDecisionForm(
      form({
        report_id: "00000000-0000-4000-8000-00000000E001",
        outcome: "confirmed",
        correcting_rule_version_id: CORRECTING_VERSION_ID,
        notes: " Fixed in v3 ",
      }),
    );
    expect(confirmed).toEqual({
      ok: true,
      reportId: "00000000-0000-4000-8000-00000000e001",
      outcome: "confirmed",
      notes: "Fixed in v3",
      correctingRuleVersionId: CORRECTING_VERSION_ID,
    });
    const missing = parseDecisionForm(form({ report_id: "nope", outcome: "confirmed" }));
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.fieldErrors.report_id?.[0]).toBe("The form named no report.");
      expect(missing.fieldErrors.correcting_rule_version_id?.[0]).toMatch(/needs the version/);
    }
    const rejected = parseDecisionForm(
      form({ report_id: CORRECTING_VERSION_ID, outcome: "rejected", notes: "" }),
    );
    expect(rejected.ok).toBe(false);
    if (!rejected.ok)
      expect(rejected.fieldErrors.notes?.[0]).toBe("Say why the report is rejected.");
    const wrong = parseDecisionForm(
      form({ report_id: CORRECTING_VERSION_ID, outcome: "maybe", notes: "x".repeat(2001) }),
    );
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(wrong.fieldErrors.outcome?.[0]).toBe("Choose confirmed or rejected.");
      expect(wrong.fieldErrors.notes?.[0]).toMatch(/at most 2000/);
    }
  });
});
