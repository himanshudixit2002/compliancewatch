import type { Metadata } from "next";
import { Badge, Card, EmptyState, PageHeader, ProgressBar } from "@compliancewatch/ui";
import { getQualityPage } from "@/features/eval-console";
import { requireScreenSession } from "@/server/dal";
import { screenById } from "@/shared/config/screens";
import { ServiceError } from "@/shared/ui/service-error";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("system.quality");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

const SUITE_LABEL: Readonly<Record<string, string>> = {
  qa: "Q&A",
  extraction: "Extraction",
  relations: "Relations",
};

export default async function QualityPage() {
  const session = await requireScreenSession(SCREEN);
  const res = await getQualityPage(session);
  if (!res.ok) return <ServiceError heading={SCREEN.title} error={res.error} />;
  const { suites } = res.value;
  const passingCount = suites.filter((s) => s.passed === true).length;
  const failingCount = suites.filter((s) => s.passed === false).length;
  const gatesPassed = suites.reduce((sum, s) => sum + s.gates_passed, 0);
  const gatesTotal = suites.reduce((sum, s) => sum + s.gates_total, 0);
  return (
    <div data-slot="system-quality" className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Latest evaluation gate results across ComplianceWatch suites. No tenant data is included."
      />
      {suites.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Suites passing"
            value={`${passingCount} / ${suites.length}`}
            tone={failingCount > 0 ? "warning" : passingCount > 0 ? "success" : "neutral"}
          />
          <StatCard
            label="Suites failing"
            value={failingCount}
            tone={failingCount > 0 ? "danger" : "neutral"}
          />
          <StatCard label="Gates passing" value={`${gatesPassed} / ${gatesTotal}`} tone="info" />
        </div>
      ) : null}
      {suites.length === 0 ? (
        <EmptyState
          title="No quality results yet"
          body="Evaluation runs have not been recorded yet."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {suites.map((suite) => (
            <Card
              key={suite.suite}
              className="flex flex-col gap-4 border-line bg-surface-raised p-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-base font-semibold text-fg">
                    {SUITE_LABEL[suite.suite] ?? suite.suite}
                  </h2>
                  <p className="text-xs text-fg-muted">
                    {suite.profile ? `Profile: ${suite.profile}` : "No run recorded"}
                  </p>
                </div>
                {suite.passed === null ? (
                  <Badge tone="neutral">No run</Badge>
                ) : (
                  <Badge tone={suite.passed ? "success" : "danger"}>
                    {suite.passed ? "Passing" : "Failing"}
                  </Badge>
                )}
              </div>
              <ProgressBar
                label="Gate pass ratio"
                value={suite.gates_passed}
                max={Math.max(suite.gates_total, 1)}
                valueText={`${suite.gates_passed} of ${suite.gates_total} passed`}
              />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
