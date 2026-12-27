import type { identity } from "@compliancewatch/contracts/openapi";

/**
 * Billing on the identity service: the plans on offer (placeholders with zero prices until
 * pricing is decided, as the service's own descriptions say) and a subscription started with the
 * billing provider, which hosts the checkout; no card data passes through the web app. With no
 * provider connected (`CW_BILLING_PROVIDER=none`) starting one answers 503 `billing-disabled`.
 */
type Schemas = identity.components["schemas"];

export type PlanDto = Schemas["PlanOut"];
export type EntitlementsDto = Schemas["EntitlementsOut"];
export type LimitsDto = Schemas["LimitsOut"];
export type SubscriptionInDto = Schemas["SubscriptionIn"];
export type SubscriptionDto = Schemas["SubscriptionOut"];

/** The problem slug the subscriptions route answers when no billing provider is connected. */
export const BILLING_DISABLED = "billing-disabled";

export interface Plan {
  key: string;
  name: string;
  /** Integer paise. */
  amountPaise: number;
  /** "monthly" or "yearly" on main. */
  period: string;
  description: string;
}

export interface NewSubscription {
  planKey: string;
  /** The billing contact's address, sent to the provider. */
  email: string;
  name: string;
  /** Units of the plan (1 to 1000); left out, the service takes one. */
  quantity?: number;
}

export interface Subscription {
  planKey: string;
  providerSubscriptionId: string;
  /** created, active, past_due or cancelled. */
  status: string;
  startedAt: string;
  /** The provider's hosted checkout; empty when the provider returned none. */
  checkoutUrl: string;
}

/** What one unit of a plan allows; null is no limit. */
export interface PlanLimits {
  registrations: number | null;
  seats: number | null;
}

/**
 * What the tenant's plan entitles it to (`GET /v1/identity/entitlements`): the current plan
 * (free without a paid subscription), the subscription's status, the limits, and whether going
 * over them is refused (the flag identity.plan_limits); off, the limits are stated and not
 * enforced. The 402s the invite and registration routes answer when they are carry the limit
 * and the count.
 */
export interface Entitlements {
  planKey: string;
  status: string;
  limits: PlanLimits;
  enforced: boolean;
}

/** The problem profile answers when a new registration would go over the plan. */
export const REGISTRATION_LIMIT_REACHED = "profile-plan-limit-reached";

/** The problem identity answers when an invitation would go over the plan's seats. */
export const SEAT_LIMIT_REACHED = "identity-seat-limit-reached";
