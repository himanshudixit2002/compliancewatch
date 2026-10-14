import { JsonView, Timeline } from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import type { AuditEntryView } from "../model/audit";

export interface AuditTimelineProps {
  entries: readonly AuditEntryView[];
  /** Whether a row names the tenant it touched (the regulatory team's trail mixes scopes). */
  showTenant?: boolean;
}

function Code({ children }: { children: string }) {
  return <code className="font-mono text-xs">{children}</code>;
}

function EntryBody({ entry, showTenant }: { entry: AuditEntryView; showTenant: boolean }) {
  const hasRecord = entry.before !== null || entry.after !== null;
  return (
    <div className="flex flex-col gap-2 text-sm" data-slot="audit-entry-body">
      <p className="text-fg">
        <span data-slot="audit-actor">
          {t("adminAudit.by", { kind: entry.actorKind, label: entry.actorLabel })}
        </span>{" "}
        <Code>{entry.actorId}</Code>
      </p>
      <p className="text-fg">
        {t("adminAudit.on", { type: entry.subjectType })} <Code>{entry.subjectId}</Code>
        {showTenant ? (
          <>
            {" · "}
            {entry.tenantId === null ? (
              <span className="text-fg-muted">{t("adminAudit.platform")}</span>
            ) : (
              <>
                {t("adminAudit.tenant")} <Code>{entry.tenantId}</Code>
              </>
            )}
          </>
        ) : null}
      </p>
      {entry.reason === "" ? null : (
        <p className="text-fg" data-slot="audit-reason">
          {t("adminAudit.reason")}: <span className="whitespace-pre-wrap">{entry.reason}</span>
        </p>
      )}
      {entry.changes.length === 0 ? (
        <p className="text-fg-muted">{t("adminAudit.noChanges")}</p>
      ) : (
        <ul data-slot="audit-changes" className="flex flex-col gap-0.5 text-fg">
          {entry.changes.map((change, index) => (
            <li key={index}>{change}</li>
          ))}
        </ul>
      )}
      {hasRecord ? (
        <details data-slot="audit-record" className="text-xs">
          <summary className="cursor-pointer text-fg-muted">{t("adminAudit.record")}</summary>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            <div>
              <p className="mb-1 font-medium text-fg">{t("adminAudit.before")}</p>
              {entry.before === null ? (
                <p className="text-fg-muted">{t("adminAudit.nothing")}</p>
              ) : (
                <JsonView value={entry.before} label={t("adminAudit.before")} />
              )}
            </div>
            <div>
              <p className="mb-1 font-medium text-fg">{t("adminAudit.after")}</p>
              {entry.after === null ? (
                <p className="text-fg-muted">{t("adminAudit.nothing")}</p>
              ) : (
                <JsonView value={entry.after} label={t("adminAudit.after")} />
              )}
            </div>
          </div>
        </details>
      ) : null}
      {entry.correlationId === null ? null : (
        <p className="text-xs text-fg-muted">
          {t("adminAudit.correlation")}: <Code>{entry.correlationId}</Code>
        </p>
      )}
    </div>
  );
}

/**
 * The entries newest first, one per dot: when, the action (its verb in words and the recorded
 * name), who acted and on what, the reason as the person gave it, each changed field in words,
 * and the before and after as stored (masked values included) behind a disclosure.
 */
export function AuditTimeline({ entries, showTenant = false }: AuditTimelineProps) {
  return (
    <Timeline
      data-slot="audit-timeline"
      aria-label={t("adminAudit.caption")}
      events={entries.map((entry) => ({
        id: entry.id,
        label: entry.when,
        dateTime: entry.dateTime,
        tone: entry.tone,
        title: (
          <span data-entry={entry.id} data-action={entry.action}>
            <span className="font-medium">{entry.actionLabel}</span> <Code>{entry.action}</Code>
          </span>
        ),
        body: <EntryBody entry={entry} showTenant={showTenant} />,
      }))}
    />
  );
}
