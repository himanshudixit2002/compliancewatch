import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import {
  Badge,
  Banner,
  EmptyState,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import {
  DeleteWebhookButton,
  TestWebhookButton,
  WebhookForm,
  createWebhookAction,
  deleteWebhookAction,
  getWebhookDeliveries,
  listWebhooks,
  testWebhookAction,
} from "@/features/platform-extensions";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { SectionNav } from "@/shared/ui/section-nav";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("ca.settings.webhooks");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function WebhooksPage() {
  const session = await requireScreenSession(SCREEN);
  await requireMfa({ next: "/settings/webhooks" });
  const hooks = await listWebhooks(session);
  const deliveryErrors: string[] = [];
  const deliveriesByHook = hooks.ok
    ? new Map(
        await Promise.all(
          hooks.value.map(async (hook) => {
            const d = await getWebhookDeliveries(session, hook.id);
            if (!d.ok) {
              deliveryErrors.push(`${hook.url}: ${d.error.message}`);
              return [hook.id, [] as const] as const;
            }
            return [hook.id, d.value as readonly (typeof d.value)[number][]] as const;
          }),
        ),
      )
    : new Map();
  const recentFailures = [...deliveriesByHook.values()]
    .flatMap((list) => list.slice(0, 3))
    .filter((d) => !d.succeeded).length;
  const settingsLinks = [
    { id: "webhooks", href: "/settings/webhooks", label: "Webhooks" },
    { id: "api-keys", href: "/settings/api-keys", label: "API keys" },
    { id: "digests", href: "/settings/digests", label: "Digests" },
    { id: "recipients", href: "/settings/notifications/recipients", label: "Recipients" },
  ];
  return (
    <div data-slot="ca-webhooks" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Manage HTTPS outbound webhooks, HMAC signing secrets, test pings, and delivery attempts."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("ca.settings.webhooks")} />}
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
      {hooks.ok ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard label="Registered endpoints" value={hooks.value.length} tone="info" />
          <StatCard
            label="Recent delivery failures"
            value={recentFailures}
            tone={recentFailures > 0 ? "danger" : "success"}
          />
        </div>
      ) : null}
      <WebhookForm action={createWebhookAction} />
      {deliveryErrors.length > 0 ? (
        <Banner tone="warning" title="Some delivery logs could not be loaded">
          {deliveryErrors.join("; ")}
        </Banner>
      ) : null}
      {!hooks.ok ? (
        <Banner tone="warning" title="Webhooks unavailable">
          {hooks.error.message}
        </Banner>
      ) : hooks.value.length === 0 ? (
        <EmptyState title="No webhooks registered" body="Register an HTTPS endpoint above." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
          <Table scrollLabel="Registered webhooks">
            <TableCaption className="sr-only">
              {`${hooks.value.length} registered webhooks`}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>URL</TableHead>
                <TableHead>Events</TableHead>
                <TableHead>Secret prefix</TableHead>
                <TableHead>Recent deliveries</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {hooks.value.map((hook) => {
                const deliveries = deliveriesByHook.get(hook.id) ?? [];
                return (
                  <TableRow key={hook.id}>
                    <TableCell className="break-all font-mono text-xs text-fg">
                      {hook.url}
                    </TableCell>
                    <TableCell className="text-xs text-fg-muted">
                      {hook.events.join(", ")}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-fg-muted">
                      {`${hook.secret_prefix}…`}
                    </TableCell>
                    <TableCell className="text-xs">
                      {deliveries.length === 0 ? (
                        <span className="text-fg-muted">None yet</span>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {deliveries
                            .slice(0, 3)
                            .map(
                              (d: {
                                id: string;
                                event_type: string;
                                succeeded: boolean;
                                status_code?: number | null;
                              }) => (
                                <li key={d.id} className="flex items-center gap-1.5">
                                  <Badge tone={d.succeeded ? "success" : "danger"}>
                                    {d.status_code ?? "err"}
                                  </Badge>
                                  <span className="text-fg-muted">{d.event_type}</span>
                                </li>
                              ),
                            )}
                        </ul>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <TestWebhookButton webhookId={hook.id} action={testWebhookAction} />
                        <DeleteWebhookButton webhookId={hook.id} action={deleteWebhookAction} />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
