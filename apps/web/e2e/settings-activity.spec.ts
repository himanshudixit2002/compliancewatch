import { inviteThroughDialog, uniquePhone } from "./auth-helpers";
import { newTenantPersona } from "./business-helpers";
import { IS_CI, expect, seededTenantId, signInThroughForm, test } from "./fixtures";

/**
 * The activity page against identity's trail (needs the stack): an owner of a new tenant finds
 * the tenant's creation and the colleague they invited through the team page, narrows the
 * trail to one kind of record, and reads a reason as the trail keeps it; a compliance lead
 * reads it too; a staff member is sent to the forbidden page.
 */
test.describe("settings: activity", () => {
  test.skip(
    !IS_CI && seededTenantId() === null,
    "needs the services and the seed: make web-stack, make web-stack-wait, make web-seed",
  );

  test("an owner reads the account's trail and narrows it to one kind of record", async ({
    page,
    checkA11y,
  }) => {
    const owner = newTenantPersona();
    await signInThroughForm(page, owner, "/settings/team");
    await inviteThroughDialog(page, {
      contact: uniquePhone(),
      name: "Example colleague",
      roles: ["Staff"],
    });
    const row = page.locator("tbody tr").filter({ hasText: "Example colleague" });
    await row.getByRole("button", { name: "Disable Example colleague" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Reason/).fill("Left the company in April 2000");
    await dialog.getByRole("button", { name: "Disable" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.locator("[data-slot='status-chip']")).toHaveText("Disabled");

    await page.goto("/settings");
    await page.getByRole("link", { name: "Activity", exact: true }).first().click();
    await expect(page).toHaveURL(/\/settings\/activity$/);
    await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();
    const entries = page.locator("[data-slot='activity-timeline'] > li");
    await expect(entries.first()).toBeVisible();
    const trail = page.locator("[data-slot='activity-timeline']");
    await expect(trail).toContainText("Tenant created");
    await expect(trail).toContainText("User invited");
    await expect(trail).toContainText("User disabled");
    await expect(trail).toContainText("ComplianceWatch (automatic)");
    await expect(trail).toContainText("A person (Owner)");
    await expect(trail.locator("[data-action='user.disabled']").first()).toBeVisible();
    await checkA11y();

    // One kind of record: the tenant's own row, and no user row.
    const form = page.getByRole("form", { name: "Filter the activity" });
    await form.getByLabel("Kind of record").selectOption("tenant");
    await form.getByRole("button", { name: "Show" }).click();
    await expect(page).toHaveURL(/\?subject_type=tenant$/);
    await expect(trail.locator("[data-action='tenant.created']")).toHaveCount(1);
    await expect(trail.locator("[data-action='user.invited']")).toHaveCount(0);
    await expect(page.getByLabel("Kind of record")).toHaveValue("tenant");
    await checkA11y();

    // A kind nothing in this account holds yet: the empty state names the filter.
    await page.goto("/settings/activity?subject_type=data_request");
    await expect(page.getByText("No activity for this kind of record")).toBeVisible();
  });

  test("a compliance lead reads it; a staff member is sent to the forbidden page", async ({
    page,
  }) => {
    await signInThroughForm(
      page,
      newTenantPersona("business", ["compliance_lead"]),
      "/settings/activity",
    );
    await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();
    await expect(page.locator("[data-slot='activity-timeline']")).toContainText("Tenant created");
    await page.request.post("/sign-out");
    await signInThroughForm(page, newTenantPersona("business", ["staff"]), "/settings/activity");
    await expect(page).toHaveURL(/\/forbidden$/);
  });
});
