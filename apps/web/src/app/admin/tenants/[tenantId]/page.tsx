import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@compliancewatch/ui";
import { TenantView, getTenant, readTenantUsers } from "@/features/admin-tenants";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { isUuid } from "@/shared/lib/identifiers";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.tenant");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ tenantId: string }>;
}

/** One tenant's summary, its users behind a reason, and link to audited support impersonation. */
export default async function AdminTenantPage({ params }: Props) {
  const { tenantId } = await params;
  const session = await requireScreenSession(SCREEN, { tenantId });
  await requireMfa({ next: hrefFor(SCREEN, { tenantId }) });
  if (!isUuid(tenantId)) notFound();
  const tenant = await getTenant(session, tenantId.toLowerCase());
  if (!tenant.ok) {
    if (tenant.error.kind === "not_found") notFound();
    return <ServiceError heading={SCREEN.title} error={tenant.error} />;
  }
  const crumbs = breadcrumbsFor("admin.tenant", { tenantId }).map((crumb) =>
    crumb.id === SCREEN.id ? { ...crumb, label: tenant.value.name } : crumb,
  );
  return (
    <div className="flex flex-col gap-6">
      <TenantView
        crumbs={crumbs}
        tenant={tenant.value}
        listHref={hrefFor(screenById("admin.tenants"))}
        usersAction={readTenantUsers}
        planned={[]}
      />
      <div className="max-w-5xl rounded-md border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-fg">Support impersonation</h2>
            <p className="text-sm text-fg-muted">
              Record, review, or revoke time-boxed, reason-audited impersonation sessions.
            </p>
          </div>
          <Button asChild variant="secondary">
            <Link href={`/admin/tenants/${tenant.value.id}/impersonate` as Route}>
              Open impersonation console
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
