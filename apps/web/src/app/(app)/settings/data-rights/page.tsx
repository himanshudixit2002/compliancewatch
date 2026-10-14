import type { Metadata } from "next";
import {
  DATA_REQUEST_FIELDS,
  DELETION_REASON_MIN_LENGTH,
  DataRightsView,
  REASON_MAX_LENGTH,
  getDataRights,
  requestDeletion,
  requestExport,
} from "@/features/settings-data-rights";
import { requireMfa, requireScreenSession } from "@/server/dal";
import { settingsHeaderLinks } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("owner.settings.data-rights");
const EXPORT = screenById("system.data-export");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

/** The tenant's data requests, for its owner or CA admin: a copy of its data, or its deletion. */
export default async function DataRightsPage() {
  const session = await requireScreenSession(SCREEN);
  await requireMfa({ next: hrefFor(SCREEN) });
  const view = await getDataRights(session, (requestId) => hrefFor(EXPORT, { requestId }));
  if (!view.ok) return <ServiceError heading={SCREEN.title} error={view.error} />;
  const { crumbs, tabs } = settingsHeaderLinks(SCREEN, session);
  return (
    <DataRightsView
      title={SCREEN.title}
      crumbs={crumbs}
      tabs={tabs}
      view={view.value}
      actions={{ requestExport, requestDeletion }}
      fields={DATA_REQUEST_FIELDS}
      limits={{ reasonMax: REASON_MAX_LENGTH, deletionReasonMin: DELETION_REASON_MIN_LENGTH }}
    />
  );
}
