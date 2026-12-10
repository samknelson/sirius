import type { Request, Response } from "express";
import { alterHooks } from "@shared/alter";
import { webServiceObservationHook } from "../../../server/modules/webservices/observation";
import { storageLogger } from "../../../server/logger";
import type { WebServiceContext } from "../../../server/middleware/webservice-auth";
import { getEnabledConfigsForKind } from "../../../server/plugins/_core/plugin-config-cache";
import { registerOneoffPlugin } from "../../../server/plugins/system/oneoff/registry";
import { runOutsideTransaction } from "../../../server/storage/transaction-context";

export const WEB_SERVICE_CAPTURE_PLUGIN_ID = "oneoff-log-full-webservice-requests";

const sensitiveKey = /authorization|cookie|password|passwd|secret|token|api[-_]?key|private[-_]?key|public[-_]?key|client[-_]?(key|id)|x[-_]ws[-_]client/i;
const REDACTED = "[REDACTED]";

/** Protect credentials wherever the service echoes them, not just in headers. */
function captureSanitizer(req: Request) {
  const secrets = new Set<string>();
  function collect(value: unknown): void {
    if (typeof value === "string" && value) secrets.add(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  }
  function discover(value: unknown): void {
    if (typeof value === "string") {
      try { discover(JSON.parse(value)); } catch { /* Ordinary text. */ }
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, item] of Object.entries(value)) {
      if (sensitiveKey.test(key)) collect(item);
      else discover(item);
    }
  }
  discover(req.headers);
  discover(req.query);
  discover(req.body);
  const authorization = req.headers.authorization;
  if (authorization) {
    const [scheme, value] = authorization.split(/\s+/, 2);
    collect(value);
    if (scheme?.toLowerCase() === "basic" && value) {
      const decoded = Buffer.from(value, "base64").toString("utf8");
      collect(decoded);
      const colon = decoded.indexOf(":");
      if (colon >= 0) {
        collect(decoded.slice(0, colon));
        collect(decoded.slice(colon + 1));
      }
    }
  }
  const variants = [...new Set([...secrets].flatMap(value => [
    value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1),
  ]))].filter(Boolean).sort((a, b) => b.length - a.length);
  const scrub = (text: string) => variants.reduce((result, value) => result.replaceAll(value, REDACTED), text);
  function sanitize(value: unknown): unknown {
    if (typeof value === "string") return bodyText(value);
    if (Array.isArray(value)) return value.map(sanitize);
    if (value && typeof value === "object") return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [scrub(key), sensitiveKey.test(key) ? REDACTED : sanitize(item)]),
    );
    return value;
  }
  function bodyText(text: string): string {
    // Preserve the exact text unless a credential field needs masking. Normal
    // JSON types, whitespace, long payloads and non-JSON replies remain intact.
    try {
      const parsed: unknown = JSON.parse(text);
      const safe = sanitize(parsed);
      if (JSON.stringify(parsed) !== JSON.stringify(safe)) return JSON.stringify(safe);
    } catch { /* Non-JSON is still captured in full. */ }
    return scrub(text);
  }
  return { sanitize, bodyText };
}

/** Snapshot request data now; collect response bytes without changing the stream. */
export function captureWebServiceExchange(req: Request, res: Response): void {
  const started = Date.now();
  const sanitizer = captureSanitizer(req);
  const request = {
    method: req.method,
    path: sanitizer.bodyText(req.originalUrl.split("?")[0]),
    query: sanitizer.sanitize(req.query),
    headers: sanitizer.sanitize(req.headers),
    body: sanitizer.sanitize(req.body) ?? null,
  };
  const chunks: Buffer[] = [];
  let captureFailed = false;
  function append(chunk: unknown, encoding?: unknown): void {
    if (chunk === undefined || chunk === null || typeof chunk === "function") return;
    try {
      chunks.push(typeof chunk === "string"
        ? Buffer.from(chunk, typeof encoding === "string" ? encoding as BufferEncoding : "utf8")
        : Buffer.from(chunk as Uint8Array));
    } catch { captureFailed = true; }
  }
  const write = res.write;
  const end = res.end;
  res.write = function (this: Response, ...args: Parameters<Response["write"]>) {
    append(args[0], args[1]);
    return write.apply(this, args);
  } as Response["write"];
  res.end = function (this: Response, ...args: Parameters<Response["end"]>) {
    append(args[0], args[1]);
    return end.apply(this, args);
  } as Response["end"];
  let recorded = false;
  function record(completed: boolean): void {
    if (recorded) return;
    recorded = true;
    try {
      const context = res.locals.wsContext as WebServiceContext | undefined;
      const body = Buffer.concat(chunks);
      runOutsideTransaction(() => storageLogger.info(`Web-service debug capture [${res.statusCode}]`, {
        publishEvent: false,
        module: "webservice_debug",
        operation: context?.operation ?? "request",
        description: "Private web-service request and response capture",
        clientId: context?.clientId ?? null,
        configId: context?.configId ?? null,
        configAlias: context?.configAlias ?? null,
        duration: Date.now() - started,
        request,
        response: {
          status: res.statusCode,
          headers: sanitizer.sanitize(res.getHeaders()),
          body: sanitizer.bodyText(body.toString("utf8")),
          bodyBytes: body.length,
          completed,
          captureFailed,
        },
      }));
    } catch {
      // Never turn a diagnostic failure into an API failure or log raw errors.
    } finally {
      chunks.length = 0;
    }
  }
  res.once("finish", () => record(true));
  res.once("close", () => record(res.writableFinished));
}

export function registerWebServiceCapture(): void {
  registerOneoffPlugin({
    metadata: {
      id: WEB_SERVICE_CAPTURE_PLUGIN_ID,
      name: "Oneoff Log Full Webservice Requests",
      description: "Enable this configuration briefly to capture full web-service exchanges in private System Logs. Contains personal data; disable when finished.",
      singleton: true,
      requiredComponent: "debug",
      requiredPolicy: "admin",
    },
    actions: [{
      id: "check-status",
      label: "Check capture status",
      description: "Report capture settings. Enabling or disabling the configuration is the capture switch; this action does not start a background run.",
      async preflight() {
        return { message: "Report the current capture configuration without changing it." };
      },
      async execute({ config }) {
        return { enabled: config.enabled, logModule: "webservice_debug", note: "Capture follows the configuration's Enabled switch while Debug is enabled." };
      },
    }],
    // This tool owns no scratch table and does not execute a background job.
    async status() { return { tableExists: false, rowCount: 0 }; },
  });
  alterHooks.register(webServiceObservationHook, {
    id: "debug.webservices.capture", component: "debug", priority: 10, metadata: {},
    description: "Privately capture full web-service request and response bodies",
    async alter(value, { request, response }) {
      const configs = await getEnabledConfigsForKind("oneoff");
      if (configs.some(({ config }) => config.pluginId === WEB_SERVICE_CAPTURE_PLUGIN_ID && config.enabled)) {
        captureWebServiceExchange(request, response);
      }
      return value;
    },
  });
}
