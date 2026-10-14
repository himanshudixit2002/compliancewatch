import {
  Badge,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import type { ErrorReportRow } from "../model/error-reports";

export interface ErrorReportsListProps {
  rows: readonly ErrorReportRow[];
  /** Whether a row names its obligation (the business's list) or not (one obligation's). */
  showObligation: boolean;
}

/**
 * The reports the tenant's members sent, newest first: the category, the description as
 * written, the status (submitted until the regulatory team decides; then confirmed, with the
 * version that corrects the reported one, or rejected) and the team's notes.
 */
export function ErrorReportsList({ rows, showObligation }: ErrorReportsListProps) {
  return (
    <Table data-slot="error-reports-list" scrollLabel={t("reportError.yours.region")}>
      <TableCaption className="text-left text-sm text-fg-muted">
        {t("reportError.yours.caption", { count: rows.length })}
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t("reportError.yours.column.report")}</TableHead>
          {showObligation ? (
            <TableHead scope="col">{t("reportError.yours.column.obligation")}</TableHead>
          ) : null}
          <TableHead scope="col">{t("reportError.yours.column.status")}</TableHead>
          <TableHead scope="col">{t("reportError.yours.column.submitted")}</TableHead>
          <TableHead scope="col">{t("reportError.yours.column.decision")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id} data-report={row.id} data-status={row.status}>
            <TableCell className="max-w-md align-top whitespace-normal">
              <Badge tone="neutral">{row.categoryLabel}</Badge>
              <p className="mt-1 text-sm whitespace-pre-wrap text-fg">{row.description}</p>
            </TableCell>
            {showObligation ? (
              <TableCell className="align-top">
                <code className="font-mono text-xs">{row.obligationId}</code>
              </TableCell>
            ) : null}
            <TableCell className="align-top">
              <StatusChip status={row.status} tone={row.statusTone} label={row.statusLabel} />
            </TableCell>
            <TableCell className="align-top text-fg-muted">{row.submitted}</TableCell>
            <TableCell className="align-top whitespace-normal text-fg-muted">
              {row.decided === null ? (
                t("reportError.yours.notDecided")
              ) : (
                <>
                  <span className="block">{row.decided}</span>
                  {row.correctingRuleVersionId === null ? null : (
                    <span className="block text-xs">
                      {t("reportError.yours.correctedBy")}{" "}
                      <code className="font-mono">{row.correctingRuleVersionId}</code>
                    </span>
                  )}
                  {row.notes === "" ? null : (
                    <span className="block text-xs whitespace-pre-wrap">{row.notes}</span>
                  )}
                </>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
