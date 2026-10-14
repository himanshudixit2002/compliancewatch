import { describe, expect, it } from "vitest";
import { auditEntryDto, auditPageDto } from "@/test/audit-fixture";
import { auditChanges, auditEntryFromDto, auditPageFromDto, auditValueText } from "./mappers";

describe("audit mappers", () => {
  it("maps an entry and a page field by field", () => {
    const entry = auditEntryFromDto(auditEntryDto());
    expect(entry.action).toBe("user.roles_changed");
    expect(entry.subject).toEqual({ type: "user", id: auditEntryDto().subject.id });
    expect(entry.actor.label).toBe("owner");
    expect(entry.occurredAt).toBe("2000-01-10T06:30:00Z");
    const page = auditPageFromDto(auditPageDto([auditEntryDto()], "next"));
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe("next");
  });

  it("lists the fields set, updated and cleared, leaving equal values out", () => {
    const changes = auditChanges({
      before: { status: "active", phone: "[PHONE]", region: "in" },
      after: { status: "disabled", phone: "[PHONE]", note: "Example" },
    });
    expect(changes).toEqual([
      { field: "status", kind: "updated", before: "active", after: "disabled" },
      { field: "note", kind: "set", after: "Example" },
      { field: "region", kind: "cleared", before: "in" },
    ]);
    expect(auditChanges({ before: null, after: null })).toEqual([]);
    expect(auditChanges({ before: null, after: { a: 1 } })).toEqual([
      { field: "a", kind: "set", after: 1 },
    ]);
  });

  it("words a stored value as text, masked values as stored", () => {
    expect(auditValueText("[PAN]")).toBe("[PAN]");
    expect(auditValueText(["staff", "owner"])).toBe('["staff","owner"]');
    expect(auditValueText(null)).toBe("null");
    expect(auditValueText(3)).toBe("3");
  });
});
