import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import {
  HttpReceiptsClient,
  NoReceiptsForwarding,
  consentLedger,
  receiptsClient,
} from "./clients.ts";
import type { ConsentLedger, Deps } from "./conversation.ts";
import type { ReceiptsBody, ReceiptsClient } from "./receipts.ts";
import { signBody } from "./signature.ts";

const SECRET = "test-app-secret";

function fakeDeps(ledger?: ConsentLedger) {
  const optIns = new Map<string, boolean>();
  const sent: Array<{ to: string; body: string }> = [];
  /** Calls to the preference store and the consent ledger, in the order they happened. */
  const calls: string[] = [];
  const logged: string[] = [];
  const consents = { failing: false };
  const deps: Deps = {
    preferences: {
      async setOptIn(phone, optedIn) {
        calls.push(`preference ${optedIn}`);
        optIns.set(phone, optedIn);
      },
      async isOptedIn(phone) {
        return optIns.get(phone) === true;
      },
    },
    consents: ledger ?? {
      async record(_phone, granted, keyword, messageId) {
        calls.push(`consent ${granted} ${keyword} ${messageId}`);
        if (consents.failing) throw new Error("consents: 503");
      },
    },
    log: (line) => logged.push(line),
    sender: {
      async sendText(to, body) {
        sent.push({ to, body });
      },
    },
    qa: {
      async ask() {
        return null;
      },
    },
  };
  return { deps, optIns, sent, calls, logged, consents };
}

function inbound(text: string, from = "919876543210", id = "wamid.1") {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "1", phone_number_id: "42" },
              messages: [{ from, id, timestamp: "1", type: "text", text: { body: text } }],
            },
          },
        ],
      },
    ],
  };
}

function build(requireSignature = true, ledger?: ConsentLedger, receipts?: ReceiptsClient) {
  const fakes = fakeDeps(ledger);
  const app = createApp(
    { verifyToken: "verify-me", appSecret: SECRET, requireSignature },
    fakes.deps,
    receipts,
  );
  return { app, ...fakes };
}

/** A receipts client that records each forward in the shared call log, or fails when asked. */
function forwarding(calls?: string[]) {
  const forwarded: ReceiptsBody[] = [];
  const state = { failing: false };
  const client: ReceiptsClient = {
    async forward(body) {
      calls?.push(`forward ${body.statuses.length} ${body.inbound.length}`);
      if (state.failing) throw new Error("receipts: 503");
      forwarded.push(body);
    },
  };
  return { client, forwarded, state };
}

async function post(app: ReturnType<typeof createApp>, payload: unknown, sign = true) {
  const raw = JSON.stringify(payload);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sign) headers["x-hub-signature-256"] = signBody(raw, SECRET);
  return app.request("/webhook", { method: "POST", headers, body: raw });
}

describe("whatsapp-bot http surface", () => {
  it("GET /health reports ok", async () => {
    const { app } = build();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", service: "whatsapp-bot" });
  });

  it("GET /webhook echoes the challenge only with the right verify token", async () => {
    const { app } = build();
    const ok = await app.request(
      "/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345",
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("12345");
    const wrong = await app.request(
      "/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=12345",
    );
    expect(wrong.status).toBe(403);
    const bare = await app.request("/webhook");
    expect(bare.status).toBe(403);
  });

  it("POST /webhook rejects a missing or wrong signature", async () => {
    const { app } = build();
    const unsigned = await post(app, inbound("hi"), false);
    expect(unsigned.status).toBe(401);
    const tampered = await app.request("/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": "sha256=" + "0".repeat(64),
      },
      body: JSON.stringify(inbound("hi")),
    });
    expect(tampered.status).toBe(401);
  });

  it("POST /webhook rejects bad json but acknowledges unknown objects", async () => {
    const { app } = build();
    const bad = await app.request("/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": signBody("{", SECRET) },
      body: "{",
    });
    expect(bad.status).toBe(400);
    const other = await post(app, { object: "page" });
    expect(other.status).toBe(200);
    expect(await other.json()).toEqual({ received: true, messages: 0, statuses: 0 });
  });

  it("STOP records an opt-out and replies; START opts back in", async () => {
    const { app, optIns, sent } = build();
    const res = await post(app, inbound("Stop."));
    expect(res.status).toBe(200);
    expect(optIns.get("919876543210")).toBe(false);
    expect(sent[0]?.body).toContain("Reply START");
    await post(app, inbound("शुरू", "919876543210", "wamid.2"));
    expect(optIns.get("919876543210")).toBe(true);
    expect(sent[1]?.body).toContain("STOP");
    expect(/[ऀ-ॿ]/.test(sent[1]?.body ?? "")).toBe(true);
  });

  it("a question before opting in gets the opt-in prompt, after it the not-connected reply", async () => {
    const { app, sent } = build();
    await post(app, inbound("When is GSTR-3B due?"));
    expect(sent[0]?.body).toContain("Reply START");
    await post(app, inbound("START", "919876543210", "wamid.2"));
    await post(app, inbound("When is GSTR-3B due?", "919876543210", "wamid.3"));
    expect(sent[2]?.body).toContain("not answered on WhatsApp yet");
    const help = await post(app, inbound("HELP", "919876543210", "wamid.4"));
    expect(help.status).toBe(200);
    expect(sent[3]?.body).toContain("Reply START to receive them");
  });

  it("status updates are counted, not handled", async () => {
    const { app, sent } = build();
    const payload = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { id: "wamid.1", recipient_id: "9", status: "delivered", timestamp: "1" },
                ],
              },
            },
          ],
        },
      ],
    };
    const res = await post(app, payload);
    expect(await res.json()).toEqual({ received: true, messages: 0, statuses: 1 });
    expect(sent).toHaveLength(0);
  });

  it("opt-in records the consent before the preference is set", async () => {
    const { app, calls, optIns, sent } = build();
    await post(app, inbound("Start!"));
    expect(calls).toEqual(["consent true START wamid.1", "preference true"]);
    expect(optIns.get("919876543210")).toBe(true);
    expect(sent[0]?.body).toContain("Reply STOP");
  });

  it("an opt-in that cannot be recorded is not applied and asks to try again", async () => {
    const { app, calls, consents, logged, optIns, sent } = build();
    consents.failing = true;
    const res = await post(app, inbound("हाँ"));
    expect(res.status).toBe(200);
    expect(calls).toEqual(["consent true हाँ wamid.1"]);
    expect(optIns.has("919876543210")).toBe(false);
    expect(sent[0]?.body).toContain("START");
    expect(/[ऀ-ॿ]/.test(sent[0]?.body ?? "")).toBe(true);
    expect(logged[0]).toContain("********3210 not recorded, so not applied");
  });

  it("opt-out is honoured first and even when the withdrawal cannot be recorded", async () => {
    const { app, calls, consents, logged, optIns, sent } = build();
    await post(app, inbound("STOP"));
    expect(calls).toEqual(["preference false", "consent false STOP wamid.1"]);
    consents.failing = true;
    await post(app, inbound("band karo", "919876543210", "wamid.2"));
    expect(calls.slice(2)).toEqual(["preference false", "consent false BAND KARO wamid.2"]);
    expect(optIns.get("919876543210")).toBe(false);
    expect(sent[1]?.body).toContain("Reply START");
    expect(logged).toEqual([
      "whatsapp-bot: opt-out of ********3210 honoured but not recorded: Error: consents: 503",
    ]);
  });

  it("with consent recording off, keywords make no identity call", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 201 }));
    const lines: string[] = [];
    const ledger = consentLedger(
      { WHATSAPP_CONSENT_RECORDING_ENABLED: "false", IDENTITY_SERVICE_TOKEN: "t" },
      fetchImpl as unknown as typeof fetch,
      (line) => lines.push(line),
    );
    const { app, optIns } = build(true, ledger);
    await post(app, inbound("START", "919876543210", "wamid.1"));
    await post(app, inbound("STOP", "919876543210", "wamid.2"));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(optIns.get("919876543210")).toBe(false);
    expect(lines[0]).toContain("would record the opt-in of ********3210");
    // Replaying an already-seen message id is ignored cleanly.
    const dup = await post(app, inbound("START", "919876543210", "wamid.1"));
    expect(await dup.json()).toEqual({ received: true, messages: 0, statuses: 0 });
    expect(optIns.get("919876543210")).toBe(false);
  });

  it("statuses and inbound times are forwarded with the token before anything is handled", async () => {
    const fakes = fakeDeps();
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(url), init });
      fakes.calls.push("forward");
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const app = createApp(
      { verifyToken: "verify-me", appSecret: SECRET, requireSignature: true },
      fakes.deps,
      new HttpReceiptsClient("http://notification.test", "bot-token", fetchImpl),
    );
    const payload = inbound("START");
    payload.entry[0]?.changes[0]?.value.messages.push({
      from: "919876543210",
      id: "wamid.2",
      timestamp: "1790000000",
      type: "text",
      text: { body: "HELP" },
    });
    const withStatus = {
      ...payload,
      entry: [
        ...payload.entry,
        {
          id: "2",
          changes: [
            {
              field: "messages",
              value: {
                statuses: [
                  {
                    id: "wamid.sent",
                    recipient_id: "919876543210",
                    status: "failed",
                    timestamp: "1790000000",
                    errors: [{ code: 131026, title: "Message undeliverable" }],
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const res = await post(app, withStatus);
    expect(res.status).toBe(200);
    expect(fakes.calls[0]).toBe("forward");
    expect(fakes.calls.slice(1, 3)).toEqual(["consent true START wamid.1", "preference true"]);
    expect(fakes.sent).toHaveLength(2);
    expect(requests[0]?.url).toBe("http://notification.test/v1/notification/receipts/whatsapp");
    expect(requests[0]?.init?.headers).toEqual({
      "content-type": "application/json",
      "x-cw-bot-token": "bot-token",
    });
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      statuses: [
        {
          provider_message_id: "wamid.sent",
          status: "failed",
          at: "2026-09-21T14:13:20.000Z",
          error_code: 131026,
          error_title: "Message undeliverable",
        },
      ],
      inbound: [{ address: "919876543210", at: "2026-09-21T14:13:20.000Z" }],
    });
  });

  it("a forward that fails answers 500 and sends no reply", async () => {
    const calls: string[] = [];
    const receipts = forwarding(calls);
    receipts.state.failing = true;
    const { app, sent, logged, optIns } = build(true, undefined, receipts.client);
    const res = await post(app, inbound("START"));
    expect(res.status).toBe(500);
    expect(calls).toEqual(["forward 0 1"]);
    expect(sent).toHaveLength(0);
    expect(optIns.size).toBe(0);
    expect(logged[0]).toContain("not forwarded to notification, so nothing was handled");
    receipts.state.failing = false;
    const again = await post(app, inbound("START"));
    expect(again.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(receipts.forwarded[0]?.inbound).toEqual([
      { address: "919876543210", at: "1970-01-01T00:00:01.000Z" },
    ]);
  });

  it("a delivery with nothing to report makes no forward", async () => {
    const receipts = forwarding();
    const { app } = build(true, undefined, receipts.client);
    const res = await post(app, { object: "whatsapp_business_account", entry: [] });
    expect(res.status).toBe(200);
    expect(receipts.forwarded).toEqual([]);
  });

  it("without the bot token forwarding is skipped with a warning", async () => {
    const warnings: string[] = [];
    const fetchImpl = vi.fn(async () => new Response("{}")) as unknown as typeof fetch;
    const receipts = receiptsClient({}, fetchImpl, (line) => warnings.push(line));
    expect(receipts).toBeInstanceOf(NoReceiptsForwarding);
    expect(warnings[0]).toContain("NOTIFICATION_BOT_TOKEN is not set");
    const { app, sent } = build(true, undefined, receipts);
    const res = await post(app, inbound("HELP"));
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(receiptsClient({ NOTIFICATION_BOT_TOKEN: "t" })).toBeInstanceOf(HttpReceiptsClient);
  });

  it("signature can be switched off for local runs", async () => {
    const { app } = build(false);
    const res = await post(app, inbound("HELP"), false);
    expect(res.status).toBe(200);
  });
});
