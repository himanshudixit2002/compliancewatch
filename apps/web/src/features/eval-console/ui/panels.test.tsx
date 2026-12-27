import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { EvalRunsPanel } from "./eval-runs-panel";
import { QaTriagePanel } from "./qa-triage-panel";

describe("EvalRunsPanel", () => {
  it("filters runs by suite, result, and search text", async () => {
    const user = userEvent.setup();
    render(
      <EvalRunsPanel
        runs={[
          {
            run_id: "run-alpha-1111",
            suite: "qa",
            profile: "ci",
            passed: true,
            gates_total: 4,
            failed_gates: [],
          },
          {
            run_id: "run-beta-2222",
            suite: "extraction",
            profile: "nightly",
            passed: false,
            gates_total: 4,
            failed_gates: ["recall"],
          },
        ]}
      />,
    );

    expect(screen.getByText("run-alpha-1111")).toBeTruthy();
    expect(screen.getByText("run-beta-2222")).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("Filter by suite"), "qa");
    expect(screen.getByText("run-alpha-1111")).toBeTruthy();
    expect(screen.queryByText("run-beta-2222")).toBeNull();

    await user.selectOptions(screen.getByLabelText("Filter by suite"), "all");
    await user.selectOptions(screen.getByLabelText("Filter by result"), "failed");
    expect(screen.getByText("run-beta-2222")).toBeTruthy();
    expect(screen.queryByText("run-alpha-1111")).toBeNull();

    await user.type(screen.getByLabelText("Filter runs by ID or profile"), "no-match");
    expect(screen.getByText("No runs match your filters")).toBeTruthy();
  });
});

describe("QaTriagePanel", () => {
  it("filters triage items by status, feedback, and query", async () => {
    const user = userEvent.setup();
    const noop = async () => ({ status: "idle" as const });
    render(
      <QaTriagePanel
        action={noop}
        items={[
          {
            id: "1",
            question_masked: "When is quarterly return due?",
            feedback: "missing_citation",
            status: "open",
            created_at: "2026-12-28T00:00:00Z",
          },
          {
            id: "2",
            question_masked: "Does turnover threshold include exports?",
            feedback: "inaccurate",
            status: "promoted",
            decision_note: "Added to draft set",
            created_at: "2026-12-27T00:00:00Z",
          },
        ]}
      />,
    );

    expect(screen.getByText("When is quarterly return due?")).toBeTruthy();
    expect(screen.getByText("Does turnover threshold include exports?")).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("Filter by status"), "promoted");
    expect(screen.queryByText("When is quarterly return due?")).toBeNull();
    expect(screen.getByText("Does turnover threshold include exports?")).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("Filter by status"), "all");
    await user.selectOptions(screen.getByLabelText("Filter by feedback"), "missing_citation");
    expect(screen.getByText("When is quarterly return due?")).toBeTruthy();
    expect(screen.queryByText("Does turnover threshold include exports?")).toBeNull();
  });
});
