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
  approveGoldenSetAction,
  decideTriageAction,
  startEvalRunAction,
  submitAnswerFeedbackAction,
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
  vi.stubEnv("CW_WEB_EVAL_URL", "http://eval.example");
  resetEnvCache();
  fakeCookies.reset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetEnvCache();
});

describe("eval-console actions", () => {
  it("validates triage decision and posts valid decisions", async () => {
    await signIn(["admin"], "internal");
    const invalid = await decideTriageAction(
      IDLE,
      form({ item_id: "00000000-0000-4000-8000-0000000000c1", decision: "unknown" }),
    );
    expect(invalid.status).toBe("error");

    const okFake = fakeFetch([
      {
        method: "POST",
        path: "/v1/eval/triage/00000000-0000-4000-8000-0000000000c1/decision",
        status: 200,
        body: { id: "00000000-0000-4000-8000-0000000000c1", status: "accepted" },
      },
    ]);
    vi.stubGlobal("fetch", okFake.fetchImpl);
    const res = await decideTriageAction(
      IDLE,
      form({
        item_id: "00000000-0000-4000-8000-0000000000c1",
        decision: "accepted",
        note: "Example review note",
      }),
    );
    expect(res.status).toBe("ok");
  });

  it("validates answer feedback and starts eval runs with unwrapped run_id", async () => {
    await signIn(["owner"], "business");
    const missing = await submitAnswerFeedbackAction(
      IDLE,
      form({ business_id: "00000000-0000-4000-8000-0000000000b1", question: "" }),
    );
    expect(missing.status).toBe("error");

    await signIn(["admin"], "internal");
    const okFake = fakeFetch([
      {
        method: "POST",
        path: "/v1/eval/runs",
        status: 201,
        body: { run_id: "00000000-0000-4000-8000-0000000000d1" },
      },
    ]);
    vi.stubGlobal("fetch", okFake.fetchImpl);
    const started = await startEvalRunAction(IDLE, form({ suite: "qa", profile: "ci" }));
    expect(started.status).toBe("ok");
    expect(started.status === "ok" && started.value?.message).toContain(
      "00000000-0000-4000-8000-0000000000d1",
    );

    const badGolden = await approveGoldenSetAction(IDLE, form({ set_id: "", version: "" }));
    expect(badGolden.status).toBe("error");
  });
});
