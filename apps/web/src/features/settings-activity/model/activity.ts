import type { SelectOption, Tone } from "@compliancewatch/ui";
import { auditChanges, auditValueText } from "@/entities/audit/mappers";
import type { AuditChange, AuditEntry } from "@/entities/audit/types";
import { AUDIT_LIMITS } from "@/server/audit";
import type { AuditQuery } from "@/server/audit";
import { t } from "@/shared/i18n";
import { formatDateTime } from "@/shared/lib/dates";
import { humanise } from "@/shared/lib/humanise";
import { withQuery } from "@/shared/lib/url";

/**
 * The activity page's model: the account's own audit trail as `GET /v1/identity/audit` returns
 * it for a tenant admin or compliance lead (who acted, what they did, what it applied to, why,
 * and what changed), newest first, narrowed to one kind of record and read a page at a time by
 * the trail's cursor. The trail is append-only; the page reads it and never changes it.
 */
export const ACTIVITY_FIELDS = { subjectType: "subject_type", cursor: "cursor" } as const;

/** The record kinds the services audit in a tenant, offered as the filter's choices. */
export const ACTIVITY_SUBJECT_TYPES: readonly string[] = [
  "user",
  "tenant",
  "subscription",
  "data_request",
  "notification",
  "error_report",
  "obligation",
];

export const ALL_RECORDS = "all";

export interface ActivityRead {
  /** A subject type, or ALL_RECORDS. */
  subjectType: string;
  cursor: string | null;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one.trim() : "";
}

/** The filter the address carries; an unknown or overlong type reads as every record. */
export function readActivityQuery(query: Query): ActivityRead {
  const typed = first(query[ACTIVITY_FIELDS.subjectType]);
  const subjectType =
    typed === "" || typed.length > AUDIT_LIMITS.subjectType || !/^[a-z_]+$/.test(typed)
      ? ALL_RECORDS
      : typed;
  const cursor = first(query[ACTIVITY_FIELDS.cursor]);
  return {
    subjectType,
    cursor: cursor === "" || cursor.length > AUDIT_LIMITS.cursor ? null : cursor,
  };
}

export function activityQueryOf(read: ActivityRead, limit: number): AuditQuery {
  return {
    limit,
    ...(read.subjectType === ALL_RECORDS ? {} : { subjectType: read.subjectType }),
    ...(read.cursor === null ? {} : { cursor: read.cursor }),
  };
}

export function activityHref(pathname: string, subjectType: string, cursor?: string): string {
  const query: Record<string, string> = {};
  if (subjectType !== ALL_RECORDS) query[ACTIVITY_FIELDS.subjectType] = subjectType;
  if (cursor !== undefined) query[ACTIVITY_FIELDS.cursor] = cursor;
  return Object.keys(query).length === 0 ? pathname : withQuery(pathname, query);
}

/** The subject type's label: "data_request" is "Data request". */
export function subjectTypeLabel(subjectType: string): string {
  return humanise(subjectType);
}

export function subjectTypeOptions(current: string): SelectOption[] {
  const known = ACTIVITY_SUBJECT_TYPES.includes(current) || current === ALL_RECORDS;
  return [
    { value: ALL_RECORDS, label: t("settingsActivity.allRecords") },
    ...ACTIVITY_SUBJECT_TYPES.map((value) => ({ value, label: subjectTypeLabel(value) })),
    ...(known ? [] : [{ value: current, label: subjectTypeLabel(current) }]),
  ];
}

/** The action as a sentence: "user.roles_changed" is "User roles changed". */
export function actionLabel(action: string): string {
  return humanise(action.replaceAll(".", " "));
}

/** Who acted: a person by the roles the trail keeps, a service, or the platform itself. */
export function actorLabel(actor: AuditEntry["actor"]): string {
  switch (actor.kind) {
    case "user":
      return t("settingsActivity.actor.user", { roles: humanise(actor.label) });
    case "service":
      return t("settingsActivity.actor.service", { label: actor.label });
    case "system":
      return t("settingsActivity.automatic");
  }
}

export function describeChange(change: AuditChange): string {
  switch (change.kind) {
    case "set":
      return t("settingsActivity.change.set", {
        field: humanise(change.field),
        after: auditValueText(change.after),
      });
    case "cleared":
      return t("settingsActivity.change.cleared", {
        field: humanise(change.field),
        before: auditValueText(change.before),
      });
    case "updated":
      return t("settingsActivity.change.updated", {
        field: humanise(change.field),
        before: auditValueText(change.before),
        after: auditValueText(change.after),
      });
  }
}

export function activityTone(action: string): Tone {
  const verb = action.slice(action.indexOf(".") + 1);
  if (/(disabled|revoked|withdrawn|cancelled|erased|halted)/.test(verb)) return "danger";
  if (/(created|invited|started|activated|completed)/.test(verb)) return "success";
  return "neutral";
}

export interface ActivityEntry {
  id: string;
  when: string;
  dateTime: string;
  action: string;
  actionLabel: string;
  actor: string;
  subjectType: string;
  subjectLabel: string;
  subjectId: string;
  reason: string;
  changes: string[];
  tone: Tone;
}

export function activityEntry(entry: AuditEntry): ActivityEntry {
  return {
    id: entry.id,
    when: formatDateTime(entry.occurredAt),
    dateTime: entry.occurredAt,
    action: entry.action,
    actionLabel: actionLabel(entry.action),
    actor: actorLabel(entry.actor),
    subjectType: entry.subject.type,
    subjectLabel: subjectTypeLabel(entry.subject.type),
    subjectId: entry.subject.id,
    reason: entry.reason,
    changes: auditChanges(entry).map(describeChange),
    tone: activityTone(entry.action),
  };
}
