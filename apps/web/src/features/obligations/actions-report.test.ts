// @vitest-environment node
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionWindow } from "@/entities/session/mappers";
import type { SessionClaims } from "@/entities/session/types";
import { IDEMPOTENCY_KEY_FIELD, REPLAYED_HEADER } from "@/server/api/idempotency";
import { resetEnvCache } from "@/server/env";
import { resetFlagReader } from "@/server/flags";
import { encryptSession } from "@/server/session";
import { errorReportDto } from "@/test/error-report-fixture";
import { fakeCookies } from "@/test/fake-cookies";
import { fakeFetch, problemResponse } from "@/test/fake-fetch";
import { ENTITY_ID, OBLIGATION_ID, TENANT_ID } from "@/test/obligation-fixture";
import { reportObligationError } from "./actions";
import { REPORT_FIELDS } from "./ui/report-error-shared";

vi.mock("next/headers", async () => (await import("@/test/fake-cookies")).nextHeadersMock());
vi.mock("next/cache", () => ({ updateTag: vi.fn(), revalidatePath: vi.fn() }));

const KEY = new Uint8Array(randomBytes(32));
const IDLE = { status: "idle" } as const;
const USER = "7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const FORM_UUID = "5d1c8b2e-3f4a-4b6c-8d9e-0f1a2b3c4d5e";
const ROUTE = `/v1/obligation/obligations/${OBLIGATION_ID}/error-reports`;

async function signedIn(): Promise<void> {
  const claims: SessionClaims = {
    userId: USER,
    tenantId: TENANT_ID,
    tenantKind: "business",
    roles: ["staff"],
    displayName: "Example staff",
    mfa: false,
    sv: 1,
    provider: "fake",
    ...sessionWindow(new Date(), 3600),
  };
  fakeCookies.set("cw_session", await encryptSession(claims, KEY));
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  data.set(REPORT_FIELDS.businessId, ENTITY_ID);
  data.set(REPORT_FIELDS.obligationId, OBLIGATION_ID);
  data.set(IDEMPOTENCY_KEY_FIELD, FORM_UUID);
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(async () => {
  fakeCookies.reset();
  vi.stubEnv("CW_WEB_ENV", "test");
  vi.stubEnv("CW_WEB_AUTH_PROVIDER", "fake");
  vi.stubEnv("CW_WEB_SESSION_SECRET", Buffer.from(KEY).toString("base64"));
  vi.stubEnv("CW_FLAG_OBLIGATION_ERROR_REPORTS", "true");
  resetEnvCache();
  await resetFlagReader();
  vi.mocked(redirect).mockImplementation((href) => {
    throw new Error(`redirect ${String(href)}`);
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetEnvCache();
  await resetFlagReader();
});

describe("reportObligationError", () => {
  it("sends the report with the key and says when it was a replay", async () => {
    await signedIn();
    const fake = fakeFetch([
      {
        method: "POST",
        path: ROUTE,
        status: 201,
        body: errorReportDto(),
        headers: { [REPLAYED_HEADER]: "true" },
      },
    ]);
    vi.stubGlobal("fetch", fake.fetchImpl);
    const state = await reportObligationError(
      IDLE,
      form({
        [REPORT_FIELDS.category]: "steps",
        [REPORT_FIELDS.description]: " Step 2 is missing. ",
      }),
    );
    expect(state.status).toBe("ok");
    if (state.status === "ok") {
      expect(state.value?.replayed).toBe(true);
      expect(state.message).toMatch(/was sent to the regulatory team/);
      expect(state.message).toMatch(/already/i);
    }
    const sent = fake.requests[0];
    expect(sent?.headers["idempotency-key"]).toBe(FORM_UUID);
    expect(sent?.body).toEqual({ category: "steps", description: "Step 2 is missing." });
  });

  it("refuses the form's shape on its fields without a request", async () => {
    await signedIn();
    const fake = fakeFetch([]);
    vi.stubGlobal("fetch", fake.fetchImpl);
    const state = await reportObligationError(IDLE, form({ [REPORT_FIELDS.category]: "nope" }));
    expect(state.status).toBe("error");
    if (state.status === "error") {
      expect(state.fieldErrors?.category?.[0]).toBe("Choose what is wrong.");
      expect(state.fieldErrors?.description?.[0]).toBe("Describe what is wrong.");
    }
    expect(fake.requests).toHaveLength(0);
  });

  it("says the report is not available while the flag is off, and when the service answers 404", async () => {
    await signedIn();
    vi.stubEnv("CW_FLAG_OBLIGATION_ERROR_REPORTS", "false");
    await resetFlagReader();
    const fake = fakeFetch([]);
    vi.stubGlobal("fetch", fake.fetchImpl);
    const off = await reportObligationError(
      IDLE,
      form({ [REPORT_FIELDS.category]: "other", [REPORT_FIELDS.description]: "x" }),
    );
    expect(off).toEqual({
      status: "error",
      formErrors: ["Reporting an error is not available for this account yet."],
    });
    expect(fake.requests).toHaveLength(0);

    vi.stubEnv("CW_FLAG_OBLIGATION_ERROR_REPORTS", "true");
    await resetFlagReader();
    const refusing = fakeFetch(() =>
      problemResponse(404, {
        type: "urn:compliancewatch:problem:obligation-error-reports-disabled",
      }),
    );
    vi.stubGlobal("fetch", refusing.fetchImpl);
    const disabled = await reportObligationError(
      IDLE,
      form({ [REPORT_FIELDS.category]: "other", [REPORT_FIELDS.description]: "x" }),
    );
    expect(disabled.status).toBe("error");
    if (disabled.status === "error") {
      expect(disabled.formErrors?.[0]).toMatch(/not available/);
    }
    expect(refusing.requests).toHaveLength(1);
  });
});
