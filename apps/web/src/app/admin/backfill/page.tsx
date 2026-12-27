import type { Metadata } from "next";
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
  BackfillForm,
  listBackfills,
  listSourcesForBackfill,
  queueBackfillAction,
} from "@/features/platform-extensions";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("admin.backfill");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function AdminBackfillPage() {
  await requireScreenSession(SCREEN);
  await requireMfa({ next: "/admin/backfill" });
  const [backfills, sources] = await Promise.all([listBackfills(), listSourcesForBackfill()]);
  return (
    <div data-slot="admin-backfill" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Queue and audit historical regulatory source backfills."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("admin.backfill")} />}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label="Available sources"
          value={sources.ok ? sources.value.length : "—"}
          tone="info"
        />
        <StatCard label="Recorded requests" value={backfills.ok ? backfills.value.length : "—"} />
      </div>
      {!sources.ok ? (
        <Banner tone="warning" title="Sources list unavailable">
          {`${sources.error.message} Enter a source key manually below.`}
        </Banner>
      ) : null}
      <BackfillForm action={queueBackfillAction} sources={sources.ok ? sources.value : []} />
      {!backfills.ok ? (
        <Banner tone="warning" title="Backfills unavailable">
          {backfills.error.message}
        </Banner>
      ) : backfills.value.length === 0 ? (
        <EmptyState title="No backfill requests yet" body="Queue a backfill range above." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
          <Table scrollLabel="Backfill requests">
            <TableCaption className="sr-only">
              {`${backfills.value.length} backfill requests`}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Source</TableHead>
                <TableHead>Range</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {backfills.value.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-mono text-xs">{row.source_key}</TableCell>
                  <TableCell className="tabular-nums text-xs text-fg-muted">
                    {`${row.date_from} to ${row.date_to}`}
                  </TableCell>
                  <TableCell className="max-w-md text-sm">{row.reason}</TableCell>
                  <TableCell>
                    <Badge tone="info">{row.status}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
