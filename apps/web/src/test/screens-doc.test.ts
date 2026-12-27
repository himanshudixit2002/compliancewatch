import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  OUTPUT_PATH,
  SPEC_DIR,
  auditAwaits,
  committedRoutes,
  formatScreensDoc,
  readyEntries,
  renderAudit,
  renderScreensDoc,
  rolesCell,
  waitsForCell,
} from "../../scripts/screens-doc.mts";
import { SCREENS, screenById } from "../shared/config/screens.ts";
import type { Screen } from "../shared/config/screens.ts";
import { requiredHeaderKey, routeKey } from "../shared/config/services.ts";

describe("generated screen docs", () => {
  it("docs/web/screens.md is what the generator writes", async () => {
    const expected = await formatScreensDoc(renderScreensDoc());
    const committed = readFileSync(OUTPUT_PATH, "utf8");
    expect(committed, "run: pnpm --filter web screens:gen").toBe(expected);
  });

  it("renders one row per entry in the section tables and in the role matrix", () => {
    const markdown = renderScreensDoc();
    for (const screen of SCREENS) {
      const rows = markdown.split("\n").filter((line) => line.startsWith(`| \`${screen.id}\` |`));
      expect(rows.length, screen.id).toBe(2);
    }
    expect(markdown).toContain(`${SCREENS.length} entries`);
    expect(markdown).toContain("## Roles by screen");
  });

  it("shows flags, awaited routes with their owner and unconfirmed paths", () => {
    const sitemap = screenById("system.sitemap");
    expect(rolesCell(sitemap)).toBe("public");
    expect(waitsForCell(sitemap)).toBe("");
    const tenants = screenById("admin.tenants");
    const awaitedTenants: Screen = {
      ...tenants,
      awaits: [
        {
          service: "identity",
          method: "GET",
          path: "/v1/identity/admin/tenants",
          owner: "plan-a",
          ref: "WP30",
        },
      ],
    };
    expect(waitsForCell(tenants)).toBe("");
    expect(waitsForCell(awaitedTenants)).toBe(
      "`GET /v1/identity/admin/tenants` (services track, WP30)",
    );
    expect(waitsForCell(screenById("admin.review.stats"))).toBe("");
    const unconfirmed: Screen = {
      ...tenants,
      awaits: [
        {
          service: "rulebook",
          method: "GET",
          path: "/v1/rulebook/example",
          owner: "plan-k",
          unconfirmed: true,
        },
      ],
    };
    expect(waitsForCell(unconfirmed)).toBe(
      "`GET /v1/rulebook/example` (KAG track, path unconfirmed)",
    );
    const flagged: Screen = { ...sitemap, roles: ["owner", "staff"], flag: "web.qa_enabled" };
    expect(rolesCell(flagged)).toBe("owner, staff; flag `web.qa_enabled`");
    const withFile: Screen = {
      ...sitemap,
      awaitsFiles: [{ path: "packages/example/registry.json", owner: "plan-a", ref: "WP12" }],
    };
    expect(waitsForCell(withFile)).toContain("`file ");
  });
});

/** The services with a committed spec, read from the directory the audit reads. */
const servicesWithSpec = readdirSync(SPEC_DIR)
  .filter((name) => name.endsWith(".v1.json"))
  // public.v1.json is the merged public facade; its operations belong to the services.
  .filter((name) => name !== "public.v1.json")
  .map((name) => name.slice(0, -".v1.json".length));

/** The first screen still waiting for a backend route: the registry decides, so a package that
 * delivers one does not break these tests. */
const waitingScreen = SCREENS.find(
  (screen) => screen.status === "waiting" && screen.awaits.length > 0,
);

describe("awaits audit", () => {
  it("lists awaited routes absent from the committed specs, sorted by service and path", () => {
    const rows = auditAwaits(SCREENS, committedRoutes());
    const route = waitingScreen?.awaits[0];
    if (waitingScreen !== undefined && route !== undefined && route.owner === "plan-a") {
      const waitingRow = rows.find(
        (row) =>
          row.screenId === waitingScreen.id &&
          row.method === route.method &&
          row.path === route.path,
      );
      expect(waitingRow).toMatchObject({
        service: route.service,
        method: route.method,
        path: route.path,
        owner: `services track, ${route.ref ?? ""}`,
        unconfirmed: false,
        specExists: servicesWithSpec.includes(route.service),
      });
    }
    const sorted = [...rows].sort(
      (a, b) => a.service.localeCompare(b.service) || a.path.localeCompare(b.path),
    );
    expect(rows.map((row) => `${row.service} ${row.path}`)).toEqual(
      sorted.map((row) => `${row.service} ${row.path}`),
    );
    expect(servicesWithSpec.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.specExists, `${row.service} ${row.path}`).toBe(
        servicesWithSpec.includes(row.service),
      );
    }
  });

  it("keeps a hardened route listed until a spec requires its header", () => {
    const resend: Screen = {
      ...screenById("admin.notification.resend"),
      status: "ready",
      awaits: [
        {
          service: "notification",
          method: "POST",
          path: "/v1/notification/notifications/{notification_id}/resend",
          header: "Idempotency-Key",
          owner: "plan-a",
          ref: "WP30",
        },
      ],
    };
    expect(waitsForCell(resend)).toBe(
      "`POST /v1/notification/notifications/{notification_id}/resend` with `Idempotency-Key` (services track, WP30)",
    );
    const route = resend.awaits[0];
    expect(route).toBeDefined();
    if (route === undefined) return;
    const committed = committedRoutes();
    expect(committed.has(routeKey(route))).toBe(true);
    expect(auditAwaits([resend], committed)).toEqual([]);
    const hardened = requiredHeaderKey(route, "Idempotency-Key");
    expect(committed.has(hardened)).toBe(true);
    const unhardened = new Set([...committed].filter((key) => key !== hardened));
    expect(auditAwaits([resend], unhardened)).toEqual([
      {
        screenId: resend.id,
        service: "notification",
        method: "POST",
        path: "/v1/notification/notifications/{notification_id}/resend",
        header: "Idempotency-Key",
        owner: "services track, WP30",
        unconfirmed: false,
        specExists: true,
      },
    ]);
    expect(renderAudit(auditAwaits([resend], unhardened))).toContain(
      "notification POST /v1/notification/notifications/{notification_id}/resend with Idempotency-Key <- admin.notification.resend",
    );
  });

  it("drops a route once it is committed", () => {
    const tenants = screenById("admin.tenants");
    const route = {
      service: "identity" as const,
      method: "GET" as const,
      path: "/v1/identity/admin/tenants",
      owner: "plan-a" as const,
      ref: "WP30",
    };
    const rows = auditAwaits([{ ...tenants, awaits: [route] }], new Set([routeKey(route)]));
    expect(rows).toEqual([]);
    // A path the design named before its spec was committed is marked as unconfirmed.
    const unconfirmed: Screen = {
      ...tenants,
      awaits: [{ ...route, owner: "plan-k", unconfirmed: true }],
    };
    const text = renderAudit(auditAwaits([unconfirmed], new Set()));
    expect(text).toContain("1 awaited routes are absent");
    expect(text).toContain("(1 with an unconfirmed path)");
    expect(text).toContain("[unconfirmed]");
    expect(text).toContain("0 entries are ready");
  });

  it("lists the ready entries as ready with what they will use", () => {
    expect(readyEntries()).toEqual([]);
    const run = screenById("admin.evals.run");
    const withFile: Screen = {
      ...run,
      status: "ready",
      awaitsFiles: [{ path: "packages/example/registry.json", owner: "plan-a", ref: "WP12" }],
    };
    const withAwait: Screen = {
      ...run,
      status: "ready",
      uses: [{ service: "profile", method: "GET", path: "/v1/ontology" }],
      awaits: [{ service: "profile", method: "GET", path: "/v1/ontology", owner: "plan-a" }],
    };
    const waiting: Screen = { ...run, id: "admin.example", status: "waiting" };
    expect(readyEntries([withAwait, waiting])).toEqual([
      { screenId: "admin.evals.run", items: ["GET /v1/ontology"] },
    ]);
    const text = renderAudit([], readyEntries([withFile]));
    expect(text).toContain("1 entries are ready");
    expect(text).toContain(
      "  admin.evals.run ready: file packages/example/registry.json; GET /v1/eval/runs/{run_id}",
    );
  });
});
