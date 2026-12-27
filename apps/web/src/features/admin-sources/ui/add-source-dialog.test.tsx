import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { describe, expect, it, vi } from "vitest";
import { AddSourceDialog } from "./add-source-dialog";
import { ADAPTER_TYPES } from "./source-shared";

describe("AddSourceDialog", () => {
  it("opens, submits form fields, and passes axe", async () => {
    const user = userEvent.setup();
    let submitted: FormData | undefined;
    const action = vi.fn(async (_state: unknown, formData: FormData) => {
      submitted = formData;
      return {
        status: "ok" as const,
        value: { message: "Added source example_feed.", key: "example_feed" },
        message: "Added source example_feed.",
      };
    });
    const { container } = render(<AddSourceDialog action={action} />);
    await user.click(screen.getByRole("button", { name: "Add a source" }));
    expect(await runAxe(document.body)).toHaveNoViolations();
    await user.type(screen.getByRole("textbox", { name: /^Key/ }), "example_feed");
    await user.type(screen.getByRole("textbox", { name: /^Name/ }), "Example feed");
    await user.type(screen.getByRole("textbox", { name: /^Reason/ }), "Adding an example source");
    await user.click(screen.getByRole("button", { name: "Add source" }));
    await waitFor(() =>
      expect(container.querySelector("[data-slot='add-source-done']")).not.toBeNull(),
    );
    expect(submitted?.get("key")).toBe("example_feed");
    expect(submitted?.get("adapter_type")).toBe(ADAPTER_TYPES[0]);
  });
});
