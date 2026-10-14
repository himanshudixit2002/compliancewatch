import { render, screen } from "@testing-library/react";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import { errorReviewFromDto, errorReviewGroupFromDto } from "@/entities/error-report/mappers";
import { webError } from "@/server/result";
import {
  CORRECTING_VERSION_ID,
  errorReviewDto,
  errorReviewGroupDto,
} from "@/test/error-report-fixture";
import { groupRow, readReviewQuery, reviewRow } from "../model/error-reports";
import type { ErrorReviewView } from "../queries";
import { AdminErrorReportsView } from "./error-reports-view";

const CRUMBS = [
  { id: "admin.home", href: "/admin", label: "Internal tools" },
  { id: "admin.error-reports", href: "/admin/error-reports", label: "Error reports" },
];

function view(overrides: Partial<ErrorReviewView> = {}): ErrorReviewView {
  return {
    read: readReviewQuery({}),
    groups: [groupRow(errorReviewGroupFromDto(errorReviewGroupDto()), "/admin/error-reports")],
    rows: [
      reviewRow(errorReviewFromDto(errorReviewDto()), [
        { ruleVersionId: CORRECTING_VERSION_ID, evidence: "en.p1" },
      ]),
      reviewRow(
        errorReviewFromDto(
          errorReviewDto({
            report_id: "00000000-0000-4000-8000-00000000e002",
            status: "rejected",
            decided_at: "2000-01-12T06:30:00Z",
            notes: "The date is right.",
          }),
        ),
        [],
      ),
    ],
    nextHref: "/admin/error-reports?cursor=c2",
    firstHref: null,
    access: { allowed: true },
    ...overrides,
  };
}

const decide = vi.fn(async () => ({ status: "idle" as const }));

describe("AdminErrorReportsView", () => {
  it("counts the open reports per version, lists the reports under their version and offers a decision", async () => {
    const { container } = render(
      <AdminErrorReportsView
        title="Error reports"
        crumbs={CRUMBS}
        pageHref="/admin/error-reports"
        view={view()}
        decide={decide}
        versionHref={(id) => `/admin/rulebook/versions/${id}`}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Error reports" })).toBeDefined();
    expect(container.querySelector("[data-group]")?.textContent).toContain("example_return v2");
    expect(container.querySelectorAll("[data-version-group]")).toHaveLength(1);
    const open = container.querySelector("tr[data-status='open']") as HTMLElement;
    expect(open.textContent).toContain("[PAN]");
    expect(open.querySelector("button")?.textContent).toBe("Decide");
    const rejected = container.querySelector("tr[data-status='rejected']") as HTMLElement;
    expect(rejected.textContent).toContain("The date is right.");
    expect(rejected.querySelector("button")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Show reports by status" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Older reports" })).toBeDefined();
    expect(await runAxe(container)).toHaveNoViolations();
  });

  it("says what holds decisions back, and that nothing is in a status", async () => {
    const refused = webError(
      "unavailable",
      "web-rulebook-writes-off",
      "Decisions wait for a flag",
      "Turn on web.admin_rulebook_writes.",
    );
    const { container } = render(
      <AdminErrorReportsView
        title="Error reports"
        crumbs={CRUMBS}
        pageHref="/admin/error-reports"
        view={view({
          rows: [],
          groups: [],
          read: readReviewQuery({ status: "confirmed" }),
          nextHref: null,
          access: {
            allowed: false,
            refusal: "flag",
            error: refused,
            flag: "web.admin_rulebook_writes",
          },
        })}
        decide={decide}
        versionHref={null}
      />,
    );
    expect(container.querySelector("[data-slot='decide-off']")?.textContent).toContain(
      "web.admin_rulebook_writes",
    );
    expect(container.textContent).toContain("No Confirmed report");
    expect(container.querySelector("[data-slot='groups-none']")).not.toBeNull();
    expect(await runAxe(container)).toHaveNoViolations();
  });
});
