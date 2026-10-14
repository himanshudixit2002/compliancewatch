import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import type { ActionState } from "@/shared/lib/action-state";
import { ReportErrorDialog } from "./report-error-dialog";
import type { ReportResult } from "./report-error-shared";

const KEY = "00000000-0000-4000-8000-00000000c0c4";
const CATEGORIES = [
  { value: "due_date", label: "The due date" },
  { value: "steps", label: "The steps" },
];

function dialog(
  action: (state: ActionState<ReportResult>, data: FormData) => Promise<ActionState<ReportResult>>,
) {
  return (
    <ReportErrorDialog
      action={action}
      businessId="00000000-0000-4000-8000-0000000000e1"
      obligationId="00000000-0000-4000-8000-0000000000b1"
      idempotencyKey={KEY}
      categories={CATEGORIES}
    />
  );
}

describe("ReportErrorDialog", () => {
  it("sends the category, the description and the key, warns about personal details, and closes", async () => {
    const user = userEvent.setup();
    const sent: FormData[] = [];
    const action = vi.fn(async (_state: ActionState<ReportResult>, data: FormData) => {
      sent.push(data);
      return {
        status: "ok" as const,
        value: { message: "The report was sent.", replayed: false, reportId: "r1" },
        message: "The report was sent.",
      };
    });
    const { baseElement } = render(dialog(action));
    await user.click(screen.getByRole("button", { name: "Report an error" }));
    const form = screen.getByRole("form", { name: "Report an error" });
    expect(form.textContent).toContain("Keep personal details out");
    const submit = screen.getByRole("button", { name: "Send the report" });
    expect(submit).toHaveProperty("disabled", true);
    await user.selectOptions(screen.getByLabelText(/What is wrong/), "steps");
    await user.type(screen.getByLabelText(/^Description/), "Step 2 is missing.");
    expect(form.textContent).toContain("18 of 2000 characters");
    expect(
      await runAxe(baseElement.querySelector("[role='dialog']") as Element),
    ).toHaveNoViolations();
    await user.click(submit);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(sent[0]?.get("category")).toBe("steps");
    expect(sent[0]?.get("description")).toBe("Step 2 is missing.");
    expect(sent[0]?.get("idempotency_key")).toBe(KEY);
    expect(sent[0]?.get("obligation_id")).toBe("00000000-0000-4000-8000-0000000000b1");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the dialog open with a refusal, on the field or the form", async () => {
    const user = userEvent.setup();
    const action = vi.fn(async () => ({
      status: "error" as const,
      formErrors: ["Reporting an error is not available for this account yet."],
    }));
    render(dialog(action));
    await user.click(screen.getByRole("button", { name: "Report an error" }));
    await user.type(screen.getByLabelText(/^Description/), "Something is wrong.");
    await user.click(screen.getByRole("button", { name: "Send the report" }));
    await waitFor(() =>
      expect(screen.getByRole("dialog").textContent).toContain("not available for this account"),
    );
  });
});
