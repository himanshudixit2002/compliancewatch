import type { Metadata } from "next";
import { ActivityView, getActivity, readActivityQuery } from "@/features/settings-activity";
import { requireScreenSession } from "@/server/dal";
import { settingsHeaderLinks } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("owner.settings.activity");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The account's own audit trail, for its owner, CA admin or compliance lead. */
export default async function ActivityPage({ searchParams }: Props) {
  const session = await requireScreenSession(SCREEN);
  const pageHref = hrefFor(SCREEN);
  const activity = await getActivity(session, pageHref, readActivityQuery(await searchParams));
  if (!activity.ok) return <ServiceError heading={SCREEN.title} error={activity.error} />;
  const { crumbs, tabs } = settingsHeaderLinks(SCREEN, session);
  return (
    <ActivityView
      title={SCREEN.title}
      crumbs={crumbs}
      tabs={tabs}
      pageHref={pageHref}
      view={activity.value}
    />
  );
}
