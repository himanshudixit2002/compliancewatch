// @vitest-environment node
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionWindow } from "@/entities/session/mappers";
import type { SessionClaims } from "@/entities/session/types";
import { resetEnvCache } from "@/server/env";
import { encryptSession } from "@/server/session";
import { fakeCookies } from "@/test/fake-cookies";
import { fakeFetch } from "@/test/fake-fetch";
import {
  attachEvidenceAction,
  queueBackfillAction,
  sampleReviewTasksAction,
  updateModelRouteAction,
} from "./actions";

vi.mock("next/headers", async () => (await import("@/test/fake-cookies")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw new Error(`redirect:${href}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const KEY = new Uint8Array(randomBytes(32));
const IDLE = { status: "idle" } as const;

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
}

async function signIn(roles: SessionClaims["roles"], tenantKind: SessionClaims["tenantKind"]) {
  const claims: SessionClaims = {
    userId: "00000000-0000-4000-8000-000000000010",
    tenantId:
      tenantKind === "internal"
        ? "00000000-0000-4000-8000-000000000001"
        : "00000000-0000-4000-8000-0000000000a9",
    tenantKind,
    roles,
    displayName: "Example user",
    mfa: true,
    sv: 1,
    provider: "fake",
    ...sessionWindow(new Date(), 3600),
  };
  fakeCookies.set("cw_session", await encryptSession(claims, KEY));
}

beforeEach(() => {
  vi.stubEnv("CW_WEB_ENV", "test");
  vi.stubEnv("CW_WEB_SESSION_SECRET", Buffer.from(KEY).toString("base64url"));
  vi.stubEnv("CW_WEB_PIPELINE_URL", "http://pipeline.example");
  vi.stubEnv("CW_WEB_RULEBOOK_URL", "http://rulebook.example");
  vi.stubEnv("CW_WEB_LLM_GATEWAY_URL", "http://llm.example");
  vi.stubEnv("CW_WEB_OBLIGATION_URL", "http://obligation.example");
  resetEnvCache();
  fakeCookies.reset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetEnvCache();
});

describe("platform-extensions actions", () => {
  it("refuses backfill without the write token and sends x-cw-write-token when set", async () => {
    await signIn(["admin"], "internal");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const missingToken = await queueBackfillAction(
      IDLE,
      form({
        source_key: "example_feed",
        date_from: "2000-01-01",
        date_to: "2000-01-10",
        reason: "Example backfill reason",
      }),
    );
    expect(missingToken.status).toBe("error");
    expect(fetchSpy).not.toHaveBeenCalled();

    vi.stubEnv("CW_WEB_RULEBOOK_WRITE_TOKEN", "example-write-token");
    resetEnvCache();
    const okFake = fakeFetch([
      {
        method: "POST",
        path: "/v1/pipeline/backfills",
        status: 202,
        body: { id: "00000000-0000-4000-8000-0000000000e1", status: "queued" },
      },
    ]);
    vi.stubGlobal("fetch", okFake.fetchImpl);
    const queued = await queueBackfillAction(
      IDLE,
      form({
        source_key: "example_feed",
        date_from: "2000-01-01",
        date_to: "2000-01-10",
        reason: "Example backfill reason",
      }),
    );
    expect(queued.status).toBe("ok");
    expect(okFake.requests[0]?.headers["x-cw-write-token"]).toBe("example-write-token");
  });

  it("sends x-cw-review-token when sampling review tasks", async () => {
    await signIn(["reviewer"], "internal");
    vi.stubEnv("CW_WEB_RULEBOOK_REVIEW_TOKEN", "example-review-token");
    resetEnvCache();
    const okFake = fakeFetch([
      {
        method: "POST",
        path: "/v1/rulebook/review/samples",
        status: 200,
        body: {
          requested: 2,
          total_eligible: 3,
          sampled: [
            {
              task_id: "00000000-0000-4000-8000-0000000000f1",
              rule_key: "example_rule",
              title: "Example task",
            },
          ],
        },
      },
    ]);
    vi.stubGlobal("fetch", okFake.fetchImpl);
    const res = await sampleReviewTasksAction(IDLE, form({ sample_size: "2" }));
    expect(res.status).toBe("ok");
    expect(okFake.requests[0]?.headers["x-cw-review-token"]).toBe("example-review-token");
  });

  it("validates model feature enum and evidence UUIDs before calling services", async () => {
    await signIn(["admin"], "internal");
    const badFeature = await updateModelRouteAction(
      IDLE,
      form({ feature: "relations", primary: "fake/echo" }),
    );
    expect(badFeature.status).toBe("error");

    await signIn(["owner"], "business");
    const badIds = await attachEvidenceAction(
      IDLE,
      form({ business_id: "not-a-uuid", obligation_id: "nope" }),
    );
    expect(badIds.status).toBe("error");
  });
});
