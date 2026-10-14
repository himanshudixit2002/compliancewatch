import "server-only";

import type { identity } from "@compliancewatch/contracts/openapi";
import { EXPORT_NOT_READY } from "@/entities/data-request/types";
import type { SessionClaims } from "@/entities/session/types";
import { t } from "@/shared/i18n";
import { isUuid } from "@/shared/lib/identifiers";
import {
  AUTHORIZATION_HEADER,
  TENANT_HEADER,
  call,
  createServiceClient,
  type FetchImpl,
} from "../api/client";
import { getEnv, serviceUrl } from "../env";
import { isProblem, type ApiError } from "../result";
import { forwardBytes } from "./raw-document";
import { apiErrorResponse, problemResponse } from "./problem";

/**
 * `GET /api-bff/data-requests/{requestId}/export` (system.data-export): the copy of the tenant's
 * data identity assembles for an export request, streamed to the browser as a file as it
 * arrives, never held whole here. Identity assembles the bundle before its answer starts (a
 * refusal is still a problem) and then writes it a service at a time.
 *
 * - The gate is the route file's (server/bff/gate.ts with the registry entry): a visitor
 *   without a session goes to the sign-in page and comes back, and a session without a tenant
 *   admin role is refused. Identity checks the role again on its own route.
 * - The request goes with the session's bearer and its tenant, as every call made for a
 *   session does; the time limit covers the wait for the response to start, since a bundle may
 *   take longer than any limit to stream.
 * - The answer's headers are built here, from the request id alone, which is a UUID the
 *   handler checked, so the file name never carries anything a person typed: `attachment;
 *   filename="compliancewatch-export-<id>.json"`, `application/json`, `nosniff`, and
 *   `Cache-Control: private, no-store`, since the bundle is personal data behind a session.
 * - Identity's refusals are said plainly: a request that is not an export (409
 *   identity-export-not-ready), an id the tenant does not hold (404), a role or a tenant
 *   mid-erasure (403).
 */
type Client = ReturnType<typeof createServiceClient<identity.paths>>;

export interface DataExportDeps {
  fetchImpl?: FetchImpl;
}

export const EXPORT_CONTENT_TYPE = "application/json";

/** The file name, from the request id alone (a UUID: ASCII, no quote, no separator). */
export function exportFileName(requestId: string): string {
  return `compliancewatch-export-${requestId.toLowerCase()}.json`;
}

export function exportHeaders(requestId: string): Headers {
  return new Headers({
    "content-type": EXPORT_CONTENT_TYPE,
    "content-disposition": `attachment; filename="${exportFileName(requestId)}"`,
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-store",
  });
}

function notFound(): Response {
  return problemResponse({
    slug: "web-not-found",
    status: 404,
    title: t("dataExport.notFound"),
    detail: t("dataExport.notFoundDetail"),
  });
}

function refused(error: ApiError): Response {
  if (isProblem(error, EXPORT_NOT_READY)) {
    return apiErrorResponse(error, {
      title: t("dataExport.notReady"),
      detail: t("dataExport.notReadyDetail"),
    });
  }
  switch (error.status) {
    case 404:
      return apiErrorResponse(error, {
        title: t("dataExport.notFound"),
        detail: t("dataExport.notFoundDetail"),
      });
    case 403:
      return apiErrorResponse(error, {
        title: t("dataExport.forbidden"),
        detail: t("dataExport.forbiddenDetail"),
      });
    default:
      return apiErrorResponse(error);
  }
}

/** The identity client for the bundle: the session's headers, timed until the response starts. */
function bundleClient(session: SessionClaims, deps: DataExportDeps): Client {
  const env = getEnv();
  const headers: Record<string, string> = { [TENANT_HEADER]: session.tenantId };
  if (session.cwToken !== undefined && session.cwToken !== "") {
    headers[AUTHORIZATION_HEADER] = `Bearer ${session.cwToken}`;
  }
  return createServiceClient<identity.paths>({
    service: "identity",
    baseUrl: serviceUrl("identity", env),
    timeoutMs: env.CW_WEB_REQUEST_TIMEOUT_MS,
    timeoutScope: "response-start",
    fetchImpl: deps.fetchImpl,
    headers,
  });
}

/** The handler's answer to a request for an export's bundle, for the session the gate let through. */
export async function dataExportResponse(
  request: Request,
  requestId: string,
  session: SessionClaims,
  deps: DataExportDeps = {},
): Promise<Response> {
  if (!isUuid(requestId)) return notFound();
  const id = requestId.toLowerCase();
  const headers = exportHeaders(id);
  const bundle = await call(
    bundleClient(session, deps).GET("/v1/identity/data-requests/{request_id}/export", {
      params: { path: { request_id: id } },
      parseAs: "stream",
      cache: "no-store",
      signal: request.signal,
    }),
  );
  if (!bundle.ok) return refused(bundle.error);
  return forwardBytes(bundle.value as ReadableStream<Uint8Array> | null | undefined, headers);
}
