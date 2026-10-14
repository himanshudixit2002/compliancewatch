import { describe, expect, it } from "vitest";
import { auditPageFromDto } from "@/entities/audit/mappers";
import type { AuditQuery } from "@/server/audit";
import { err, ok, webError } from "@/server/result";
import { auditEntryDto, auditPageDto } from "@/test/audit-fixture";
import { readActivityQuery } from "./model/activity";
import { getActivity } from "./queries";

const SESSION = {
  userId: "00000000-0000-4000-8000-0000000000ab",
  tenantId: "00000000-0000-4000-8000-0000000000aa",
  tenantKind: "business" as const,
  roles: ["owner" as const],
};

describe("getActivity", () => {
  it("reads one page for the kind of record and links the pages", async () => {
    const sent: AuditQuery[] = [];
    const port = {
      page: async (query: AuditQuery) => {
        sent.push(query);
        return ok(auditPageFromDto(auditPageDto([auditEntryDto()], "c2")));
      },
    };
    const view = await getActivity(
      SESSION,
      "/settings/activity",
      readActivityQuery({ subject_type: "user", cursor: "c1" }),
      { port },
    );
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.entries[0]?.actionLabel).toBe("User roles changed");
    expect(view.value.nextHref).toBe("/settings/activity?subject_type=user&cursor=c2");
    expect(view.value.firstHref).toBe("/settings/activity?subject_type=user");
    expect(sent[0]).toEqual({ limit: 50, subjectType: "user", cursor: "c1" });
  });

  it("passes identity's refusal on", async () => {
    const port = { page: async () => err(webError("forbidden", "test", "Refused")) };
    const view = await getActivity(SESSION, "/settings/activity", readActivityQuery({}), { port });
    expect(view.ok).toBe(false);
  });
});
