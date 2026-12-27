import "server-only";

import type { ClientContext, ClientPrincipal } from "@/server/api/services";
import { ok, type Result } from "@/server/result";
import { attributeUsageGateway, ontologyGateway } from "./gateway";
import {
  attributeUsageView,
  ontologyBrowserView,
  type AttributeUsageView,
  type OntologyBrowserView,
} from "./model/browser";
import type { AttributeUsagePort } from "./ports";

export interface OntologyPageView {
  browser: OntologyBrowserView;
  usage: AttributeUsageView;
}

/** The browser's read: the ontology (fails the page), plus usage counts and published rules. */
export async function getOntologyBrowser(
  session: ClientPrincipal | null = null,
  deps: { fetchImpl?: ClientContext["fetchImpl"]; usagePort?: AttributeUsagePort } = {},
): Promise<Result<OntologyPageView>> {
  const usagePort = deps.usagePort ?? attributeUsageGateway({ session, fetchImpl: deps.fetchImpl });
  const [ontology, usage, rules] = await Promise.all([
    ontologyGateway({ fetchImpl: deps.fetchImpl }).ontology(),
    usagePort.attributeUsage(),
    usagePort.publishedRuleSpecs(),
  ]);
  if (!ontology.ok) return ontology;
  return ok({
    browser: ontologyBrowserView(ontology.value),
    usage: attributeUsageView(usage.ok ? usage.value : null, rules.ok ? rules.value : null),
  });
}
