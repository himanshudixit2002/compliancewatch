// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionWindow } from "@/entities/session/mappers";
import type { SessionClaims } from "@/entities/session/types";
import { DATA_REQUEST_ID } from "@/test/data-request-fixture";
import { fakeFetch, problemResponse } from "@/test/fake-fetch";
import { resetEnvCache } from "../env";
import { dataExportResponse, exportFileName, exportHeaders } from "./data-export";

const BUNDLE = '{"request_id":"x","sections":[]}';
const PATH = `/v1/identity/data-requests/${DATA_REQUEST_ID}/export`;

const OWNER: SessionClaims = {
  userId: "00000000-0000-4000-8000-0000000000ab",
  tenantId: "00000000-0000-4000-8000-0000000000aa",
  tenantKind: "business",
  roles: ["owner"],
  displayName: "Example owner",
  mfa: true,
  sv: 1,
  provider: "fake",
  ...sessionWindow(new Date(), 3600),
  cwToken: "cw.example.token",
};

function get(id = DATA_REQUEST_ID): Request {
  return new Request(`http://localhost:3000/api-bff/data-requests/${id}/export`);
}

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("dataExportResponse", () => {
  it("streams identity's bundle as a file named by the request id, never cached", async () => {
    const fake = fakeFetch(
      () => new Response(BUNDLE, { status: 200, headers: { "content-type": "application/json" } }),
    );
    const response = await dataExportResponse(get(), DATA_REQUEST_ID.toUpperCase(), OWNER, {
      fetchImpl: fake.fetchImpl,
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(BUNDLE);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="compliancewatch-export-${DATA_REQUEST_ID}.json"`,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const sent = fake.requests[0];
    expect(sent?.pathname).toBe(PATH);
    expect(sent?.headers.authorization).toBe("Bearer cw.example.token");
    expect(sent?.headers["x-tenant-id"]).toBe(OWNER.tenantId);
    expect(sent?.cache).toBe("no-store");
  });

  it("answers a request that is not an export as identity's 409, with the correlation id", async () => {
    const fake = fakeFetch(() =>
      problemResponse(409, {
        type: "urn:compliancewatch:problem:identity-export-not-ready",
        title: "Export not ready",
      }),
    );
    const response = await dataExportResponse(get(), DATA_REQUEST_ID, OWNER, {
      fetchImpl: fake.fetchImpl,
    });
    expect(response.status).toBe(409);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.type).toBe("urn:compliancewatch:problem:identity-export-not-ready");
    expect(body.title).toBe("This request is not a copy of your data");
    expect(typeof body.correlation_id).toBe("string");
  });

  it("answers 404 for an id that is not a UUID without calling identity, and passes a 404 on", async () => {
    const fake = fakeFetch(() => problemResponse(404, { title: "no request" }));
    const malformed = await dataExportResponse(get("nope"), "nope", OWNER, {
      fetchImpl: fake.fetchImpl,
    });
    expect(malformed.status).toBe(404);
    expect(fake.requests).toHaveLength(0);
    const missing = await dataExportResponse(get(), DATA_REQUEST_ID, OWNER, {
      fetchImpl: fake.fetchImpl,
    });
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as { title: string }).title).toBe("No such data request");
  });

  it("names the file from the id alone", () => {
    expect(exportFileName("AAAAAAAA-0000-4000-8000-000000000001")).toBe(
      "compliancewatch-export-aaaaaaaa-0000-4000-8000-000000000001.json",
    );
    expect(exportHeaders(DATA_REQUEST_ID).get("content-disposition")).toContain(DATA_REQUEST_ID);
  });
});
