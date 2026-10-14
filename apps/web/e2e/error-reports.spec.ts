import { createBusinessOnService, newTenantPersona } from "./business-helpers";
import {
  ANALYST,
  IS_CI,
  OWNER,
  REVIEWER,
  expect,
  seededTenantId,
  serviceUrl,
  signInThroughForm,
  test,
} from "./fixtures";

/**
 * The error reports against the rulebook and the obligation service (needs the stack and the
 * seed). The memory stack runs no worker (so no obligation exists to report an error in) and no
 * Kafka (so the rulebook's queue receives nothing), so the pages are checked against what the
 * services answer: an analyst reads the review queue in every status, compared with the
 * rulebook's own list, and sees deciding offered or what holds it back; an owner of a new tenant
 * finds the reports section on a business's obligation list with nothing sent yet and the
 * reporting form said to be unavailable (the flag is off for the test copy's web server); a
 * tenant role gets a 404 for the review. The dialog, the decision and their answers are covered
 * by the component and action tests over the services' recorded shapes.
 */
interface ReviewPage {
  items: { report_id: string; status: string; rule_version_id: string }[];
  groups: { rule_version_id: string; open: number }[];
  next_cursor: string | null;
}

async function queueOnService(status: string): Promise<ReviewPage> {
  const response = await fetch(
    `${serviceUrl("rulebook")}/v1/rulebook/error-reports?status=${status}`,
  );
  expect(response.status, await response.clone().text()).toBe(200);
  return (await response.json()) as ReviewPage;
}

const STATUS_LABELS: Readonly<Record<string, string>> = {
  open: "Open",
  confirmed: "Confirmed",
  rejected: "Rejected",
};

test.describe("error reports", () => {
  test.skip(
    !IS_CI && seededTenantId() === null,
    "needs the services and the seed: make web-stack, make web-stack-wait, make web-seed",
  );

  test("an analyst reads the review queue in every status, as the rulebook lists it", async ({
    page,
    signIn,
    checkA11y,
  }) => {
    await signIn(ANALYST);
    await page.goto("/admin");
    await page.locator("aside").getByRole("link", { name: "Error reports", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/error-reports$/);
    await expect(page.getByRole("heading", { level: 1, name: "Error reports" })).toBeVisible();
    // The e2e server runs with web.admin_rulebook_writes on and the review token set.
    await expect(page.locator("[data-slot='decide-off']")).toHaveCount(0);
    for (const status of ["open", "confirmed", "rejected"]) {
      const expected = await queueOnService(status);
      if (status !== "open") {
        await page
          .getByRole("navigation", { name: "Show reports by status" })
          .getByRole("link", { name: STATUS_LABELS[status] as string })
          .click();
        await expect(page).toHaveURL(new RegExp(`\\?status=${status}$`));
      }
      if (expected.items.length === 0) {
        await expect(page.getByText(`No ${STATUS_LABELS[status]} report`)).toBeVisible();
        await expect(page.locator("tr[data-report]")).toHaveCount(0);
      } else {
        for (const item of expected.items) {
          await expect(page.locator(`tr[data-report='${item.report_id}']`)).toBeVisible();
        }
      }
      const openGroups = (await queueOnService("open")).groups;
      await expect(page.locator("[data-group]")).toHaveCount(openGroups.length);
      await checkA11y();
    }
  });

  test("a reviewer reads it too; a tenant role gets a 404", async ({ page, signIn }) => {
    await signIn(REVIEWER);
    await page.goto("/admin/error-reports");
    await expect(page.getByRole("heading", { level: 1, name: "Error reports" })).toBeVisible();
    await signIn(OWNER);
    expect((await page.goto("/admin/error-reports"))?.status()).toBe(404);
  });

  test("an owner finds the reports section on a business's obligations, with nothing sent yet", async ({
    page,
    checkA11y,
  }) => {
    const owner = newTenantPersona();
    const business = await createBusinessOnService(owner.tenantId as string, {
      name: "Example reports business",
      pan: "AAAPE0101Z",
    });
    await signInThroughForm(page, owner, `/b/${business.id}/obligations`);
    await expect(page.getByRole("heading", { level: 1, name: "Obligations" })).toBeVisible();
    const section = page.locator("[data-slot='your-reports']");
    await expect(
      section.getByRole("heading", { level: 2, name: "Error reports you sent" }),
    ).toBeVisible();
    await expect(section.locator("[data-slot='reports-none']")).toHaveText("No report sent yet.");
    // The test copy's web server reads the obligation flag off, so the form is said to be unavailable.
    await expect(section).toContainText("Reporting is not available for this account yet.");
    await checkA11y();
  });
});
