import { describe, expect, it } from "vitest";
import { auditEntryFromDto } from "@/entities/audit/mappers";
import { auditEntryDto } from "@/test/audit-fixture";
import {
  NO_AUDIT_FILTER,
  actionTone,
  actionWords,
  auditEntryView,
  auditHref,
  auditQueryOf,
  describeChange,
  hasAuditErrors,
  readAuditQuery,
} from "./audit";

describe("readAuditQuery", () => {
  it("reads the filter and the cursor from the address, trimmed", () => {
    const read = readAuditQuery({
      subject_type: " user ",
      subject_id: "u1",
      action: "user.disabled",
      from: "2000-01-01",
      to: "2000-01-31",
      cursor: "c1",
    });
    expect(read.filter).toEqual({
      subjectType: "user",
      subjectId: "u1",
      action: "user.disabled",
      from: "2000-01-01",
      to: "2000-01-31",
    });
    expect(read.cursor).toBe("c1");
    expect(hasAuditErrors(read)).toBe(false);
  });

  it("names what the route would refuse on its field", () => {
    const read = readAuditQuery({
      subject_type: "x".repeat(65),
      subject_id: "y".repeat(201),
      action: "z".repeat(121),
      from: "yesterday",
      to: "2000-13-45",
    });
    expect(Object.keys(read.errors).sort()).toEqual([
      "action",
      "from",
      "subjectId",
      "subjectType",
      "to",
    ]);
    expect(hasAuditErrors(read)).toBe(true);
    const reversed = readAuditQuery({ from: "2000-02-01", to: "2000-01-01" });
    expect(reversed.errors.to).toMatch(/before its start/);
    expect(readAuditQuery({ cursor: "c".repeat(513) }).cursor).toBeNull();
    expect(readAuditQuery({}).filter).toEqual(NO_AUDIT_FILTER);
  });
});

describe("auditQueryOf and auditHref", () => {
  it("covers whole IST days, the end exclusive, and sends only what is set", () => {
    const query = auditQueryOf(
      { subjectType: "user", subjectId: "", action: "", from: "2000-01-01", to: "2000-01-31" },
      "c1",
      50,
    );
    expect(query).toEqual({
      limit: 50,
      subjectType: "user",
      from: "2000-01-01T00:00:00+05:30",
      to: "2000-02-01T00:00:00+05:30",
      cursor: "c1",
    });
    expect(auditQueryOf(NO_AUDIT_FILTER, null, 25)).toEqual({ limit: 25 });
  });

  it("builds the trail's address with the filter and the cursor", () => {
    expect(auditHref("/admin/audit", NO_AUDIT_FILTER)).toBe("/admin/audit");
    expect(auditHref("/admin/audit", { ...NO_AUDIT_FILTER, action: "user.disabled" }, "c 1")).toBe(
      "/admin/audit?action=user.disabled&cursor=c+1",
    );
  });
});

describe("the entry view", () => {
  it("words the action, the actor, the changes and the tone", () => {
    const view = auditEntryView(auditEntryFromDto(auditEntryDto()));
    expect(view.actionLabel).toBe("Roles changed");
    expect(view.actorKind).toBe("User");
    expect(view.actorLabel).toBe("owner");
    expect(view.changes).toEqual(['roles: ["staff"] → ["staff","compliance_lead"]']);
    expect(view.reason).toBe("Example reason with [PHONE] masked");
    expect(view.before).toEqual({ roles: ["staff"], phone: "[PHONE]" });
    expect(view.tone).toBe("neutral");
    expect(actionWords("tenant.users_read")).toBe("Users read");
    expect(actionWords("withdrawn")).toBe("Withdrawn");
    expect(actionTone("user.disabled")).toBe("danger");
    expect(actionTone("tenant.created")).toBe("success");
  });

  it("words each kind of change with the stored values", () => {
    expect(describeChange({ field: "status", kind: "set", after: "active" })).toBe(
      "status set to active",
    );
    expect(describeChange({ field: "phone", kind: "cleared", before: "[PHONE]" })).toBe(
      "phone cleared (was [PHONE])",
    );
    expect(describeChange({ field: "n", kind: "updated", before: 1, after: 2 })).toBe("n: 1 → 2");
  });
});
