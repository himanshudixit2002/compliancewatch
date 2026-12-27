import "server-only";

import type { ClientContext, ClientPrincipal } from "@/server/api/services";
import { ok, type Result } from "@/server/result";
import { billingGateway } from "./gateway";
import { planView, type PlanView } from "./model/plans";
import { usageView, type UsageView } from "./model/usage";
import type { EntitlementsPort } from "./ports";

/**
 * The billing page's read: the plans on offer, and the plan the tenant is on with the use made
 * of it. The plans fail the page; the entitlements and the counts do not (the section says it
 * could not be read), since the subscribe form stands on its own.
 */
export interface BillingPageView {
  plans: readonly PlanView[];
  usage: UsageView;
}

export async function getBillingPage(
  session: ClientPrincipal,
  deps: { fetchImpl?: ClientContext["fetchImpl"]; entitlements?: EntitlementsPort } = {},
): Promise<Result<BillingPageView>> {
  const gateway = billingGateway({ session, fetchImpl: deps.fetchImpl });
  const port = deps.entitlements ?? gateway;
  const [plans, entitlements, usage] = await Promise.all([
    gateway.plans(),
    port.entitlements(),
    port.usage(),
  ]);
  if (!plans.ok) return plans;
  return ok({
    plans: plans.value.map(planView),
    usage: usageView(entitlements.ok ? entitlements.value : null, usage.ok ? usage.value : null),
  });
}
