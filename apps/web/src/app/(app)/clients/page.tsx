import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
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
  BulkStatusForm,
  bulkStatusAction,
  getClientsSummary,
  listClientObligationsForBulk,
} from "@/features/platform-extensions";
import { requireScreenSession } from "@/server/dal";
import { screenById } from "@/shared/config/screens";
import { StatCard } from "@/shared/ui/stat-card";
import { CsvExportButton } from "@/shared/ui/csv-export-button";

const SCREEN = screenById("ca.clients");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function CaClientsPage() {
  const session = await requireScreenSession(SCREEN);
  const summary = await getClientsSummary(session);
  const obligations = summary.ok
    ? await listClientObligationsForBulk(session, summary.value.items)
    : [];
  return (
    <div data-slot="ca-clients" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Review client businesses, GSTIN registrations, and update obligations in bulk."
        actions={
          <Link
            href={"/onboarding" as Route}
            className="inline-flex h-9 items-center rounded-md border border-line bg-surface-raised px-3 text-sm font-medium text-fg hover:bg-surface"
          >
            Add business
          </Link>
        }
      />
      {summary.ok && summary.value.truncated ? (
        <Banner tone="warning" title="Showing first 5,000 businesses">
          Client summary counts were capped at 5,000 businesses.
        </Banner>
      ) : null}
      {summary.ok ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Businesses" value={summary.value.total_businesses} tone="info" />
          <StatCard label="GSTIN registrations" value={summary.value.total_registrations} />
          <StatCard
            label="Open obligations loaded"
            value={obligations.length}
            hint="Up to 60 active items across the first 10 businesses"
          />
        </div>
      ) : null}
      {!summary.ok ? (
        <Banner tone="warning" title="Clients unavailable">
          {summary.error.message}
        </Banner>
      ) : summary.value.items.length === 0 ? (
        <EmptyState
          title="No clients yet"
          body="Add client businesses during onboarding to manage their filings from one console."
        />
      ) : (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-fg">Client roster</h2>
            <div className="flex items-center gap-2">
              <Badge tone="neutral">{`${summary.value.items.length} businesses`}</Badge>
              <CsvExportButton
                filename="client-roster.csv"
                headers={["Business", "Business ID", "PAN", "GSTIN count", "GSTINs"]}
                rows={summary.value.items.map((item) => [
                  item.name,
                  item.id,
                  item.pan,
                  item.gstins.length,
                  item.gstins.join("; "),
                ])}
              />
            </div>
          </div>
          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            <Table scrollLabel="Client businesses">
              <TableCaption className="sr-only">
                {`${summary.value.items.length} client businesses`}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Business</TableHead>
                  <TableHead>PAN</TableHead>
                  <TableHead className="text-right">GSTINs</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.value.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Link
                        href={`/b/${item.id}` as Route}
                        className="font-medium text-primary hover:underline"
                      >
                        {item.name}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-fg-muted">{item.pan}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Badge tone={item.gstins.length > 0 ? "info" : "neutral"}>
                        {item.gstins.length}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}
      <BulkStatusForm action={bulkStatusAction} obligations={obligations} />
    </div>
  );
}
