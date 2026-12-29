import { registerWcVendorPlugin } from "../../../../../../server/plugins/wc-vendors/registry";
import { WcVendorError } from "../../../../../../server/plugins/wc-vendors/errors";
import type { GatewayConnectionTest, WcVendorContext } from "../../../../../../server/plugins/wc-vendors/types";

/** The parsed reply. What to do with its contents is not decided yet. */
export interface SiriusSystemStatus {
  entries: unknown[];
  [key: string]: unknown;
}

declare module "../../../../../../server/plugins/wc-vendors/types" {
  interface WcVendorOperations {
    "monitor.system-status.fetch": { args: void; result: SiriusSystemStatus };
  }
}
declare module "../../../../../../server/services/maintenance-flag" {
  interface ComponentExternalServices { "Sirius System Status": true }
}

const NO_ARGS = { type: "object" as const, properties: {}, additionalProperties: false };

function setting(ctx: WcVendorContext, key: "url" | "path" | "clientId"): string {
  const value = (ctx.config.data as Record<string, unknown> | null)?.[key];
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new WcVendorError(503, `The connection is missing: ${key}.`);
  return text;
}

async function fetchStatus(ctx: WcVendorContext): Promise<SiriusSystemStatus> {
  // Joined rather than resolved, so a server under a sub-path keeps it and the
  // path can never replace the host.
  const url = `${setting(ctx, "url").replace(/\/+$/, "")}/${setting(ctx, "path").replace(/^\/+/, "")}`;
  const response = await ctx.http.fetch(url, {
    headers: {
      Accept: "application/json",
      "x-ws-client-id": setting(ctx, "clientId"),
      "x-ws-client-secret": ctx.credential.value,
    },
  });

  if (!response.ok) {
    const hint =
      response.status === 401
        ? " The server rejected the client ID or secret."
        : response.status === 404
          ? " Check the path, and that this client has been given access to the service."
          : "";
    throw new WcVendorError(502, `The server answered HTTP ${response.status}.${hint}`);
  }

  let body: unknown;
  try {
    body = JSON.parse(await response.text());
  } catch {
    throw new WcVendorError(502, "The server's reply was not JSON. Check the URL and path.");
  }
  if (!body || !Array.isArray((body as SiriusSystemStatus).entries)) {
    throw new WcVendorError(502, "The server's reply was JSON, but not a Sirius system status.");
  }
  return body as SiriusSystemStatus;
}

registerWcVendorPlugin({
  id: "sirius-system-status",
  name: "Sirius System Status",
  description: "Reads the system status of another Sirius site. The named secret holds the web service client secret.",
  requiredComponent: "monitor.client",
  httpTransport: "webclient",
  service: "Sirius System Status",
  credential: {
    secretName: "required",
    setupGuidance: "Name a secret containing the client secret issued by the server being monitored.",
  },
  configFields: [
    { name: "url", label: "Server URL", type: "string", required: true },
    { name: "path", label: "Path", type: "string", required: true, example: "/api/ws/system-status/status" },
    { name: "clientId", label: "Client ID", type: "string", required: true },
  ],
  validateConfig(data: Record<string, unknown>) {
    const url = typeof data.url === "string" ? data.url.trim() : "";
    if (!url) return { valid: true }; // presence is checked generically
    try {
      if (new URL(url).protocol === "https:") return { valid: true };
    } catch {
      // reported below
    }
    return { valid: false, errors: ["Server URL must be a full https:// address."] };
  },
  operations: {
    "monitor.system-status.fetch": {
      description: "read the system status",
      needsWritableDatabase: false,
      manualRun: { argsSchema: NO_ARGS, effect: "read" },
      run: (ctx: WcVendorContext, _args: void) => fetchStatus(ctx),
    },
    "service.test-connection": {
      description: "test the system status connection",
      needsWritableDatabase: false,
      manualRun: { argsSchema: NO_ARGS, effect: "read" },
      async run(ctx: WcVendorContext): Promise<GatewayConnectionTest> {
        try {
          const status = await fetchStatus(ctx);
          return {
            status: "connected",
            account: {
              id: setting(ctx, "url"),
              capabilities: [{ label: `Received ${status.entries.length} status checks`, enabled: true }],
            },
          };
        } catch (error) {
          if (!(error instanceof WcVendorError)) throw error;
          return {
            status: error.status === 503 ? "misconfigured" : "unreachable",
            error: { message: error.message },
          };
        }
      },
    },
  },
});
