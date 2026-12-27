import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  AdminNotificationView,
  TenantNeededView,
  getAdminNotification,
  readTenant,
  resendNotification,
  type ResendOffer,
} from "@/features/notifications";
import { newIdempotencyKey } from "@/server/api/idempotency";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { hrefFor, isVisibleTo, screenById } from "@/shared/config/screens";
import { isUuid } from "@/shared/lib/identifiers";
import { withQuery } from "@/shared/lib/url";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.notification");
const RESEND = screenById("admin.notification.resend");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ notificationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminNotificationPage({ params, searchParams }: Props) {
  const { notificationId } = await params;
  const session = await requireScreenSession(SCREEN, { notificationId });
  if (!isUuid(notificationId)) notFound();
  const tenant = readTenant(await searchParams);
  const pageHref = hrefFor(SCREEN, { notificationId });
  const crumbs = breadcrumbsFor("admin.notification", { notificationId });
  if (tenant.kind !== "ok") {
    return (
      <TenantNeededView
        title={SCREEN.title}
        crumbs={crumbs}
        action={pageHref}
        value={tenant.kind === "invalid" ? tenant.value : ""}
        {...(tenant.kind === "invalid" ? { error: tenant.error } : {})}
      />
    );
  }
  const page = await getAdminNotification(session, tenant.tenantId, notificationId);
  if (!page.ok) {
    if (page.error.kind === "not_found") notFound();
    return <ServiceError heading={SCREEN.title} error={page.error} />;
  }
  const named = crumbs.map((crumb) => {
    if (crumb.id === "admin.notifications") return { ...crumb, href: page.value.listHref };
    if (crumb.id === SCREEN.id) {
      return {
        ...crumb,
        href: withQuery(pageHref, { tenant: tenant.tenantId }),
        label: page.value.detail.title,
      };
    }
    return crumb;
  });
  // Only a notification that failed for good is resent (the service's 409 otherwise), by an
  // admin; the page says so in place of the control for any other state.
  const resend: ResendOffer | null = !isVisibleTo(RESEND, session.roles, session.tenantKind)
    ? null
    : page.value.detail.state === "failed"
      ? { kind: "offered", action: resendNotification, idempotencyKey: newIdempotencyKey() }
      : { kind: "not-failed" };
  return <AdminNotificationView crumbs={named} view={page.value} resend={resend} />;
}
