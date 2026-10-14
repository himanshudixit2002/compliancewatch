import type { AuditEntryDto, AuditPageDto } from "@/entities/audit/types";

/**
 * Identity audit bodies for unit tests: synthetic entries of a synthetic tenant, with the
 * masked values the trail keeps. The e2e suite reads the real trail.
 */
export const AUDIT_TENANT_ID = "00000000-0000-4000-8000-0000000000aa";
export const AUDIT_USER_ID = "00000000-0000-4000-8000-0000000000ab";
export const AUDIT_ENTRY_ID = "00000000-0000-4000-8000-00000000a001";

export function auditEntryDto(overrides: Partial<AuditEntryDto> = {}): AuditEntryDto {
  return {
    id: AUDIT_ENTRY_ID,
    action: "user.roles_changed",
    tenant_id: AUDIT_TENANT_ID,
    subject: { type: "user", id: AUDIT_USER_ID },
    actor: { kind: "user", id: "00000000-0000-4000-8000-0000000000ac", label: "owner" },
    reason: "Example reason with [PHONE] masked",
    before: { roles: ["staff"], phone: "[PHONE]" },
    after: { roles: ["staff", "compliance_lead"], phone: "[PHONE]" },
    occurred_at: "2000-01-10T06:30:00Z",
    correlation_id: "00000000-0000-4000-8000-00000000c001",
    ...overrides,
  };
}

export function auditPageDto(
  items: readonly AuditEntryDto[] = [auditEntryDto()],
  nextCursor: string | null = null,
): AuditPageDto {
  return { items: [...items], next_cursor: nextCursor };
}
