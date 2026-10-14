import type { Route } from "next";
import Link from "next/link";
import {
  Badge,
  Banner,
  EmptyState,
  PageHeader,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import type { Crumb } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { FilterChips } from "@/shared/ui/filter-chips";
import { KeysetPager } from "@/shared/ui/keyset-pager";
import { StatCard } from "@/shared/ui/stat-card";
import {
  ERROR_REVIEW_STATUSES,
  NOTES_MAX_LENGTH,
  groupRows,
  reviewHref,
  statusLabel,
  type ReviewRow,
} from "../model/error-reports";
import type { ErrorReviewView } from "../queries";
import { DecideDialog, type DecideAction } from "./decide-dialog";

export interface AdminErrorReportsViewProps {
  title: string;
  crumbs: readonly Crumb[];
  /** The queue itself, without a query. */
  pageHref: string;
  view: ErrorReviewView;
  decide: DecideAction;
  /** A rule version's page, for the links; null while the versions tool is not live. */
  versionHref: ((ruleVersionId: string) => string) | null;
}

function Code({ children }: { children: string }) {
  return <code className="font-mono text-xs">{children}</code>;
}

function ReportRow({
  row,
  decide,
  canDecide,
}: {
  row: ReviewRow;
  decide: DecideAction;
  canDecide: boolean;
}) {
  return (
    <TableRow data-report={row.id} data-status={row.status}>
      <TableCell className="max-w-lg align-top whitespace-normal">
        <Badge tone="neutral">{row.categoryLabel}</Badge>
        <p className="mt-1 text-sm whitespace-pre-wrap text-fg">{row.description}</p>
        <p className="mt-1 text-xs text-fg-muted">
          {t("adminErrorReports.about")} <Code>{row.obligationId}</Code>
          {row.tenantId === null ? (
            <> · {t("adminErrorReports.tenantErased")}</>
          ) : (
            <>
              {" · "}
              {t("adminErrorReports.tenant")} <Code>{row.tenantId}</Code>
            </>
          )}
        </p>
      </TableCell>
      <TableCell className="align-top">
        <StatusChip status={row.status} tone={row.statusTone} label={row.statusLabel} />
      </TableCell>
      <TableCell className="align-top text-fg-muted">{row.received}</TableCell>
      <TableCell className="align-top whitespace-normal text-fg-muted">
        {row.decided === null ? (
          canDecide ? (
            <DecideDialog
              action={decide}
              reportId={row.id}
              reportLabel={row.description.slice(0, 40)}
              offered={row.correctingVersions}
              notesMaxLength={NOTES_MAX_LENGTH}
            />
          ) : (
            t("adminErrorReports.notDecided")
          )
        ) : (
          <>
            <span className="block">{row.decided}</span>
            {row.correctingRuleVersionId === null ? null : (
              <span className="block text-xs">
                {t("adminErrorReports.correctedBy")} <Code>{row.correctingRuleVersionId}</Code>
              </span>
            )}
            {row.notes === "" ? null : (
              <span className="block text-xs whitespace-pre-wrap">{row.notes}</span>
            )}
          </>
        )}
      </TableCell>
    </TableRow>
  );
}

/**
 * The error report review: the open reports counted per rule version (whatever the page
 * shows), the queue in one status at a time (open by default), the reports under their rule
 * version with the decision each open one takes, and the next page by the rulebook's cursor.
 * Deciding needs what every rulebook write needs; the page says what holds it back.
 */
export function AdminErrorReportsView({
  title,
  crumbs,
  pageHref,
  view,
  decide,
  versionHref,
}: AdminErrorReportsViewProps) {
  const { read, groups, rows, access } = view;
  const chips = ERROR_REVIEW_STATUSES.map((status) => ({
    key: status,
    label: statusLabel(status),
    href: reviewHref(pageHref, { status, ruleVersionId: read.ruleVersionId }),
    current: status === read.status,
  }));
  const openTotal = groups.reduce((sum, group) => sum + group.open, 0);
  return (
    <div data-slot="admin-error-reports" className="flex flex-col gap-6">
      <PageHeader
        title={title}
        description={t("adminErrorReports.intro")}
        breadcrumbs={<Breadcrumbs crumbs={crumbs} />}
      />
      {access.allowed ? null : (
        <Banner tone="info" title={t("adminErrorReports.cannotDecide")} data-slot="decide-off">
          {access.error.problem?.detail ?? access.error.message}
        </Banner>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label={t("adminErrorReports.stat.open")}
          value={openTotal}
          tone={openTotal > 0 ? "warning" : "neutral"}
        />
        <StatCard label={t("adminErrorReports.stat.versions")} value={groups.length} tone="info" />
      </div>
      <section aria-labelledby="error-report-groups" className="flex flex-col gap-3">
        <h2 id="error-report-groups" className="text-lg font-semibold text-fg">
          {t("adminErrorReports.groups.heading")}
        </h2>
        {groups.length === 0 ? (
          <p className="text-sm text-fg-muted" data-slot="groups-none">
            {t("adminErrorReports.groups.none")}
          </p>
        ) : (
          <Table scrollLabel={t("adminErrorReports.groups.region")} data-slot="groups-table">
            <TableCaption className="sr-only">{t("adminErrorReports.groups.caption")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("adminErrorReports.groups.column.version")}</TableHead>
                <TableHead scope="col">{t("adminErrorReports.groups.column.open")}</TableHead>
                <TableHead scope="col">{t("adminErrorReports.groups.column.oldest")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => (
                <TableRow key={group.ruleVersionId} data-group={group.ruleVersionId}>
                  <TableCell className="whitespace-normal">
                    <Link
                      href={group.href as Route}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {group.label}
                    </Link>
                    {group.title === "" ? null : (
                      <span className="block text-xs text-fg-muted">{group.title}</span>
                    )}
                  </TableCell>
                  <TableCell>{group.open}</TableCell>
                  <TableCell className="text-fg-muted">{group.oldest}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
      <section aria-labelledby="error-report-queue" className="flex flex-col gap-3">
        <h2 id="error-report-queue" className="text-lg font-semibold text-fg">
          {t("adminErrorReports.queue.heading")}
        </h2>
        <FilterChips label={t("adminErrorReports.queue.filter")} chips={chips} />
        {read.ruleVersionId === null ? null : (
          <p className="text-sm text-fg-muted" data-slot="version-filter">
            {t("adminErrorReports.queue.oneVersion")} <Code>{read.ruleVersionId}</Code>{" "}
            <Link
              href={reviewHref(pageHref, { status: read.status, ruleVersionId: null }) as Route}
              className="text-primary underline-offset-2 hover:underline"
            >
              {t("adminErrorReports.queue.everyVersion")}
            </Link>
          </p>
        )}
        {rows.length === 0 ? (
          <EmptyState
            heading="h3"
            title={t("adminErrorReports.empty.title", { status: statusLabel(read.status) })}
            body={
              read.cursor === null
                ? t("adminErrorReports.empty.body")
                : t("adminErrorReports.empty.end")
            }
          />
        ) : (
          groupRows(rows).map((group) => (
            <div
              key={group.ruleVersionId}
              data-version-group={group.ruleVersionId}
              className="flex flex-col gap-2"
            >
              <h3 className="text-sm font-semibold text-fg">
                {t("adminErrorReports.queue.version")}{" "}
                {versionHref === null ? (
                  <Code>{group.ruleVersionId}</Code>
                ) : (
                  <Link
                    href={versionHref(group.ruleVersionId) as Route}
                    className="text-primary underline-offset-2 hover:underline"
                  >
                    <Code>{group.ruleVersionId}</Code>
                  </Link>
                )}
              </h3>
              <Table scrollLabel={t("adminErrorReports.queue.region")}>
                <TableCaption className="sr-only">
                  {t("adminErrorReports.queue.caption")}
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t("adminErrorReports.column.report")}</TableHead>
                    <TableHead scope="col">{t("adminErrorReports.column.status")}</TableHead>
                    <TableHead scope="col">{t("adminErrorReports.column.received")}</TableHead>
                    <TableHead scope="col">{t("adminErrorReports.column.decision")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.rows.map((row) => (
                    <ReportRow key={row.id} row={row} decide={decide} canDecide={access.allowed} />
                  ))}
                </TableBody>
              </Table>
            </div>
          ))
        )}
        <KeysetPager
          nextHref={view.nextHref}
          firstHref={view.firstHref}
          label={t("adminErrorReports.pager")}
          nextLabel={t("adminErrorReports.older")}
          firstLabel={t("adminErrorReports.newest")}
        />
      </section>
    </div>
  );
}
