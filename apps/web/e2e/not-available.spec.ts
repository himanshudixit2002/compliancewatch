import { ADMIN, ANALYST, OWNER, expect, test } from "./fixtures";

test.describe("live tools and 404 boundaries", () => {
  test("an admin tool renders its live page and breadcrumbs", async ({
    page,
    signIn,
    checkA11y,
  }) => {
    await signIn(ANALYST);
    await page.goto("/admin/error-reports");
    await expect(page.getByRole("heading", { level: 1, name: "Error reports" })).toBeVisible();
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs.getByRole("link", { name: "Internal tools" })).toHaveAttribute(
      "href",
      "/admin",
    );
    await checkA11y();
  });

  test("a tenant screen another kind of tenant may not open sends the visitor to /forbidden", async ({
    page,
    signIn,
  }) => {
    await signIn(OWNER);
    await page.goto("/clients");
    await expect(page).toHaveURL(/\/forbidden$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "You cannot open this page" }),
    ).toBeVisible();
  });

  test("backfill is live for admins", async ({ page, signIn }) => {
    await signIn(ADMIN);
    await page.goto("/admin/backfill");
    await expect(
      page.getByRole("heading", { level: 1, name: "Backfill and replay" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Queue backfill" })).toBeVisible();
  });

  test("audit trail is live for admins", async ({ page, checkA11y, signIn }) => {
    await signIn(ADMIN);
    await page.goto("/admin/audit");
    await expect(page.getByRole("heading", { level: 1, name: "Audit trail" })).toBeVisible();
    await checkA11y();
  });

  test("unknown paths are real 404s under both shells", async ({ page, signIn }) => {
    await signIn(ANALYST);
    for (const path of ["/nowhere", "/admin/nowhere", "/b/example/nope"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    }
  });

  test("unknown tenant paths are 404s without a session too", async ({ page }) => {
    for (const path of ["/nowhere", "/b/example/nope"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
    }
  });
});
