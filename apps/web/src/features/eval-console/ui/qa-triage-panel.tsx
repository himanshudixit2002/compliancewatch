"use client";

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
import type { ActionState } from "@/shared/lib/action-state";
import { CsvExportButton } from "@/shared/ui/csv-export-button";
import { TriageDecisionForm } from "./eval-forms";
import type { SimpleActionResult } from "./types";

export interface QaTriageRow {
  id: string;
  question_masked: string;
  feedback: string;
  status: string;
  decision_note?: string | null;
  decided_by?: string | null;
  created_at: string;
}

function feedbackLabel(feedback: string): string {
  if (feedback === "missing_citation") return "Missing citation";
  if (feedback === "inaccurate") return "Inaccurate";
  return "Thumbs down";
}

export function QaTriagePanel({
  items,
  action,
}: {
  items: readonly QaTriageRow[];
  action: (
    state: ActionState<SimpleActionResult>,
    formData: FormData,
  ) => Promise<ActionState<SimpleActionResult>>;
}) {
  const [status, setStatus] = useState("all");
  const [feedback, setFeedback] = useState("all");
  const [query, setQuery] = useState("");

  const filtered = items.filter((item) => {
    if (status !== "all" && item.status !== status) return false;
    if (feedback !== "all" && item.feedback !== feedback) return false;
    const q = query.trim().toLowerCase();
    if (q && !item.question_masked.toLowerCase().includes(q)) return false;
    return true;
  });

  const csvRows = filtered.map((item) => [
    item.id,
    item.question_masked,
    feedbackLabel(item.feedback),
    item.status,
    item.decided_by ?? "",
    item.decision_note ?? "",
    item.created_at,
  ]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-fg">Triage items</h2>
          <Badge tone="neutral">{`${filtered.length} / ${items.length}`}</Badge>
        </div>
        <CsvExportButton
          filename="qa-triage.csv"
          headers={[
            "ID",
            "Question (masked)",
            "Feedback",
            "Status",
            "Decided by",
            "Note",
            "Created at",
          ]}
          rows={csvRows}
        />
      </div>
      {items.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            aria-label="Search masked questions"
            placeholder="Search masked question"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: "all", label: "All statuses" },
              { value: "open", label: "Open" },
              { value: "accepted", label: "Accepted" },
              { value: "promoted", label: "Promoted" },
              { value: "dismissed", label: "Dismissed" },
            ]}
          />
          <Select
            aria-label="Filter by feedback"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            options={[
              { value: "all", label: "All feedback" },
              { value: "thumbs_down", label: "Thumbs down" },
              { value: "inaccurate", label: "Inaccurate" },
              { value: "missing_citation", label: "Missing citation" },
            ]}
          />
        </div>
      ) : null}
      {items.length === 0 ? (
        <EmptyState
          title="Triage queue is empty"
          body="Answer feedback submitted by users appears here with personal identifiers masked."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No items match your filters"
          body="Clear the search text or switch status/feedback filters."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
          <Table scrollLabel="Q&A triage items">
            <TableCaption className="sr-only">
              {`${filtered.length} triage items shown`}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Question (masked)</TableHead>
                <TableHead>Feedback</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="max-w-md text-sm">{item.question_masked}</TableCell>
                  <TableCell>
                    <Badge tone={item.feedback === "inaccurate" ? "danger" : "warning"}>
                      {feedbackLabel(item.feedback)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        item.status === "open"
                          ? "info"
                          : item.status === "promoted"
                            ? "success"
                            : "neutral"
                      }
                    >
                      {item.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {item.status === "open" ? (
                      <TriageDecisionForm itemId={item.id} action={action} />
                    ) : (
                      <span className="text-xs text-fg-muted">
                        {item.decision_note || item.decided_by || "Decided"}
                      </span>
                    )}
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
