// @vitest-environment node
import { randomBytes } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionWindow } from "@/entities/session/mappers";
import type { SessionClaims } from "@/entities/session/types";
import { resetEnvCache } from "@/server/env";
import { encryptSession } from "@/server/session";
import { fakeCookies } from "@/test/fake-cookies";
import { fakeIdentity, type FixtureUser, type IdentityFixture } from "@/test/identity-fixture";
import { readTenantUsers } from "./actions";

vi.mock("next/headers", async () => (await import("@/test/fake-cookies")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), refresh: vi.fn() }));

const KEY = new Uint8Array(randomBytes(32));
const IDLE = { status: "idle" } as const;

let identity: IdentityFixture;
let admin: FixtureUser;
let owner: FixtureUser;

class Redirected extends Error {
  constructor(readonly href: string) {
    super(`redirect ${href}`);
  }
}

class NotFound extends Error {}

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

async function signedInAs(
  user: FixtureUser,
  overrides: Partial<SessionClaims> = {},
): Promise<void> {
  const tenant = identity.tenants.get(user.tenantId);
  const claims: SessionClaims = {
    userId: user.id,
    tenantId: user.tenantId,
    tenantKind: tenant?.kind ?? "business",
    roles: [...user.roles],
    displayName: user.displayName,
    mfa: true,
    sv: user.sessionVersion,
    provider: "fake",
    ...sessionWindow(new Date(), 3600),
    cwToken: identity.accessToken(user, "aal2"),
    ...overrides,
  };
  fakeCookies.set("cw_session", await encryptSession(claims, KEY));
}

beforeEach(() => {
  fakeCookies.reset();
  identity = fakeIdentity();
  vi.stubGlobal("fetch", identity.fetchImpl);
  vi.stubEnv("CW_WEB_ENV", "test");
  vi.stubEnv("CW_WEB_AUTH_PROVIDER", "fake");
  vi.stubEnv("CW_WEB_SESSION_SECRET", Buffer.from(KEY).toString("base64"));
  resetEnvCache();
  vi.mocked(redirect).mockImplementation((href) => {
    throw new Redirected(String(href));
  });
  vi.mocked(notFound).mockImplementation(() => {
    throw new NotFound("not found");
  });
  admin = identity.provision({
    contact: { phone: "+910000000009" },
    kind: "internal",
    roles: ["admin"],
    displayName: "Example admin",
  });
  owner = identity.provision({
    contact: { phone: "+910000000001" },
    kind: "business",
    roles: ["owner"],
    displayName: "Example owner",
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("readTenantUsers", () => {
  it("reads the tenant's users with the reason as the x-reason header", async () => {
    await signedInAs(admin);
    const state = await readTenantUsers(
      IDLE,
      form({ tenant_id: owner.tenantId, reason: "Support case 12 in 2000" }),
    );
    expect(state.status).toBe("ok");
    if (state.status === "ok") {
      expect(state.value?.users.map((user) => user.name)).toEqual(["Example owner"]);
      expect(state.value?.reason).toBe("Support case 12 in 2000");
      expect(state.message).toBe("1 people read; the read is in the tenant's audit trail.");
    }
    expect(identity.usersReadReasons).toEqual(["Support case 12 in 2000"]);
    const sent = identity.requests.find((request) => request.pathname.endsWith("/users"));
    expect(sent?.headers["x-reason"]).toBe("Support case 12 in 2000");
    expect(sent?.headers.authorization).toBe(`Bearer ${identity.accessToken(admin, "aal2")}`);
  });

  it("refuses a short reason on its field without a request, and an unknown tenant as identity does", async () => {
    await signedInAs(admin);
    const short = await readTenantUsers(IDLE, form({ tenant_id: owner.tenantId, reason: "short" }));
    expect(short.status).toBe("error");
    if (short.status === "error")
      expect(short.fieldErrors?.reason?.[0]).toBe("Enter at least 10 characters.");
    expect(identity.usersReadReasons).toEqual([]);
    const missing = await readTenantUsers(
      IDLE,
      form({
        tenant_id: "00000000-0000-4000-8000-000000000000",
        reason: "Support case 12 in 2000",
      }),
    );
    expect(missing.status).toBe("error");
    if (missing.status === "error")
      expect(missing.problem?.type).toContain("identity-tenant-not-found");
  });

  it("answers an analyst with the tool's 404 and sends a session without the factor to verify it", async () => {
    const analyst = identity.provision({
      contact: { phone: "+910000000008" },
      kind: "internal",
      roles: ["analyst"],
      displayName: "Example analyst",
    });
    await signedInAs(analyst);
    await expect(
      readTenantUsers(IDLE, form({ tenant_id: owner.tenantId, reason: "Support case 12 in 2000" })),
    ).rejects.toBeInstanceOf(NotFound);
    await signedInAs(admin, { mfa: false });
    await expect(
      readTenantUsers(IDLE, form({ tenant_id: owner.tenantId, reason: "x" })),
    ).rejects.toMatchObject({
      href: `/account/mfa?next=${encodeURIComponent(`/admin/tenants/${owner.tenantId}`)}`,
    });
  });
});
