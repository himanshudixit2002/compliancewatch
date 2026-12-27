// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { TENANT_HEADER } from "@/server/api/client";
import { resetEnvCache } from "@/server/env";
import { fakeFetch } from "@/test/fake-fetch";
import { ONTOLOGY_DTO } from "@/test/ontology-fixture";
import { getOntologyBrowser } from "./queries";

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("getOntologyBrowser", () => {
  it("reads the ontology without a tenant, cached under its tag, plus usage counts and rules", async () => {
    const fake = fakeFetch([
      { method: "GET", path: "/v1/ontology", body: ONTOLOGY_DTO },
      {
        method: "GET",
        path: "/v1/profile/admin/attribute-usage",
        body: { items: [{ key: "example_band", state: "known", count: 2 }] },
      },
      {
        method: "GET",
        path: "/v1/rulebook/rule-versions",
        body: [{ rule_key: "example_rule", specification: { attribute: "example_band" } }],
      },
    ]);
    const view = await getOntologyBrowser(null, { fetchImpl: fake.fetchImpl });
    expect(view.ok && view.value.browser.sections.map((section) => section.level)).toEqual([
      "entity",
      "registration",
      "location",
    ]);
    expect(view.ok && view.value.usage.byKey.example_band).toEqual({
      known: 2,
      unsure: 0,
      notApplicable: 0,
      ruleKeys: ["example_rule"],
    });
    const ontologyReq = fake.requests.find((r) => r.url.includes("/v1/ontology"));
    expect(ontologyReq?.headers[TENANT_HEADER]).toBeUndefined();
    expect(ontologyReq?.next).toEqual({ revalidate: 3600, tags: ["profile:ontology"] });
  });

  it("passes the service's problem on", async () => {
    const fake = fakeFetch([
      {
        method: "GET",
        path: "/v1/ontology",
        status: 503,
        problem: { title: "Example outage", detail: "Example detail" },
      },
      { method: "GET", path: "/v1/profile/admin/attribute-usage", status: 503, problem: {} },
      { method: "GET", path: "/v1/rulebook/rule-versions", status: 503, problem: {} },
    ]);
    const view = await getOntologyBrowser(null, { fetchImpl: fake.fetchImpl });
    expect(!view.ok && view.error.kind).toBe("unavailable");
    expect(!view.ok && view.error.message).toBe("Example outage");
  });
});
