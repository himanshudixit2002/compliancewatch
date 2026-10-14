import { render, screen } from "@testing-library/react";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it } from "vitest";
import { auditEntryFromDto } from "@/entities/audit/mappers";
import { auditEntryDto } from "@/test/audit-fixture";
import { auditEntryView, readAuditQuery } from "../model/audit";
import { AuditView } from "./audit-view";

const CRUMBS = [
  { id: "admin.home", href: "/admin", label: "Internal tools" },
  { id: "admin.audit", href: "/admin/audit", label: "Audit trail" },
];

describe("AuditView", () => {
  it("shows the entries with actor, action, reason, changes and the stored record", async () => {
    const entries = [
      auditEntryView(auditEntryFromDto(auditEntryDto())),
      auditEntryView(
        auditEntryFromDto(
          auditEntryDto({
            id: "00000000-0000-4000-8000-00000000a002",
            action: "rule_version.published",
            tenant_id: null,
            subject: { type: "rule_version", id: "00000000-0000-4000-8000-0000000000d1" },
            actor: { kind: "system", id: "rulebook", label: "system:rulebook" },
            reason: "",
            before: null,
            after: null,
            correlation_id: null,
          }),
        ),
      ),
    ];
    const { container } = render(
      <AuditView
        title="Audit trail"
        crumbs={CRUMBS}
        pageHref="/admin/audit"
        view={{
          read: readAuditQuery({ subject_type: "user" }),
          entries,
          asked: true,
          nextHref: "/admin/audit?subject_type=user&cursor=c2",
          firstHref: null,
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Audit trail" })).toBeDefined();
    expect(screen.getByRole("form", { name: "Filter the audit trail" })).toBeDefined();
    expect(screen.getByLabelText("Record type")).toHaveProperty("value", "user");
    const first = container.querySelector("[data-entry='00000000-0000-4000-8000-00000000a001']");
    expect(first?.textContent).toContain("Roles changed");
    expect(container.textContent).toContain("By User (owner)");
    expect(container.textContent).toContain("Example reason with [PHONE] masked");
    expect(container.textContent).toContain('roles: ["staff"] → ["staff","compliance_lead"]');
    expect(container.querySelectorAll("[data-slot='audit-record']")).toHaveLength(1);
    expect(container.textContent).toContain("Platform record");
    expect(container.textContent).toContain("No fields changed");
    expect(screen.getByRole("link", { name: "Older entries" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Clear the filters" })).toBeDefined();
    expect(await runAxe(container)).toHaveNoViolations();
  });

  it("says why nothing is listed: a refused filter, no match, the end, or nothing yet", async () => {
    const base = { title: "Audit trail", crumbs: CRUMBS, pageHref: "/admin/audit" };
    const refused = render(
      <AuditView
        {...base}
        view={{
          read: readAuditQuery({ from: "x" }),
          entries: [],
          asked: false,
          nextHref: null,
          firstHref: null,
        }}
      />,
    );
    expect(refused.container.textContent).toContain("The filter cannot be asked");
    expect(refused.container.textContent).toContain("Enter a date as YYYY-MM-DD.");
    refused.unmount();
    const none = render(
      <AuditView
        {...base}
        view={{
          read: readAuditQuery({}),
          entries: [],
          asked: true,
          nextHref: null,
          firstHref: null,
        }}
      />,
    );
    expect(none.container.textContent).toContain("No audit entries yet");
    none.unmount();
    const end = render(
      <AuditView
        {...base}
        view={{
          read: readAuditQuery({ cursor: "c9" }),
          entries: [],
          asked: true,
          nextHref: null,
          firstHref: "/admin/audit",
        }}
      />,
    );
    expect(end.container.textContent).toContain("No more entries");
    expect(screen.getByRole("link", { name: "Newest entries" })).toBeDefined();
    expect(await runAxe(end.container)).toHaveNoViolations();
  });
});
