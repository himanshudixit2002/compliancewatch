import type { Metadata } from "next";
import {
  Banner,
  Button,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import { getCostsPage } from "@/features/eval-console";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { CsvExportButton } from "@/shared/ui/csv-export-button";
import { SectionNav } from "@/shared/ui/section-nav";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("admin.costs");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function readMonth(val: string | string[] | undefined): string | undefined {
  const raw = (Array.isArray(val) ? val[0] : val)?.trim() ?? "";
  return /^\d{4}-\d{2}$/.test(raw) ? raw : undefined;
}

export default async function AdminCostsPage({ searchParams }: Props) {
  const session = await requireScreenSession(SCREEN);
  const query = await searchParams;
  const month = readMonth(query.month);
  const { costs, alarms } = await getCostsPage(session, month);
  const evalNavItems = [
    { id: "evals", href: "/admin/evals", label: "Evals" },
    { id: "compare", href: "/admin/evals/compare", label: "Compare" },
    { id: "qa-triage", href: "/admin/qa-triage", label: "Q&A triage" },
    { id: "costs", href: "/admin/costs", label: "Costs" },
    { id: "quality", href: "/quality", label: "Public quality" },
  ];
  return (
    <div data-slot="admin-costs" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="LLM usage cost records and budget alarms across features and models."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("admin.costs")} />}
      />
      <SectionNav items={evalNavItems} label="Quality and evaluation tools" />
      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface-raised p-4"
      >
        <Field id="month" label="Filter by month (YYYY-MM)">
          <Input name="month" type="month" defaultValue={month ?? ""} />
        </Field>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </form>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Total USD"
          value={costs.ok ? `$${costs.value.total_usd.toFixed(4)}` : "—"}
          tone="info"
        />
        <StatCard label="Total calls" value={costs.ok ? costs.value.total_calls : "—"} />
        <StatCard
          label="Budget alarms"
          value={alarms.ok ? alarms.value.length : "—"}
          tone={alarms.ok && alarms.value.length > 0 ? "danger" : "neutral"}
        />
      </div>
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-fg">Cost records</h2>
          {costs.ok ? (
            <CsvExportButton
              filename={`llm-costs${month ? `-${month}` : ""}.csv`}
              headers={[
                "Month",
                "Feature",
                "Model",
                "Calls",
                "Input tokens",
                "Output tokens",
                "Total USD",
              ]}
              rows={costs.value.items.map((row) => [
                row.month,
                row.feature,
                row.model,
                row.calls,
                row.input_tokens,
                row.output_tokens,
                row.total_usd.toFixed(4),
              ])}
            />
          ) : null}
        </div>
        {!costs.ok ? (
          <Banner tone="warning" title="Costs unavailable">
            {costs.error.message}
          </Banner>
        ) : costs.value.items.length === 0 ? (
          <EmptyState
            title="No cost records yet"
            body="Aggregated cost rows appear once recorded."
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            <Table scrollLabel="Cost records">
              <TableCaption className="sr-only">
                {`${costs.value.items.length} cost records`}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Feature</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Tokens (in / out)</TableHead>
                  <TableHead className="text-right">Total USD</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {costs.value.items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="tabular-nums">{row.month}</TableCell>
                    <TableCell>{row.feature}</TableCell>
                    <TableCell className="font-mono text-xs text-fg-muted">{row.model}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.calls}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {`${row.input_tokens} / ${row.output_tokens}`}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {`$${row.total_usd.toFixed(4)}`}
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
          <Banner tone="warning" title="Budget alarms unavailable">
            {alarms.error.message}
          </Banner>
        ) : alarms.value.length === 0 ? (
          <EmptyState
            title="No budget alarms"
            body="No tenant or feature budget alarm has fired."
          />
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
