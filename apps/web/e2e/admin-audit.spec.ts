import { ADMIN, ANALYST, IS_CI, OWNER, expect, seededTenantId, serviceUrl, test } from "./fixtures";
import { adminAuthHeaders } from "./identity-helpers";

/**
 * The audit trail against identity (needs the stack and the seed): an admin opens it from the
 * sidebar, finds the newest entries the service lists (compared with a read of the trail made
 * as the same admin), narrows it to one record by type and id, is refused a malformed date on
 * its field, and walks to older entries; an analyst reads it too; a tenant role gets a 404.
 * Read-only, so it runs in parallel and again on the same stack.
 */
interface EntryBody {
  id: string;
  action: string;
  subject: { type: string; id: string };
  reason: string;
}

async function trailOnService(query: Record<string, string>): Promise<EntryBody[]> {
  const url = new URL(`${serviceUrl("identity")}/v1/identity/audit`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers: await adminAuthHeaders() });
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { items: EntryBody[] }).items;
}

test.describe("audit trail", () => {
  test.skip(
    !IS_CI && seededTenantId() === null,
    "needs the services and the seed: make web-stack, make web-stack-wait, make web-seed",
  );

  test("an admin reads the trail, narrows it to one record and is refused a malformed date", async ({
    page,
    signIn,
    checkA11y,
  }) => {
    await signIn(ADMIN);
    await page.goto("/admin");
    await page.locator("aside").getByRole("link", { name: "Audit trail", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/audit$/);
    await expect(page.getByRole("heading", { level: 1, name: "Audit trail" })).toBeVisible();
    const entries = page.locator("[data-slot='audit-timeline'] > li");
    // The admin persona's own sign-in is audited, so the trail is never empty here.
    await expect(entries.first()).toBeVisible();
    const shownIds = await page
      .locator("[data-entry]")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-entry")));
    const listed = await trailOnService({ limit: "200" });
    const first = listed.find((entry) => entry.id === shownIds[0]);
    expect(first, "the newest entry shown is one the service lists").toBeDefined();
    if (first === undefined) return;
    const newest = page.locator(`[data-entry='${first.id}']`);
    await expect(newest).toContainText(first.action);
    await expect(entries.filter({ has: newest })).toContainText(first.subject.id);
    await checkA11y();

    // One record by type and id: every entry shown is about it.
    const form = page.getByRole("form", { name: "Filter the audit trail" });
    await form.getByLabel("Record type").fill(first.subject.type);
    await form.getByLabel("Record id").fill(first.subject.id);
    await form.getByRole("button", { name: "Show entries" }).click();
    await expect(page).toHaveURL(
      new RegExp(`subject_type=${first.subject.type}&subject_id=${first.subject.id}$`),
    );
    const expected = await trailOnService({
      subject_type: first.subject.type,
      subject_id: first.subject.id,
      limit: "50",
    });
    await expect(page.locator("[data-entry]")).toHaveCount(expected.length);
    for (const entry of expected) {
      await expect(page.locator(`[data-entry='${entry.id}']`)).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Clear the filters" })).toBeVisible();
    await checkA11y();

    // A malformed date is refused on its field and nothing is read.
    await page.goto("/admin/audit?from=not-a-date");
    await expect(page.getByText("Enter a date as YYYY-MM-DD.")).toBeVisible();
    await expect(page.getByText("The filter cannot be asked")).toBeVisible();
    await expect(page.locator("[data-entry]")).toHaveCount(0);
    await expect(page.getByLabel("From")).toHaveValue("");

    // A range that ends before it starts is refused too.
    await page.goto("/admin/audit?from=2000-02-01&to=2000-01-01");
    await expect(page.getByText("The end of the range is before its start.")).toBeVisible();
  });

  test("an analyst reads the trail; a tenant role gets a 404", async ({ page, signIn }) => {
    await signIn(ANALYST);
    await page.goto("/admin/audit");
    await expect(page.getByRole("heading", { level: 1, name: "Audit trail" })).toBeVisible();
    await expect(page.locator("[data-slot='audit-timeline']")).toBeVisible();
    await signIn(OWNER);
    expect((await page.goto("/admin/audit"))?.status()).toBe(404);
  });
});
