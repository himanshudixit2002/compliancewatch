import { render, screen } from "@testing-library/react";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import { dataRequestFromDto } from "@/entities/data-request/mappers";
import { dataRequestDto } from "@/test/data-request-fixture";
import { dataRequestRow } from "../model/data-rights";
import { DataRightsView, type DataRightsViewProps } from "./data-rights-view";

const exportHref = (id: string) => `/api-bff/data-requests/${id}/export`;

function props(overrides: Partial<DataRightsViewProps["view"]> = {}): DataRightsViewProps {
  return {
    title: "Data rights",
    crumbs: [
      { id: "owner.settings", href: "/settings", label: "Settings" },
      { id: "owner.settings.data-rights", href: "/settings/data-rights", label: "Data rights" },
    ],
    tabs: [],
    view: {
      rows: [],
      openDeletion: null,
      openExport: null,
      confirmation: { kind: "name", value: "Example business" },
      ...overrides,
    },
    actions: {
      requestExport: vi.fn(async () => ({ status: "idle" as const })),
      requestDeletion: vi.fn(async () => ({ status: "idle" as const })),
    },
    fields: { kind: "kind", reason: "reason", confirmName: "confirm_name" },
    limits: { reasonMax: 500, deletionReasonMin: 10 },
  };
}

describe("DataRightsView", () => {
  it("offers both requests and says no request was made yet", async () => {
    const { container } = render(<DataRightsView {...props()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Data rights" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Ask for a copy" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Ask for deletion" })).toBeDefined();
    expect(container.textContent).toContain("No requests yet");
    expect(await runAxe(container)).toHaveNoViolations();
  });

  it("lists the requests with status, deadline, overdue, services pending and the download", async () => {
    const exported = dataRequestRow(dataRequestFromDto(dataRequestDto()), exportHref);
    const deletion = dataRequestRow(
      dataRequestFromDto(
        dataRequestDto({
          id: "00000000-0000-4000-8000-00000000dd02",
          kind: "deletion",
          status: "in_progress",
          overdue: true,
          erasure_pass: 1,
          requested_at: "2000-01-12T06:30:00Z",
          deadline_at: "2000-02-11T06:30:00Z",
          services_pending: ["profile", "applicability-engine"],
        }),
      ),
      exportHref,
    );
    const { container } = render(
      <DataRightsView {...props({ rows: [deletion, exported], openExport: exported })} />,
    );
    const exportRow = container.querySelector(`tr[data-request='${exported.id}']`) as HTMLElement;
    expect(exportRow.textContent).toContain("Copy of your data");
    expect(exportRow.textContent).toContain("Received");
    expect(exportRow.textContent).toContain("9 Feb 2000");
    expect(exportRow.textContent).toContain("Notification");
    expect(exportRow.querySelector("a[download]")?.getAttribute("href")).toBe(
      exportHref(exported.id),
    );
    const deletionRow = container.querySelector(`tr[data-request='${deletion.id}']`) as HTMLElement;
    expect(deletionRow.querySelector("[data-slot='overdue']")?.textContent).toBe("Overdue");
    expect(deletionRow.textContent).toContain("Erasure pass 1");
    expect(deletionRow.textContent).toContain("Profile, Applicability engine");
    expect(deletionRow.querySelector("a[download]")).toBeNull();
    // An open export: the form gives way to its note.
    expect(container.querySelector("[data-slot='open-export']")?.textContent).toMatch(
      /still being assembled/,
    );
    expect(screen.queryByRole("button", { name: "Ask for a copy" })).toBeNull();
    expect(await runAxe(container)).toHaveNoViolations();
  });

  it("replaces both forms with the deletion's notice while a deletion is open", async () => {
    const { container } = render(
      <DataRightsView
        {...props({
          openDeletion: { requestedOn: "12 Jan 2000", deadline: "11 Feb 2000", overdue: false },
        })}
      />,
    );
    const notice = container.querySelector("[data-slot='open-deletion']") as HTMLElement;
    expect(notice.textContent).toContain("Deletion requested on 12 Jan 2000");
    expect(notice.textContent).toContain("due by 11 Feb 2000");
    expect(screen.queryByRole("button", { name: "Ask for deletion" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask for a copy" })).toBeNull();
    expect(await runAxe(container)).toHaveNoViolations();
  });
});
