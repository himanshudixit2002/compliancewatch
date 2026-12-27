import type { Tone } from "@compliancewatch/ui";
import type { Entitlements } from "@/entities/billing/types";
import { t } from "@/shared/i18n";
import { humanise } from "@/shared/lib/humanise";
import type { Usage } from "../ports";

/**
 * The plan and its use as the billing page shows them: the plan key and status as identity
 * states them, each limit with the count against it (a limit of null is no limit), whether the
 * limits are enforced, and what could not be read.
 */
export interface LimitView {
  /** The count the services list now. */
  used: number;
  /** The plan's limit; null for none. */
  limit: number | null;
  /** "2 of 5", "2 (no limit)". */
  text: string;
  /** The use at or over the limit reads as danger while enforced, warning otherwise. */
  tone: Tone;
  /** The count is a floor: the list had more pages than were walked. */
  floor: boolean;
}

export interface UsageView {
  /** Null when the entitlements could not be read. */
  planKey: string | null;
  planLabel: string;
  status: string;
  enforced: boolean;
  seats: LimitView | null;
  registrations: LimitView | null;
  /** What could not be read, in words; empty when everything was. */
  unavailable: string[];
}

export function limitView(
  used: number,
  limit: number | null,
  enforced: boolean,
  floor = false,
): LimitView {
  const over = limit !== null && used >= limit;
  return {
    used,
    limit,
    text:
      limit === null
        ? t("billing.usage.noLimit", { used })
        : t("billing.usage.ofLimit", { used, limit }),
    tone: !over ? "neutral" : enforced ? "danger" : "warning",
    floor,
  };
}

export function usageView(entitlements: Entitlements | null, usage: Usage | null): UsageView {
  const unavailable: string[] = [];
  if (entitlements === null) unavailable.push(t("billing.usage.noEntitlements"));
  if (usage === null) unavailable.push(t("billing.usage.noCounts"));
  const enforced = entitlements?.enforced ?? false;
  return {
    planKey: entitlements?.planKey ?? null,
    planLabel:
      entitlements === null ? t("billing.usage.unknownPlan") : humanise(entitlements.planKey),
    status: entitlements === null ? "" : humanise(entitlements.status),
    enforced,
    seats:
      entitlements === null || usage === null
        ? null
        : limitView(usage.seats, entitlements.limits.seats, enforced),
    registrations:
      entitlements === null || usage === null
        ? null
        : limitView(
            usage.registrations,
            entitlements.limits.registrations,
            enforced,
            usage.registrationsCut,
          ),
    unavailable,
  };
}
