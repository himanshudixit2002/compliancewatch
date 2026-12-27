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
  ApproveGoldenSetForm,
  CompareRunsForm,
  approveGoldenSetAction,
  compareRunsAction,
  listComparisons,
  listEvalRuns,
  listGoldenApprovals,
} from "@/features/eval-console";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { SectionNav } from "@/shared/ui/section-nav";

const SCREEN = screenById("admin.evals.compare");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function first(val: string | string[] | undefined): string {
  return (Array.isArray(val) ? val[0] : val)?.trim() ?? "";
}

export default async function EvalComparePage({ searchParams }: Props) {
  const session = await requireScreenSession(SCREEN);
  const query = await searchParams;
  const baseline = first(query.baseline);
  const candidate = first(query.candidate);
  const selectedId = first(query.id);
  const [runs, pastComparisons, approvals] = await Promise.all([
    listEvalRuns(session),
    listComparisons(session),
    listGoldenApprovals(session),
  ]);
  const runOptions = runs.ok
    ? runs.value.map((r) => ({
        value: r.run_id,
        label: `${r.suite} / ${r.profile} — ${r.run_id.slice(0, 8)} (${r.passed ? "pass" : "fail"})`,
      }))
    : [];
  const selected = pastComparisons.ok
    ? (selectedId
        ? pastComparisons.value.find((c) => c.id === selectedId)
        : baseline && candidate
          ? pastComparisons.value.find(
              (c) => c.baseline_run_id === baseline && c.candidate_run_id === candidate,
            )
          : undefined)
    : undefined;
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
    <div data-slot="admin-evals-compare" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Compare two evaluation runs of the same suite and approve reviewed golden set versions."
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("admin.evals.compare")} />}
      />
      <SectionNav items={evalNavItems} label="Quality and evaluation tools" />
      {!runs.ok ? (
        <Banner tone="warning" title="Evaluation runs unavailable">
          {`${runs.error.message} Enter baseline and candidate run UUIDs manually.`}
        </Banner>
      ) : null}
      <CompareRunsForm
        action={compareRunsAction}
        runs={runOptions}
        defaultBaseline={baseline}
        defaultCandidate={candidate}
      />
      {selected ? (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-fg">{`Gate comparison (${selected.suite})`}</h2>
            <Badge tone="neutral">{`${selected.gates.length} gates`}</Badge>
          </div>
          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            <Table scrollLabel="Run comparison">
              <TableCaption className="sr-only">
                {`${selected.gates.length} gates compared (${selected.suite})`}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Gate</TableHead>
                  <TableHead className="text-right">Baseline</TableHead>
                  <TableHead className="text-right">Candidate</TableHead>
                  <TableHead className="text-right">Delta</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selected.gates.map((gate) => (
                  <TableRow key={gate.name}>
                    <TableCell className="font-mono text-xs">{gate.name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {gate.baseline_value === null ? "—" : gate.baseline_value.toFixed(4)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {gate.candidate_value === null ? "—" : gate.candidate_value.toFixed(4)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {gate.delta === null ? "—" : gate.delta.toFixed(4)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          gate.status === "improved"
                            ? "success"
                            : gate.status === "regressed"
                              ? "danger"
                              : "neutral"
                        }
                      >
                        {gate.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
      {session.roles.includes("reviewer") || session.roles.includes("admin") ? (
        <ApproveGoldenSetForm action={approveGoldenSetAction} />
      ) : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-fg">Recent comparisons</h2>
        {!pastComparisons.ok ? (
          <Banner tone="warning" title="Comparisons unavailable">
            {pastComparisons.error.message}
          </Banner>
        ) : pastComparisons.value.length === 0 ? (
          <EmptyState title="No stored comparisons yet" body="Compare two runs above." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            <Table scrollLabel="Stored comparisons">
              <TableCaption className="sr-only">
                {`${pastComparisons.value.length} stored comparisons`}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Suite</TableHead>
                  <TableHead>Baseline</TableHead>
                  <TableHead>Candidate</TableHead>
                  <TableHead className="text-right">Gates</TableHead>
                  <TableHead>View</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pastComparisons.value.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="capitalize">{item.suite}</TableCell>
                    <TableCell className="font-mono text-xs text-fg-muted">
                      {item.baseline_run_id.slice(0, 8)}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-fg-muted">
                      {item.candidate_run_id.slice(0, 8)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{item.gates.length}</TableCell>
                    <TableCell>
                      <Link
                        href={
                          `/admin/evals/compare?baseline=${encodeURIComponent(item.baseline_run_id)}&candidate=${encodeURIComponent(item.candidate_run_id)}&id=${encodeURIComponent(item.id)}` as Route
                        }
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Open
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-fg">Golden set approvals</h2>
        {!approvals.ok ? (
          <Banner tone="warning" title="Approvals unavailable">
            {approvals.error.message}
          </Banner>
        ) : approvals.value.length === 0 ? (
          <EmptyState title="No approvals recorded yet" body="Approve a golden set version above." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            <Table scrollLabel="Golden set approvals">
              <TableCaption className="sr-only">
                {`${approvals.value.length} golden set approvals`}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Set</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead>Note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvals.value.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">{item.set_id}</TableCell>
                    <TableCell className="tabular-nums">{item.version}</TableCell>
                    <TableCell className="text-xs text-fg-muted">
                      {item.approved_by ?? "reviewer"}
                    </TableCell>
                    <TableCell className="text-xs text-fg-muted">{item.note || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
