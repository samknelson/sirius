import { registerWcVendorPlugin } from "../../../../../../server/plugins/wc-vendors/registry";
import { WcVendorError } from "../../../../../../server/plugins/wc-vendors/errors";
import type { GatewayConnectionTest, WcVendorContext } from "../../../../../../server/plugins/wc-vendors/types";
import { MONITOR_POLL, NO_ARGS, type MonitorPollResult } from "../poll-operation";

/** Longer bodies are cut here and marked as truncated. */
const MAX_BODY_BYTES = 1024 * 1024;

export interface MonitorHttpsReply {
  url: string;
  status: number;
  headers: Record<string, string | string[]>;
  body: string;
  bodyEncoding: "utf8" | "base64";
  bodyBytes: number;
  bodyTruncated: boolean;
}

declare module "../../../../../../server/services/maintenance-flag" {
  interface ComponentExternalServices { "Monitor HTTPS": true }
}

function targetUrl(ctx: WcVendorContext): string {
  const value = (ctx.config.data as Record<string, unknown> | null)?.url;
  const url = typeof value === "string" ? value.trim() : "";
  if (!url) throw new WcVendorError(503, "The connection is missing: url.");
  return url;
}

function encode(bytes: Buffer, truncated: boolean): Pick<MonitorHttpsReply, "body" | "bodyEncoding"> {
  if (!bytes.includes(0)) {
    try {
      // "stream" tolerates a character cut in half by the size limit.
      return { body: new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: truncated }), bodyEncoding: "utf8" };
    } catch {
      // not UTF-8 text
    }
  }
  return { body: bytes.toString("base64"), bodyEncoding: "base64" };
}

/** A 4xx or 5xx answer is recorded as an error; anything else that answered is ok. */
function judge(reply: MonitorHttpsReply): MonitorPollResult {
  return {
    status: reply.status >= 400 ? "error" : "ok",
    message: `HTTP ${reply.status}, ${reply.bodyBytes} bytes`,
    data: reply,
  };
}

async function request(ctx: WcVendorContext): Promise<MonitorHttpsReply> {
  const url = targetUrl(ctx);
  const response = await ctx.http.fetch(url);
  const headers: MonitorHttpsReply["headers"] = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers["set-cookie"] = cookies;

  const all = Buffer.from(await response.arrayBuffer());
  const truncated = all.length > MAX_BODY_BYTES;
  return {
    url,
    status: response.status,
    headers,
    ...encode(truncated ? all.subarray(0, MAX_BODY_BYTES) : all, truncated),
    bodyBytes: all.length,
    bodyTruncated: truncated,
  };
}

registerWcVendorPlugin({
  id: "monitor-https",
  name: "Monitor HTTPS",
  description: "Requests an HTTPS address and returns the status, headers and body.",
  requiredComponent: "monitor.client",
  httpTransport: "webclient",
  service: "Monitor HTTPS",
  credential: { secretName: "none" },
  configFields: [
    {
      name: "url", label: "URL", type: "string", required: true,
      description: "A public https:// address on the standard port. Redirects are not followed, so enter the final address.",
      example: "https://example.com/",
    },
  ],
  validateConfig(data: Record<string, unknown>) {
    const url = typeof data.url === "string" ? data.url.trim() : "";
    if (!url) return { valid: true }; // presence is checked generically
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" && !parsed.port && !parsed.username && !parsed.password) return { valid: true };
    } catch {
      // reported below
    }
    return { valid: false, errors: ["URL must be an https:// address on the standard port, without a username."] };
  },
  operations: {
    [MONITOR_POLL]: {
      description: "request the address",
      needsWritableDatabase: false,
      externalSideEffect: false,
      manualRun: { argsSchema: NO_ARGS, effect: "read" },
      run: async (ctx: WcVendorContext, _args: void) => judge(await request(ctx)),
    },
    "service.test-connection": {
      description: "test the HTTPS connection",
      needsWritableDatabase: false,
      manualRun: { argsSchema: NO_ARGS, effect: "read" },
      async run(ctx: WcVendorContext): Promise<GatewayConnectionTest> {
        try {
          const reply = await request(ctx);
          return {
            status: "connected",
            account: {
              id: reply.url,
              capabilities: [{ label: `Received HTTP ${reply.status}, ${reply.bodyBytes} bytes`, enabled: true }],
            },
          };
        } catch (error) {
          if (!(error instanceof WcVendorError)) throw error;
          return { status: "misconfigured", error: { message: error.message } };
        }
      },
    },
  },
});
