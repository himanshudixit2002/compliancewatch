import type { AuditChange, AuditEntry, AuditEntryDto, AuditPage, AuditPageDto } from "./types";

export function auditEntryFromDto(dto: AuditEntryDto): AuditEntry {
  return {
    id: dto.id,
    action: dto.action,
    tenantId: dto.tenant_id,
    subject: { type: dto.subject.type, id: dto.subject.id },
    actor: { kind: dto.actor.kind, id: dto.actor.id, label: dto.actor.label },
    reason: dto.reason,
    before: dto.before,
    after: dto.after,
    occurredAt: dto.occurred_at,
    correlationId: dto.correlation_id,
  };
}

export function auditPageFromDto(dto: AuditPageDto): AuditPage {
  return { items: dto.items.map(auditEntryFromDto), nextCursor: dto.next_cursor };
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The fields an entry changed, from its before and after: a field only after is set, one only
 * before is cleared, one in both with another value is updated; equal values are left out. The
 * fields keep the order of `after`, then the ones only `before` holds.
 */
export function auditChanges(entry: Pick<AuditEntry, "before" | "after">): AuditChange[] {
  const before = entry.before ?? {};
  const after = entry.after ?? {};
  const changes: AuditChange[] = [];
  for (const [field, value] of Object.entries(after)) {
    if (!Object.hasOwn(before, field)) {
      changes.push({ field, kind: "set", after: value });
    } else if (!same(before[field], value)) {
      changes.push({ field, kind: "updated", before: before[field], after: value });
    }
  }
  for (const [field, value] of Object.entries(before)) {
    if (!Object.hasOwn(after, field)) changes.push({ field, kind: "cleared", before: value });
  }
  return changes;
}

/** A stored value as one line of text: strings as they are, anything else as JSON. */
export function auditValueText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "null";
  return JSON.stringify(value);
}
