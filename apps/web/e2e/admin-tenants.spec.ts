import {
  ADMIN,
  ANALYST,
  IS_CI,
  OWNER,
  expect,
  seededTenantId,
  serviceUrl,
  signInThroughForm,
  test,
} from "./fixtures";
import { adminAuthHeaders } from "./identity-helpers";

/**
 * The tenant admin against identity (needs the stack and the seed): an admin opens the list
 * from the sidebar, finds the seeded tenant by name and by id (compared with identity's own
 * listing), opens it, reads its people only after giving a reason, and finds the read in the
 * tenant's own audit trail (its activity page, as one of its owners) as tenant.users_read with
 * that reason; an analyst gets a 404 for the list, as does a tenant role. Read-only for the
 * services but for the audit entries, so it runs in parallel and again on the same stack.
 */
interface TenantBody {
  id: string;
  name: string;
  kind: string;
  status: string;
  users: number;
  active_users: number;
}

async function tenantsOnService(q: string): Promise<TenantBody[]> {
  const url = new URL(`${serviceUrl("identity")}/v1/identity/admin/tenants`);
  url.searchParams.set("q", q);
  const response = await fetch(url, { headers: await adminAuthHeaders() });
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { items: TenantBody[] }).items;
}

test.describe("tenant admin", () => {
  test.skip(
    !IS_CI && seededTenantId() === null,
    "needs the services and the seed: make web-stack, make web-stack-wait, make web-seed",
  );

  test("an admin searches the tenants, opens one and reads its people for a reason the trail keeps", async ({
    page,
    signIn,
    checkA11y,
  }) => {
    const tenantId = seededTenantId() as string;
    const [seeded] = await tenantsOnService(tenantId);
    expect(seeded, "identity lists the seeded tenant").toBeDefined();
    if (seeded === undefined) return;
    await signIn(ADMIN);
    await page.goto("/admin");
    await page.locator("aside").getByRole("link", { name: "Tenants", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/tenants$/);
    await expect(page.getByRole("heading", { level: 1, name: "Tenants" })).toBeVisible();
    const row = page.locator(`tr[data-tenant='${tenantId}']`);
    await expect(row).toContainText(seeded.name);
    await expect(row).toContainText(`${seeded.active_users} active of ${seeded.users}`);
    await checkA11y();

    // By name: every tenant identity lists for the same search, and no other.
    const form = page.getByRole("form", { name: "Search tenants" });
    await form.getByLabel("Name or id").fill(seeded.name);
    await form.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(
      new RegExp(`\\?q=${encodeURIComponent(seeded.name).replace(/%20/g, "\\+")}$`),
    );
    const byName = await tenantsOnService(seeded.name);
    await expect(page.locator("tr[data-tenant]")).toHaveCount(byName.length);
    for (const tenant of byName) {
      await expect(page.locator(`tr[data-tenant='${tenant.id}']`)).toBeVisible();
    }
    // By id: that tenant alone; a search nothing matches says so.
    await page.goto(`/admin/tenants?q=${tenantId}`);
    await expect(page.locator("tr[data-tenant]")).toHaveCount(1);
    await page.goto("/admin/tenants?q=no-such-tenant-example");
    await expect(page.getByText(/No tenant's name contains/)).toBeVisible();

    // The tenant's page: the summary, the people behind a reason, the planned tools.
    await page.goto(`/admin/tenants?q=${tenantId}`);
    await row.getByRole("link", { name: seeded.name }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/tenants/${tenantId}$`));
    await expect(page.getByRole("heading", { level: 1, name: seeded.name })).toBeVisible();
    await expect(page.locator("dl[aria-label='About this tenant']")).toContainText(tenantId);
    await expect(page.locator("[data-slot='tenant-users-read']")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Manage impersonation sessions" })).toHaveAttribute(
      "href",
      `/admin/tenants/${tenantId}/impersonate`,
    );
    await expect(page.locator("table tr[data-user]")).toHaveCount(0);
    await checkA11y();

    const reason = `Support case ${Date.now()} review`;
    await page.getByRole("button", { name: "Read the people (with a reason)" }).click();
    const dialog = page.getByRole("dialog");
    const confirm = dialog.getByRole("button", { name: "Read the people" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(/^Reason/).fill(reason);
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog).toBeHidden();
    const read = page.locator("[data-slot='tenant-users-read']");
    await expect(read).toBeVisible();
    await expect(read.locator("[data-slot='users-audit-note']")).toContainText(reason);
    await expect(read.locator("tr[data-user]")).toHaveCount(seeded.users);
    await checkA11y();

    // Identity wrote the read to the tenant's own trail, where its owners read it.
    await page.request.post("/sign-out");
    await signInThroughForm(
      page,
      {
        key: `seeded-owner-${Date.now()}`,
        tenantKind: "business",
        roles: ["owner"],
        displayName: `Example owner ${Date.now()}`,
        tenantId,
      },
      "/settings/activity?subject_type=tenant",
    );
    await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();
    const entry = page
      .locator("[data-slot='activity-timeline'] > li")
      .filter({ has: page.locator("[data-action='tenant.users_read']") })
      .filter({ hasText: reason });
    await expect(entry.first()).toBeVisible();
  });

  test("an unknown tenant is the not-found page; an analyst and a tenant role get a 404", async ({
    page,
    signIn,
  }) => {
    await signIn(ADMIN);
    await page.goto("/admin/tenants/00000000-0000-4000-8000-000000000000");
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await page.goto("/admin/tenants/not-an-id");
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    await signIn(ANALYST);
    expect((await page.goto("/admin/tenants"))?.status()).toBe(404);
    await signIn(OWNER);
    expect((await page.goto("/admin/tenants"))?.status()).toBe(404);
  });
});
