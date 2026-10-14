import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runAxe } from "@compliancewatch/ui/test/axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExportDownload } from "./export-download";

const HREF = "/api-bff/data-requests/00000000-0000-4000-8000-00000000dd01/export";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ExportDownload", () => {
  it("fetches the bundle and saves it under the handler's file name", async () => {
    const user = userEvent.setup();
    const fetchImpl = vi.fn(
      async () =>
        new Response("{}", {
          status: 200,
          headers: {
            "content-type": "application/json",
            "content-disposition": 'attachment; filename="compliancewatch-export-x.json"',
          },
        }),
    );
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:example");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    const { container } = render(
      <ExportDownload
        href={HREF}
        requestedOn="10 Jan 2000"
        fetchImpl={fetchImpl as typeof fetch}
      />,
    );
    const link = screen.getByRole("link", { name: /Download/ });
    expect(link.getAttribute("href")).toBe(HREF);
    expect(await runAxe(container)).toHaveNoViolations();
    await user.click(link);
    await waitFor(() => expect(clicked).toEqual(["compliancewatch-export-x.json"]));
    expect(fetchImpl).toHaveBeenCalledWith(HREF, { credentials: "same-origin" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:example");
    expect(container.querySelector("[data-slot='export-refusal']")).toBeNull();
  });

  it("shows the handler's refusal under the link", async () => {
    const user = userEvent.setup();
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            type: "urn:compliancewatch:problem:identity-export-not-ready",
            title: "This request is not a copy of your data",
            status: 409,
            detail: "Only a request for a copy can be downloaded.",
            correlation_id: "00000000-0000-4000-8000-00000000c001",
          }),
          { status: 409, headers: { "content-type": "application/problem+json" } },
        ),
    );
    const { container } = render(
      <ExportDownload
        href={HREF}
        requestedOn="10 Jan 2000"
        fetchImpl={fetchImpl as typeof fetch}
      />,
    );
    await user.click(screen.getByRole("link", { name: /Download/ }));
    await waitFor(() =>
      expect(container.querySelector("[data-slot='export-refusal']")?.textContent).toContain(
        "not a copy of your data",
      ),
    );
    expect(container.textContent).toContain("00000000-0000-4000-8000-00000000c001");
  });
});
