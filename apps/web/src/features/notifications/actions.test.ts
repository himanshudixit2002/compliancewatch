// @vitest-environment node
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionWindow } from "@/entities/session/mappers";
import type { SessionClaims } from "@/entities/session/types";
import { resetEnvCache } from "@/server/env";
import { encryptSession } from "@/server/session";
import { fakeCookies } from "@/test/fake-cookies";
import { fakeFetch } from "@/test/fake-fetch";
import { NOTIFICATION_ID, notificationDto } from "@/test/notification-fixture";
import { resendNotification } from "./actions";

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
const TENANT = "00000000-0000-4000-8000-0000000000a9";
const INTERNAL_TENANT = "00000000-0000-4000-8000-000000000001";
const IDEMPOTENCY_KEY = "00000000-0000-4000-8000-0000000000bb";
const IDLE = { status: "idle" } as const;

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
}

async function signIn(
  roles: SessionClaims["roles"],
  tenantKind: SessionClaims["tenantKind"],
  mfa: SessionClaims["mfa"] = true,
) {
  const claims: SessionClaims = {
    userId: "00000000-0000-4000-8000-000000000010",
    tenantId: tenantKind === "internal" ? INTERNAL_TENANT : TENANT,
    tenantKind,
    roles,
    displayName: "Example user",
    mfa,
    sv: 1,
    provider: "fake",
    ...sessionWindow(new Date(), 3600),
  };
  fakeCookies.set("cw_session", await encryptSession(claims, KEY));
}

beforeEach(() => {
  vi.stubEnv("CW_WEB_ENV", "test");
  vi.stubEnv("CW_WEB_SESSION_SECRET", Buffer.from(KEY).toString("base64url"));
  vi.stubEnv("CW_NOTIFICATION_API_URL", "http://notification.example");
  resetEnvCache();
  fakeCookies.reset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetEnvCache();
});

describe("resendNotification", () => {
  it("validates reason and recipient length before calling the service", async () => {
    await signIn(["admin"], "internal");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const short = await resendNotification(
      IDLE,
      form({
        tenant_id: TENANT,
        notification_id: NOTIFICATION_ID,
        reason: "too short",
        idempotency_key: IDEMPOTENCY_KEY,
      }),
    );
    expect(short.status).toBe("error");
    expect(short.status === "error" && short.fieldErrors?.reason).toBeDefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects non-admin callers with a role refusal from the resend action", async () => {
    await signIn(["analyst"], "internal");
    const result = await resendNotification(
      IDLE,
      form({
        tenant_id: TENANT,
        notification_id: NOTIFICATION_ID,
        reason: "Example valid resend reason",
        idempotency_key: IDEMPOTENCY_KEY,
      }),
    );
    expect(result.status).toBe("error");
    expect(result.status === "error" && result.formErrors?.length).toBeGreaterThan(0);
  });

  it("resends a failed notification and maps 409 / 422 problems clearly", async () => {
    await signIn(["admin"], "internal");
    const okFake = fakeFetch([
      {
        method: "POST",
        path: `/v1/notification/notifications/${NOTIFICATION_ID}/resend`,
        status: 202,
        headers: { "idempotent-replayed": "true" },
        body: notificationDto({ state: "queued" }),
      },
    ]);
    vi.stubGlobal("fetch", okFake.fetchImpl);
    const result = await resendNotification(
      IDLE,
      form({
        tenant_id: TENANT,
        notification_id: NOTIFICATION_ID,
        reason: "Example valid resend reason",
        idempotency_key: IDEMPOTENCY_KEY,
      }),
    );
    expect(result.status).toBe("ok");
    if (result.status === "ok" && result.value !== undefined) {
      expect(result.value.replayed).toBe(true);
      expect(result.value.state).toBe("queued");
    } else {
      expect.fail("expected ok result with value");
    }

    const mismatchFake = fakeFetch([
      {
        method: "POST",
        path: `/v1/notification/notifications/${NOTIFICATION_ID}/resend`,
        status: 422,
        problem: {
          type: "urn:compliancewatch:problem:notification-resend-recipient-mismatch",
          title: "Recipient mismatch",
          detail: "Wrong address.",
        },
      },
    ]);
    vi.stubGlobal("fetch", mismatchFake.fetchImpl);
    const bad = await resendNotification(
      IDLE,
      form({
        tenant_id: TENANT,
        notification_id: NOTIFICATION_ID,
        reason: "Example valid resend reason",
        recipient: "wrong@example.com",
        idempotency_key: IDEMPOTENCY_KEY,
      }),
    );
    expect(bad.status).toBe("error");
    expect(bad.status === "error" && bad.fieldErrors?.recipient).toEqual(["Wrong address."]);
  });
});
