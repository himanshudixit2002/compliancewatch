import { render, screen } from "@testing-library/react";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it } from "vitest";
import { adminTenantFromDto } from "@/entities/tenant/mappers";
import { ADMIN_TENANT_ID, adminTenantDto } from "@/test/tenant-fixture";
import { readTenantsQuery, tenantRow } from "../model/admin-tenants";
import { AdminTenantsView } from "./admin-tenants-view";

const CRUMBS = [
  { id: "admin.home", href: "/admin", label: "Internal tools" },
  { id: "admin.tenants", href: "/admin/tenants", label: "Tenants" },
];

const href = (id: string) => `/admin/tenants/${id}`;

describe("AdminTenantsView", () => {
  it("lists the tenants with kind, status, plan, subscription and counts, each linked", async () => {
    const rows = [
      tenantRow(adminTenantFromDto(adminTenantDto()), href),
      tenantRow(
        adminTenantFromDto(
          adminTenantDto({
            id: "00000000-0000-4000-8000-0000000000cc",
            kind: "ca_firm",
            name: "Example firm",
            plan_key: null,
            subscription_status: null,
            users: 1,
            active_users: 1,
          }),
        ),
        href,
      ),
    ];
    const { container } = render(
      <AdminTenantsView
        title="Tenants"
        crumbs={CRUMBS}
        pageHref="/admin/tenants"
        view={{
          read: readTenantsQuery({ q: "Example" }),
          rows,
          nextHref: "/admin/tenants?q=Example&cursor=c2",
          firstHref: null,
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Tenants" })).toBeDefined();
    expect(screen.getByLabelText("Name or id")).toHaveProperty("value", "Example");
    const business = container.querySelector(`tr[data-tenant='${ADMIN_TENANT_ID}']`) as HTMLElement;
    expect(business.querySelector("a")?.getAttribute("href")).toBe(href(ADMIN_TENANT_ID));
    expect(business.textContent).toContain("Business");
    expect(business.textContent).toContain("owner_monthly");
    expect(business.textContent).toContain("2 active of 3");
    const firm = container.querySelector("tr[data-kind='ca_firm']") as HTMLElement;
    expect(firm.textContent).toContain("Free");
    expect(firm.textContent).toContain("None");
    expect(screen.getByRole("link", { name: "Next page" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Clear the search" })).toBeDefined();
    expect(await runAxe(container)).toHaveNoViolations();
  });

  it("explains an empty page: no tenant yet, or none for the search", async () => {
    const none = render(
      <AdminTenantsView
        title="Tenants"
        crumbs={CRUMBS}
        pageHref="/admin/tenants"
        view={{ read: readTenantsQuery({}), rows: [], nextHref: null, firstHref: null }}
      />,
    );
    expect(none.container.textContent).toContain("No tenants yet");
    expect(await runAxe(none.container)).toHaveNoViolations();
    none.unmount();
    const searched = render(
      <AdminTenantsView
        title="Tenants"
        crumbs={CRUMBS}
        pageHref="/admin/tenants"
        view={{ read: readTenantsQuery({ q: "zzz" }), rows: [], nextHref: null, firstHref: null }}
      />,
    );
    expect(searched.container.textContent).toContain('No tenant\'s name contains "zzz"');
  });
});
