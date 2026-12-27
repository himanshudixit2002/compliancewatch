import type { Metadata } from "next";
import {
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
import { EvalRunsPanel, RunEvalForm, getEvalsDashboard, startEvalRunAction } from "@/features/eval-console";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { SectionNav } from "@/shared/ui/section-nav";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("admin.evals");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function AdminEvalsPage() {
  const session = await requireScreenSession(SCREEN);
  const { runs, deliveries, alarms, coverage } = await getEvalsDashboard(session);
  const cov = coverage.ok ? coverage.value : null;
  const evalNavItems = [
    { id: "evals", href: "/admin/evals", label: "Evals" },
    { id: "compare", href: "/admin/evals/compare", label: "Compare" },
    { id: "qa-triage", href: "/admin/qa-triage", label: "Q&A triage" },
    ...(session.roles.includes("admin")
      ? [{ id: "costs", href: "/admin/costs", label: "Costs" }]
      : []),
    { id: "quality", href: "/quality", label: "Public quality" },
  ];
  return (
    <div data-slot="admin-evals" className="flex max-w-7xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Stored evaluation runs, delivery snapshots, budget alarms, and Q&A coverage."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("admin.evals")} />}
      />
      <SectionNav items={evalNavItems} label="Quality and evaluation tools" />
      {!coverage.ok ? (
        <Banner tone="warning" title="Coverage unavailable">
          {coverage.error.message}
        </Banner>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Eval runs" value={runs.ok ? runs.value.length : "—"} tone="info" />
        <StatCard
          label="Open triage"
          value={cov ? cov.open_triage : "—"}
          tone={cov && cov.open_triage > 0 ? "warning" : "neutral"}
        />
        <StatCard
          label="Q&A gate pass ratio"
          value={cov ? `${Math.round(cov.coverage_ratio * 100)}%` : "—"}
        />
        <StatCard
          label="Budget alarms"
          value={alarms.ok ? alarms.value.length : "—"}
          tone={alarms.ok && alarms.value.length > 0 ? "danger" : "neutral"}
        />
      </div>
      {session.roles.includes("admin") ? <RunEvalForm action={startEvalRunAction} /> : null}
      {!runs.ok ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-fg">Recent runs</h2>
          <Banner tone="warning" title="Runs unavailable">
            {runs.error.message}
          </Banner>
        </section>
      ) : (
        <EvalRunsPanel runs={runs.value} />
      )}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-fg">Notification delivery snapshots</h2>
        {!deliveries.ok ? (
          <Banner tone="warning" title="Deliveries unavailable">
            {deliveries.error.message}
          </Banner>
        ) : deliveries.value.length === 0 ? (
          <EmptyState
            title="No delivery snapshots"
            body="Delivery quality metrics appear as snapshots are recorded."
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            <Table scrollLabel="Delivery snapshots">
              <TableCaption className="sr-only">
                {`${deliveries.value.length} delivery snapshots`}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead className="text-right">Sent</TableHead>
                  <TableHead className="text-right">Delivered</TableHead>
                  <TableHead className="text-right">Bounce rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deliveries.value.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="tabular-nums">{row.period_label}</TableCell>
                    <TableCell className="capitalize">{row.channel}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.sent}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.delivered}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {`${Math.round(row.bounce_rate * 1000) / 10}%`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-fg">Budget alarms</h2>
        {!alarms.ok ? (
          <Banner tone="warning" title="Alarms unavailable">
            {alarms.error.message}
          </Banner>
        ) : alarms.value.length === 0 ? (
          <EmptyState title="No budget alarms" body="No tenant or feature budget alarm has fired." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            <Table scrollLabel="Budget alarms">
              <TableCaption className="sr-only">
                {`${alarms.value.length} budget alarms`}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead className="text-right">Spent / Budget (USD)</TableHead>
                  <TableHead className="text-right">Share</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alarms.value.map((alarm) => (
                  <TableRow key={alarm.id}>
                    <TableCell className="tabular-nums">{alarm.month}</TableCell>
                    <TableCell>{`${alarm.scope}: ${alarm.scope_key}`}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {`${alarm.spent_usd.toFixed(2)} / ${alarm.budget_usd.toFixed(2)}`}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {`${Math.round(alarm.ratio * 100)}%`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
