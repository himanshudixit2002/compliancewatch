import type { Ontology } from "@/entities/ontology/types";
import type { Result } from "@/server/result";

/** One `(key, state)` node count returned by `GET /v1/profile/admin/attribute-usage`. */
export interface AttributeUsageItem {
  key: string;
  state: "known" | "unsure" | "not_applicable";
  count: number;
}

/** Minimal rule version shape needed to count rules in force reading each attribute. */
export interface RuleVersionSpec {
  ruleKey: string;
  specification: unknown;
}

/** What the ontology browser reads: the ontology, cross-tenant attribute counts, and rules. */
export interface OntologyPort {
  ontology(): Promise<Result<Ontology>>;
}

export interface AttributeUsagePort {
  attributeUsage(): Promise<Result<readonly AttributeUsageItem[]>>;
  publishedRuleSpecs(): Promise<Result<readonly RuleVersionSpec[]>>;
}
