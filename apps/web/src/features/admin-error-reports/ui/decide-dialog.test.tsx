import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import type { ActionState } from "@/shared/lib/action-state";
import { DecideDialog } from "./decide-dialog";
import type { DecisionResult } from "./decide-shared";

const REPORT = "00000000-0000-4000-8000-00000000e001";
const VERSION = "00000000-0000-4000-8000-0000000000d2";

describe("DecideDialog", () => {
  it("confirms with an offered version, sending the report, the outcome, the version and the notes", async () => {
    const user = userEvent.setup();
    const sent: FormData[] = [];
    const action = vi.fn(async (_state: ActionState<DecisionResult>, data: FormData) => {
      sent.push(data);
      return { status: "ok" as const, message: "The report was confirmed." };
    });
    const { baseElement } = render(
      <DecideDialog
        action={action}
        reportId={REPORT}
        reportLabel="Example"
        offered={[{ ruleVersionId: VERSION, evidence: "en.p1" }]}
        notesMaxLength={2000}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Decide the report: Example" }));
    expect(screen.getByRole("radio", { name: /Confirmed/ }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByLabelText(/Correcting version/)).toHaveProperty("value", VERSION);
    expect(
      await runAxe(baseElement.querySelector("[role='dialog']") as Element),
    ).toHaveNoViolations();
    await user.type(screen.getByLabelText(/^Notes/), "Fixed in the next version.");
    await user.click(screen.getByRole("button", { name: "Record the decision" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(sent[0]?.get("report_id")).toBe(REPORT);
    expect(sent[0]?.get("outcome")).toBe("confirmed");
    expect(sent[0]?.get("correcting_rule_version_id")).toBe(VERSION);
    expect(sent[0]?.get("notes")).toBe("Fixed in the next version.");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("cannot confirm without a correcting version, rejects with notes, and keeps a refusal open", async () => {
    const user = userEvent.setup();
    const action = vi.fn(async () => ({
      status: "error" as const,
      formErrors: ["This report was already decided; reload to see the decision."],
    }));
    render(
      <DecideDialog
        action={action}
        reportId={REPORT}
        reportLabel="Example"
        offered={[]}
        notesMaxLength={2000}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Decide the report: Example" }));
    expect(screen.getByRole("radio", { name: /Rejected/ }).getAttribute("aria-checked")).toBe(
      "true",
    );
    await user.click(screen.getByRole("radio", { name: /Confirmed/ }));
    expect(screen.getByText("No version corrects the reported one yet")).toBeDefined();
    expect(screen.getByRole("button", { name: "Record the decision" })).toHaveProperty(
      "disabled",
      true,
    );
    await user.click(screen.getByRole("radio", { name: /Rejected/ }));
    await user.type(screen.getByLabelText(/^Notes/), "The date is right.");
    await user.click(screen.getByRole("button", { name: "Record the decision" }));
    await waitFor(() =>
      expect(screen.getByRole("dialog").textContent).toContain("already decided"),
    );
  });
});
