import { ADMIN, CA_ADMIN, expect, seriousViolations, test } from "./fixtures";

/** Authenticated smoke and accessibility checks for the completed platform screens. */
const CHECKS = [
  { route: "/sign-in/sso", persona: null, heading: "Sign in with SSO" },
  { route: "/quality", persona: CA_ADMIN, heading: "Quality" },
  { route: "/clients", persona: CA_ADMIN, heading: "Clients" },
  { route: "/settings/webhooks", persona: CA_ADMIN, heading: "Webhooks" },
  { route: "/settings/api-keys", persona: CA_ADMIN, heading: "API keys" },
  { route: "/settings/digests", persona: CA_ADMIN, heading: "Digests" },
  { route: "/admin/qa-triage", persona: ADMIN, heading: "Q&A triage" },
  { route: "/admin/evals", persona: ADMIN, heading: "Evaluations" },
  { route: "/admin/evals/compare", persona: ADMIN, heading: "Compare evaluation runs" },
  { route: "/admin/costs", persona: ADMIN, heading: "Costs" },
  { route: "/admin/backfill", persona: ADMIN, heading: "Backfill and replay" },
] as const;

for (const check of CHECKS) {
  test(`visits ${check.route}`, async ({ page, signIn }) => {
    if (check.persona !== null) await signIn(check.persona);
    const res = await page.goto(check.route);
    expect(res?.status(), check.route).toBe(200);
    await expect(page).toHaveURL(new RegExp(`${check.route}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });
}

test("toggles draft Hindi locale cookie on home page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: /Switch language to Hindi/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await page.getByRole("button", { name: /Switch language to English/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
