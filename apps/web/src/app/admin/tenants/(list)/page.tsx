import type { Metadata } from "next";
import { AdminTenantsView, getTenants, readTenantsQuery } from "@/features/admin-tenants";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.tenants");
const TENANT = screenById("admin.tenant");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every tenant, for the regulatory team's admin, searched by name or id. */
export default async function AdminTenantsPage({ searchParams }: Props) {
  const session = await requireScreenSession(SCREEN);
  await requireMfa({ next: hrefFor(SCREEN) });
  const pageHref = hrefFor(SCREEN);
  const tenants = await getTenants(
    session,
    pageHref,
    readTenantsQuery(await searchParams),
    (tenantId) => hrefFor(TENANT, { tenantId }),
  );
  if (!tenants.ok) return <ServiceError heading={SCREEN.title} error={tenants.error} />;
  return (
    <AdminTenantsView
      title={SCREEN.title}
      crumbs={breadcrumbsFor("admin.tenants")}
      pageHref={pageHref}
      view={tenants.value}
    />
  );
}
