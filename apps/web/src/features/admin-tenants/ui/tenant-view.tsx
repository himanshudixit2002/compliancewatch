import type { Route } from "next";
import Link from "next/link";
import { KeyValue, PageHeader, StatusChip, type KeyValueItem } from "@compliancewatch/ui";
import type { AwaitedItemView } from "@/entities/screen/types";
import type { Crumb } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import type { TenantRow } from "../model/admin-tenants";
import { UsersPanel, type UsersAction } from "./users-panel";

/** A tool the detail will offer once its backend exists, from its registry entry. */
export interface PlannedTool {
  id: string;
  title: string;
  statusLabel: string;
  waitingFor: readonly AwaitedItemView[];
}

export interface TenantViewProps {
  crumbs: readonly Crumb[];
  tenant: TenantRow;
  listHref: string;
  usersAction: UsersAction;
  planned: readonly PlannedTool[];
}

/**
 * One tenant: its summary as identity's admin route states it, its users behind a reason, and
 * the tools the design plans for this page (impersonation, API keys, webhook logs), shown as
 * planned with the routes they wait for rather than mocked.
 */
export function TenantView({ crumbs, tenant, listHref, usersAction, planned }: TenantViewProps) {
  const facts: KeyValueItem[] = [
    {
      key: "id",
      label: t("adminTenants.fact.id"),
      value: <code className="font-mono text-xs">{tenant.id}</code>,
      copy: tenant.id,
    },
    { key: "kind", label: t("adminTenants.column.kind"), value: tenant.kindLabel },
    {
      key: "status",
      label: t("adminTenants.column.status"),
      value: (
        <StatusChip status={tenant.status} tone={tenant.statusTone} label={tenant.statusLabel} />
      ),
    },
    {
      key: "plan",
      label: t("adminTenants.column.plan"),
      value:
        tenant.planKey === null ? (
          t("adminTenants.noPlan")
        ) : (
          <code className="font-mono text-xs">{tenant.planKey}</code>
        ),
    },
    {
      key: "subscription",
      label: t("adminTenants.column.subscription"),
      value: (
        <StatusChip
          status={tenant.subscriptionStatus ?? "none"}
          tone={tenant.subscriptionTone}
          label={tenant.subscriptionLabel}
        />
      ),
    },
    {
      key: "users",
      label: t("adminTenants.column.users"),
      value: t("adminTenants.userCounts", { active: tenant.activeUsers, total: tenant.users }),
    },
    { key: "created", label: t("adminTenants.column.created"), value: tenant.created },
  ];
  return (
    <div data-slot="admin-tenant" className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={tenant.name}
        description={t("adminTenants.detailIntro")}
        breadcrumbs={<Breadcrumbs crumbs={crumbs} />}
      />
      <Link
        href={listHref as Route}
        className="inline-flex w-fit items-center gap-1 text-sm text-fg-muted hover:text-fg"
      >
        <span aria-hidden="true">←</span>
        <span>{t("adminTenants.backToList")}</span>
      </Link>
      <KeyValue items={facts} aria-label={t("adminTenants.facts")} />
      <UsersPanel action={usersAction} tenantId={tenant.id} tenantName={tenant.name} />
      {planned.length > 0 ? (
        <section
          aria-labelledby="tenant-planned"
          className="flex flex-col gap-3"
          data-slot="tenant-planned"
        >
          <h2 id="tenant-planned" className="text-lg font-semibold text-fg">
            {t("adminTenants.planned.heading")}
          </h2>
          <p className="max-w-prose text-sm text-fg-muted">{t("adminTenants.planned.intro")}</p>
          <ul className="flex flex-col gap-2">
            {planned.map((tool) => (
              <li
                key={tool.id}
                data-planned={tool.id}
                className="rounded-md border border-line bg-surface p-3 text-sm"
              >
                <p className="font-medium text-fg">
                  {tool.title}{" "}
                  <span className="font-normal text-fg-muted">({tool.statusLabel})</span>
                </p>
                <ul className="mt-1 flex flex-col gap-0.5 text-fg-muted">
                  {tool.waitingFor.map((item) => (
                    <li key={`${item.method} ${item.path}`}>
                      <code className="font-mono text-xs">{`${item.method} ${item.path}`}</code> (
                      {item.owner})
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
