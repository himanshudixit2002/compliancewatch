import { describe, expect, it } from "vitest";
import { errorReportFromDto } from "@/entities/error-report/mappers";
import { errorReportDto } from "@/test/error-report-fixture";
import { categoryOptions, errorReportRow, isErrorCategory, parseReportForm } from "./error-reports";

const FIELDS = { category: "category", description: "description" };

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

describe("error report rows", () => {
  it("words a report with its category, status and decision", () => {
    const sent = errorReportRow(errorReportFromDto(errorReportDto()));
    expect(sent.categoryLabel).toBe("The due date");
    expect(sent.statusLabel).toBe("Submitted");
    expect(sent.decided).toBeNull();
    const decided = errorReportRow(
      errorReportFromDto(
        errorReportDto({
          status: "rejected",
          decided_at: "2000-01-12T06:30:00Z",
          notes: "The date is right.",
        }),
      ),
    );
    expect(decided.statusLabel).toBe("Rejected");
    expect(decided.decided).toMatch(/12 Jan 2000/);
    expect(decided.notes).toBe("The date is right.");
    expect(categoryOptions().map((option) => option.value)).toEqual([
      "due_date",
      "applicability",
      "steps",
      "citation",
      "other",
    ]);
    expect(isErrorCategory("steps")).toBe(true);
    expect(isErrorCategory("severity")).toBe(false);
  });
});

describe("parseReportForm", () => {
  it("takes a category the contract names and a trimmed description of 1 to 2000 characters", () => {
    expect(
      parseReportForm(form({ category: "steps", description: "  Step 2 is missing.  " }), FIELDS),
    ).toEqual({
      ok: true,
      category: "steps",
      description: "Step 2 is missing.",
    });
    const refused = parseReportForm(form({ category: "urgent", description: "   " }), FIELDS);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.fieldErrors.category?.[0]).toBe("Choose what is wrong.");
      expect(refused.fieldErrors.description?.[0]).toBe("Describe what is wrong.");
    }
    const long = parseReportForm(
      form({ category: "other", description: "x".repeat(2001) }),
      FIELDS,
    );
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.fieldErrors.description?.[0]).toMatch(/at most 2000/);
  });
});
