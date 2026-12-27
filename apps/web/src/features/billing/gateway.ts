import "server-only";

import {
  entitlementsFromDto,
  newSubscriptionToDto,
  planFromDto,
  subscriptionFromDto,
} from "@/entities/billing/mappers";
import type { Entitlements, NewSubscription, Plan, Subscription } from "@/entities/billing/types";
import { call } from "@/server/api/client";
import {
  identityClient,
  profileClient,
  type ClientContext,
  type IdentityClient,
  type ProfileClient,
} from "@/server/api/services";
import { cachedRead, tags, uncachedRead } from "@/server/cache";
import { mapBody, ok, type Result } from "@/server/result";
import type { BillingPort, EntitlementsPort, RequestHeaders, Usage } from "./ports";

/** The most pages of businesses the registration count walks (200 businesses a page). */
const USAGE_PAGES = 5;

/**
 * Billing over the typed identity client. The plans are the same for every tenant and are kept
 * for five minutes under `identity:plans`; a subscription is started for the session's tenant
 * (x-tenant-id) and is never retried or cached. It carries the Idempotency-Key the form minted
 * for the attempt: a retry of the same values gets the first answer back and starts nothing more
 * with the provider, and the form still disables itself while one is pending.
 */
export class BillingGateway implements BillingPort, EntitlementsPort {
  private readonly identity: IdentityClient;
  private readonly profile: ProfileClient;

  constructor(ctx: ClientContext) {
    this.identity = identityClient(ctx);
    this.profile = profileClient(ctx);
  }

  async entitlements(): Promise<Result<Entitlements>> {
    const result = await call(
      this.identity.GET("/v1/identity/entitlements", { ...uncachedRead() }),
    );
    return mapBody(result, entitlementsFromDto);
  }

  /** The active users and the GSTINs across the businesses, as the services list them now. */
  async usage(): Promise<Result<Usage>> {
    const users = await call(this.identity.GET("/v1/identity/users", { ...uncachedRead() }));
    const seats = mapBody(
      users,
      (body) => body.items.filter((user) => user.status === "active").length,
    );
    if (!seats.ok) return seats;
    let registrations = 0;
    let cursor: string | undefined;
    let cut = false;
    for (let page = 0; page < USAGE_PAGES; page += 1) {
      const result = await call(
        this.profile.GET("/v1/businesses", {
          params: { query: { limit: 200, ...(cursor === undefined ? {} : { cursor }) } },
          ...uncachedRead(),
        }),
      );
      const businesses = mapBody(result, (body) => body);
      if (!businesses.ok) return businesses;
      for (const business of businesses.value.items) registrations += business.gstins.length;
      const next = businesses.value.next_cursor ?? null;
      if (next === null) break;
      cursor = next;
      if (page === USAGE_PAGES - 1) cut = true;
    }
    return ok({ seats: seats.value, registrations, registrationsCut: cut });
  }

  async plans(): Promise<Result<readonly Plan[]>> {
    const result = await call(
      this.identity.GET("/v1/identity/billing/plans", {
        ...cachedRead([tags.identity.plans()]),
      }),
    );
    return mapBody(result, (plans) => plans.map(planFromDto));
  }

  async subscribe(
    input: NewSubscription,
    idempotency: RequestHeaders,
  ): Promise<Result<Subscription>> {
    const result = await call(
      this.identity.POST("/v1/identity/billing/subscriptions", {
        body: newSubscriptionToDto(input),
        // The spec marks the header required; the value comes from the form's hidden input.
        params: { header: idempotency as { "Idempotency-Key": string } },
      }),
    );
    return mapBody(result, subscriptionFromDto);
  }
}

/** The gateway for a page or an action; tests add fetchImpl. */
export function billingGateway(ctx: ClientContext): BillingGateway {
  return new BillingGateway(ctx);
}
