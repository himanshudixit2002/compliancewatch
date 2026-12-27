import { describe, expect, it, vi } from "vitest";
import { HttpQaClient, NotConnectedQa, qaClient } from "./clients.ts";

describe("qaClient", () => {
  it("falls back to NotConnectedQa when WHATSAPP_QA_ENABLED is not true", async () => {
    const client = qaClient({});
    expect(client).toBeInstanceOf(NotConnectedQa);
    expect(await client.ask("+919876543210", "When is GSTR-3B due?")).toBeNull();
  });

  it("calls POST /v1/qa/ask when enabled and returns null on non-ok or blank answers", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ answer: "Due on the 20th." }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    const client = qaClient(
      {
        WHATSAPP_QA_ENABLED: "true",
        QA_API_URL: "http://qa.local/",
        WHATSAPP_QA_TENANT_ID: "00000000-0000-4000-8000-0000000000a1",
      },
      fetchImpl,
    );
    expect(client).toBeInstanceOf(HttpQaClient);
    expect(await client.ask("+919876543210", "When is GSTR-3B due?")).toBe("Due on the 20th.");
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://qa.local/v1/qa/ask",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-tenant-id": "00000000-0000-4000-8000-0000000000a1",
        }),
      }),
    );

    expect(() =>
      qaClient({ WHATSAPP_QA_ENABLED: "true", QA_API_URL: "http://qa.local" }, fetchImpl),
    ).toThrow(/WHATSAPP_QA_TENANT_ID/);

    const failing = new HttpQaClient(
      "http://qa.local",
      async () => new Response("", { status: 503 }),
      null,
      "00000000-0000-4000-8000-0000000000a1",
    );
    expect(await failing.ask("+919876543210", "Question?")).toBeNull();
    expect(await failing.ask("+919876543210", "   ")).toBeNull();
  });
});
