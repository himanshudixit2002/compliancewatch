import "server-only";

import { call } from "@/server/api/client";
import { profileClient, rulebookClient, type ClientContext } from "@/server/api/services";
import { uncachedRead } from "@/server/cache";
import { readOntology, type OntologyContext } from "@/server/ontology";
import { mapBody, type Result } from "@/server/result";
import type {
  AttributeUsageItem,
  AttributeUsagePort,
  OntologyPort,
  RuleVersionSpec,
} from "./ports";

/**
 * `GET /v1/ontology` through server/ontology.ts: no tenant header (the ontology is the same for
 * every tenant) and cached an hour under `profile:ontology`, the lifetime the service states.
 */
export function ontologyGateway(ctx: OntologyContext = {}): OntologyPort {
  return { ontology: () => readOntology(ctx) };
}

/**
 * Cross-tenant attribute usage (requires a regulatory session bearer) and published rule specs
 * (no tenant header). Both read fresh so newly onboarded profiles or published rules show up.
 */
export function attributeUsageGateway(ctx: ClientContext): AttributeUsagePort {
  const profile = profileClient(ctx);
  const rulebook = rulebookClient({ fetchImpl: ctx.fetchImpl });
  return {
    async attributeUsage(): Promise<Result<readonly AttributeUsageItem[]>> {
      const result = await call(
        profile.GET("/v1/profile/admin/attribute-usage", { ...uncachedRead() }),
      );
      return mapBody(result, (body) => body.items);
    },
    async publishedRuleSpecs(): Promise<Result<readonly RuleVersionSpec[]>> {
      const specs: RuleVersionSpec[] = [];
      let after: string | undefined;
      let afterVersion: number | undefined;
      const MAX_PAGES = 10;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const result = await call(
          rulebook.GET("/v1/rulebook/rule-versions", {
            params: {
              query: {
                status: "published",
                limit: 500,
                ...(after !== undefined ? { after } : {}),
                ...(afterVersion !== undefined ? { after_version: afterVersion } : {}),
              },
            },
            ...uncachedRead(),
          }),
        );
        if (!result.ok) return result;
        const items = result.value ?? [];
        for (const item of items) {
          specs.push({ ruleKey: item.rule_key, specification: item.specification });
        }
        if (items.length < 500) break;
        const last = items[items.length - 1];
        if (!last) break;
        after = last.rule_key;
        afterVersion = last.version;
      }
      return { ok: true, value: specs };
    },
  };
}
