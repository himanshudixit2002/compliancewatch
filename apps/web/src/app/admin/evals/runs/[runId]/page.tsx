import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Badge,
  KeyValue,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import { getEvalRun } from "@/features/eval-console";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { isUuid } from "@/shared/lib/identifiers";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.evals.run");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ runId: string }>;
}

export default async function EvalRunPage({ params }: Props) {
  const { runId } = await params;
  const session = await requireScreenSession(SCREEN, { runId });
  if (!isUuid(runId)) notFound();
  const res = await getEvalRun(session, runId);
  if (!res.ok) {
    if (res.error.kind === "not_found") notFound();
    return <ServiceError heading={SCREEN.title} error={res.error} />;
  }
  const run = res.value;
  return (
    <div data-slot="admin-eval-run" className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={`Eval run ${run.suite} (${run.profile})`}
        description={`Run ${run.run_id}`}
        breadcrumbs={<Breadcrumbs crumbs={breadcrumbsFor("admin.evals.run", { runId })} />}
      />
      <KeyValue
        aria-label="Run summary"
        items={[
          { key: "suite", label: "Suite", value: run.suite },
          { key: "profile", label: "Profile", value: run.profile },
          {
            key: "passed",
            label: "Result",
            value: (
              <Badge tone={run.passed ? "success" : "danger"}>
                {run.passed ? "Passed" : "Failed"}
              </Badge>
            ),
          },
          { key: "gates", label: "Gates", value: String(run.gates_total) },
        ]}
      />
      <Table scrollLabel="Evaluation gates">
        <TableCaption className="text-left text-sm text-fg-muted">
          {run.gates.length} gates
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Gate</TableHead>
            <TableHead>Metric</TableHead>
            <TableHead>Value</TableHead>
            <TableHead>Threshold</TableHead>
            <TableHead>Drift</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {run.gates.map((gate) => (
            <TableRow key={gate.name}>
              <TableCell className="font-mono text-xs">{gate.name}</TableCell>
              <TableCell>{gate.metric}</TableCell>
              <TableCell>{gate.value === null ? "—" : gate.value.toFixed(4)}</TableCell>
              <TableCell>{gate.threshold.toFixed(4)}</TableCell>
              <TableCell>{gate.drift === null ? "—" : gate.drift.toFixed(4)}</TableCell>
              <TableCell>
                <Badge tone={gate.passed ? "success" : "danger"}>
                  {gate.passed ? "Pass" : "Fail"}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
