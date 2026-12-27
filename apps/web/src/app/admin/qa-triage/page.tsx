import type { Metadata } from "next";
import { Badge, Banner, PageHeader } from "@compliancewatch/ui";
import { triageCounts, type TriageItem } from "@/features/admin-qa-triage";
import { QaTriagePanel, decideTriageAction, getTriagePage } from "@/features/eval-console";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { SectionNav } from "@/shared/ui/section-nav";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("admin.qa-triage");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function AdminQaTriagePage() {
  const session = await requireScreenSession(SCREEN);
  const { items, coverage } = await getTriagePage(session);
  const counts = items.ok
    ? triageCounts(
        items.value.map((item): TriageItem => ({
          id: item.id,
          question: item.question_masked,
          category: item.feedback,
          reason: item.feedback === "missing_citation" ? "not_covered" : "thumbs_down",
          priority: item.status === "open" ? "medium" : "low",
          status: item.status === "open" ? "open" : "closed",
          assignee: item.decided_by ?? null,
          createdAt: item.created_at,
        })),
      )
    : null;
  const outcomeCounts = items.ok
    ? items.value.reduce(
        (acc, item) => {
          if (item.status === "accepted") acc.accepted += 1;
          else if (item.status === "promoted") acc.promoted += 1;
          else if (item.status === "dismissed") acc.dismissed += 1;
          return acc;
        },
        { accepted: 0, promoted: 0, dismissed: 0 },
      )
    : null;
  const evalNavItems = [
    { id: "evals", href: "/admin/evals", label: "Evals" },
    { id: "compare", href: "/admin/evals/compare", label: "Compare" },
    { id: "qa-triage", href: "/admin/qa-triage", label: "Q&A triage" },
    ...(session.roles.includes("admin")
      ? [{ id: "costs", href: "/admin/costs", label: "Costs" }]
      : []),
    { id: "quality", href: "/quality", label: "Public quality" },
  ];
  return (
    <div data-slot="admin-qa-triage" className="flex max-w-7xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Review masked Q&A answer feedback and promote confirmed gaps to golden evaluation sets."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("admin.qa-triage")} />}
      />
      <SectionNav items={evalNavItems} label="Quality and evaluation tools" />
      {counts && outcomeCounts ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Total items" value={counts.total} />
          <StatCard
            label="Open"
            value={counts.open}
            tone={counts.open > 0 ? "warning" : "neutral"}
          />
          <StatCard label="Accepted" value={outcomeCounts.accepted} tone="info" />
          <StatCard label="Promoted" value={outcomeCounts.promoted} tone="success" />
          <StatCard label="Dismissed" value={outcomeCounts.dismissed} tone="neutral" />
        </div>
      ) : null}
      {!items.ok ? (
        <Banner tone="warning" title="Triage queue unavailable">
          {items.error.message}
        </Banner>
      ) : null}
      {coverage.ok ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-raised px-4 py-3 text-sm text-fg-muted">
          <Badge tone="info">{`${Math.round(coverage.value.coverage_ratio * 100)}% coverage`}</Badge>
          <span className="tabular-nums">
            {`${coverage.value.open_triage} open, ${coverage.value.promoted_triage} promoted to golden sets`}
          </span>
        </div>
      ) : (
        <Banner tone="warning" title="Coverage unavailable">
          {coverage.error.message}
        </Banner>
      )}
      {items.ok ? <QaTriagePanel items={items.value} action={decideTriageAction} /> : null}
    </div>
  );
}
