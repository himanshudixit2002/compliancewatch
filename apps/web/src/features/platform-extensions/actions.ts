"use server";

import { redirect } from "next/navigation";
import { LLM_FEATURES, type LlmFeature } from "@/entities/llm/types";
import { sessionWindow } from "@/entities/session/mappers";
import type { SessionClaims, SessionRole, SessionTenantKind } from "@/entities/session/types";
import { call } from "@/server/api/client";
import { explainPipelineTokenProblem, pipelineWriteClient } from "@/server/api/pipeline-write";
import { explainTokenProblem, rulebookReviewClient } from "@/server/api/rulebook-write";
import {
  identityClient,
  llmGatewayClient,
  notificationClient,
  obligationClient,
} from "@/server/api/services";
import { afterMutation } from "@/server/cache";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { err, mapBody, toActionState } from "@/server/result";
import { setSessionCookie } from "@/server/session";
import { homeFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { actionFailure, actionSuccess, type ActionState } from "@/shared/lib/action-state";
import { isUuid } from "@/shared/lib/identifiers";
import type { ExtensionResult } from "./ui/types";

export type { ExtensionResult };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SHA256_HEX = /^[0-9a-fA-F]{64}$/;

function isLlmFeature(value: string): value is LlmFeature {
  return (LLM_FEATURES as readonly string[]).includes(value);
}

function str(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function parseIntInRange(raw: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname !== "" &&
      parsed.username === "" &&
      parsed.password === "" &&
      (parsed.port === "" || parsed.port === "443")
    );
  } catch {
    return false;
  }
}

export async function ssoExchangeAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const provider = str(formData, "provider");
  const idToken = str(formData, "id_token");
  if (!provider || idToken.length < 10) {
    return actionFailure("Enter a provider identifier and a valid ID token.");
  }
  const exchanged = mapBody(
    await call(
      identityClient({ session: null }).POST("/v1/identity/sso/exchange", {
        body: { provider, id_token: idToken },
      }),
    ),
    (v) => v,
  );
  if (!exchanged.ok) return toActionState(exchanged);
  const accessToken = exchanged.value.access_token;
  const me = mapBody(
    await call(
      identityClient({
        session: {
          userId: "",
          tenantId: "",
          roles: [],
          tenantKind: "business",
          cwToken: accessToken,
        },
      }).GET("/v1/identity/me"),
      { revoked: "report" },
    ),
    (v) => v,
  );
  if (!me.ok) return toActionState(me);
  const claims: SessionClaims = {
    userId: me.value.user_id,
    tenantId: me.value.tenant.id,
    tenantKind: me.value.tenant.kind as SessionTenantKind,
    roles: me.value.roles as readonly SessionRole[],
    displayName: me.value.display_name || "SSO User",
    mfa: me.value.mfa,
    sv: me.value.session_version,
    provider: "supabase",
    cwToken: accessToken,
    ...sessionWindow(new Date(), exchanged.value.expires_in),
  };
  await setSessionCookie(claims);
  redirect(homeFor(claims));
}

export async function attachEvidenceAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const businessId = str(formData, "business_id");
  const obligationId = str(formData, "obligation_id");
  if (!isUuid(businessId) || !isUuid(obligationId)) {
    return actionFailure("Provide valid business and obligation identifiers.");
  }
  const session = await requireScreenSession(screenById("owner.evidence"), {
    businessId,
    obligationId,
  });
  const filename = str(formData, "filename");
  const contentType = str(formData, "content_type") || "application/pdf";
  const sizeBytes = parseIntInRange(str(formData, "size_bytes"), 1, 52_428_800);
  const sha256 = str(formData, "sha256");
  const note = str(formData, "note");
  if (!filename || !SHA256_HEX.test(sha256) || sizeBytes === null) {
    return actionFailure("Select a file or provide filename, size (1–50 MB), and 64-char SHA-256.");
  }
  const res = mapBody(
    await call(
      obligationClient({ session }).POST("/v1/obligation/obligations/{obligation_id}/evidence", {
        params: { path: { obligation_id: obligationId } },
        body: { filename, content_type: contentType, size_bytes: sizeBytes, sha256, note },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: [`/b/${businessId}/obligations/${obligationId}/evidence`] });
  return actionSuccess({ message: `Attached ${res.value.filename}.` }, "Evidence attached.");
}

export async function deleteEvidenceAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const businessId = str(formData, "business_id");
  const obligationId = str(formData, "obligation_id");
  const evidenceId = str(formData, "evidence_id");
  if (!isUuid(businessId) || !isUuid(obligationId) || !isUuid(evidenceId)) {
    return actionFailure("Invalid evidence identifier.");
  }
  const session = await requireScreenSession(screenById("owner.evidence"), {
    businessId,
    obligationId,
  });
  const res = await call(
    obligationClient({ session }).DELETE(
      "/v1/obligation/obligations/{obligation_id}/evidence/{evidence_id}",
      { params: { path: { obligation_id: obligationId, evidence_id: evidenceId } } },
    ),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: [`/b/${businessId}/obligations/${obligationId}/evidence`] });
  return actionSuccess({ message: "Evidence removed." }, "Evidence removed.");
}

export async function bulkStatusAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("ca.clients"));
  const rawIds = [
    ...new Set(
      str(formData, "obligation_ids")
        .split(/[\s,]+/)
        .filter(Boolean),
    ),
  ];
  const actionRaw = str(formData, "action");
  if (actionRaw !== "start" && actionRaw !== "complete" && actionRaw !== "waive") {
    return actionFailure("Choose start, complete, or waive.");
  }
  const reason = str(formData, "reason");
  if (rawIds.length === 0 || rawIds.some((id) => !isUuid(id))) {
    return actionFailure("Enter one or more valid obligation UUIDs.");
  }
  if (actionRaw === "waive" && reason.length < 10) {
    return actionFailure("A reason of at least 10 characters is required to waive obligations.");
  }
  const res = mapBody(
    await call(
      obligationClient({ session }).POST("/v1/obligation/obligations/bulk-status", {
        body: { obligation_ids: rawIds, action: actionRaw, reason },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/clients"] });
  return actionSuccess(
    {
      message: `Updated: ${res.value.succeeded} succeeded, ${res.value.failed} failed.`,
      bulkResults: res.value.results.map((item) => ({
        obligation_id: item.obligation_id,
        ok: item.ok,
        status: item.status ?? null,
        error: item.error ?? null,
      })),
    },
    "Bulk status processed.",
  );
}

export async function createWebhookAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("ca.settings.webhooks"));
  await requireMfa({ next: "/settings/webhooks" });
  const url = str(formData, "url");
  const events = str(formData, "events")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!isSafeHttpsUrl(url) || events.length === 0) {
    return actionFailure(
      "Provide a public https:// URL (port 443, no credentials) and at least one event type.",
    );
  }
  const res = mapBody(
    await call(
      notificationClient({ session }).POST("/v1/notification/webhooks", { body: { url, events } }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/settings/webhooks"] });
  return actionSuccess(
    {
      message: "Webhook registered. Copy the signing secret now; it is shown only once.",
      secret: res.value.signing_secret,
    },
    "Webhook registered.",
  );
}

export async function deleteWebhookAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("ca.settings.webhooks"));
  await requireMfa({ next: "/settings/webhooks" });
  const webhookId = str(formData, "webhook_id");
  if (!isUuid(webhookId)) return actionFailure("Invalid webhook identifier.");
  const res = await call(
    notificationClient({ session }).DELETE("/v1/notification/webhooks/{webhook_id}", {
      params: { path: { webhook_id: webhookId } },
    }),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/settings/webhooks"] });
  return actionSuccess({ message: "Webhook deleted." }, "Webhook deleted.");
}

export async function testWebhookAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("ca.settings.webhooks"));
  await requireMfa({ next: "/settings/webhooks" });
  const webhookId = str(formData, "webhook_id");
  if (!isUuid(webhookId)) return actionFailure("Invalid webhook identifier.");
  const res = mapBody(
    await call(
      notificationClient({ session }).POST("/v1/notification/webhooks/{webhook_id}/test", {
        params: { path: { webhook_id: webhookId } },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/settings/webhooks"] });
  const summary = res.value.succeeded
    ? `Test ping succeeded (${res.value.status_code ?? "OK"}).`
    : `Test ping failed (${res.value.status_code ?? "no response"}).`;
  return actionSuccess({ message: summary }, summary);
}

export async function createApiKeyAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("ca.settings.api-keys"));
  await requireMfa({ next: "/settings/api-keys" });
  const label = str(formData, "label");
  const scopes = str(formData, "scopes")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!label) return actionFailure("Enter a label for the API key.");
  const res = mapBody(
    await call(
      identityClient({ session }).POST("/v1/identity/api-keys", { body: { label, scopes } }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/settings/api-keys"] });
  return actionSuccess(
    {
      message: "API key created. Copy it now; it is shown only once.",
      secret: res.value.secret_key,
    },
    "API key created.",
  );
}

export async function revokeApiKeyAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("ca.settings.api-keys"));
  await requireMfa({ next: "/settings/api-keys" });
  const keyId = str(formData, "key_id");
  if (!isUuid(keyId)) return actionFailure("Invalid API key identifier.");
  const res = await call(
    identityClient({ session }).DELETE("/v1/identity/api-keys/{key_id}", {
      params: { path: { key_id: keyId } },
    }),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/settings/api-keys"] });
  return actionSuccess({ message: "API key revoked." }, "API key revoked.");
}

export async function updateDigestAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("ca.settings.digests"));
  const recipientId = str(formData, "recipient_id");
  if (!isUuid(recipientId)) return actionFailure("Select or enter a valid recipient UUID.");
  const modeRaw = str(formData, "digest_mode");
  if (modeRaw !== "daily" && modeRaw !== "off") {
    return actionFailure("Choose daily or off.");
  }
  const res = mapBody(
    await call(
      notificationClient({ session }).PUT("/v1/notification/recipients/{recipient_id}/digest", {
        params: { path: { recipient_id: recipientId } },
        body: { digest_mode: modeRaw },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/settings/digests"] });
  return actionSuccess({ message: `Digest mode set to ${res.value.digest_mode}.` }, "Updated.");
}

export async function impersonateTenantAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const tenantId = str(formData, "tenant_id");
  if (!isUuid(tenantId)) return actionFailure("Invalid tenant identifier.");
  const session = await requireScreenSession(screenById("admin.tenant.impersonate"), { tenantId });
  await requireMfa({ next: `/admin/tenants/${tenantId}/impersonate` });
  const reason = str(formData, "reason");
  const durationMinutes = parseIntInRange(str(formData, "duration_minutes") || "15", 5, 60);
  if (reason.length < 10) return actionFailure("Reason must be at least 10 characters.");
  if (durationMinutes === null) return actionFailure("Duration must be between 5 and 60 minutes.");
  const res = mapBody(
    await call(
      identityClient({ session }).POST("/v1/identity/admin/impersonations", {
        body: { tenant_id: tenantId, reason, duration_minutes: durationMinutes },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: [`/admin/tenants/${tenantId}/impersonate`] });
  return actionSuccess(
    { message: `Recorded impersonation ${res.value.id} until ${res.value.expires_at}.` },
    "Recorded.",
  );
}

export async function revokeImpersonationAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const tenantId = str(formData, "tenant_id");
  const impersonationId = str(formData, "impersonation_id");
  if (!isUuid(tenantId) || !isUuid(impersonationId)) {
    return actionFailure("Invalid tenant or impersonation identifier.");
  }
  const session = await requireScreenSession(screenById("admin.tenant.impersonate"), { tenantId });
  await requireMfa({ next: `/admin/tenants/${tenantId}/impersonate` });
  const res = await call(
    identityClient({ session }).DELETE("/v1/identity/admin/impersonations/{impersonation_id}", {
      params: { path: { impersonation_id: impersonationId }, query: { tenant_id: tenantId } },
    }),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: [`/admin/tenants/${tenantId}/impersonate`] });
  return actionSuccess({ message: "Impersonation revoked." }, "Revoked.");
}

export async function queueBackfillAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("admin.backfill"));
  await requireMfa({ next: "/admin/backfill" });
  const sourceKey = str(formData, "source_key");
  const dateFrom = str(formData, "date_from");
  const dateTo = str(formData, "date_to");
  const reason = str(formData, "reason");
  if (!sourceKey || !ISO_DATE.test(dateFrom) || !ISO_DATE.test(dateTo) || reason.length < 10) {
    return actionFailure(
      "Provide source key, valid date range, and a reason of at least 10 characters.",
    );
  }
  if (dateTo < dateFrom) return actionFailure("End date must not precede start date.");
  const writer = pipelineWriteClient({ session }, "admin.pipeline.control");
  if (!writer.ok) return toActionState(writer);
  const raw = await call(
    writer.value.POST("/v1/pipeline/backfills", {
      body: {
        actor_id: session.userId,
        reason,
        source_key: sourceKey,
        date_from: dateFrom,
        date_to: dateTo,
      },
    }),
  );
  const res = raw.ok ? mapBody(raw, (v) => v) : err(explainPipelineTokenProblem(raw.error));
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/backfill"] });
  return actionSuccess(
    { message: `Queued backfill ${res.value.id} (${res.value.status}).` },
    "Queued.",
  );
}

export async function sampleReviewTasksAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("admin.review"));
  if (!session.roles.includes("reviewer") && !session.roles.includes("admin")) {
    return actionFailure("Only reviewers or admins can draw QA audit samples.");
  }
  const sampleSize = parseIntInRange(str(formData, "sample_size") || "5", 1, 50);
  if (sampleSize === null) return actionFailure("Sample size must be an integer between 1 and 50.");
  const regulator = str(formData, "regulator");
  const reviewer = rulebookReviewClient({ session });
  if (!reviewer.ok) return toActionState(reviewer);
  const raw = await call(
    reviewer.value.POST("/v1/rulebook/review/samples", {
      body: { sample_size: sampleSize, ...(regulator ? { regulator } : {}) },
    }),
  );
  const res = raw.ok ? mapBody(raw, (v) => v) : err(explainTokenProblem(raw.error));
  if (!res.ok) return toActionState(res);
  const samples = res.value.sampled.map((item) => ({
    task_id: item.task_id,
    rule_key: item.rule_key ?? null,
    title: item.title ?? item.task_id,
  }));
  return actionSuccess(
    { message: `Sampled ${samples.length} of ${res.value.total_eligible} decided tasks.`, samples },
    "Sampled.",
  );
}

export async function updatePromptAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("admin.llm.prompts"));
  await requireMfa({ next: "/admin/llm/prompts" });
  if (!session.roles.includes("admin")) return actionFailure("Admin role required.");
  const name = str(formData, "name");
  const version = str(formData, "version");
  const owner = str(formData, "owner");
  const evalCases = parseIntInRange(str(formData, "eval_cases") || "1", 1, 100_000);
  const description = str(formData, "description");
  if (!name || !version || !owner || evalCases === null) {
    return actionFailure(
      "Name, version, owner, and a positive integer eval case count are required.",
    );
  }
  const res = mapBody(
    await call(
      llmGatewayClient({ session }).PUT("/v1/llm-gateway/prompts/{name}", {
        params: { path: { name } },
        body: { version, owner, eval_cases: evalCases, description },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/llm/prompts"] });
  return actionSuccess(
    { message: `Saved prompt ${res.value.name}@${res.value.version}.` },
    "Saved.",
  );
}

export async function updateModelRouteAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("admin.llm.models"));
  await requireMfa({ next: "/admin/llm/models" });
  if (!session.roles.includes("admin")) return actionFailure("Admin role required.");
  const feature = str(formData, "feature");
  if (!isLlmFeature(feature)) return actionFailure("Choose a valid LLM feature.");
  const primary = str(formData, "primary");
  const fallback = str(formData, "fallback");
  if (!primary) return actionFailure("Primary model id is required.");
  const res = mapBody(
    await call(
      llmGatewayClient({ session }).PUT("/v1/llm-gateway/models/{feature}", {
        params: { path: { feature } },
        body: { primary, fallback: fallback || null },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/llm/prompts", "/admin/llm/models"] });
  return actionSuccess(
    { message: `Updated ${res.value.feature} route to ${res.value.primary}.` },
    "Updated.",
  );
}

export async function resetPromptAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("admin.llm.prompts"));
  await requireMfa({ next: "/admin/llm/prompts" });
  if (!session.roles.includes("admin")) return actionFailure("Admin role required.");
  const name = str(formData, "name");
  const version = str(formData, "version");
  if (!name || !version) return actionFailure("Prompt name and version are required.");
  const res = await call(
    llmGatewayClient({ session }).DELETE("/v1/llm-gateway/prompts/{name}/{version}", {
      params: { path: { name, version } },
    }),
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/llm/prompts"] });
  return actionSuccess({ message: `Reset prompt override ${name}@${version}.` }, "Reset.");
}

export async function resetModelRouteAction(
  _state: ActionState<ExtensionResult>,
  formData: FormData,
): Promise<ActionState<ExtensionResult>> {
  const session = await requireScreenSession(screenById("admin.llm.models"));
  await requireMfa({ next: "/admin/llm/models" });
  if (!session.roles.includes("admin")) return actionFailure("Admin role required.");
  const feature = str(formData, "feature");
  if (!isLlmFeature(feature)) return actionFailure("Choose a valid LLM feature.");
  const res = mapBody(
    await call(
      llmGatewayClient({ session }).DELETE("/v1/llm-gateway/models/{feature}", {
        params: { path: { feature } },
      }),
    ),
    (v) => v,
  );
  if (!res.ok) return toActionState(res);
  afterMutation({ paths: ["/admin/llm/prompts", "/admin/llm/models"] });
  return actionSuccess(
    { message: `Restored ${res.value.feature} route to default (${res.value.primary}).` },
    "Restored.",
  );
}
