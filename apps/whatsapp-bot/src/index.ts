import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { identityTokenSource } from "./auth.ts";
import {
  CloudApiSender,
  DEFAULT_NOTIFICATION_API_URL,
  HttpPreferencesClient,
  LoggingSender,
  consentLedger,
  qaClient,
  receiptsClient,
} from "./clients.ts";

const env = process.env;
const port = Number(env.PORT ?? 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid PORT value: ${String(env.PORT)}`);
}
const sendConfigured =
  env.WHATSAPP_SEND_ENABLED === "true" &&
  Boolean(env.WHATSAPP_PHONE_NUMBER_ID) &&
  Boolean(env.WHATSAPP_ACCESS_TOKEN);
if (env.WHATSAPP_SEND_ENABLED === "true" && !sendConfigured) {
  console.warn(
    "whatsapp-bot: WHATSAPP_SEND_ENABLED is true but WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN is missing; falling back to LoggingSender",
  );
}
const sender = sendConfigured
  ? new CloudApiSender(
      env.WHATSAPP_PHONE_NUMBER_ID as string,
      env.WHATSAPP_ACCESS_TOKEN as string,
      env.WHATSAPP_API_VERSION ?? "v21.0",
    )
  : new LoggingSender();
// The bot's own access token: with BOT_SERVICE_CLIENT_SECRET set, BOT_SERVICE_CLIENT_ID (default
// whatsapp-bot) gets one from identity at IDENTITY_API_URL, and every call to notification and
// identity carries it. Without the secret no token is sent and the shared tokens alone apply.
const tokens = identityTokenSource(env);
// Keyword opt-ins and opt-outs are recorded with identity only when
// WHATSAPP_CONSENT_RECORDING_ENABLED=true; on, it needs IDENTITY_API_URL and
// IDENTITY_SERVICE_TOKEN or the service token.
const consentRecording = env.WHATSAPP_CONSENT_RECORDING_ENABLED === "true";
const consents = consentLedger(env, fetch, console.log, tokens);
// Delivery statuses and inbound times go to notification with NOTIFICATION_BOT_TOKEN or the
// service token; without either they are not forwarded, and the bot says so once at start.
const receipts = receiptsClient(env, fetch, console.warn, tokens);

const requireSignature = env.WHATSAPP_REQUIRE_SIGNATURE !== "false";
if (requireSignature && !(env.WHATSAPP_APP_SECRET ?? "").trim()) {
  console.warn(
    "whatsapp-bot: WHATSAPP_REQUIRE_SIGNATURE is true but WHATSAPP_APP_SECRET is empty; every webhook POST will be rejected with 401",
  );
}
const qaEnabled = env.WHATSAPP_QA_ENABLED === "true";

const app = createApp(
  {
    verifyToken: env.WHATSAPP_VERIFY_TOKEN ?? "",
    appSecret: env.WHATSAPP_APP_SECRET ?? "",
    requireSignature,
  },
  {
    preferences: new HttpPreferencesClient(
      env.NOTIFICATION_API_URL || DEFAULT_NOTIFICATION_API_URL,
      fetch,
      tokens,
    ),
    consents,
    sender,
    qa: qaClient(env, fetch, tokens),
  },
  receipts,
);

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `whatsapp-bot listening on http://localhost:${info.port} (send ${sendConfigured ? "enabled" : "disabled"}, consent recording ${consentRecording ? "enabled" : "disabled"}, qa ${qaEnabled ? "enabled" : "disabled"}, service token ${tokens === null ? "off" : `for client ${tokens.clientId}`})`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
