import { EmptyState, PageHeader } from "@compliancewatch/ui";
import type { Crumb } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { KeysetPager } from "@/shared/ui/keyset-pager";
import { NO_AUDIT_FILTER, auditHref } from "../model/audit";
import type { AuditTrailView } from "../queries";
import { AuditFilters } from "./audit-filters";
import { AuditTimeline } from "./audit-timeline";

export interface AuditViewProps {
  title: string;
  crumbs: readonly Crumb[];
  /** The trail itself, without a query. */
  pageHref: string;
  view: AuditTrailView;
}

/**
 * The audit trail for the regulatory team: the platform's entries and the team's own, newest
 * first, under the route's filters (a subject by type and id, an action, a range of IST dates),
 * a page at a time by the trail's cursor. Read-only: nothing here edits or deletes an entry.
 */
export function AuditView({ title, crumbs, pageHref, view }: AuditViewProps) {
  const { read, entries } = view;
  const filtered = Object.values(read.filter).some((value) => value !== "");
  return (
    <div data-slot="admin-audit" className="flex flex-col gap-6">
      <PageHeader
        title={title}
        description={t("adminAudit.description")}
        breadcrumbs={<Breadcrumbs crumbs={crumbs} />}
      />
      <AuditFilters
        action={pageHref}
        read={read}
        clearHref={filtered ? auditHref(pageHref, NO_AUDIT_FILTER) : null}
      />
      {!view.asked ? (
        <EmptyState title={t("adminAudit.refusedTitle")} body={t("adminAudit.refusedBody")} />
      ) : entries.length === 0 ? (
        filtered ? (
          <EmptyState title={t("adminAudit.noMatch.title")} body={t("adminAudit.noMatch.body")} />
        ) : read.cursor !== null ? (
          <EmptyState title={t("adminAudit.endTitle")} body={t("adminAudit.endBody")} />
        ) : (
          <EmptyState title={t("adminAudit.empty.title")} body={t("adminAudit.empty.body")} />
        )
      ) : (
        <>
          <p role="status" className="text-sm text-fg-muted">
            {t("adminAudit.shown", { count: entries.length })}
          </p>
          <AuditTimeline entries={entries} showTenant />
        </>
      )}
      <KeysetPager
        nextHref={view.nextHref}
        firstHref={view.firstHref}
        label={t("adminAudit.pager")}
        nextLabel={t("adminAudit.older")}
        firstLabel={t("adminAudit.newest")}
      />
    </div>
  );
}
