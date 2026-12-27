import { describe, expect, it } from "vitest";
import { SCREENS, screenById } from "@/shared/config/screens";
import { SECTION_ORDER, countRows, sitemapSections, toSitemapRow } from "./rows";

describe("sitemapSections", () => {
  it("groups every non-catch-all entry by section in display order", () => {
    const sections = sitemapSections();
    expect(sections.map((section) => section.key)).toEqual(SECTION_ORDER);
    const ids = sections.flatMap((section) => section.rows.map((row) => row.id));
    expect(ids).not.toContain("system.not-available");
    expect(ids).not.toContain("admin.not-available");
    expect(countRows(sections)).toBe(SCREENS.filter((s) => !s.route.includes("[...")).length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("links static pages, leaves parameterised and non-page routes as text", () => {
    expect(toSitemapRow(screenById("system.sitemap")).href).toBe("/sitemap");
    expect(toSitemapRow(screenById("admin.review")).href).toBe("/admin/review");
    expect(toSitemapRow(screenById("owner.changes")).href).toBeNull();
    expect(toSitemapRow(screenById("system.health")).href).toBeNull();
    expect(toSitemapRow(screenById("owner.report-error")).kind).toBe("component");
  });

  it("expands the legal route into one link per document and lists awaited routes", () => {
    const legal = toSitemapRow(screenById("system.legal"));
    expect(legal.href).toBeNull();
    expect(legal.links.map((link) => link.href)).toEqual([
      "/legal/privacy-notice",
      "/legal/terms-of-service",
      "/legal/whatsapp-consent",
    ]);
    const reports = toSitemapRow(screenById("admin.error-reports"));
    expect(reports.waitsFor).toEqual([]);
    const awaitedReports = toSitemapRow({
      ...screenById("admin.error-reports"),
      awaits: [
        {
          service: "rulebook",
          method: "GET",
          path: "/v1/rulebook/error-reports",
          owner: "plan-a",
          ref: "WP24",
        },
        {
          service: "rulebook",
          method: "POST",
          path: "/v1/rulebook/error-reports/{report_id}/decision",
          owner: "plan-a",
          ref: "WP24",
        },
      ],
    });
    expect(awaitedReports.waitsFor).toEqual([
      { method: "GET", path: "/v1/rulebook/error-reports", owner: "services track (WP24)" },
      {
        method: "POST",
        path: "/v1/rulebook/error-reports/{report_id}/decision",
        owner: "services track (WP24)",
      },
    ]);
    expect(reports.roles).toContain("Analyst");
    expect(toSitemapRow(screenById("admin.review.stats")).waitsFor).toEqual([]);
    const hindi = toSitemapRow(screenById("system.hindi-ui"));
    expect(hindi.waitsFor).toEqual([]);
  });

  it("drops empty sections", () => {
    expect(sitemapSections([screenById("system.home")]).map((s) => s.key)).toEqual(["system"]);
  });
});
