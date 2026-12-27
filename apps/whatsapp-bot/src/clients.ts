import type { BearerSource } from "./auth.ts";
import { DEFAULT_IDENTITY_API_URL, authorizedFetch } from "./auth.ts";
import type { ConsentLedger, PreferencesClient, QaClient, Sender } from "./conversation.ts";
import { maskNumber } from "./conversation.ts";
import type { ReceiptsBody, ReceiptsClient } from "./receipts.ts";
import type { Language } from "./replies.ts";

export { DEFAULT_IDENTITY_API_URL } from "./auth.ts";

type Fetch = typeof fetch;

/** The version line of docs/legal/whatsapp-consent.md: the notice a keyword opt-in agrees to. */
export const DEFAULT_NOTICE_VERSION = "whatsapp-consent 0.1-draft";
export const DEFAULT_NOTIFICATION_API_URL = "http://localhost:8006";
export const DEFAULT_QA_API_URL = "http://localhost:8007";

/**
 * The notification service's preference endpoints; recipient is the E.164 number. With a token
 * source every call carries the bot's service token, which notification needs in token mode (the
 * notification:preferences scope); without one no authorization is sent.
 */
export class HttpPreferencesClient implements PreferencesClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: Fetch;
  private readonly tokens: BearerSource | null;

  constructor(baseUrl: string, fetchImpl: Fetch = fetch, tokens: BearerSource | null = null) {
    this.baseUrl = baseUrl;
    this.fetchImpl = fetchImpl;
    this.tokens = tokens;
  }

  private url(phone: string): string {
    return `${this.baseUrl.replace(/\/$/, "")}/v1/notification/preferences/whatsapp/${encodeURIComponent(phone)}`;
  }

  async setOptIn(phone: string, optedIn: boolean, language: Language): Promise<void> {
    const res = await authorizedFetch(this.fetchImpl, this.tokens, this.url(phone), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ opted_in: optedIn, source: "whatsapp_keyword", language }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`preferences: ${res.status}`);
  }

  async isOptedIn(phone: string): Promise<boolean> {
    const res = await authorizedFetch(this.fetchImpl, this.tokens, this.url(phone), {
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return false;
    if (!res.ok) throw new Error(`preferences: ${res.status}`);
    const body = (await res.json()) as { opted_in?: unknown };
    return body.opted_in === true;
  }
}

/**
 * The notification service's receipt route: the statuses and inbound times of a webhook delivery,
 * with the bot's shared token (NOTIFICATION_BOT_TOKEN here, CW_NOTIFICATION_BOT_TOKEN there) when
 * it is set, and the bot's service token (the notification:receipts scope) when a token source
 * is given. Both go out while both are configured, so the same bot works against notification in
 * header mode (the shared token), dual mode and token mode (the bearer).
 */
export class HttpReceiptsClient implements ReceiptsClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchImpl: Fetch;
  private readonly tokens: BearerSource | null;

  constructor(
    baseUrl: string,
    token: string,
    fetchImpl: Fetch = fetch,
    tokens: BearerSource | null = null,
  ) {
    this.baseUrl = baseUrl;
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.tokens = tokens;
  }

  async forward(body: ReceiptsBody): Promise<void> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.token !== "") headers["x-cw-bot-token"] = this.token;
    const res = await authorizedFetch(
      this.fetchImpl,
      this.tokens,
      `${this.baseUrl.replace(/\/$/, "")}/v1/notification/receipts/whatsapp`,
      { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) },
    );
    if (!res.ok) throw new Error(`receipts: ${res.status}`);
  }
}

/** What runs without NOTIFICATION_BOT_TOKEN or a service token: nothing is forwarded. */
export class NoReceiptsForwarding implements ReceiptsClient {
  async forward(): Promise<void> {}
}

/**
 * The receipts client the environment allows. Without NOTIFICATION_BOT_TOKEN and without a
 * service token the bot still runs, but warns once that delivery statuses and inbound times stay
 * with it: the notification service then never sees a message delivered, and treats every
 * number as outside the 24-hour window.
 */
export function receiptsClient(
  env: Readonly<Record<string, string | undefined>>,
  fetchImpl: Fetch = fetch,
  warn: (line: string) => void = console.warn,
  tokens: BearerSource | null = null,
): ReceiptsClient {
  const token = env.NOTIFICATION_BOT_TOKEN ?? "";
  if (token === "" && tokens === null) {
    warn(
      "whatsapp-bot: NOTIFICATION_BOT_TOKEN is not set and there is no service token (BOT_SERVICE_CLIENT_SECRET); delivery statuses and inbound times are not forwarded to notification",
    );
    return new NoReceiptsForwarding();
  }
  return new HttpReceiptsClient(
    env.NOTIFICATION_API_URL || DEFAULT_NOTIFICATION_API_URL,
    token,
    fetchImpl,
    tokens,
  );
}

/**
 * The identity service's channel consents: every keyword opt-in or opt-out becomes a consent
 * record keyed by the number, with the message as evidence. Identity refuses the call without
 * the shared service token (CW_IDENTITY_CHANNEL_TOKEN there, IDENTITY_SERVICE_TOKEN here) in
 * header mode, and without the bot's service token (the identity:channel-consents scope) in token
 * mode; each goes out when it is configured.
 */
export class HttpConsentLedger implements ConsentLedger {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly noticeVersion: string;
  private readonly fetchImpl: Fetch;
  private readonly now: () => Date;
  private readonly tokens: BearerSource | null;

  constructor(
    baseUrl: string,
    token: string,
    noticeVersion = DEFAULT_NOTICE_VERSION,
    fetchImpl: Fetch = fetch,
    now: () => Date = () => new Date(),
    tokens: BearerSource | null = null,
  ) {
    this.baseUrl = baseUrl;
    this.token = token;
    this.noticeVersion = noticeVersion;
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.tokens = tokens;
  }

  async record(
    phone: string,
    granted: boolean,
    keyword: string,
    messageId: string,
    language: Language,
  ): Promise<void> {
    const at = this.now().toISOString();
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.token !== "") headers["x-cw-service-token"] = this.token;
    const res = await authorizedFetch(
      this.fetchImpl,
      this.tokens,
      `${this.baseUrl.replace(/\/$/, "")}/v1/identity/channel-consents`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          channel: "whatsapp",
          subject: phone,
          purpose: "whatsapp_reminders",
          granted,
          source: "whatsapp_keyword",
          notice_version: this.noticeVersion,
          evidence: `keyword ${keyword} in WhatsApp message ${messageId} at ${at}, language ${language}`,
          message_id: messageId,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) throw new Error(`consents: ${res.status}`);
  }
}

/** What runs while WHATSAPP_CONSENT_RECORDING_ENABLED is off: the consent is logged, not sent. */
export class NoConsentLedger implements ConsentLedger {
  private readonly log: (line: string) => void;

  constructor(log: (line: string) => void = console.log) {
    this.log = log;
  }

  async record(phone: string, granted: boolean, keyword: string, messageId: string): Promise<void> {
    this.log(
      `whatsapp-bot: consent recording disabled; would record the ${granted ? "opt-in" : "opt-out"} of ${maskNumber(phone)} (keyword ${keyword}, message ${messageId})`,
    );
  }
}

/**
 * The ledger the environment asks for. WHATSAPP_CONSENT_RECORDING_ENABLED is off by default
 * (owner core-product; removed once the lawyer confirms keyword opt-in is valid consent). On,
 * it needs IDENTITY_SERVICE_TOKEN or a service token (BOT_SERVICE_CLIENT_SECRET), and the bot
 * refuses to start without either rather than switch reminders on with no record.
 */
export function consentLedger(
  env: Readonly<Record<string, string | undefined>>,
  fetchImpl: Fetch = fetch,
  log: (line: string) => void = console.log,
  tokens: BearerSource | null = null,
): ConsentLedger {
  if (env.WHATSAPP_CONSENT_RECORDING_ENABLED !== "true") return new NoConsentLedger(log);
  const token = env.IDENTITY_SERVICE_TOKEN ?? "";
  if (token === "" && tokens === null) {
    throw new Error(
      "WHATSAPP_CONSENT_RECORDING_ENABLED=true needs IDENTITY_SERVICE_TOKEN or BOT_SERVICE_CLIENT_SECRET",
    );
  }
  return new HttpConsentLedger(
    env.IDENTITY_API_URL || DEFAULT_IDENTITY_API_URL,
    token,
    env.WHATSAPP_NOTICE_VERSION || DEFAULT_NOTICE_VERSION,
    fetchImpl,
    undefined,
    tokens,
  );
}

/** Sends through the Cloud API. Only wired when WHATSAPP_SEND_ENABLED=true and credentials exist. */
export class CloudApiSender implements Sender {
  private readonly phoneNumberId: string;
  private readonly accessToken: string;
  private readonly apiVersion: string;
  private readonly fetchImpl: Fetch;

  constructor(
    phoneNumberId: string,
    accessToken: string,
    apiVersion = "v21.0",
    fetchImpl: Fetch = fetch,
  ) {
    this.phoneNumberId = phoneNumberId;
    this.accessToken = accessToken;
    this.apiVersion = apiVersion;
    this.fetchImpl = fetchImpl;
  }

  async sendText(to: string, body: string): Promise<void> {
    const res = await this.fetchImpl(
      `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: false, body },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) throw new Error(`cloud api: ${res.status} ${await res.text()}`);
  }
}

/** What runs while sending is off: the reply is logged, nothing leaves the process. */
export class LoggingSender implements Sender {
  readonly sent: Array<{ to: string; body: string }> = [];
  private readonly log: (line: string) => void;

  constructor(log: (line: string) => void = console.log) {
    this.log = log;
  }

  async sendText(to: string, body: string): Promise<void> {
    this.sent.push({ to, body });
    this.log(`whatsapp-bot: send disabled; would reply to ${maskNumber(to)}: ${body}`);
  }
}

/** Fallback when WHATSAPP_QA_ENABLED is off; every question gets the "not connected" reply. */
export class NotConnectedQa implements QaClient {
  readonly enabled = false;

  async ask(): Promise<string | null> {
    return null;
  }
}

/** Calls the qa service (`POST /v1/qa/ask`) when WHATSAPP_QA_ENABLED=true. */
export class HttpQaClient implements QaClient {
  readonly enabled = true;
  private readonly baseUrl: string;
  private readonly fetchImpl: Fetch;
  private readonly tokens: BearerSource | null;
  private readonly tenantId: string | undefined;

  constructor(
    baseUrl: string,
    fetchImpl: Fetch = fetch,
    tokens: BearerSource | null = null,
    tenantId?: string,
  ) {
    this.baseUrl = baseUrl;
    this.fetchImpl = fetchImpl;
    this.tokens = tokens;
    this.tenantId = tenantId?.trim() || undefined;
  }

  async ask(_phone: string, question: string): Promise<string | null> {
    const trimmed = question.trim().slice(0, 1000);
    if (trimmed === "") return null;
    if (this.tenantId === undefined) return null;
    try {
      const res = await authorizedFetch(
        this.fetchImpl,
        this.tokens,
        `${this.baseUrl.replace(/\/$/, "")}/v1/qa/ask`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-tenant-id": this.tenantId,
          },
          body: JSON.stringify({ question: trimmed }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!res.ok) {
        console.warn(`whatsapp-bot: qa request failed with HTTP ${res.status}`);
        return null;
      }
      const body = (await res.json()) as { answer?: unknown };
      return typeof body.answer === "string" && body.answer.trim() !== ""
        ? body.answer.trim()
        : null;
    } catch (error) {
      console.warn(`whatsapp-bot: qa request error: ${String(error)}`);
      return null;
    }
  }
}

export function qaClient(
  env: Readonly<Record<string, string | undefined>>,
  fetchImpl: Fetch = fetch,
  tokens: BearerSource | null = null,
): QaClient {
  if (env.WHATSAPP_QA_ENABLED !== "true") return new NotConnectedQa();
  const tenantId = (env.WHATSAPP_QA_TENANT_ID ?? "").trim();
  if (tenantId === "") {
    throw new Error("WHATSAPP_QA_ENABLED=true requires WHATSAPP_QA_TENANT_ID");
  }
  return new HttpQaClient(env.QA_API_URL || DEFAULT_QA_API_URL, fetchImpl, tokens, tenantId);
}
