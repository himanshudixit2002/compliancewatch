// @vitest-environment node
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionWindow } from "@/entities/session/mappers";
import type { SessionClaims } from "@/entities/session/types";
import { resetEnvCache } from "@/server/env";
import { encryptSession } from "@/server/session";
import { fakeCookies } from "@/test/fake-cookies";
import { fakeIdentity, type FixtureUser, type IdentityFixture } from "@/test/identity-fixture";
import { requestDeletion, requestExport } from "./actions";

vi.mock("next/headers", async () => (await import("@/test/fake-cookies")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), refresh: vi.fn() }));

const KEY = new Uint8Array(randomBytes(32));
const SECRET = Buffer.from(KEY).toString("base64");
const IDLE = { status: "idle" } as const;

let identity: IdentityFixture;
let owner: FixtureUser;

class Redirected extends Error {
  constructor(readonly href: string) {
    super(`redirect ${href}`);
  }
}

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
    cwToken: identity.accessToken(user),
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
  vi.stubEnv("CW_WEB_SESSION_SECRET", SECRET);
  resetEnvCache();
  vi.mocked(redirect).mockImplementation((href) => {
    throw new Redirected(String(href));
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

describe("requestExport", () => {
  it("records a copy request with its reason for the signed-in owner", async () => {
    await signedInAs(owner);
    const state = await requestExport(IDLE, form({ kind: "export", reason: "For the auditor" }));
    expect(state.status).toBe("ok");
    if (state.status === "ok") expect(state.message).toMatch(/was asked for/);
    const made = [...identity.dataRequests.values()];
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      kind: "export",
      reason: "For the auditor",
      tenantId: owner.tenantId,
    });
    const post = identity.requests.find((request) => request.method === "POST");
    expect(post?.headers.authorization).toBe(`Bearer ${identity.accessToken(owner)}`);
  });

  it("refuses a reason past 500 characters on its field, sending nothing", async () => {
    await signedInAs(owner);
    const state = await requestExport(IDLE, form({ reason: "x".repeat(501) }));
    expect(state.status).toBe("error");
    if (state.status === "error") expect(state.fieldErrors?.reason?.[0]).toMatch(/at most 500/);
    expect(identity.dataRequests.size).toBe(0);
  });

  it("sends a staff member to the forbidden page and a session without the factor to verify it", async () => {
    const staff = identity.provision({
      contact: { phone: "+910000000002" },
      kind: "business",
      roles: ["staff"],
      displayName: "Example staff",
      tenantId: owner.tenantId,
    });
    await signedInAs(staff);
    await expect(requestExport(IDLE, form({}))).rejects.toMatchObject({ href: "/forbidden" });
    // A CA admin's role needs the second factor; an owner's does not.
    const caAdmin = identity.provision({
      contact: { phone: "+910000000003" },
      kind: "ca_firm",
      roles: ["ca_admin"],
      displayName: "Example CA admin",
    });
    await signedInAs(caAdmin, { mfa: false });
    await expect(requestExport(IDLE, form({}))).rejects.toMatchObject({
      href: "/account/mfa?next=%2Fsettings%2Fdata-rights",
    });
  });
});

describe("requestDeletion", () => {
  it("needs the tenant's name as identity says it and a reason, then records the deletion", async () => {
    await signedInAs(owner);
    const tenant = identity.tenants.get(owner.tenantId);
    if (tenant === undefined) throw new Error("no tenant");
    tenant.name = "Example business";
    const wrongName = await requestDeletion(
      IDLE,
      form({ confirm_name: "Other", reason: "Closing down in 2000" }),
    );
    expect(wrongName.status).toBe("error");
    if (wrongName.status === "error") {
      expect(wrongName.fieldErrors?.confirm_name?.[0]).toMatch(/exactly as shown/);
    }
    expect(identity.dataRequests.size).toBe(0);
    const made = await requestDeletion(
      IDLE,
      form({ confirm_name: "example business", reason: "Closing down in 2000" }),
    );
    expect(made.status).toBe("ok");
    if (made.status === "ok") {
      expect(made.value?.deadline).toMatch(/\d{4}/);
      expect(made.message).toMatch(/Sign-in to this account is now refused/);
    }
    expect([...identity.dataRequests.values()][0]).toMatchObject({ kind: "deletion" });
    expect(tenant.status).toBe("deletion_requested");
  });

  it("says in words that deletion was already asked for", async () => {
    await signedInAs(owner);
    const tenant = identity.tenants.get(owner.tenantId);
    if (tenant === undefined) throw new Error("no tenant");
    tenant.status = "deletion_requested";
    const state = await requestDeletion(
      IDLE,
      form({ confirm_name: tenant.name, reason: "Closing down in 2000" }),
    );
    expect(state.status).toBe("error");
    if (state.status === "error") {
      expect(state.formErrors?.[0]).toMatch(/already asked for/);
    }
  });
});
