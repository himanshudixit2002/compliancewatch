"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  EmptyState,
  Input,
  Select,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import { CsvExportButton } from "@/shared/ui/csv-export-button";

export interface EvalRunRow {
  run_id: string;
  suite: string;
  profile: string;
  passed: boolean;
  gates_total: number;
  failed_gates: readonly string[];
}

export function EvalRunsPanel({ runs }: { runs: readonly EvalRunRow[] }) {
  const [suite, setSuite] = useState("all");
  const [outcome, setOutcome] = useState("all");
  const [query, setQuery] = useState("");

  const filtered = runs.filter((run) => {
    if (suite !== "all" && run.suite !== suite) return false;
    if (outcome === "passed" && !run.passed) return false;
    if (outcome === "failed" && run.passed) return false;
    const q = query.trim().toLowerCase();
    if (q && !run.run_id.toLowerCase().includes(q) && !run.profile.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const csvRows = filtered.map((run) => [
    run.run_id,
    run.suite,
    run.profile,
    run.passed ? "Passed" : "Failed",
    run.gates_total - run.failed_gates.length,
    run.gates_total,
    run.failed_gates.join("; "),
  ]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-fg">Recent runs</h2>
          <Badge tone="neutral">{`${filtered.length} / ${runs.length}`}</Badge>
        </div>
        <CsvExportButton
          filename="eval-runs.csv"
          headers={[
            "Run ID",
            "Suite",
            "Profile",
            "Result",
            "Gates passed",
            "Gates total",
            "Failed gates",
          ]}
          rows={csvRows}
        />
      </div>
      {runs.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            aria-label="Filter runs by ID or profile"
            placeholder="Search run ID or profile"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select
            aria-label="Filter by suite"
            value={suite}
            onChange={(e) => setSuite(e.target.value)}
            options={[
              { value: "all", label: "All suites" },
              { value: "extraction", label: "Extraction" },
              { value: "relations", label: "Relations" },
              { value: "qa", label: "Q&A" },
            ]}
          />
          <Select
            aria-label="Filter by result"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            options={[
              { value: "all", label: "All results" },
              { value: "passed", label: "Passed" },
              { value: "failed", label: "Failed" },
            ]}
          />
        </div>
      ) : null}
      {runs.length === 0 ? (
        <EmptyState title="No eval runs yet" body="Start a CI or nightly evaluation run above." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No runs match your filters"
          body="Clear the search text or switch suite/result filters."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
          <Table scrollLabel="Evaluation runs">
            <TableCaption className="sr-only">
              {`${filtered.length} evaluation runs shown`}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Run</TableHead>
                <TableHead>Suite</TableHead>
                <TableHead>Profile</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="text-right">Gates</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((run) => (
                <TableRow key={run.run_id}>
                  <TableCell>
                    <Link
                      href={`/admin/evals/runs/${run.run_id}` as Route}
                      className="font-mono text-xs text-primary hover:underline"
                    >
                      {run.run_id}
                    </Link>
                  </TableCell>
                  <TableCell>{run.suite === "qa" ? "Q&A" : run.suite}</TableCell>
                  <TableCell className="text-fg-muted">{run.profile}</TableCell>
                  <TableCell>
                    <Badge tone={run.passed ? "success" : "danger"}>
                      {run.passed ? "Passed" : "Failed"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {`${run.gates_total - run.failed_gates.length} / ${run.gates_total}`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
