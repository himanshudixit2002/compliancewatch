import "server-only";

import { call } from "@/server/api/client";
import {
  identityClient,
  notificationClient,
  obligationClient,
  pipelineClient,
  profileClient,
  type ClientPrincipal,
} from "@/server/api/services";
import { uncachedRead } from "@/server/cache";
import { mapBody } from "@/server/result";

export async function listEvidence(session: ClientPrincipal, obligationId: string) {
  const res = await call(
    obligationClient({ session }).GET("/v1/obligation/obligations/{obligation_id}/evidence", {
      params: { path: { obligation_id: obligationId } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}

export async function getClientsSummary(session: ClientPrincipal) {
  const res = await call(
    profileClient({ session }).GET("/v1/businesses/summary", { ...uncachedRead() }),
  );
  return mapBody(res, (v) => v);
}

export async function listWebhooks(session: ClientPrincipal) {
  const res = await call(
    notificationClient({ session }).GET("/v1/notification/webhooks", { ...uncachedRead() }),
  );
  return mapBody(res, (v) => v);
}

export async function getWebhookDeliveries(session: ClientPrincipal, webhookId: string) {
  const res = await call(
    notificationClient({ session }).GET("/v1/notification/webhooks/{webhook_id}/deliveries", {
      params: { path: { webhook_id: webhookId } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}

export async function listApiKeys(session: ClientPrincipal) {
  const res = await call(
    identityClient({ session }).GET("/v1/identity/api-keys", { ...uncachedRead() }),
  );
  return mapBody(res, (v) => v);
}

export async function listBackfills() {
  const res = await call(
    pipelineClient().GET("/v1/pipeline/backfills", {
      params: { query: { limit: 50 } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}

export async function listSourcesForBackfill() {
  const res = await call(pipelineClient().GET("/v1/pipeline/sources", { ...uncachedRead() }));
  return mapBody(res, (v) => v.items.map((item) => ({ key: item.key, name: item.name })));
}

export async function listImpersonations(session: ClientPrincipal, tenantId: string) {
  const res = await call(
    identityClient({ session }).GET("/v1/identity/admin/impersonations", {
      params: { query: { tenant_id: tenantId } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}

export interface DigestRecipientOption {
  id: string;
  label: string;
  digestMode: string;
  role: string;
}

export interface DigestRecipientsResult {
  recipients: readonly DigestRecipientOption[];
  warnings: readonly string[];
  truncated: boolean;
}

export async function listDigestRecipients(
  session: ClientPrincipal,
): Promise<DigestRecipientsResult> {
  const businesses = await call(
    profileClient({ session }).GET("/v1/businesses", {
      params: { query: { limit: 20 } },
      ...uncachedRead(),
    }),
  );
  if (!businesses.ok || !businesses.value) {
    return {
      recipients: [],
      warnings: [
        businesses.ok
          ? "Businesses list returned no data."
          : `Could not load businesses: ${businesses.error.message}`,
      ],
      truncated: false,
    };
  }
  const notif = notificationClient({ session });
  const seen = new Map<string, DigestRecipientOption>();
  const warnings: string[] = [];
  for (const biz of businesses.value.items) {
    const res = await call(
      notif.GET("/v1/notification/recipients", {
        params: { query: { business_id: biz.id, limit: 100 } },
        ...uncachedRead(),
      }),
    );
    if (!res.ok || !res.value) {
      warnings.push(
        res.ok ? `No recipients payload for ${biz.name}.` : `${biz.name}: ${res.error.message}`,
      );
      continue;
    }
    for (const r of res.value.items) {
      if (!seen.has(r.id)) {
        const contact = r.addresses[0]?.address ?? r.id.slice(0, 8);
        seen.set(r.id, {
          id: r.id,
          label: `${r.org_label || contact} (${r.role}) — ${r.digest_mode}`,
          digestMode: r.digest_mode,
          role: r.role,
        });
      }
    }
  }
  return {
    recipients: [...seen.values()],
    warnings,
    truncated: businesses.value.items.length >= 20,
  };
}

export interface BulkObligationOption {
  id: string;
  businessName: string;
  title: string;
  status: string;
  dueAt: string | null;
}

export async function listClientObligationsForBulk(
  session: ClientPrincipal,
  businesses: readonly { id: string; name: string }[],
): Promise<readonly BulkObligationOption[]> {
  const ob = obligationClient({ session });
  const options: BulkObligationOption[] = [];
  const cap = businesses.slice(0, 10);
  await Promise.all(
    cap.map(async (biz) => {
      const res = await call(
        ob.GET("/v1/businesses/{business_id}/obligations", {
          params: { path: { business_id: biz.id }, query: { limit: 25 } },
          ...uncachedRead(),
        }),
      );
      if (!res.ok || !res.value) return;
      for (const item of res.value.items) {
        if (item.status === "done" || item.status === "waived") continue;
        options.push({
          id: item.obligation_id,
          businessName: biz.name,
          title: item.title,
          status: item.status,
          dueAt: item.due_at ?? null,
        });
      }
    }),
  );
  return options.slice(0, 60);
}
