import type { Route } from "next";
import Link from "next/link";
import { Button, Field, Input, PageHeader } from "@compliancewatch/ui";
import type { Crumb } from "@/shared/config/nav";
import { t } from "@/shared/i18n";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import type { WriteAction } from "@/shared/ui/write-outcome";
import type { AdminNotificationView as AdminNotificationViewModel } from "../model/history";
import { LOOKUP_FIELDS } from "../model/lookup";
import { NotificationDetail } from "./notification-detail";
import { ResendDialog } from "./resend-dialog";
import type { ResendResult } from "./resend-shared";

/**
 * Resending, for an admin: offered for a notification that failed for good, with the action and
 * the key this render minted; said to wait for a failure otherwise. Null for a role it is not for.
 */
export type ResendOffer =
  | { kind: "offered"; action: WriteAction<ResendResult>; idempotencyKey: string }
  | { kind: "not-failed" };

export interface AdminNotificationViewProps {
  crumbs: readonly Crumb[];
  view: AdminNotificationViewModel;
  resend: ResendOffer | null;
}

/**
 * One notification of the tenant the console looked up: its delivery record with the ids an
 * operator traces a delivery by, and for an admin the resend of one that failed for good, with
 * a reason the tenant's audit trail keeps.
 */
export function AdminNotificationView({ crumbs, view, resend }: AdminNotificationViewProps) {
  const { detail } = view;
  return (
    <div data-slot="admin-notification" className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={detail.title}
        description={t("notificationLog.detailIntro", {
          template: detail.templateKey,
          occasion: detail.occasionLabel,
          language: detail.languageLabel,
        })}
        breadcrumbs={<Breadcrumbs crumbs={crumbs} />}
      />
      <p className="text-sm text-fg-muted" data-slot="notification-tenant">
        {t("adminNotifications.tenantFact", { tenant: view.tenantId })}
      </p>
      <Link
        href={view.listHref as Route}
        className="inline-flex w-fit items-center gap-1 text-sm text-fg-muted hover:text-fg"
      >
        <span aria-hidden="true">←</span>
        <span>{t("adminNotifications.backToList")}</span>
      </Link>
      <NotificationDetail detail={detail} fallbackHref={view.fallbackHref} showIds>
        {resend === null ? null : (
          <section
            aria-labelledby="notification-resend"
            className="flex flex-col gap-2"
            data-slot="resend-section"
          >
            <h2 id="notification-resend" className="text-base font-semibold text-fg">
              {t("adminNotifications.resend.heading")}
            </h2>
            {resend.kind === "offered" ? (
              <ResendDialog
                action={resend.action}
                tenantId={view.tenantId}
                notificationId={detail.id}
                maskedAddress={detail.to}
                idempotencyKey={resend.idempotencyKey}
              />
            ) : (
              <p className="text-sm text-fg-muted" data-slot="resend-not-failed">
                {t("adminNotifications.resend.onlyFailed", { state: detail.stateLabel })}
              </p>
            )}
          </section>
        )}
      </NotificationDetail>
    </div>
  );
}

export interface TenantNeededViewProps {
  title: string;
  crumbs: readonly Crumb[];
  /** The notification's own page, which the form reloads with the tenant. */
  action: string;
  value: string;
  error?: string;
}

/**
 * A notification opened without its tenant: the routes are tenant-scoped, so the page asks for
 * the tenant first, as a GET form back to the same notification.
 */
export function TenantNeededView({ title, crumbs, action, value, error }: TenantNeededViewProps) {
  return (
    <div data-slot="tenant-needed" className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        title={title}
        description={t("adminNotifications.tenantNeeded")}
        breadcrumbs={<Breadcrumbs crumbs={crumbs} />}
      />
      <form
        method="get"
        action={action}
        aria-label={t("adminNotifications.tenantFormLabel")}
        noValidate
        className="flex flex-wrap items-end gap-3"
      >
        <Field
          id="notification-tenant"
          label={t("adminNotifications.tenant")}
          error={error}
          required
          className="w-96"
        >
          <Input
            name={LOOKUP_FIELDS.tenant}
            defaultValue={value}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Button type="submit" variant="secondary">
          {t("adminNotifications.open")}
        </Button>
      </form>
    </div>
  );
}
