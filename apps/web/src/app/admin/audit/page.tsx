import type { Metadata } from "next";
import { AuditView, getAuditTrail, readAuditQuery } from "@/features/admin-audit";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.audit");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The audit trail in the regulatory team's scope, under the filters the address carries. */
export default async function AdminAuditPage({ searchParams }: Props) {
  const session = await requireScreenSession(SCREEN);
  const pageHref = hrefFor(SCREEN);
  const trail = await getAuditTrail(session, pageHref, readAuditQuery(await searchParams));
  if (!trail.ok) return <ServiceError heading={SCREEN.title} error={trail.error} />;
  return (
    <AuditView
      title={SCREEN.title}
      crumbs={breadcrumbsFor("admin.audit")}
      pageHref={pageHref}
      view={trail.value}
    />
  );
}
