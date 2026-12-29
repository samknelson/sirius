import { registerWcVendorPlugin } from "../../../../../../server/plugins/wc-vendors/registry";
import { WcVendorError } from "../../../../../../server/plugins/wc-vendors/errors";
import { getEnvironmentVariable } from "../../../../../../server/config/env-registry";
import type { GatewayConnectionTest, WcVendorContext } from "../../../../../../server/plugins/wc-vendors/types";
import { MONITOR_POLL, NO_ARGS, type MonitorPollResult } from "../poll-operation";

/** The parsed reply from the monitored site. */
export interface MonitorSiriusSystemStatus {
  entries: unknown[];
  [key: string]: unknown;
}

declare module "../../../../../../server/services/maintenance-flag" {
  interface ComponentExternalServices { "Monitor Sirius System Status": true }
}

function setting(ctx: WcVendorContext, key: "url" | "path" | "clientId"): string {
  const value = (ctx.config.data as Record<string, unknown> | null)?.[key];
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new WcVendorError(503, `The connection is missing: ${key}.`);
  return text;
}

/** Typed as the Server URL to mean this site's own current public address. */
const SELF = "self";
const isSelf = (url: string) => url.toLowerCase() === SELF;

function serverUrl(ctx: WcVendorContext): string {
  const url = setting(ctx, "url");
  if (!isSelf(url)) return url;
  const own = getEnvironmentVariable("PUBLIC_URL");
  if (!own) throw new WcVendorError(503, "This site's own public address is not known.");
  return own;
}

async function fetchStatus(ctx: WcVendorContext): Promise<MonitorSiriusSystemStatus> {
  // Joined rather than resolved, so a server under a sub-path keeps it and the
  // path can never replace the host.
  const url = `${serverUrl(ctx).replace(/\/+$/, "")}/${setting(ctx, "path").replace(/^\/+/, "")}`;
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
  if (!body || !Array.isArray((body as MonitorSiriusSystemStatus).entries)) {
    throw new WcVendorError(502, "The server's reply was JSON, but not a Sirius system status.");
  }
  return body as MonitorSiriusSystemStatus;
}

const LEVELS = { info: "ok", notice: "notice", warning: "warning", error: "error" } as const;

/** The poll takes the worst level any of the site's checks reported. */
function judge(reply: MonitorSiriusSystemStatus): MonitorPollResult {
  const worst = String(reply.worstPriority);
  // An unrecognised level is worth a look rather than a pass.
  const status = Object.prototype.hasOwnProperty.call(LEVELS, worst) ? LEVELS[worst as keyof typeof LEVELS] : "warning";
  const flagged = (reply.entries as { name?: string; worstPriority?: string }[])
    .filter((e) => e?.worstPriority !== "info")
    .map((e) => `${e?.name} (${e?.worstPriority})`);
  return {
    status,
    message: `${reply.entries.length} checks${flagged.length ? `; ${flagged.join(", ")}` : ", all normal"}`,
    data: reply,
  };
}

registerWcVendorPlugin({
  id: "monitor-sirius-system-status",
  name: "Monitor Sirius System Status",
  description: "Reads the system status of another Sirius site. The named secret holds the web service client secret.",
  requiredComponent: "monitor.client",
  httpTransport: "webclient",
  service: "Monitor Sirius System Status",
  credential: {
    secretName: "required",
    setupGuidance: "Name a secret containing the client secret issued by the server being monitored.",
  },
  configFields: [
    {
      name: "url", label: "Server URL", type: "string", required: true,
      description: 'The https:// address of the site to monitor. For local testing, enter "self" to use this site\'s own current address.',
    },
    {
      name: "path", label: "Path", type: "string", required: true,
      description: "Suggested: /api/ws/system-status/status (change \"system-status\" if the server's web service uses another alias).",
      example: "/api/ws/system-status/status",
    },
    { name: "clientId", label: "Client ID", type: "string", required: true },
  ],
  validateConfig(data: Record<string, unknown>) {
    const url = typeof data.url === "string" ? data.url.trim() : "";
    if (!url || isSelf(url)) return { valid: true }; // presence is checked generically
    try {
      if (new URL(url).protocol === "https:") return { valid: true };
    } catch {
      // reported below
    }
    return { valid: false, errors: ['Server URL must be a full https:// address, or "self".'] };
  },
  operations: {
    [MONITOR_POLL]: {
      description: "read the system status",
      needsWritableDatabase: false,
      externalSideEffect: false,
      manualRun: { argsSchema: NO_ARGS, effect: "read" },
      run: async (ctx: WcVendorContext, _args: void) => judge(await fetchStatus(ctx)),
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
              id: serverUrl(ctx),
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
