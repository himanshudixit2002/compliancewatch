import type { Entitlements, NewSubscription, Plan, Subscription } from "@/entities/billing/types";
import type { Result } from "@/server/result";

/** Request headers a write carries: the Idempotency-Key the form minted. */
export type RequestHeaders = Readonly<Record<string, string>>;

/**
 * What the billing page needs: the plans on offer and starting a subscription for the tenant.
 * Starting one carries the Idempotency-Key the form minted for the attempt
 * (`idempotencyHeaders(formData, "identity.start-subscription")`), so a double submit or a retry
 * starts one subscription with the provider.
 */
export interface BillingPort {
  plans(): Promise<Result<readonly Plan[]>>;
  subscribe(input: NewSubscription, idempotency: RequestHeaders): Promise<Result<Subscription>>;
}

/** How much of the plan the tenant uses, counted from the services' own lists. */
export interface Usage {
  /** Active users, from identity's user list. */
  seats: number;
  /** GSTIN registrations across the tenant's businesses, from profile's business list. */
  registrations: number;
  /** The business list had more pages than the count walked; the count is a floor. */
  registrationsCut: boolean;
}

/**
 * And what the plan entitles the tenant to, with the use made of it: the entitlements route,
 * identity's user list (a tenant admin reads it) and profile's business list, each read fresh.
 */
export interface EntitlementsPort {
  entitlements(): Promise<Result<Entitlements>>;
  usage(): Promise<Result<Usage>>;
}
