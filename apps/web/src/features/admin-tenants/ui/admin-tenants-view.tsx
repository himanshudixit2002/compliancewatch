import type { Route } from "next";
import Link from "next/link";
import {
  Button,
  EmptyState,
  Field,
  Input,
  PageHeader,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import type { Crumb } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { KeysetPager } from "@/shared/ui/keyset-pager";
import { TENANT_QUERY } from "../model/admin-tenants";
import type { TenantsView } from "../queries";

export interface AdminTenantsViewProps {
  title: string;
  crumbs: readonly Crumb[];
  /** The list itself, without a query. */
  pageHref: string;
  view: TenantsView;
}

/**
 * The tenants console: a search by name or id (a GET form, so a search has an address), then
 * every tenant identity lists with its kind, status, newest subscription's plan and status and
 * its user counts, a page at a time by identity's cursor; each name opens the tenant.
 */
export function AdminTenantsView({ title, crumbs, pageHref, view }: AdminTenantsViewProps) {
  const { read, rows } = view;
  return (
    <div data-slot="admin-tenants" className="flex flex-col gap-6">
      <PageHeader
        title={title}
        description={t("adminTenants.description")}
        breadcrumbs={<Breadcrumbs crumbs={crumbs} />}
      />
      <form
        method="get"
        action={pageHref}
        aria-label={t("adminTenants.searchLabel")}
        className="flex flex-wrap items-end gap-3"
      >
        <Field id="tenants-search" label={t("adminTenants.filter.search")} className="w-80">
          <Input
            type="search"
            name={TENANT_QUERY.search}
            defaultValue={read.search}
            maxLength={200}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Button type="submit" variant="secondary">
          {t("adminTenants.search")}
        </Button>
        {read.search === "" ? null : (
          <Button asChild variant="ghost">
            <Link href={pageHref as Route}>{t("adminTenants.clearFilters")}</Link>
          </Button>
        )}
      </form>
      {rows.length === 0 ? (
        read.search === "" ? (
          <EmptyState
            title={t("adminTenants.noTenants.title")}
            body={t("adminTenants.noTenants.body")}
          />
        ) : (
          <EmptyState
            title={t("adminTenants.emptyTitle")}
            body={t("adminTenants.emptyBody", { search: read.search })}
          />
        )
      ) : (
        <>
          <p role="status" className="text-sm text-fg-muted">
            {t("adminTenants.caption", { count: rows.length })}
          </p>
          <Table scrollLabel={t("adminTenants.tableRegion")}>
            <TableCaption className="sr-only">{t("adminTenants.title")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("adminTenants.column.name")}</TableHead>
                <TableHead scope="col">{t("adminTenants.column.kind")}</TableHead>
                <TableHead scope="col">{t("adminTenants.column.status")}</TableHead>
                <TableHead scope="col">{t("adminTenants.column.plan")}</TableHead>
                <TableHead scope="col">{t("adminTenants.column.subscription")}</TableHead>
                <TableHead scope="col">{t("adminTenants.column.users")}</TableHead>
                <TableHead scope="col">{t("adminTenants.column.created")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} data-tenant={row.id} data-kind={row.kind}>
                  <TableCell className="font-medium text-fg">
                    <Link href={row.href as Route} className="underline-offset-4 hover:underline">
                      {row.name}
                    </Link>
                    <code className="block font-mono text-xs font-normal text-fg-muted">
                      {row.id}
                    </code>
                  </TableCell>
                  <TableCell>{row.kindLabel}</TableCell>
                  <TableCell>
                    <StatusChip status={row.status} tone={row.statusTone} label={row.statusLabel} />
                  </TableCell>
                  <TableCell>
                    {row.planKey === null ? (
                      <span className="text-fg-muted">{t("adminTenants.noPlan")}</span>
                    ) : (
                      <code className="font-mono text-xs">{row.planKey}</code>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusChip
                      status={row.subscriptionStatus ?? "none"}
                      tone={row.subscriptionTone}
                      label={row.subscriptionLabel}
                    />
                  </TableCell>
                  <TableCell>
                    {t("adminTenants.userCounts", { active: row.activeUsers, total: row.users })}
                  </TableCell>
                  <TableCell className="text-fg-muted">{row.created}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      <KeysetPager
        nextHref={view.nextHref}
        firstHref={view.firstHref}
        label={t("adminTenants.pager")}
        nextLabel={t("adminTenants.next")}
        firstLabel={t("adminTenants.first")}
      />
    </div>
  );
}
