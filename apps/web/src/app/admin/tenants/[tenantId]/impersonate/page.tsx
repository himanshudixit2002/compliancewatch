import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Badge,
  Banner,
  EmptyState,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import {
  ImpersonationForm,
  RevokeImpersonationButton,
  impersonateTenantAction,
  listImpersonations,
  revokeImpersonationAction,
} from "@/features/platform-extensions";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { isUuid } from "@/shared/lib/identifiers";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("admin.tenant.impersonate");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ tenantId: string }>;
}

export default async function AdminTenantImpersonatePage({ params }: Props) {
  const { tenantId } = await params;
  const session = await requireScreenSession(SCREEN, { tenantId });
  await requireMfa({ next: `/admin/tenants/${tenantId}/impersonate` });
  if (!isUuid(tenantId)) notFound();
  const records = await listImpersonations(session, tenantId);
  if (!records.ok && records.error.kind === "not_found") notFound();
  const nowMs = new Date().getTime();
  const activeCount = records.ok
    ? records.value.filter((rec) => !rec.revoked_at && Date.parse(rec.expires_at) > nowMs).length
    : 0;
  return (
    <div data-slot="admin-tenant-impersonate" className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description={`Record, review, or revoke time-boxed, reason-audited support impersonation sessions for tenant ${tenantId}.`}
        breadcrumbs={
          <Breadcrumbs crumbs={breadcrumbsFor("admin.tenant.impersonate", { tenantId })} />
        }
      />
      {records.ok ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard
            label="Active sessions"
            value={activeCount}
            tone={activeCount > 0 ? "warning" : "neutral"}
          />
          <StatCard label="Total recorded" value={records.value.length} tone="info" />
        </div>
      ) : null}
      <ImpersonationForm tenantId={tenantId} action={impersonateTenantAction} />
      {!records.ok ? (
        <Banner tone="warning" title="Impersonation history unavailable">
          {records.error.message}
        </Banner>
      ) : records.value.length === 0 ? (
        <EmptyState title="No impersonations recorded" body="New sessions appear here." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
          <Table scrollLabel="Impersonation records">
            <TableCaption className="sr-only">
              {`${records.value.length} impersonation records`}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Actor</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.value.map((rec) => {
                const expired = Date.parse(rec.expires_at) <= nowMs;
                const active = !rec.revoked_at && !expired;
                return (
                  <TableRow key={rec.id}>
                    <TableCell className="text-xs text-fg-muted">
                      {rec.actor_id ?? "admin"}
                    </TableCell>
                    <TableCell className="max-w-xs text-sm">{rec.reason}</TableCell>
                    <TableCell className="tabular-nums text-xs text-fg-muted">
                      {rec.expires_at}
                    </TableCell>
                    <TableCell>
                      <Badge tone={active ? "warning" : "neutral"}>
                        {rec.revoked_at ? "Revoked" : expired ? "Expired" : "Active"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {active ? (
                        <RevokeImpersonationButton
                          tenantId={tenantId}
                          impersonationId={rec.id}
                          action={revokeImpersonationAction}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
