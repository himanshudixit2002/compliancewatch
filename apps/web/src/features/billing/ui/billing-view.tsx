import { Badge, Banner, KeyValue, type KeyValueItem } from "@compliancewatch/ui";
import type { Crumb, NavLink } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { SettingsHeader } from "@/shared/ui/settings-header";
import type { PlanView } from "../model/plans";
import type { LimitView, UsageView } from "../model/usage";
import { SubscribeForm, type SubscribeAction, type SubscribeFormProps } from "./subscribe-form";

export interface BillingViewProps {
  title: string;
  plans: readonly PlanView[];
  usage: UsageView;
  crumbs: readonly Crumb[];
  tabs: readonly NavLink[];
  action: SubscribeAction;
  fields: SubscribeFormProps["fields"];
}

/**
 * The billing page: the plans the identity service offers, each with its price, period and the
 * service's own description, and the form that starts a subscription with the provider.
 */
function limitValue(limit: LimitView, slot: string) {
  return (
    <span
      data-slot={slot}
      data-tone={limit.tone}
      className="inline-flex flex-wrap items-center gap-2"
    >
      <span>{limit.text}</span>
      {limit.tone === "neutral" ? null : (
        <Badge tone={limit.tone}>{t("billing.usage.atLimit")}</Badge>
      )}
      {limit.floor ? (
        <span className="text-xs text-fg-muted">{t("billing.usage.floor")}</span>
      ) : null}
    </span>
  );
}

function UsageSection({ usage }: { usage: UsageView }) {
  const items: KeyValueItem[] = [
    {
      key: "plan",
      label: t("billing.usage.plan"),
      value:
        usage.planKey === null ? (
          usage.planLabel
        ) : (
          <span data-slot="usage-plan">
            {usage.planLabel}{" "}
            <code className="font-mono text-xs text-fg-muted">{usage.planKey}</code>
          </span>
        ),
    },
    ...(usage.status === ""
      ? []
      : [
          {
            key: "status",
            label: t("billing.usage.status"),
            value: <span data-slot="usage-status">{usage.status}</span>,
          },
        ]),
    ...(usage.seats === null
      ? []
      : [
          {
            key: "seats",
            label: t("billing.usage.seats"),
            value: limitValue(usage.seats, "usage-seats"),
          },
        ]),
    ...(usage.registrations === null
      ? []
      : [
          {
            key: "registrations",
            label: t("billing.usage.registrations"),
            value: limitValue(usage.registrations, "usage-registrations"),
          },
        ]),
  ];
  return (
    <section aria-labelledby="billing-usage" className="flex flex-col gap-3" data-slot="usage">
      <h2 id="billing-usage" className="text-lg font-semibold text-fg">
        {t("billing.usage.title")}
      </h2>
      <p className="max-w-prose text-sm text-fg-muted">{t("billing.usage.intro")}</p>
      {usage.unavailable.length === 0 ? null : (
        <Banner
          tone="warning"
          title={t("billing.usage.unavailableTitle")}
          data-slot="usage-unavailable"
        >
          <ul>
            {usage.unavailable.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Banner>
      )}
      <KeyValue items={items} aria-label={t("billing.usage.title")} />
      {usage.planKey === null ? null : usage.enforced ? (
        <p className="text-sm text-fg-muted" data-slot="usage-enforced">
          {t("billing.usage.enforced")}
        </p>
      ) : (
        <Banner
          tone="info"
          title={t("billing.usage.notEnforcedTitle")}
          data-slot="usage-not-enforced"
        >
          {t("billing.usage.notEnforced")}
        </Banner>
      )}
    </section>
  );
}

export function BillingView({
  title,
  plans,
  usage,
  crumbs,
  tabs,
  action,
  fields,
}: BillingViewProps) {
  return (
    <div data-slot="billing" className="flex max-w-4xl flex-col gap-8">
      <SettingsHeader title={title} description={t("billing.intro")} crumbs={crumbs} tabs={tabs} />
      <UsageSection usage={usage} />
      <section aria-labelledby="billing-plans" className="flex flex-col gap-3">
        <h2 id="billing-plans" className="text-lg font-semibold text-fg">
          {t("billing.plansTitle")}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2" data-slot="plans">
          {plans.map((plan) => (
            <li
              key={plan.key}
              data-plan={plan.key}
              className="flex flex-col gap-1 rounded-md border border-line bg-surface p-4"
            >
              <h3 className="font-semibold text-fg">{plan.name}</h3>
              <p className="text-fg">
                <span className="text-xl font-semibold">{plan.price}</span>{" "}
                <span className="text-sm text-fg-muted">{plan.period}</span>
              </p>
              {plan.description === "" ? null : (
                <p className="text-sm text-fg-muted">{plan.description}</p>
              )}
              <p className="text-xs text-fg-muted">
                {t("billing.planKey")}: <code>{plan.key}</code>
              </p>
            </li>
          ))}
        </ul>
        <p className="text-sm text-fg-muted">{t("billing.pricesFrom")}</p>
      </section>
      <section aria-labelledby="billing-subscribe" className="flex flex-col gap-3">
        <h2 id="billing-subscribe" className="text-lg font-semibold text-fg">
          {t("billing.subscribeTitle")}
        </h2>
        <SubscribeForm action={action} plans={plans} fields={fields} />
      </section>
    </div>
  );
}
