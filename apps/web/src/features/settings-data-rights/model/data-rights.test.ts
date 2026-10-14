import { describe, expect, it } from "vitest";
import { dataRequestFromDto } from "@/entities/data-request/mappers";
import { dataRequestDto } from "@/test/data-request-fixture";
import {
  dataRequestRow,
  deletionNotice,
  newestFirst,
  openRequestOf,
  parseDeletionForm,
  parseExportForm,
  sameName,
  serviceLabel,
} from "./data-rights";

const exportHref = (id: string) => `/api-bff/data-requests/${id}/export`;

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

describe("data request rows", () => {
  it("words a request with its deadline, the services pending and the download", () => {
    const row = dataRequestRow(dataRequestFromDto(dataRequestDto()), exportHref);
    expect(row.kindLabel).toBe("Copy of your data");
    expect(row.statusLabel).toBe("Received");
    expect(row.deadline).toBe("9 Feb 2000");
    expect(row.pending).toEqual(["Notification"]);
    expect(row.completed).toBeNull();
    expect(row.pass).toBeNull();
    expect(row.downloadHref).toBe(exportHref(row.id));
    expect(row.overdue).toBe(false);
  });

  it("names a deletion's pass, marks an overdue one and offers no download", () => {
    const row = dataRequestRow(
      dataRequestFromDto(
        dataRequestDto({ kind: "deletion", erasure_pass: 2, overdue: true, status: "in_progress" }),
      ),
      exportHref,
    );
    expect(row.pass).toBe("Erasure pass 2");
    expect(row.overdue).toBe(true);
    expect(row.statusTone).toBe("warning");
    expect(row.downloadHref).toBeNull();
    expect(serviceLabel("applicability-engine")).toBe("Applicability engine");
  });

  it("finds the open request of a kind and sorts newest first", () => {
    const older = dataRequestFromDto(
      dataRequestDto({ id: "a", requested_at: "2000-01-01T00:00:00Z" }),
    );
    const done = dataRequestFromDto(
      dataRequestDto({
        id: "b",
        kind: "deletion",
        status: "completed",
        requested_at: "2000-01-05T00:00:00Z",
      }),
    );
    const newer = dataRequestFromDto(
      dataRequestDto({ id: "c", requested_at: "2000-01-09T00:00:00Z" }),
    );
    expect(newestFirst([older, done, newer]).map((item) => item.id)).toEqual(["c", "b", "a"]);
    expect(openRequestOf([older, done, newer], "export")?.id).toBe("a");
    expect(openRequestOf([older, done, newer], "deletion")).toBeUndefined();
    expect(deletionNotice(done)).toEqual({
      requestedOn: "5 Jan 2000",
      deadline: "9 Feb 2000",
      overdue: false,
    });
  });
});

describe("the forms", () => {
  it("takes an optional reason for a copy, at most 500 characters", () => {
    expect(parseExportForm(form({}))).toEqual({ ok: true, reason: "" });
    expect(parseExportForm(form({ reason: "  A copy for the auditor  " }))).toEqual({
      ok: true,
      reason: "A copy for the auditor",
    });
    const long = parseExportForm(form({ reason: "x".repeat(501) }));
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.fieldErrors.reason?.[0]).toMatch(/at most 500/);
  });

  it("needs the tenant's name typed back and a reason of ten characters for a deletion", () => {
    const refused = parseDeletionForm(
      form({ confirm_name: "Other", reason: "short" }),
      "Example business",
    );
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.fieldErrors.confirm_name?.[0]).toMatch(/exactly as shown/);
      expect(refused.fieldErrors.reason?.[0]).toMatch(/at least 10/);
    }
    const accepted = parseDeletionForm(
      form({ confirm_name: " example BUSINESS ", reason: "Closing the business in 2000" }),
      "Example business",
    );
    expect(accepted).toEqual({ ok: true, reason: "Closing the business in 2000" });
    expect(sameName("A", "a ")).toBe(true);
    const long = parseDeletionForm(form({ confirm_name: "A", reason: "y".repeat(501) }), "A");
    expect(long.ok).toBe(false);
  });
});
