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
  ApiKeyForm,
  RevokeApiKeyButton,
  createApiKeyAction,
  listApiKeys,
  revokeApiKeyAction,
} from "@/features/platform-extensions";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { SectionNav } from "@/shared/ui/section-nav";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("ca.settings.api-keys");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  const session = await requireScreenSession(SCREEN);
  await requireMfa({ next: "/settings/api-keys" });
  const keys = await listApiKeys(session);
  const canManageCa = session.tenantKind === "ca_firm" && session.roles.includes("ca_admin");
  const settingsLinks = [
    ...(canManageCa ? [{ id: "webhooks", href: "/settings/webhooks", label: "Webhooks" }] : []),
    { id: "api-keys", href: "/settings/api-keys", label: "API keys" },
    ...(canManageCa ? [{ id: "digests", href: "/settings/digests", label: "Digests" }] : []),
    { id: "recipients", href: "/settings/notifications/recipients", label: "Recipients" },
  ];
  const activeCount = keys.ok ? keys.value.filter((k) => !k.revoked_at).length : 0;
  const revokedCount = keys.ok ? keys.value.length - activeCount : 0;
  return (
    <div data-slot="ca-api-keys" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Manage tenant API keys. Secret keys are returned once at creation and stored hashed."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("ca.settings.api-keys")} />}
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
      {keys.ok ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard label="Active keys" value={activeCount} tone="success" />
          <StatCard label="Revoked keys" value={revokedCount} tone="neutral" />
        </div>
      ) : null}
      <ApiKeyForm action={createApiKeyAction} />
      {!keys.ok ? (
        <Banner tone="warning" title="API keys unavailable">
          {keys.error.message}
        </Banner>
      ) : keys.value.length === 0 ? (
        <EmptyState title="No API keys yet" body="Create a key above to call the public API." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
          <Table scrollLabel="API keys">
            <TableCaption className="sr-only">{`${keys.value.length} API keys`}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Label</TableHead>
                <TableHead>Prefix</TableHead>
                <TableHead>Scopes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.value.map((key) => (
                <TableRow key={key.id}>
                  <TableCell className="font-medium text-fg">{key.label}</TableCell>
                  <TableCell className="font-mono text-xs text-fg-muted">
                    {`${key.prefix}…`}
                  </TableCell>
                  <TableCell className="text-xs text-fg-muted">
                    {key.scopes.length > 0 ? key.scopes.join(", ") : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge tone={key.revoked_at ? "neutral" : "success"}>
                      {key.revoked_at ? "Revoked" : "Active"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {key.revoked_at ? null : (
                      <RevokeApiKeyButton keyId={key.id} action={revokeApiKeyAction} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
