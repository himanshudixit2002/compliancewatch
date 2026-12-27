import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { Banner, PageHeader } from "@compliancewatch/ui";
import {
  DigestForm,
  listDigestRecipients,
  updateDigestAction,
} from "@/features/platform-extensions";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { SectionNav } from "@/shared/ui/section-nav";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("ca.settings.digests");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function DigestsPage() {
  const session = await requireScreenSession(SCREEN);
  const { recipients, warnings, truncated } = await listDigestRecipients(session);
  const dailyCount = recipients.filter((r) => r.digestMode === "daily").length;
  const settingsLinks = [
    { id: "webhooks", href: "/settings/webhooks", label: "Webhooks" },
    { id: "api-keys", href: "/settings/api-keys", label: "API keys" },
    { id: "digests", href: "/settings/digests", label: "Digests" },
    { id: "recipients", href: "/settings/notifications/recipients", label: "Recipients" },
  ];
  return (
    <div data-slot="ca-digests" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Configure whether a notification recipient receives immediate or batched alerts or a daily digest. CA firm roles always receive daily digests."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("ca.settings.digests")} />}
        actions={
          <Link
            href={"/settings" as Route}
            className="inline-flex h-9 items-center rounded-md border border-line bg-surface-raised px-3 text-sm font-medium text-fg hover:bg-surface"
          >
            All settings
          </Link>
        }
      />
      <SectionNav items={settingsLinks} label="Integration and delivery settings" />
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="Loaded recipients" value={recipients.length} tone="info" />
        <StatCard label="On daily digest" value={dailyCount} tone="success" />
      </div>
      {warnings.length > 0 ? (
        <Banner tone="warning" title="Some recipients could not be loaded">
          {warnings.join("; ")}
        </Banner>
      ) : null}
      {truncated ? (
        <Banner tone="info" title="Showing recipients from the first 20 businesses">
          Paste a recipient UUID directly if the recipient belongs to another business.
        </Banner>
      ) : null}
      <DigestForm action={updateDigestAction} recipients={recipients} />
    </div>
  );
}
