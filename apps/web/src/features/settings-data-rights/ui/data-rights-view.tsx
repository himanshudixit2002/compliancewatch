import {
  Badge,
  Banner,
  EmptyState,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import type { Crumb, NavLink } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { SettingsHeader } from "@/shared/ui/settings-header";
import type { DataRequestRow } from "../model/data-rights";
import type { DataRightsView as DataRightsViewModel } from "../queries";
import { DeletionDialog, type DeletionAction } from "./deletion-dialog";
import { ExportDownload } from "./export-download";
import { ExportRequest, type ExportAction } from "./export-request";

export interface DataRightsViewProps {
  title: string;
  crumbs: readonly Crumb[];
  tabs: readonly NavLink[];
  view: DataRightsViewModel;
  actions: { requestExport: ExportAction; requestDeletion: DeletionAction };
  fields: { kind: string; reason: string; confirmName: string };
  limits: { reasonMax: number; deletionReasonMin: number };
}

function RequestRow({ row }: { row: DataRequestRow }) {
  return (
    <TableRow data-request={row.id} data-kind={row.kind} data-status={row.status}>
      <TableCell className="align-top font-medium whitespace-normal text-fg">
        {row.kindLabel}
        {row.pass === null ? null : <span className="block text-xs text-fg-muted">{row.pass}</span>}
        {row.reason === "" ? null : (
          <span className="block text-xs font-normal text-fg-muted">
            {t("dataRights.reasonGiven", { reason: row.reason })}
          </span>
        )}
      </TableCell>
      <TableCell className="align-top">
        <div className="flex flex-col items-start gap-1">
          <StatusChip status={row.status} tone={row.statusTone} label={row.statusLabel} />
          {row.overdue ? (
            <Badge tone="danger" data-slot="overdue">
              {t("dataRights.overdue")}
            </Badge>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="align-top text-fg-muted">{row.requested}</TableCell>
      <TableCell className="align-top text-fg-muted">{row.deadline}</TableCell>
      <TableCell className="align-top whitespace-normal text-fg-muted">
        {row.pending.length === 0 ? t("dataRights.nonePending") : row.pending.join(", ")}
      </TableCell>
      <TableCell className="align-top text-fg-muted">
        {row.completed ?? t("dataRights.notClosed")}
      </TableCell>
      <TableCell className="align-top">
        {row.downloadHref === null ? null : (
          <ExportDownload href={row.downloadHref} requestedOn={row.requested} />
        )}
      </TableCell>
    </TableRow>
  );
}

/**
 * The data rights settings page: the settings header, a form to ask for a copy of the tenant's
 * data and a dialog to ask for its deletion (each giving way to a note while such a request is
 * open), then every request newest first with its status, when it was made, its 30-day
 * deadline (overdue said in words past it), the services still to answer, when it completed,
 * and the download of a copy.
 */
export function DataRightsView({
  title,
  crumbs,
  tabs,
  view,
  actions,
  fields,
  limits,
}: DataRightsViewProps) {
  return (
    <div data-slot="data-rights" className="flex flex-col gap-6">
      <SettingsHeader
        title={title}
        description={t("dataRights.intro")}
        crumbs={crumbs}
        tabs={tabs}
      />
      {view.openDeletion === null ? (
        <div className="grid gap-4 md:grid-cols-2">
          <section
            aria-labelledby="data-rights-export"
            data-request-kind="export"
            className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4"
          >
            <h2 id="data-rights-export" className="text-base font-semibold text-fg">
              {t("dataRights.export.title")}
            </h2>
            <p className="text-sm text-fg-muted">{t("dataRights.export.body")}</p>
            {view.openExport === null ? (
              <ExportRequest
                action={actions.requestExport}
                fields={{ kind: fields.kind, reason: fields.reason }}
                reasonMaxLength={limits.reasonMax}
              />
            ) : (
              <p className="text-sm text-fg" data-slot="open-export">
                {t("dataRights.export.open", {
                  date: view.openExport.requested,
                  deadline: view.openExport.deadline,
                })}
              </p>
            )}
          </section>
          <section
            aria-labelledby="data-rights-deletion"
            data-request-kind="deletion"
            className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4"
          >
            <h2 id="data-rights-deletion" className="text-base font-semibold text-fg">
              {t("dataRights.deletion.title")}
            </h2>
            <p className="text-sm text-fg-muted">{t("dataRights.deletion.body")}</p>
            <div>
              <DeletionDialog
                action={actions.requestDeletion}
                fields={fields}
                confirmation={view.confirmation}
                reasonMinLength={limits.deletionReasonMin}
                reasonMaxLength={limits.reasonMax}
              />
            </div>
          </section>
        </div>
      ) : (
        <Banner
          tone={view.openDeletion.overdue ? "danger" : "warning"}
          title={t("dataRights.banner.title", { date: view.openDeletion.requestedOn })}
          data-slot="open-deletion"
        >
          {view.openDeletion.overdue
            ? t("dataRights.banner.overdue", { deadline: view.openDeletion.deadline })
            : t("dataRights.banner.body", { deadline: view.openDeletion.deadline })}
        </Banner>
      )}
      <section aria-labelledby="data-rights-requests" className="flex flex-col gap-3">
        <h2 id="data-rights-requests" className="text-lg font-semibold text-fg">
          {t("dataRights.requestsTitle")}
        </h2>
        {view.rows.length === 0 ? (
          <EmptyState
            heading="h3"
            title={t("dataRights.emptyTitle")}
            body={t("dataRights.emptyBody")}
          />
        ) : (
          <Table scrollLabel={t("dataRights.tableRegion")}>
            <TableCaption className="text-left text-sm text-fg-muted">
              {t("dataRights.caption")}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("dataRights.column.request")}</TableHead>
                <TableHead scope="col">{t("dataRights.column.status")}</TableHead>
                <TableHead scope="col">{t("dataRights.column.requested")}</TableHead>
                <TableHead scope="col">{t("dataRights.column.due")}</TableHead>
                <TableHead scope="col">{t("dataRights.column.pending")}</TableHead>
                <TableHead scope="col">{t("dataRights.column.closed")}</TableHead>
                <TableHead scope="col">{t("dataRights.column.copy")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.rows.map((row) => (
                <RequestRow key={row.id} row={row} />
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
