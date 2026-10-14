import { describe, expect, it } from "vitest";
import { errorReviewPageFromDto } from "@/entities/error-report/mappers";
import { relationFromDto } from "@/entities/rulebook/mappers";
import { err, ok, webError } from "@/server/result";
import {
  CORRECTING_VERSION_ID,
  REPORT_RULE_VERSION_ID,
  errorReviewDto,
  errorReviewGroupDto,
} from "@/test/error-report-fixture";
import { relationDto } from "@/test/rulebook-fixture";
import type { ErrorReviewPort, ReviewQuery } from "./gateway";
import { readReviewQuery } from "./model/error-reports";
import { getErrorReview } from "./queries";

const SESSION = {
  userId: "00000000-0000-4000-8000-0000000000ab",
  tenantId: "00000000-0000-4000-8000-0000000000aa",
  tenantKind: "internal" as const,
  roles: ["analyst" as const],
};

const allowed = async () => ({ allowed: true as const });

function port(sent: ReviewQuery[] = [], relationsFail = false): ErrorReviewPort {
  return {
    page: async (query) => {
      sent.push(query);
      return ok(
        errorReviewPageFromDto({
          items: [
            errorReviewDto(),
            errorReviewDto({
              report_id: "00000000-0000-4000-8000-00000000e002",
              rule_version_id: CORRECTING_VERSION_ID,
              status: "rejected",
              decided_at: "2000-01-12T06:30:00Z",
            }),
          ],
          next_cursor: "c2",
          groups: [errorReviewGroupDto()],
        }),
      );
    },
    correctingRelations: async (ruleVersionId) =>
      relationsFail
        ? err(webError("unavailable", "test", "down"))
        : ok([
            relationFromDto(
              relationDto({
                relation: "corrects",
                from_rule_version_id: CORRECTING_VERSION_ID,
                to_rule_version_id: ruleVersionId,
              }),
            ),
          ]),
  };
}

describe("getErrorReview", () => {
  it("reads the page, the groups and the correcting versions of each open report's version", async () => {
    const sent: ReviewQuery[] = [];
    const view = await getErrorReview(
      SESSION,
      "/admin/error-reports",
      readReviewQuery({ cursor: "c1" }),
      {
        port: port(sent),
        access: allowed,
      },
    );
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(sent[0]).toEqual({ status: "open", limit: 50, cursor: "c1" });
    expect(view.value.groups[0]?.label).toBe("example_return v2");
    expect(view.value.rows[0]?.correctingVersions).toEqual([
      { ruleVersionId: CORRECTING_VERSION_ID, evidence: "en.p1" },
    ]);
    expect(view.value.rows[1]?.correctingVersions).toEqual([]);
    expect(view.value.nextHref).toBe("/admin/error-reports?cursor=c2");
    expect(view.value.firstHref).toBe("/admin/error-reports");
    expect(view.value.access.allowed).toBe(true);
  });

  it("offers nothing for a version whose relations could not be read, and passes a failed page on", async () => {
    const view = await getErrorReview(
      SESSION,
      "/admin/error-reports",
      readReviewQuery({ rule_version_id: REPORT_RULE_VERSION_ID }),
      {
        port: port([], true),
        access: allowed,
      },
    );
    expect(view.ok && view.value.rows[0]?.correctingVersions).toEqual([]);
    const failing: ErrorReviewPort = {
      page: async () => err(webError("unavailable", "test", "down")),
      correctingRelations: async () => ok([]),
    };
    expect(
      (
        await getErrorReview(SESSION, "/admin/error-reports", readReviewQuery({}), {
          port: failing,
          access: allowed,
        })
      ).ok,
    ).toBe(false);
  });
});
