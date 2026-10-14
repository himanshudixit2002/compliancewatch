import { render, screen } from "@testing-library/react";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it } from "vitest";
import { auditEntryFromDto } from "@/entities/audit/mappers";
import { auditEntryDto } from "@/test/audit-fixture";
import { activityEntry, readActivityQuery } from "../model/activity";
import { ActivityView } from "./activity-view";

const CRUMBS = [
  { id: "owner.settings", href: "/settings", label: "Settings" },
  { id: "owner.settings.activity", href: "/settings/activity", label: "Activity" },
];

describe("ActivityView", () => {
  it("lists the entries newest first with who, what, the reason and the changes", async () => {
    const entries = [
      activityEntry(auditEntryFromDto(auditEntryDto())),
      activityEntry(
        auditEntryFromDto(
          auditEntryDto({
            id: "00000000-0000-4000-8000-00000000a002",
            action: "tenant.created",
            subject: { type: "tenant", id: "00000000-0000-4000-8000-0000000000aa" },
            actor: { kind: "system", id: "identity", label: "system:identity" },
            reason: "",
            before: null,
            after: { name: "Example business" },
          }),
        ),
      ),
    ];
    const { container } = render(
      <ActivityView
        title="Activity"
        crumbs={CRUMBS}
        tabs={[]}
        pageHref="/settings/activity"
        view={{
          read: readActivityQuery({}),
          entries,
          nextHref: "/settings/activity?cursor=c2",
          firstHref: null,
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Activity" })).toBeDefined();
    expect(screen.getByRole("form", { name: "Filter the activity" })).toBeDefined();
    expect(container.textContent).toContain("User roles changed");
    expect(container.textContent).toContain("A person (Owner)");
    expect(container.textContent).toContain("Example reason with [PHONE] masked");
    expect(container.textContent).toContain("Tenant created");
    expect(container.textContent).toContain("ComplianceWatch (automatic)");
    expect(container.textContent).toContain("Name set to Example business");
    expect(screen.getByRole("link", { name: "Older activity" })).toBeDefined();
    expect(await runAxe(container)).toHaveNoViolations();
  });

  it("explains an empty page: nothing yet, no match, or the end", async () => {
    const base = { title: "Activity", crumbs: CRUMBS, tabs: [], pageHref: "/settings/activity" };
    const none = render(
      <ActivityView
        {...base}
        view={{ read: readActivityQuery({}), entries: [], nextHref: null, firstHref: null }}
      />,
    );
    expect(none.container.textContent).toContain("No activity yet");
    expect(await runAxe(none.container)).toHaveNoViolations();
    none.unmount();
    const filtered = render(
      <ActivityView
        {...base}
        view={{
          read: readActivityQuery({ subject_type: "user" }),
          entries: [],
          nextHref: null,
          firstHref: null,
        }}
      />,
    );
    expect(filtered.container.textContent).toContain("No activity for this kind of record");
    expect(screen.getByLabelText("Kind of record")).toHaveProperty("value", "user");
    filtered.unmount();
    const end = render(
      <ActivityView
        {...base}
        view={{
          read: readActivityQuery({ cursor: "c9" }),
          entries: [],
          nextHref: null,
          firstHref: "/settings/activity",
        }}
      />,
    );
    expect(end.container.textContent).toContain("No more activity");
    expect(screen.getByRole("link", { name: "Newest activity" })).toBeDefined();
  });
});
