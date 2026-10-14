import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import { adminTenantFromDto } from "@/entities/tenant/mappers";
import type { ActionState } from "@/shared/lib/action-state";
import { ADMIN_TENANT_ID, adminTenantDto } from "@/test/tenant-fixture";
import { tenantRow } from "../model/admin-tenants";
import { TenantView } from "./tenant-view";
import type { TenantUsersResult } from "./users-shared";

const CRUMBS = [
  { id: "admin.home", href: "/admin", label: "Internal tools" },
  { id: "admin.tenants", href: "/admin/tenants", label: "Tenants" },
  { id: "admin.tenant", href: `/admin/tenants/${ADMIN_TENANT_ID}`, label: "Example business" },
];

const PLANNED = [
  {
    id: "admin.tenant.impersonate",
    title: "Impersonate",
    statusLabel: "No backend scheduled",
    waitingFor: [
      { method: "POST", path: "/v1/identity/admin/impersonations", owner: "not scheduled" },
    ],
  },
];

function view(
  action: (
    state: ActionState<TenantUsersResult>,
    data: FormData,
  ) => Promise<ActionState<TenantUsersResult>>,
) {
  return (
    <TenantView
      crumbs={CRUMBS}
      tenant={tenantRow(adminTenantFromDto(adminTenantDto()), () => "")}
      listHref="/admin/tenants"
      usersAction={action}
      planned={PLANNED}
    />
  );
}

describe("TenantView", () => {
  it("shows the summary and the planned tools, and reads the people only after a reason", async () => {
    const user = userEvent.setup();
    const sent: FormData[] = [];
    const action = vi.fn(async (_state: ActionState<TenantUsersResult>, data: FormData) => {
      sent.push(data);
      return {
        status: "ok" as const,
        value: {
          users: [
            {
              id: "u1",
              name: "Example owner",
              roles: "Owner",
              status: "Active",
              statusTone: "success" as const,
              contact: "owner@example.com",
              created: "5 Jan 2000, 12:00 pm IST",
            },
          ],
          reason: "Support case 12 in 2000",
        },
        message: "1 people read",
      };
    });
    const { container } = render(view(action));
    expect(screen.getByRole("heading", { level: 1, name: "Example business" })).toBeDefined();
    expect(container.querySelector("dl[aria-label='About this tenant']")?.textContent).toContain(
      "owner_monthly",
    );
    expect(
      container.querySelector("[data-planned='admin.tenant.impersonate']")?.textContent,
    ).toContain("POST /v1/identity/admin/impersonations");
    expect(container.querySelector("[data-slot='tenant-users-read']")).toBeNull();
    expect(await runAxe(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button", { name: "Read the people (with a reason)" }));
    const confirm = screen.getByRole("button", { name: "Read the people" });
    expect(confirm).toHaveProperty("disabled", true);
    await user.type(screen.getByLabelText(/^Reason/), "Support case 12 in 2000");
    expect(confirm).toHaveProperty("disabled", false);
    await user.click(confirm);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(sent[0]?.get("tenant_id")).toBe(ADMIN_TENANT_ID);
    expect(sent[0]?.get("reason")).toBe("Support case 12 in 2000");
    await waitFor(() =>
      expect(container.querySelector("[data-slot='tenant-users-read']")).not.toBeNull(),
    );
    expect(container.querySelector("[data-slot='users-audit-note']")?.textContent).toContain(
      "tenant.users_read",
    );
    expect(container.querySelector("tr[data-user='u1']")?.textContent).toContain("Example owner");
    expect(screen.getByRole("button", { name: "Read again (with a reason)" })).toBeDefined();
  });

  it("shows identity's refusal in the people's place", async () => {
    const user = userEvent.setup();
    const action = vi.fn(async () => ({
      status: "error" as const,
      problem: {
        type: "urn:compliancewatch:problem:identity-tenant-not-found",
        title: "No such tenant",
        correlationId: "c1",
      },
    }));
    const { container } = render(view(action));
    await user.click(screen.getByRole("button", { name: "Read the people (with a reason)" }));
    await user.type(screen.getByLabelText(/^Reason/), "Support case 12 in 2000");
    await user.click(screen.getByRole("button", { name: "Read the people" }));
    await waitFor(() => expect(container.textContent).toContain("No such tenant"));
    expect(container.querySelector("[data-slot='tenant-users-read']")).toBeNull();
  });
});
