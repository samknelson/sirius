import {
  init_registry,
  registerWcVendorPlugin
} from "./chunk-7SWS3PPZ.js";
import {
  WcVendorError,
  init_errors
} from "./chunk-5NW7UXUA.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wc-vendors/plugins/sitespecific-t631.ts
import { randomBytes } from "crypto";
function requiredStringArgument(args, key) {
  const value = typeof args?.[key] === "string" ? args[key].trim() : "";
  if (!value) {
    throw new WcVendorError(400, `${key} is required.`);
  }
  return value;
}
function configData(ctx) {
  const data = ctx.config.data;
  return data && typeof data === "object" ? data : {};
}
function readSettings(ctx) {
  const data = configData(ctx);
  const read = (key) => typeof data[key] === "string" ? data[key].trim() : "";
  const settings = {
    url: read("url"),
    accountId: read("accountId"),
    employerId: read("employerId")
  };
  const missing = Object.keys(settings).filter(
    (key) => !settings[key]
  );
  if (missing.length > 0) {
    throw new T631ConfigurationError(
      `T631 connection '${ctx.config.name ?? ctx.config.id}' is missing: ${missing.join(", ")}.`
    );
  }
  return settings;
}
function readCredential(ctx) {
  const secretName = ctx.credential.secretName ?? "(unnamed)";
  const shape = `a JSON object carrying ${CREDENTIAL_KEYS.join(" and ")}`;
  const raw = ctx.credential.value.trim();
  if (!raw) {
    throw new T631ConfigurationError(
      `T631 credential secret '${secretName}' is not set. Create it as ${shape}.`
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new T631ConfigurationError(
      `T631 credential secret '${secretName}' is not valid JSON. It must be ${shape}.`
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new T631ConfigurationError(
      `T631 credential secret '${secretName}' must be ${shape}.`
    );
  }
  const record = parsed;
  const missing = CREDENTIAL_KEYS.filter((key) => {
    const value = record[key];
    return typeof value !== "string" || value.trim() === "";
  });
  if (missing.length > 0) {
    throw new T631ConfigurationError(
      `T631 credential secret '${secretName}' is missing: ${missing.join(", ")}. It must be ${shape}.`
    );
  }
  const tooShort = CREDENTIAL_KEYS.filter(
    (key) => record[key].trim().length < MIN_TOKEN_LENGTH
  );
  if (tooShort.length > 0) {
    throw new T631ConfigurationError(
      `T631 credential secret '${secretName}' has an implausibly short value for: ${tooShort.join(", ")}. Each token must be at least ${MIN_TOKEN_LENGTH} characters.`
    );
  }
  return {
    accessToken: record.accessToken.trim(),
    employerToken: record.employerToken.trim()
  };
}
function credentialScrubber(secrets) {
  const candidates = /* @__PURE__ */ new Set();
  for (const secret of secrets) {
    if (!secret) continue;
    candidates.add(secret);
    candidates.add(JSON.stringify(secret).slice(1, -1));
  }
  const ordered = Array.from(candidates).sort((a, b) => b.length - a.length);
  const text = (value) => {
    let out = value;
    for (const secret of ordered) out = out.split(secret).join(REDACTED);
    return out;
  };
  const deep = (value) => {
    if (typeof value === "string") return text(value);
    if (Array.isArray(value)) return value.map(deep);
    if (value && typeof value === "object") {
      const out = {};
      for (const [key, nested] of Object.entries(value)) {
        out[text(key)] = deep(nested);
      }
      return out;
    }
    return value;
  };
  return { text, deep: (value) => deep(value) };
}
async function performT631Fetch(ctx, action, requestOverride) {
  const startTime = Date.now();
  const timestamp = (/* @__PURE__ */ new Date()).toISOString();
  const settings = readSettings(ctx);
  const credential = readCredential(ctx);
  const basicAuth = Buffer.from(
    `${settings.accountId}:${credential.accessToken}`
  ).toString("base64");
  const scrub = credentialScrubber([
    credential.accessToken,
    credential.employerToken,
    basicAuth,
    ...requestOverride?.sensitiveValues ?? []
  ]);
  let requestBody;
  let diagnosticsBody;
  if (requestOverride) {
    requestBody = requestOverride.requestBody;
    diagnosticsBody = requestOverride.diagnosticsBody;
  } else if (action === "sirius_service_ping") {
    const echoText = randomBytes(6).toString("hex");
    requestBody = [action, "Echo Text Follows", echoText];
    diagnosticsBody = [action, "Echo Text Follows", echoText];
  } else if (action === "sirius_dispatch_group_search") {
    const ts = Math.floor(Date.now() / 1e3);
    requestBody = [action, { domain_root: 1, limit: 500, ts }];
    diagnosticsBody = [action, { domain_root: 1, limit: 500, ts }];
  } else {
    requestBody = [action, settings.employerId, credential.employerToken];
    diagnosticsBody = [action, settings.employerId, REDACTED];
  }
  const requestDiagnostics = scrub.deep({
    url: settings.url,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${REDACTED}`
    },
    body: diagnosticsBody
  });
  try {
    const response = await ctx.http.fetch(settings.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${basicAuth}`
      },
      body: JSON.stringify(requestBody)
    });
    const durationMs = Date.now() - startTime;
    const responseHeaders = {};
    response.headers.forEach((value, key) => {
      responseHeaders[scrub.text(key)] = scrub.text(value);
    });
    const responseDiagnostics = {
      status: response.status,
      statusText: scrub.text(response.statusText),
      headers: responseHeaders
    };
    const bodyStart = performance.now();
    const body = await response.text().catch(() => "");
    const bodyReadMs = performance.now() - bodyStart;
    const processingStart = performance.now();
    const rawBody = scrub.text(body);
    let parsedData = void 0;
    try {
      parsedData = scrub.deep(JSON.parse(rawBody));
    } catch {
    }
    return {
      success: response.ok,
      action,
      request: requestDiagnostics,
      response: responseDiagnostics,
      data: parsedData,
      rawBody: parsedData === void 0 ? rawBody : void 0,
      // From the scrubbed diagnostics, not from `response` again. This string
      // travels furthest of anything here — the admin page shows it, and the
      // cron callers put it in the message they throw and log — so reaching
      // back to the raw reason phrase would undo the scrubbing for the one
      // value most likely to be read.
      error: !response.ok ? `HTTP ${response.status} ${responseDiagnostics.statusText}` : void 0,
      timestamp,
      durationMs,
      timings: {
        headersMs: durationMs,
        bodyReadMs,
        bodyProcessingMs: performance.now() - processingStart,
        totalMs: Date.now() - startTime
      }
    };
  } catch (error) {
    const durationMs = Date.now() - startTime;
    return {
      success: false,
      action,
      request: requestDiagnostics,
      // A transport error quotes the request it failed on, so it is scrubbed
      // for the same reason the body is.
      error: scrub.text(
        error instanceof Error ? error.message : "Unknown error"
      ),
      timestamp,
      durationMs
    };
  }
}
function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "(invalid URL)";
  }
}
var T631_PLUGIN_ID, T631_COMPONENT, t631RemoteOperations, T631_ACTIONS, T631ConfigurationError, CREDENTIAL_KEYS, MIN_TOKEN_LENGTH, REDACTED, t631WcVendorPlugin;
var init_sitespecific_t631 = __esm({
  "server/plugins/wc-vendors/plugins/sitespecific-t631.ts"() {
    "use strict";
    init_registry();
    init_errors();
    T631_PLUGIN_ID = "sitespecific-t631";
    T631_COMPONENT = "sitespecific.t631.client";
    t631RemoteOperations = {
      "sitespecific.t631.service.ping": {
        description: "ping the T631 service",
        needsWritableDatabase: false,
        manualRun: {
          argsSchema: { type: "object", properties: {}, additionalProperties: false },
          effect: "read"
        },
        run: (ctx, _args) => performT631Fetch(ctx, "sirius_service_ping")
      },
      "sitespecific.t631.worker.list": {
        description: "read the T631 worker list",
        needsWritableDatabase: false,
        manualRun: {
          argsSchema: { type: "object", properties: {}, additionalProperties: false },
          effect: "read"
        },
        run: (ctx, _args) => performT631Fetch(ctx, "sirius_edls_server_worker_list")
      },
      "sitespecific.t631.dispatch-group.search": {
        description: "read the T631 dispatch groups",
        needsWritableDatabase: false,
        manualRun: {
          argsSchema: { type: "object", properties: {}, additionalProperties: false },
          effect: "read"
        },
        run: (ctx, _args) => performT631Fetch(ctx, "sirius_dispatch_group_search")
      },
      "sitespecific.t631.facility.list": {
        description: "read the T631 facility list",
        needsWritableDatabase: false,
        manualRun: {
          argsSchema: { type: "object", properties: {}, additionalProperties: false },
          effect: "read"
        },
        run: (ctx, _args) => performT631Fetch(ctx, "sirius_dispatch_facility_dropdown")
      },
      "sitespecific.t631.tos.list": {
        description: "read the T631 time-off-sick list",
        needsWritableDatabase: false,
        manualRun: {
          argsSchema: { type: "object", properties: {}, additionalProperties: false },
          effect: "read"
        },
        run: (ctx, _args) => performT631Fetch(ctx, "sirius_edls_server_tos_list")
      },
      "sitespecific.t631.server_switch.authenticate": {
        description: "authenticate a worker for the T631 server switch",
        needsWritableDatabase: false,
        manualRun: {
          argsSchema: {
            type: "object",
            properties: {
              worker_id: {
                type: "string",
                title: "Worker ID",
                minLength: 1,
                pattern: "\\S"
              },
              token: {
                type: "string",
                title: "Token",
                minLength: 1,
                pattern: "\\S"
              }
            },
            required: ["worker_id", "token"],
            additionalProperties: false
          },
          uiSchema: {
            token: {
              "ui:widget": "password"
            }
          },
          effect: "read"
        },
        run: (ctx, args) => {
          const workerId = requiredStringArgument(args, "worker_id");
          const token = requiredStringArgument(args, "token");
          return performT631Fetch(ctx, "sirius_teamsters631_switch_authenticate", {
            requestBody: [
              "sirius_teamsters631_switch_authenticate",
              workerId,
              token
            ],
            diagnosticsBody: [
              "sirius_teamsters631_switch_authenticate",
              workerId,
              REDACTED
            ],
            sensitiveValues: [token]
          });
        }
      }
    };
    T631_ACTIONS = [
      "sitespecific.t631.service.ping",
      "sitespecific.t631.worker.list",
      "sitespecific.t631.dispatch-group.search",
      "sitespecific.t631.facility.list",
      "sitespecific.t631.tos.list"
    ];
    T631ConfigurationError = class extends WcVendorError {
      constructor(message) {
        super(503, message);
        this.name = "T631ConfigurationError";
      }
    };
    CREDENTIAL_KEYS = ["accessToken", "employerToken"];
    MIN_TOKEN_LENGTH = 8;
    REDACTED = "(redacted)";
    t631WcVendorPlugin = {
      id: T631_PLUGIN_ID,
      httpTransport: "webclient",
      endpointPolicy: { requiresAllowlist: true, defaultAllowedHosts: ["*.teamsters631.com"] },
      name: "Teamsters 631",
      description: "The remote Teamsters 631 service. The connection holds the URL, account id and employer id; the secret it names holds both tokens as one JSON object.",
      requiredComponent: T631_COMPONENT,
      credential: {
        secretName: "required",
        setupGuidance: "Enter the environment-secret name here, not a token or JSON value. The value stored in that secret must be a JSON object containing both T631 tokens:",
        setupExample: '{"accessToken":"<access-token>","employerToken":"<employer-token>"}'
      },
      configFields: [
        { name: "url", label: "Service URL", type: "string", required: true },
        { name: "accountId", label: "Account ID", type: "string", required: true },
        { name: "employerId", label: "Employer ID", type: "string", required: true }
      ],
      validateConfig(data) {
        const url = typeof data.url === "string" ? data.url.trim() : "";
        if (!url) return { valid: true };
        try {
          const parsed = new URL(url);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return { valid: false, errors: ["Service URL must be an http or https URL."] };
          }
        } catch {
          return { valid: false, errors: ["Service URL must be a valid absolute URL."] };
        }
        return { valid: true };
      },
      // T631 as the maintenance guard and the web client framework name it.
      // Declaring it is what puts every operation below on the framework.
      service: "T631",
      operations: {
        ...t631RemoteOperations,
        "service.test-connection": {
          description: "test the T631 connection",
          needsWritableDatabase: false,
          manualRun: {
            argsSchema: { type: "object", properties: {}, additionalProperties: false },
            effect: "read"
          },
          async run(ctx) {
            try {
              const result = await performT631Fetch(ctx, "sirius_service_ping");
              if (result.success) {
                return {
                  connected: true,
                  account: {
                    id: `${readSettings(ctx).accountId} @ ${hostOf(result.request.url)}`,
                    capabilities: [
                      { label: `Ping answered in ${result.durationMs}ms`, enabled: true }
                    ]
                  }
                };
              }
              return {
                connected: false,
                error: {
                  message: result.error ?? "The T631 service did not answer the ping.",
                  code: result.response ? String(result.response.status) : void 0
                }
              };
            } catch (error) {
              if (error instanceof T631ConfigurationError) {
                return {
                  status: "misconfigured",
                  error: { message: error.message }
                };
              }
              throw error;
            }
          }
        }
      }
    };
    registerWcVendorPlugin(t631WcVendorPlugin);
  }
});

export {
  T631_PLUGIN_ID,
  T631_ACTIONS,
  init_sitespecific_t631
};
