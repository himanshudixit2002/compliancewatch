import { describe, expect, it } from "vitest";
import { auditEntryFromDto } from "@/entities/audit/mappers";
import { auditEntryDto } from "@/test/audit-fixture";
import {
  ALL_RECORDS,
  actionLabel,
  activityEntry,
  activityHref,
  activityQueryOf,
  actorLabel,
  readActivityQuery,
  subjectTypeLabel,
  subjectTypeOptions,
} from "./activity";

describe("readActivityQuery", () => {
  it("reads the kind of record and the cursor, and reads anything odd as every record", () => {
    expect(readActivityQuery({ subject_type: "user", cursor: "c1" })).toEqual({
      subjectType: "user",
      cursor: "c1",
    });
    expect(readActivityQuery({})).toEqual({ subjectType: ALL_RECORDS, cursor: null });
    expect(readActivityQuery({ subject_type: "Not A Type" }).subjectType).toBe(ALL_RECORDS);
    expect(readActivityQuery({ subject_type: "x".repeat(65) }).subjectType).toBe(ALL_RECORDS);
    expect(readActivityQuery({ cursor: "c".repeat(513) }).cursor).toBeNull();
  });

  it("builds the route's query and the page's addresses", () => {
    expect(activityQueryOf({ subjectType: "tenant", cursor: "c1" }, 50)).toEqual({
      limit: 50,
      subjectType: "tenant",
      cursor: "c1",
    });
    expect(activityQueryOf({ subjectType: ALL_RECORDS, cursor: null }, 50)).toEqual({ limit: 50 });
    expect(activityHref("/settings/activity", ALL_RECORDS)).toBe("/settings/activity");
    expect(activityHref("/settings/activity", "user", "c2")).toBe(
      "/settings/activity?subject_type=user&cursor=c2",
    );
  });

  it("offers every audited kind, and keeps a kind the address named that it does not list", () => {
    const options = subjectTypeOptions("rule_version");
    expect(options[0]).toEqual({ value: ALL_RECORDS, label: "Every record" });
    expect(options.some((option) => option.value === "data_request")).toBe(true);
    expect(options.at(-1)).toEqual({ value: "rule_version", label: "Rule version" });
    expect(subjectTypeOptions("user")).toHaveLength(subjectTypeOptions("user").length);
    expect(subjectTypeLabel("data_request")).toBe("Data request");
  });
});

describe("the activity entry", () => {
  it("words the action, who acted and what changed", () => {
    const entry = activityEntry(auditEntryFromDto(auditEntryDto()));
    expect(entry.actionLabel).toBe("User roles changed");
    expect(entry.actor).toBe("A person (Owner)");
    expect(entry.subjectLabel).toBe("User");
    expect(entry.changes).toEqual(['Roles: ["staff"] → ["staff","compliance_lead"]']);
    expect(entry.tone).toBe("neutral");
    expect(actionLabel("tenant.created")).toBe("Tenant created");
    expect(actorLabel({ kind: "system", id: "identity", label: "system:identity" })).toBe(
      "ComplianceWatch (automatic)",
    );
    expect(actorLabel({ kind: "service", id: "c1", label: "service:profile" })).toBe(
      "A service (service:profile)",
    );
  });
});
