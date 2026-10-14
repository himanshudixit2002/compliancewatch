import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/server/env";
import { auditPageDto } from "@/test/audit-fixture";
import { fakeFetch } from "@/test/fake-fetch";
import { AUDIT_PAGE_SIZE, readAuditPage } from "./audit";

const SESSION = {
  userId: "00000000-0000-4000-8000-0000000000ab",
  tenantId: "00000000-0000-4000-8000-0000000000aa",
  tenantKind: "business" as const,
  roles: ["owner" as const],
  cwToken: "cw.example.token",
};

beforeEach(() => {
  vi.stubEnv("CW_WEB_ENV", "test");
  vi.stubEnv("CW_WEB_AUTH_PROVIDER", "fake");
  resetEnvCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("readAuditPage", () => {
  it("sends every filter the route takes, the bearer and the tenant, and never caches", async () => {
    const fake = fakeFetch([{ method: "GET", path: "/v1/identity/audit", body: auditPageDto() }]);
    const result = await readAuditPage(
      { session: SESSION, fetchImpl: fake.fetchImpl },
      {
        subjectType: "user",
        subjectId: "u1",
        action: "user.disabled",
        from: "2000-01-01T00:00:00+05:30",
        to: "2000-01-02T00:00:00+05:30",
        cursor: "c1",
        limit: AUDIT_PAGE_SIZE,
      },
    );
    expect(result.ok).toBe(true);
    const request = fake.requests[0];
    expect(request?.cache).toBe("no-store");
    expect(request?.headers.authorization).toBe("Bearer cw.example.token");
    expect(request?.headers["x-tenant-id"]).toBe(SESSION.tenantId);
    const url = new URL(request?.url ?? "");
    expect(url.searchParams.get("subject_type")).toBe("user");
    expect(url.searchParams.get("subject_id")).toBe("u1");
    expect(url.searchParams.get("action")).toBe("user.disabled");
    expect(url.searchParams.get("from")).toBe("2000-01-01T00:00:00+05:30");
    expect(url.searchParams.get("to")).toBe("2000-01-02T00:00:00+05:30");
    expect(url.searchParams.get("cursor")).toBe("c1");
    expect(url.searchParams.get("limit")).toBe(String(AUDIT_PAGE_SIZE));
  });

  it("keeps the limit within the route's bounds and passes a problem on", async () => {
    const fake = fakeFetch([
      { method: "GET", path: "/v1/identity/audit", status: 422, problem: { title: "bad cursor" } },
    ]);
    const result = await readAuditPage(
      { session: SESSION, fetchImpl: fake.fetchImpl },
      { limit: 9999 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("validation");
    expect(new URL(fake.requests[0]?.url ?? "").searchParams.get("limit")).toBe("200");
  });
});
