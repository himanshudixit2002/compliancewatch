import type { Metadata } from "next";
import {
  AdminErrorReportsView,
  decideErrorReport,
  getErrorReview,
  readReviewQuery,
} from "@/features/admin-error-reports";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { hrefFor, livePageHref, screenById } from "@/shared/config/screens";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.error-reports");
const VERSION = screenById("admin.rulebook.version");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The error reports people sent about obligations, queued by the rulebook for a decision. */
export default async function AdminErrorReportsPage({ searchParams }: Props) {
  const session = await requireScreenSession(SCREEN);
  const pageHref = hrefFor(SCREEN);
  const review = await getErrorReview(session, pageHref, readReviewQuery(await searchParams));
  if (!review.ok) return <ServiceError heading={SCREEN.title} error={review.error} />;
  const versionsLive = livePageHref("/admin/rulebook/versions") !== null;
  return (
    <AdminErrorReportsView
      title={SCREEN.title}
      crumbs={breadcrumbsFor("admin.error-reports")}
      pageHref={pageHref}
      view={review.value}
      decide={decideErrorReport}
      versionHref={versionsLive ? (ruleVersionId) => hrefFor(VERSION, { ruleVersionId }) : null}
    />
  );
}
