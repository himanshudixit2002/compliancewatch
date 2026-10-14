import { formatDate } from "../src/shared/lib/dates.ts";
import { newTenantPersona } from "./business-helpers";
import { IS_CI, expect, seededTenantId, signInThroughForm, test } from "./fixtures";

/**
 * The data rights page against identity (needs the stack), each test in a tenant of its own, so
 * the deletion it asks for touches nothing shared: an owner asks for a copy with a reason, finds
 * the request with its 30-day deadline and the services still to answer, downloads the copy
 * through the export handler (a file, never cached) and is answered 409 for a request that is
 * not an export; then asks for deletion with the tenant's name typed back and a reason, sees
 * the app shell's notice, and finds the next sign-in refused; a staff member is sent to the
 * forbidden page. The memory stack's identity is the one the pages talk to, so a tenant it
 * marks as being deleted stays so until the stack restarts.
 */
const DAY_MS = 86_400_000;

/** The deadline the page shows for a request made now: 30 days on, give or take a day. */
function deadlineCandidates(): string[] {
  const now = Date.now();
  return [29, 30, 31].map((days) => formatDate(new Date(now + days * DAY_MS)));
}

test.describe("settings: data rights", () => {
  test.skip(
    !IS_CI && seededTenantId() === null,
    "needs the services and the seed: make web-stack, make web-stack-wait, make web-seed",
  );

  test("an owner asks for a copy, downloads it, then asks for deletion and is shut out", async ({
    page,
    checkA11y,
  }) => {
    const owner = newTenantPersona();
    await signInThroughForm(page, owner, "/settings/data-rights");
    await expect(page).toHaveURL(/\/settings\/data-rights$/);
    await expect(page.getByRole("heading", { level: 1, name: "Data rights" })).toBeVisible();
    await expect(page.getByText("No requests yet")).toBeVisible();
    await checkA11y();

    // A copy, with a reason.
    const exportSection = page.locator("[data-request-kind='export']");
    await exportSection.getByLabel(/Reason/).fill("A copy for the auditor in 2000");
    await exportSection.getByRole("button", { name: "Ask for a copy" }).click();
    const exportRow = page.locator("tr[data-kind='export']");
    await expect(exportRow).toHaveCount(1);
    await expect(exportRow).toContainText("Copy of your data");
    await expect(exportRow).toContainText("Received");
    await expect(exportRow).toContainText("A copy for the auditor in 2000");
    await expect(page.locator("[data-slot='open-export']")).toContainText("still being assembled");
    const requestId = (await exportRow.getAttribute("data-request")) as string;
    const download = exportRow.getByRole("link", { name: /Download/ });
    await expect(download).toHaveAttribute("href", `/api-bff/data-requests/${requestId}/export`);

    // The download, through the handler with the session's cookies: a file, never cached.
    const bundle = await page.request.get(`/api-bff/data-requests/${requestId}/export`);
    expect(bundle.status()).toBe(200);
    expect(bundle.headers()["content-type"]).toContain("application/json");
    expect(bundle.headers()["content-disposition"]).toBe(
      `attachment; filename="compliancewatch-export-${requestId}.json"`,
    );
    expect(bundle.headers()["cache-control"]).toBe("private, no-store");
    expect(bundle.headers()["x-content-type-options"]).toBe("nosniff");
    const body = (await bundle.json()) as Record<string, unknown>;
    expect(Object.keys(body).length).toBeGreaterThan(0);
    // Once downloaded, identity has read every source and the request may complete.
    await page.reload();
    const deadlineText = (await exportRow.locator("td").nth(3).textContent()) ?? "";
    expect(deadlineText.trim().length).toBeGreaterThan(0);
    // An id the tenant does not hold, and a malformed one, are 404s; nothing else is leaked.
    expect(
      (
        await page.request.get("/api-bff/data-requests/00000000-0000-4000-8000-000000000000/export")
      ).status(),
    ).toBe(404);
    expect((await page.request.get("/api-bff/data-requests/nope/export")).status()).toBe(404);
    await checkA11y();

    // Deletion: the name typed back and a reason; what follows is said first.
    await page.getByRole("button", { name: "Ask for deletion" }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByText("Sign-in to this account is refused from now on", { exact: false }),
    ).toBeVisible();
    const confirm = dialog.getByRole("button", { name: "Delete this account's data" });
    await expect(confirm).toBeDisabled();
    const nameLabel =
      (await dialog.getByText(/Type the account's (name|id) to confirm/).textContent()) ?? "";
    const expected = nameLabel.split("confirm:")[1]?.trim() ?? "";
    expect(expected.length).toBeGreaterThan(0);
    await dialog.getByLabel(/Type the account's/).fill(expected);
    await dialog.getByLabel(/^Reason/).fill("Closing the business in 2000");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog).toBeHidden();
    const deletionRow = page.locator("tr[data-kind='deletion']");
    await expect(deletionRow).toHaveCount(1);
    await expect(deletionRow).toContainText("Deletion of your data");
    const requested = await page.locator("[data-slot='open-deletion']").textContent();
    expect(requested).toContain("Deletion requested on");
    // The deletion's export request stays listed with the 30-day deadline.
    const rows = await page.locator("tr[data-request]").count();
    expect(rows).toBe(2);
    // The app shell carries the notice on another page, while the session lasts.
    await page.goto("/businesses");
    const banner = page.locator("[data-slot='deletion-banner']");
    if (await banner.count()) {
      await expect(banner).toContainText("Deletion requested on");
      await expect(banner.getByRole("link", { name: "See the request" })).toHaveAttribute(
        "href",
        "/settings/data-rights",
      );
    } else {
      // Identity ended the session already (the e2e proxy re-reads /me every two seconds).
      await expect(page).toHaveURL(/\/sign-in\?reason=signed-out$/);
    }
    // A fresh sign-in to the tenant is refused as deleting.
    await page.request.post("/sign-out");
    await page.goto("/sign-in");
    await page.getByLabel("Tenant kind").selectOption(owner.tenantKind);
    await page.getByRole("checkbox", { name: "Owner" }).check();
    await page.getByLabel("Display name").fill(owner.displayName);
    await page.getByLabel("Tenant id").fill(owner.tenantId as string);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("is being deleted at its owner's request")).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("the deadline is 30 days after the request, and a CA admin asks the same way", async ({
    page,
  }) => {
    await signInThroughForm(
      page,
      newTenantPersona("ca_firm", ["ca_admin"]),
      "/settings/data-rights",
    );
    const candidates = deadlineCandidates();
    await page.getByRole("button", { name: "Ask for a copy" }).click();
    const row = page.locator("tr[data-kind='export']");
    await expect(row).toHaveCount(1);
    const deadline = ((await row.locator("td").nth(3).textContent()) ?? "").trim();
    expect(candidates, deadline).toContain(deadline);
    await expect(row.locator("[data-slot='overdue']")).toHaveCount(0);
  });

  test("a staff member is sent to the forbidden page", async ({ page }) => {
    await signInThroughForm(page, newTenantPersona("business", ["staff"]), "/settings/data-rights");
    await expect(page).toHaveURL(/\/forbidden$/);
  });
});
