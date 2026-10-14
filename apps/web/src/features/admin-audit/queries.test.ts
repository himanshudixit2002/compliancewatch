import { describe, expect, it } from "vitest";
import { auditPageFromDto } from "@/entities/audit/mappers";
import type { AuditQuery } from "@/server/audit";
import { err, ok, webError } from "@/server/result";
import { auditEntryDto, auditPageDto } from "@/test/audit-fixture";
import { NO_AUDIT_FILTER, readAuditQuery } from "./model/audit";
import { getAuditTrail } from "./queries";

const SESSION = {
  userId: "00000000-0000-4000-8000-0000000000ab",
  tenantId: "00000000-0000-4000-8000-0000000000aa",
  tenantKind: "internal" as const,
  roles: ["admin" as const],
};

function port(nextCursor: string | null, sent: AuditQuery[] = []) {
  return {
    page: async (query: AuditQuery) => {
      sent.push(query);
      return ok(auditPageFromDto(auditPageDto([auditEntryDto()], nextCursor)));
    },
  };
}

describe("getAuditTrail", () => {
  it("reads one page under the filter and links the next and the first", async () => {
    const sent: AuditQuery[] = [];
    const read = readAuditQuery({ subject_type: "user", cursor: "c1" });
    const trail = await getAuditTrail(SESSION, "/admin/audit", read, { port: port("c2", sent) });
    expect(trail.ok).toBe(true);
    if (!trail.ok) return;
    expect(trail.value.asked).toBe(true);
    expect(trail.value.entries).toHaveLength(1);
    expect(trail.value.nextHref).toBe("/admin/audit?subject_type=user&cursor=c2");
    expect(trail.value.firstHref).toBe("/admin/audit?subject_type=user");
    expect(sent[0]).toEqual({ limit: 50, subjectType: "user", cursor: "c1" });
  });

  it("asks nothing for a filter the route would refuse", async () => {
    const sent: AuditQuery[] = [];
    const read = readAuditQuery({ from: "not-a-date" });
    const trail = await getAuditTrail(SESSION, "/admin/audit", read, { port: port(null, sent) });
    expect(trail.ok && !trail.value.asked).toBe(true);
    expect(sent).toHaveLength(0);
  });

  it("passes identity's refusal on", async () => {
    const refused = {
      page: async () => err(webError("forbidden", "test", "Refused")),
    };
    const trail = await getAuditTrail(SESSION, "/admin/audit", readAuditQuery({}), {
      port: refused,
    });
    expect(trail.ok).toBe(false);
    expect(readAuditQuery({}).filter).toEqual(NO_AUDIT_FILTER);
  });
});
