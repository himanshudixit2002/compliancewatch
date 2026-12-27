import { ANALYST, expect, test } from "./fixtures";

test.describe("sitemap", () => {
  test("lists every section with routes, roles and live status", async ({ page, checkA11y }) => {
    await page.goto("/sitemap");
    await expect(page.getByRole("heading", { level: 1, name: "All screens" })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(5);
    await expect(page.locator("[data-screen='admin.error-reports']")).toContainText("Available");
    await expect(page.locator("[data-screen='admin.review.stats']")).toContainText("Available");
    await expect(page.locator("[data-screen='system.sitemap']")).toContainText("Available");
    await expect(page.locator("[data-screen='admin.system']")).toContainText("Available");
    await expect(page.locator("[data-screen='admin.evals.run']")).toContainText("Available");
    await expect(page.locator("[data-screen='admin.flags']")).toContainText("Available");
    await checkA11y();
  });

  test("links live admin tools directly", async ({ page, signIn }) => {
    await signIn(ANALYST);
    await page.goto("/sitemap");
    await page.getByRole("link", { name: "Error reports" }).click();
    await expect(page).toHaveURL(/\/admin\/error-reports$/);
    await expect(page.getByRole("heading", { level: 1, name: "Error reports" })).toBeVisible();
  });
});
