import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import { ResendDialog } from "./resend-dialog";

describe("ResendDialog", () => {
  it("opens, requires at least 10 characters, and submits the resend with the idempotency key", async () => {
    const user = userEvent.setup();
    let submitted: FormData | undefined;
    const action = vi.fn(async (_state: unknown, formData: FormData) => {
      submitted = formData;
      return {
        status: "ok" as const,
        value: {
          message: "Resend queued. State: Queued.",
          replayed: false,
          state: "queued",
          stateLabel: "Queued",
        },
        message: "Resend queued. State: Queued.",
      };
    });
    const { container } = render(
      <ResendDialog
        action={action}
        tenantId="00000000-0000-4000-8000-0000000000a9"
        notificationId="00000000-0000-4000-8000-0000000000c1"
        maskedAddress="o***@example.com"
        idempotencyKey="00000000-0000-4000-8000-0000000000bb"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Resend notification" }));
    const confirm = screen.getByRole("button", { name: "Queue resend" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByRole("textbox", { name: /Reason/ }), "Provider outage recovered");
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    expect(await runAxe(document.body)).toHaveNoViolations();
    await user.click(confirm);
    await waitFor(() =>
      expect(container.querySelector("[data-slot='resend-done']")).not.toBeNull(),
    );
    expect(submitted?.get("reason")).toBe("Provider outage recovered");
    expect(submitted?.get("idempotency_key")).toBe("00000000-0000-4000-8000-0000000000bb");
  });
});
