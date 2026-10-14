import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import type { ActionState } from "@/shared/lib/action-state";
import type { DeletionNotice } from "../model/data-rights";
import { DeletionDialog } from "./deletion-dialog";

const FIELDS = { kind: "kind", reason: "reason", confirmName: "confirm_name" };

function dialog(
  action: (
    state: ActionState<DeletionNotice>,
    data: FormData,
  ) => Promise<ActionState<DeletionNotice>>,
) {
  return (
    <DeletionDialog
      action={action}
      fields={FIELDS}
      confirmation={{ kind: "name", value: "Example business" }}
      reasonMinLength={10}
      reasonMaxLength={500}
    />
  );
}

describe("DeletionDialog", () => {
  it("sends only once the name is typed back and a reason is given, with what follows said", async () => {
    const user = userEvent.setup();
    const sent: FormData[] = [];
    const action = vi.fn(async (_state: ActionState<DeletionNotice>, data: FormData) => {
      sent.push(data);
      return { status: "ok" as const, message: "Deletion was asked for." };
    });
    const { baseElement } = render(dialog(action));
    await user.click(screen.getByRole("button", { name: "Ask for deletion" }));
    const confirm = screen.getByRole("button", { name: "Delete this account's data" });
    expect(confirm).toHaveProperty("disabled", true);
    expect(baseElement.querySelector("[data-slot='deletion-consequences']")?.textContent).toContain(
      "Sign-in to this account is refused",
    );
    expect(
      await runAxe(baseElement.querySelector("[role='dialog']") as Element),
    ).toHaveNoViolations();
    await user.type(screen.getByLabelText(/Type the account's name/), "example business");
    expect(confirm).toHaveProperty("disabled", true);
    await user.type(screen.getByLabelText(/^Reason/), "Closing the business");
    expect(confirm).toHaveProperty("disabled", false);
    await user.click(confirm);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(sent[0]?.get("kind")).toBe("deletion");
    expect(sent[0]?.get("confirm_name")).toBe("example business");
    expect(sent[0]?.get("reason")).toBe("Closing the business");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the dialog open with identity's refusal", async () => {
    const user = userEvent.setup();
    const action = vi.fn(async () => ({
      status: "error" as const,
      formErrors: ["Deletion of this account was already asked for."],
    }));
    render(dialog(action));
    await user.click(screen.getByRole("button", { name: "Ask for deletion" }));
    await user.type(screen.getByLabelText(/Type the account's name/), "Example business");
    await user.type(screen.getByLabelText(/^Reason/), "Closing the business");
    await user.click(screen.getByRole("button", { name: "Delete this account's data" }));
    await waitFor(() =>
      expect(screen.getByRole("dialog").textContent).toContain("already asked for"),
    );
  });
});
