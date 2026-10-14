import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { statusLabel, toAwaitedItem } from "@/entities/screen/mappers";
import { TenantView, getTenant, readTenantUsers, type PlannedTool } from "@/features/admin-tenants";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { hrefFor, screenById, type ScreenId } from "@/shared/config/screens";
import { isUuid } from "@/shared/lib/identifiers";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.tenant");

/** The tools the design plans for this page, each shown from its registry entry. */
const PLANNED: readonly ScreenId[] = [
  "admin.tenant.impersonate",
  "ca.settings.api-keys",
  "ca.settings.webhooks",
];

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ tenantId: string }>;
}

/** One tenant's summary, its users behind a reason, and the tools still planned for it. */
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
  const planned: PlannedTool[] = PLANNED.map((id) => {
    const screen = screenById(id);
    return {
      id,
      title: screen.title,
      statusLabel: statusLabel(screen.status),
      waitingFor: screen.awaits.map(toAwaitedItem),
    };
  });
  return (
    <TenantView
      crumbs={crumbs}
      tenant={tenant.value}
      listHref={hrefFor(screenById("admin.tenants"))}
      usersAction={readTenantUsers}
      planned={planned}
    />
  );
}
