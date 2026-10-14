import { Button, EmptyState, Field, Select, Timeline } from "@compliancewatch/ui";
import type { Crumb, NavLink } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { KeysetPager } from "@/shared/ui/keyset-pager";
import { SettingsHeader } from "@/shared/ui/settings-header";
import { ACTIVITY_FIELDS, ALL_RECORDS, subjectTypeOptions } from "../model/activity";
import type { ActivityEntry } from "../model/activity";
import type { ActivityView as ActivityViewModel } from "../queries";

export interface ActivityViewProps {
  title: string;
  crumbs: readonly Crumb[];
  tabs: readonly NavLink[];
  /** The page itself, without a query. */
  pageHref: string;
  view: ActivityViewModel;
}

function EntryBody({ entry }: { entry: ActivityEntry }) {
  return (
    <div className="flex flex-col gap-1 text-sm" data-slot="activity-entry">
      <p className="text-fg">
        <span data-slot="activity-actor">{entry.actor}</span>
        {" · "}
        <span>
          {entry.subjectLabel} <code className="font-mono text-xs">{entry.subjectId}</code>
        </span>
      </p>
      {entry.reason === "" ? null : (
        <p className="whitespace-pre-wrap text-fg">
          {t("settingsActivity.reason")}: {entry.reason}
        </p>
      )}
      {entry.changes.length === 0 ? null : (
        <ul className="flex flex-col gap-0.5 text-fg-muted">
          {entry.changes.map((change, index) => (
            <li key={index}>{change}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The activity settings page: the settings header, a filter by the kind of record (a GET form,
 * so a filtered page has an address), then the tenant's trail newest first, each entry with when
 * it happened, what was done, who did it (by role, or the service, or the platform itself), what
 * it applied to, the reason given and what changed; older entries a page at a time.
 */
export function ActivityView({ title, crumbs, tabs, pageHref, view }: ActivityViewProps) {
  const { read, entries } = view;
  const filtered = read.subjectType !== ALL_RECORDS;
  return (
    <div data-slot="activity" className="flex flex-col gap-6">
      <SettingsHeader
        title={title}
        description={t("settingsActivity.intro")}
        crumbs={crumbs}
        tabs={tabs}
      />
      <form
        method="get"
        action={pageHref}
        aria-label={t("settingsActivity.filterLabel")}
        className="flex flex-wrap items-end gap-3"
      >
        <Field id="activity-subject-type" label={t("settingsActivity.filter")} className="w-64">
          <Select
            name={ACTIVITY_FIELDS.subjectType}
            defaultValue={read.subjectType}
            options={subjectTypeOptions(read.subjectType)}
          />
        </Field>
        <Button type="submit" variant="secondary">
          {t("settingsActivity.apply")}
        </Button>
      </form>
      {entries.length === 0 ? (
        filtered ? (
          <EmptyState
            title={t("settingsActivity.noMatchTitle")}
            body={t("settingsActivity.noMatchBody")}
          />
        ) : read.cursor !== null ? (
          <EmptyState title={t("settingsActivity.endTitle")} body={t("settingsActivity.endBody")} />
        ) : (
          <EmptyState
            title={t("settingsActivity.emptyTitle")}
            body={t("settingsActivity.emptyBody")}
          />
        )
      ) : (
        <>
          <p role="status" className="text-sm text-fg-muted">
            {t("settingsActivity.caption", { count: entries.length })}
          </p>
          <Timeline
            data-slot="activity-timeline"
            aria-label={t("settingsActivity.timelineLabel")}
            events={entries.map((entry) => ({
              id: entry.id,
              label: entry.when,
              dateTime: entry.dateTime,
              tone: entry.tone,
              title: (
                <span data-activity={entry.id} data-action={entry.action} className="font-medium">
                  {entry.actionLabel}
                </span>
              ),
              body: <EntryBody entry={entry} />,
            }))}
          />
        </>
      )}
      <KeysetPager
        nextHref={view.nextHref}
        firstHref={view.firstHref}
        label={t("settingsActivity.pager")}
        nextLabel={t("settingsActivity.older")}
        firstLabel={t("settingsActivity.newest")}
      />
    </div>
  );
}
