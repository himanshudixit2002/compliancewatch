import type { Tone } from "@compliancewatch/ui";
import { auditChanges, auditValueText } from "@/entities/audit/mappers";
import type { AuditActorKind, AuditChange, AuditEntry } from "@/entities/audit/types";
import { AUDIT_LIMITS } from "@/server/audit";
import type { AuditQuery } from "@/server/audit";
import { t, type MessageKey } from "@/shared/i18n";
import { addDaysToKey, formatDateTime, isDateKey } from "@/shared/lib/dates";
import { humanise } from "@/shared/lib/humanise";
import { withQuery } from "@/shared/lib/url";

/**
 * The audit trail's model: the platform's insert-only audit entries as `GET /v1/identity/audit`
 * returns them (who acted, what they did, to which record, why, and what changed), with the
 * filters the route offers kept in the address (a subject by type and id, an action, a range of
 * IST dates) and the page's cursor.
 */
export const AUDIT_FIELDS = {
  subjectType: "subject_type",
  subjectId: "subject_id",
  action: "action",
  from: "from",
  to: "to",
  cursor: "cursor",
} as const;

export type AuditField = "subjectType" | "subjectId" | "action" | "from" | "to";

/** The subject types the services audit, offered as suggestions; any other is typed in full. */
export const SUBJECT_TYPE_SUGGESTIONS: readonly string[] = [
  "user",
  "tenant",
  "subscription",
  "data_request",
  "notification",
  "rule_version",
  "entity_review",
  "relation_candidate",
  "review_task",
  "error_report",
  "source",
  "document",
  "fanout",
  "service_client",
];

export interface AuditFilter {
  subjectType: string;
  subjectId: string;
  action: string;
  /** IST date keys, both ends included; "" for an open end. */
  from: string;
  to: string;
}

export interface AuditRead {
  filter: AuditFilter;
  cursor: string | null;
  /** Field errors; empty when the filter can be asked. */
  errors: Readonly<Partial<Record<AuditField, string>>>;
}

export const NO_AUDIT_FILTER: AuditFilter = {
  subjectType: "",
  subjectId: "",
  action: "",
  from: "",
  to: "",
};

type Query = Readonly<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one.trim() : "";
}

/** The filter and cursor the address carries, with what cannot be sent named on its field. */
export function readAuditQuery(query: Query): AuditRead {
  const filter: AuditFilter = {
    subjectType: first(query[AUDIT_FIELDS.subjectType]),
    subjectId: first(query[AUDIT_FIELDS.subjectId]),
    action: first(query[AUDIT_FIELDS.action]),
    from: first(query[AUDIT_FIELDS.from]),
    to: first(query[AUDIT_FIELDS.to]),
  };
  const errors: Partial<Record<AuditField, string>> = {};
  if (filter.subjectType.length > AUDIT_LIMITS.subjectType) {
    errors.subjectType = t("adminAudit.error.tooLong", { max: AUDIT_LIMITS.subjectType });
  }
  if (filter.subjectId.length > AUDIT_LIMITS.subjectId) {
    errors.subjectId = t("adminAudit.error.tooLong", { max: AUDIT_LIMITS.subjectId });
  }
  if (filter.action.length > AUDIT_LIMITS.action) {
    errors.action = t("adminAudit.error.tooLong", { max: AUDIT_LIMITS.action });
  }
  if (filter.from !== "" && !isDateKey(filter.from)) errors.from = t("adminAudit.error.date");
  if (filter.to !== "" && !isDateKey(filter.to)) errors.to = t("adminAudit.error.date");
  if (
    errors.from === undefined &&
    errors.to === undefined &&
    filter.from !== "" &&
    filter.to !== "" &&
    filter.from > filter.to
  ) {
    errors.to = t("adminAudit.error.range");
  }
  const rawCursor = first(query[AUDIT_FIELDS.cursor]);
  const cursor = rawCursor === "" || rawCursor.length > AUDIT_LIMITS.cursor ? null : rawCursor;
  return { filter, cursor, errors };
}

export function hasAuditErrors(read: AuditRead): boolean {
  return Object.keys(read.errors).length > 0;
}

/** An IST date key as the instant its day starts, with the zone the route asks for. */
export function istDayStart(key: string): string {
  return `${key}T00:00:00+05:30`;
}

/** The route's query for a filter: a date range covers whole IST days, the end exclusive. */
export function auditQueryOf(
  filter: AuditFilter,
  cursor: string | null,
  limit: number,
): AuditQuery {
  return {
    limit,
    ...(filter.subjectType === "" ? {} : { subjectType: filter.subjectType }),
    ...(filter.subjectId === "" ? {} : { subjectId: filter.subjectId }),
    ...(filter.action === "" ? {} : { action: filter.action }),
    ...(filter.from === "" ? {} : { from: istDayStart(filter.from) }),
    ...(filter.to === "" ? {} : { to: istDayStart(addDaysToKey(filter.to, 1)) }),
    ...(cursor === null ? {} : { cursor }),
  };
}

/** The address of the trail with a filter, and a page's cursor when there is one. */
export function auditHref(pathname: string, filter: AuditFilter, cursor?: string): string {
  const query: Record<string, string> = {};
  if (filter.subjectType !== "") query[AUDIT_FIELDS.subjectType] = filter.subjectType;
  if (filter.subjectId !== "") query[AUDIT_FIELDS.subjectId] = filter.subjectId;
  if (filter.action !== "") query[AUDIT_FIELDS.action] = filter.action;
  if (filter.from !== "") query[AUDIT_FIELDS.from] = filter.from;
  if (filter.to !== "") query[AUDIT_FIELDS.to] = filter.to;
  if (cursor !== undefined) query[AUDIT_FIELDS.cursor] = cursor;
  return Object.keys(query).length === 0 ? pathname : withQuery(pathname, query);
}

const ACTOR_KIND_LABEL: Readonly<Record<AuditActorKind, MessageKey>> = {
  user: "adminAudit.actor.user",
  service: "adminAudit.actor.service",
  system: "adminAudit.actor.system",
};

export function actorKindLabel(kind: AuditActorKind): string {
  return t(ACTOR_KIND_LABEL[kind]);
}

/** The verb of an action in words: "user.roles_changed" is "Roles changed". */
export function actionWords(action: string): string {
  const dot = action.indexOf(".");
  return humanise(dot === -1 ? action : action.slice(dot + 1));
}

/** One change in words, each side as the trail keeps it (masked values included). */
export function describeChange(change: AuditChange): string {
  switch (change.kind) {
    case "set":
      return t("adminAudit.change.set", {
        field: change.field,
        after: auditValueText(change.after),
      });
    case "cleared":
      return t("adminAudit.change.cleared", {
        field: change.field,
        before: auditValueText(change.before),
      });
    case "updated":
      return t("adminAudit.change.updated", {
        field: change.field,
        before: auditValueText(change.before),
        after: auditValueText(change.after),
      });
  }
}

/** The tone of an entry's dot: a removal or a refusal reads as danger, a creation as success. */
export function actionTone(action: string): Tone {
  const verb = action.slice(action.indexOf(".") + 1);
  if (/(disabled|revoked|withdrawn|rejected|erased|cancelled|halted|deleted)/.test(verb)) {
    return "danger";
  }
  if (/(created|invited|published|approved|completed|started|activated)/.test(verb)) {
    return "success";
  }
  return "neutral";
}

/** One entry worded for the timeline. */
export interface AuditEntryView {
  id: string;
  when: string;
  dateTime: string;
  action: string;
  actionLabel: string;
  tone: Tone;
  actorKind: string;
  actorLabel: string;
  actorId: string;
  subjectType: string;
  subjectId: string;
  /** The tenant the entry touched; null for the platform's own records. */
  tenantId: string | null;
  reason: string;
  changes: string[];
  before: Readonly<Record<string, unknown>> | null;
  after: Readonly<Record<string, unknown>> | null;
  correlationId: string | null;
}

export function auditEntryView(entry: AuditEntry): AuditEntryView {
  return {
    id: entry.id,
    when: formatDateTime(entry.occurredAt),
    dateTime: entry.occurredAt,
    action: entry.action,
    actionLabel: actionWords(entry.action),
    tone: actionTone(entry.action),
    actorKind: actorKindLabel(entry.actor.kind),
    actorLabel: entry.actor.label,
    actorId: entry.actor.id,
    subjectType: entry.subject.type,
    subjectId: entry.subject.id,
    tenantId: entry.tenantId,
    reason: entry.reason,
    changes: auditChanges(entry).map(describeChange),
    before: entry.before,
    after: entry.after,
    correlationId: entry.correlationId,
  };
}
