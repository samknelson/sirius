import { registerWcVendorPlugin } from "../../../../../../server/plugins/wc-vendors/registry";
import { WcVendorError } from "../../../../../../server/plugins/wc-vendors/errors";
import type { GatewayConnectionTest, WcVendorContext } from "../../../../../../server/plugins/wc-vendors/types";
import { MONITOR_POLL, NO_ARGS, type MonitorPollResult } from "../poll-operation";

declare module "../../../../../../server/services/maintenance-flag" {
  interface ComponentExternalServices { "Monitor Freeman EDLS": true }
}

/**
 * Checks the Freeman EDLS sheet export the way its consumer calls it: an Entra
 * token, exchanged for a Freeman token, used to request one sheet. The reply is
 * a transcript of all three exchanges. The procedure is described in
 * `components/sitespecific.freeman/docs/uat-service-check.md`.
 */

const SECRET_KEYS = [
  "ENTRA_TENANT_ID", "ENTRA_CLIENT_ID", "ENTRA_SECRET", "ENTRA_SCOPE",
  "CLIENT_ID", "FREEMAN_MTM_URL", "FREEMAN_API_URL",
] as const;
type Settings = Record<(typeof SECRET_KEYS)[number], string>;

const REDACTED = "[REDACTED]";
const STEP_TIMEOUT_MS = 50_000;
/** Longer bodies are cut here and marked as truncated. */
const MAX_BODY_CHARS = 1024 * 1024;
const EXPORT_BODY = JSON.stringify(["v1_sheet_export", "", "", JSON.stringify({ page: "0", limit: "1" })]);

export interface FreemanExchange {
  step: string;
  durationMs: number;
  request: { method: "POST"; url: string; headers: Record<string, string>; body: unknown };
  /** Absent when no response arrived; `error` then says why. */
  response?: {
    status: number;
    headers: Record<string, string | string[]>;
    body: unknown;
    bodyTruncated?: boolean;
  };
  error?: string;
}

/** Never quotes the secret: only the names of what is wrong with it. */
function settings(ctx: WcVendorContext): Settings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(ctx.credential.value);
  } catch {
    throw new WcVendorError(503, "The connection's secret is not valid JSON.");
  }
  const source = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
  const missing = SECRET_KEYS.filter((key) => typeof source[key] !== "string" || !(source[key] as string).trim());
  if (missing.length) throw new WcVendorError(503, `The connection's secret is missing: ${missing.join(", ")}.`);
  return Object.fromEntries(SECRET_KEYS.map((key) => [key, (source[key] as string).trim()])) as Settings;
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const field = (value: unknown, key: string): unknown =>
  value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;

/** Removes the hidden values wherever they appear, in any of the forms they are sent in. */
function scrub<T>(value: T, hidden: string[]): T {
  const forms = hidden.filter(Boolean).flatMap((secret) => [
    secret,
    JSON.stringify(secret).slice(1, -1),
    encodeURIComponent(secret),
    new URLSearchParams({ v: secret }).toString().slice(2),
  ]);
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") return forms.reduce((text, form) => text.split(form).join(REDACTED), node);
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      return Object.fromEntries(Object.entries(node).map(([key, child]) => [walk(key), walk(child)]));
    }
    return node;
  };
  return walk(value) as T;
}

/** Runs one request and records both sides of it, unredacted. */
async function exchange(
  ctx: WcVendorContext, step: string, url: string, headers: Record<string, string>, body: string, shownBody: unknown,
): Promise<FreemanExchange> {
  // Set here rather than left to Node, so the record shows every header sent.
  const sent = {
    ...headers,
    "Content-Length": String(Buffer.byteLength(body)),
    Connection: "close",
  };
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    // the request below refuses it
  }
  const record: FreemanExchange = {
    step,
    durationMs: 0,
    // Host is added by Node from the address.
    request: { method: "POST", url, headers: { Host: host, ...sent }, body: shownBody },
  };
  const started = performance.now();
  try {
    const response = await ctx.http.fetch(url, { method: "POST", headers: sent, body, timeoutMs: STEP_TIMEOUT_MS });
    const responseHeaders: Record<string, string | string[]> = Object.fromEntries(response.headers);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) responseHeaders["set-cookie"] = cookies;
    const text = await response.text();
    const truncated = text.length > MAX_BODY_CHARS;
    record.response = {
      status: response.status,
      headers: responseHeaders,
      body: truncated ? text.slice(0, MAX_BODY_CHARS) : parse(text),
      ...(truncated ? { bodyTruncated: true } : {}),
    };
  } catch (error) {
    record.error = error instanceof Error ? error.message : "The request failed.";
  }
  record.durationMs = Math.round(performance.now() - started);
  return record;
}

/** Why this step's answer cannot be used, if it cannot. */
function httpFailure({ response, error }: FreemanExchange): string | undefined {
  if (!response) return error ?? "no response";
  if (response.status < 200 || response.status > 299) return `HTTP ${response.status}`;
}

async function run(ctx: WcVendorContext): Promise<MonitorPollResult> {
  const config = settings(ctx);
  const exchanges: FreemanExchange[] = [];
  const hidden = [config.ENTRA_SECRET];
  const finish = (status: MonitorPollResult["status"], message: string): MonitorPollResult => ({
    status,
    message: scrub(message, hidden),
    data: scrub({ exchanges }, hidden),
  });
  const failed = (step: number, reason: string) =>
    finish("error", `Step ${step} of 3 (${exchanges[step - 1].step}) failed: ${reason}`);

  const form = {
    grant_type: "client_credentials",
    client_id: config.ENTRA_CLIENT_ID,
    client_secret: config.ENTRA_SECRET,
    scope: config.ENTRA_SCOPE,
  };
  const entra = await exchange(
    ctx, "Microsoft Entra token",
    `https://login.microsoftonline.com/${encodeURIComponent(config.ENTRA_TENANT_ID)}/oauth2/v2.0/token`,
    { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    new URLSearchParams(form).toString(),
    { ...form, client_secret: REDACTED },
  );
  exchanges.push(entra);
  const entraToken = field(entra.response?.body, "access_token");
  if (typeof entraToken === "string") hidden.push(entraToken, entraToken.trim());
  const entraFailure = httpFailure(entra);
  if (entraFailure) return failed(1, entraFailure);
  if (typeof entraToken !== "string" || !entraToken.trim()) return failed(1, "no access_token in the reply");

  const exchangeBody = { entraToken };
  const freeman = await exchange(
    ctx, "Freeman token exchange", config.FREEMAN_MTM_URL,
    { Accept: "application/json", "Content-Type": "application/json" },
    JSON.stringify(exchangeBody), exchangeBody,
  );
  exchanges.push(freeman);
  const bearer = field(freeman.response?.body, "accessToken");
  if (typeof bearer === "string") hidden.push(bearer, bearer.trim());
  const freemanFailure = httpFailure(freeman);
  if (freemanFailure) return failed(2, freemanFailure);
  if (typeof bearer !== "string" || !bearer.trim()) return failed(2, "no accessToken in the reply");

  const api = await exchange(
    ctx, "Freeman sheet export", config.FREEMAN_API_URL,
    {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-WS-Client-ID": config.CLIENT_ID,
      Authorization: `Bearer ${bearer.trim()}`,
    },
    EXPORT_BODY, JSON.parse(EXPORT_BODY),
  );
  exchanges.push(api);
  const apiFailure = httpFailure(api);
  if (apiFailure) return failed(3, apiFailure);
  const reply = api.response!.body;
  const data = field(reply, "data");
  if (field(reply, "success") !== true || field(data, "success") !== true) {
    return failed(3, "the reply does not report success");
  }
  const sheets = field(field(data, "data"), "sheets");
  if (!Array.isArray(sheets)) return failed(3, "the reply has no list of sheets");
  if (!sheets.length) return finish("warning", "All 3 steps succeeded, but the export returned no sheets");
  const total = field(field(field(data, "data"), "paging"), "total_records");
  return finish("ok", `All 3 steps succeeded; ${sheets.length} sheet returned${
    typeof total === "string" && /^\d+$/.test(total) ? ` of ${total}` : ""
  }`);
}

registerWcVendorPlugin({
  id: "monitor-freeman-edls",
  name: "Monitor Freeman EDLS",
  description: "Signs in through Microsoft and Freeman, then requests one sheet from the EDLS export.",
  requiredComponent: "monitor.client",
  httpTransport: "webclient",
  service: "Monitor Freeman EDLS",
  credential: {
    secretName: "required",
    setupGuidance: `Name a secret containing a JSON object with these text values: ${SECRET_KEYS.join(", ")}. The two URL values are full https:// addresses.`,
  },
  configFields: [],
  operations: {
    [MONITOR_POLL]: {
      description: "request one sheet from the EDLS export",
      needsWritableDatabase: false,
      externalSideEffect: false,
      manualRun: { argsSchema: NO_ARGS, effect: "read" },
      run: async (ctx: WcVendorContext, _args: void) => run(ctx),
    },
    "service.test-connection": {
      description: "test the EDLS export connection",
      needsWritableDatabase: false,
      manualRun: { argsSchema: NO_ARGS, effect: "read" },
      async run(ctx: WcVendorContext): Promise<GatewayConnectionTest> {
        try {
          const result = await run(ctx);
          if (result.status === "error") return { status: "unreachable", error: { message: result.message } };
          return {
            status: "connected",
            account: { id: "Freeman EDLS export", capabilities: [{ label: result.message, enabled: true }] },
          };
        } catch (error) {
          if (!(error instanceof WcVendorError)) throw error;
          return { status: "misconfigured", error: { message: error.message } };
        }
      },
    },
  },
});
