import {
  init_sitespecific_t631
} from "./chunk-NT46623M.js";
import {
  init_google_geocoding
} from "./chunk-WS2XFF34.js";
import {
  BTU_CARDCHECK_PLUGIN_ID,
  LEGACY_BTU_CHROMIUM_PATH,
  LEGACY_BTU_SITE_URL,
  init_btu_cardcheck
} from "./chunk-UI2VKPT4.js";
import {
  init_credential_redaction,
  redactCredentialText,
  redactCredentialValue
} from "./chunk-K4XVPEYB.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  describeVendorDestinationPolicy,
  init_endpoint_policy
} from "./chunk-W2IOWHGF.js";
import {
  canonicalizeWcVendorOperationName,
  init_registry,
  init_types,
  registerWcVendorPlugin,
  wcVendorRegistry
} from "./chunk-7SWS3PPZ.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  getPhoneValidationSettings,
  init_phone_validation_settings,
  revalidateAfterDays
} from "./chunk-RXS2ZUZL.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  WcVendorError,
  init_errors,
  init_refusals,
  isWcEndpointPolicyError,
  isWcRateLimitError
} from "./chunk-5NW7UXUA.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_env_registry,
  listEnvironmentVariables,
  registerEnvironmentVariable,
  registerEnvironmentVariables
} from "./chunk-LZMCWIKB.js";

// components/contract-chat/server/plugins/wc-vendors/plugins/contract-chat-dummy.ts
init_registry();
init_errors();

// components/contract-chat/server/contract.ts
init_errors();
import { z } from "zod";
var text = z.string().min(1).refine((s) => Boolean(s.trim()), "Text must not be blank");
var query = text.refine((s) => s.length <= 4e3, "Maximum 4,000 characters");
var askArgs = z.object({
  contractId: text,
  role: z.enum(["staff", "steward", "member"]),
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: text
  }).strict()).min(1).max(20),
  userRef: text.optional(),
  sessionRef: text.optional(),
  mode: z.enum(["whole", "pages"]).optional()
}).strict().superRefine((args, ctx) => {
  args.messages.forEach((m, i) => {
    const expected = i % 2 === 0 ? "user" : "assistant";
    if (m.role !== expected || i === args.messages.length - 1 && m.role !== "user") {
      ctx.addIssue({
        code: "custom",
        path: ["messages", i, "role"],
        message: "Messages must alternate, beginning and ending with user"
      });
    }
    if (m.content.length > (m.role === "user" ? 4e3 : 2e4)) {
      ctx.addIssue({
        code: "custom",
        path: ["messages", i, "content"],
        message: `Maximum ${m.role === "user" ? 4e3 : 2e4} characters for ${m.role}`
      });
    }
  });
});
var searchArgs = z.object({
  query,
  contractIds: z.array(text).optional(),
  limit: z.number().int().min(1).max(50).optional()
}).strict();
var routeArgs = z.object({ question: query }).strict();
var feedbackArgs = z.object({
  requestId: text,
  rating: z.enum(["up", "down"]),
  comment: z.string().max(4e3).optional()
}).strict();
function parseArgs(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new WcVendorError(400, `Invalid contract chat arguments: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
  }
  return parsed.data;
}
var nonblank = { type: "string", minLength: 1, pattern: "\\S" };
var shortText = { ...nonblank, maxLength: 4e3 };
var message = {
  type: "object",
  additionalProperties: false,
  required: ["role", "content"],
  properties: { role: { type: "string", enum: ["user", "assistant"] }, content: { ...nonblank, maxLength: 2e4 } }
};
var manualSchemas = {
  empty: { type: "object", properties: {}, additionalProperties: false },
  ask: {
    type: "object",
    additionalProperties: false,
    required: ["contractId", "role", "messages"],
    properties: {
      contractId: { ...nonblank, title: "Provider contract ID (not Sirius ID)" },
      role: { type: "string", enum: ["staff", "steward", "member"] },
      messages: { type: "array", minItems: 1, maxItems: 20, items: message },
      userRef: { ...nonblank, title: "Opaque trusted user reference" },
      sessionRef: nonblank,
      mode: { type: "string", enum: ["whole", "pages"] }
    }
  },
  search: {
    type: "object",
    additionalProperties: false,
    required: ["query"],
    properties: {
      query: shortText,
      contractIds: { type: "array", items: nonblank },
      limit: { type: "integer", minimum: 1, maximum: 50 }
    }
  },
  route: { type: "object", additionalProperties: false, required: ["question"], properties: { question: shortText } },
  feedback: {
    type: "object",
    additionalProperties: false,
    required: ["requestId", "rating"],
    properties: {
      requestId: nonblank,
      rating: { type: "string", enum: ["up", "down"] },
      comment: { type: "string", maxLength: 4e3 }
    }
  }
};
function validateAsk(value) {
  return parseArgs(askArgs, value);
}
var forayDefaultUrl = "https://cba-service.foray-consulting.workers.dev";
function forayBaseUrl(value) {
  const input = value === void 0 ? forayDefaultUrl : value;
  try {
    if (typeof input !== "string") throw new Error();
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.port && url.port !== "443") throw new Error();
    return url.href.replace(/\/+$/, "");
  } catch {
    throw new WcVendorError(400, "Foray requires an HTTPS base URL on port 443, without credentials, query or fragment.");
  }
}

// components/contract-chat/server/plugins/wc-vendors/plugins/contract-chat-dummy.ts
var scenarios = ["normal", "refusal", "truncated", "budget_exceeded", "rate_limited", "service_error"];
var contract = {
  id: "synthetic-contract",
  name: "SYNTHETIC \u2014 Example Collective Bargaining Agreement",
  status: "expired",
  notice: "SYNTHETIC TEST DATA \u2014 not a real agreement or legal advice. This example agreement is expired.",
  externalRef: null,
  termEnd: "2025-12-31",
  version: 1,
  documents: [{ id: "synthetic-document", name: "SYNTHETIC Example Agreement.pdf" }]
};
function scenario(ctx) {
  const value = ctx.config.data?.scenario ?? "normal";
  if (!scenarios.includes(value)) {
    throw new WcVendorError(400, "Unknown dummy contract-chat simulation scenario.");
  }
  return value;
}
function simulateFailure(ctx) {
  const value = scenario(ctx);
  if (value === "budget_exceeded" || value === "rate_limited" || value === "service_error") {
    throw new WcVendorError(value === "service_error" ? 503 : 429, `SYNTHETIC simulation: ${value}`);
  }
}
function requireContract(id) {
  if (id !== contract.id) throw new WcVendorError(404, "Unknown synthetic contract. Use synthetic-contract.");
}
registerWcVendorPlugin({
  id: "contract-chat-dummy",
  name: "Contract Chat \u2014 Dummy (Testing)",
  description: "Deterministic, synthetic contract chat with no credentials, outbound calls, charges or transcript storage.",
  requiredComponent: "contract.chat",
  credential: { secretName: "none" },
  // No service: synthetic work must not appear as network usage.
  configFields: [{
    name: "scenario",
    label: "Simulation scenario",
    type: "string",
    options: { choices: scenarios.map((value) => ({ value, label: value.replaceAll("_", " ") })) },
    description: "Defaults to normal. Failure scenarios affect all operations; refusal/truncated affect chat answers."
  }],
  validateConfig(data2) {
    return data2.scenario === void 0 || scenarios.includes(data2.scenario) ? { valid: true } : { valid: false, errors: ["Unknown dummy contract-chat simulation scenario."] };
  },
  operations: {
    "service.test-connection": {
      description: "test the local synthetic contract-chat provider",
      needsWritableDatabase: false,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.empty, effect: "read" },
      async run(ctx) {
        const value = scenario(ctx);
        return value === "service_error" || value === "rate_limited" || value === "budget_exceeded" ? { status: "unreachable", testMode: true, error: { message: `SYNTHETIC simulation: ${value}`, code: value } } : { status: "connected", testMode: true, account: { id: "synthetic-contract-chat", type: "Local simulation; no network" } };
      }
    },
    "contract.chat.catalog": {
      description: "list synthetic contracts",
      needsWritableDatabase: false,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.empty, effect: "read" },
      async run(ctx) {
        simulateFailure(ctx);
        return structuredClone([contract]);
      }
    },
    "contract.chat.ask": {
      description: "simulate a contract answer (no AI call or charge)",
      needsWritableDatabase: true,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.ask, effect: "write" },
      async run(ctx, input) {
        const args = validateAsk(input);
        simulateFailure(ctx);
        requireContract(args.contractId);
        const value = scenario(ctx);
        const refused = value === "refusal";
        const truncated = value === "truncated";
        return {
          requestId: "synthetic-request",
          contractId: contract.id,
          contractName: contract.name,
          contractStatus: contract.status,
          externalRef: null,
          notice: contract.notice,
          answer: refused ? "" : truncated ? "SYNTHETIC partial answer: the example agreement provides\u2026" : "SYNTHETIC answer: the example agreement provides a thirty-minute meal break. This is sample text only.",
          citations: refused ? [] : [{
            document: contract.documents[0].name,
            page: 3,
            endPage: 3,
            article: null,
            section: "Breaks",
            quote: "SYNTHETIC: A thirty-minute meal break shall be provided."
          }],
          status: refused ? "refusal" : truncated ? "truncated" : "ok",
          error: refused ? { code: "refusal", message: "SYNTHETIC refusal: this question could not be answered." } : null,
          likelyGrievance: null,
          scope: refused ? "off_purpose" : "in_contract",
          usage: { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
          costUsd: 0,
          latencyMs: 0,
          timeToFirstTokenMs: 0,
          model: "synthetic-no-model",
          stopReason: truncated ? "max_tokens" : "end_turn"
        };
      }
    },
    "contract.chat.search": {
      description: "search synthetic contract pages",
      needsWritableDatabase: false,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.search, effect: "read" },
      async run(ctx, input) {
        const args = parseArgs(searchArgs, input);
        simulateFailure(ctx);
        if (args.contractIds && !args.contractIds.includes(contract.id)) return [];
        return [{
          contractId: contract.id,
          contractName: contract.name,
          contractStatus: contract.status,
          notice: contract.notice,
          document: contract.documents[0].name,
          documentId: contract.documents[0].id,
          page: 3,
          article: null,
          section: "Breaks",
          snippet: "SYNTHETIC search result: a thirty-minute meal break shall be provided."
        }];
      }
    },
    "contract.chat.route": {
      description: "simulate a contract suggestion (no AI call or charge)",
      needsWritableDatabase: true,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.route, effect: "write" },
      async run(ctx, input) {
        const { question } = parseArgs(routeArgs, input);
        simulateFailure(ctx);
        if (question.trim().toLowerCase() === "ask") return { kind: "ask" };
        if (question.trim().toLowerCase() === "none") return { kind: "none" };
        return { kind: "contract", contractId: contract.id };
      }
    },
    "contract.chat.feedback": {
      description: "acknowledge synthetic feedback (not persisted)",
      needsWritableDatabase: true,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.feedback, effect: "write" },
      async run(ctx, input) {
        parseArgs(feedbackArgs, input);
        simulateFailure(ctx);
        return { ok: true, persisted: false };
      }
    }
  }
});

// components/contract-chat/server/plugins/wc-vendors/plugins/contract-chat-foray.ts
init_registry();
init_credential_redaction();
init_refusals();
init_maintenance_flag();
import { z as z3 } from "zod";

// components/contract-chat/server/foray-response.ts
init_errors();
import { z as z2 } from "zod";
var status = z2.enum(["current", "expired", "side_document"]);
var nullableText = z2.string().nullable();
var count = z2.number().int().nonnegative();
var duration = z2.number().nonnegative();
var catalog = z2.object({
  contracts: z2.array(z2.object({
    id: z2.string().min(1),
    name: z2.string(),
    status,
    notice: nullableText,
    external_ref: nullableText,
    term_end: nullableText,
    version: count,
    docs: z2.array(z2.object({ id: z2.string(), name: z2.string() }))
  }))
});
var answer = z2.object({
  request_id: z2.string().min(1),
  contract_id: z2.string().min(1),
  contract_name: z2.string(),
  contract_status: status,
  external_ref: nullableText,
  notice: nullableText,
  answer: z2.string(),
  citations: z2.array(z2.object({
    document: z2.string(),
    page: z2.number().int().positive(),
    end_page: z2.number().int().positive(),
    article: nullableText,
    section: nullableText,
    quote: z2.string()
  })),
  status: z2.enum(["ok", "truncated", "refusal", "timeout", "error", "client_closed"]),
  error: z2.object({ code: z2.string(), message: z2.string() }).nullable(),
  likely_grievance: z2.boolean().nullable(),
  scope: z2.enum(["in_contract", "not_in_contract", "off_purpose"]).nullable(),
  usage: z2.object({
    input_tokens: count,
    output_tokens: count,
    cache_read_input_tokens: count,
    cache_creation_input_tokens: count
  }).optional(),
  cost_usd: duration.optional(),
  latency_ms: duration.optional(),
  ttft_ms: duration.nullable().optional(),
  model: z2.string().optional(),
  stop_reason: nullableText.optional()
});
var search = z2.object({
  results: z2.array(z2.object({
    contract_id: z2.string(),
    contract: z2.string(),
    contract_status: status,
    notice: nullableText,
    document: z2.string(),
    doc_id: z2.string(),
    page: z2.number().int().positive(),
    article: nullableText,
    section: nullableText,
    snippet: z2.string()
  }))
});
var ContractChatProviderError = class extends WcVendorError {
  constructor(statusCode, message2, code, requestId) {
    super(statusCode, message2);
    this.code = code;
    this.requestId = requestId;
    this.name = "ContractChatProviderError";
  }
};
function parseResponse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ContractChatProviderError(502, "Foray returned a malformed response.", "malformed_response");
  }
  return result.data;
}
function mapCatalog(value) {
  return parseResponse(catalog, value).contracts.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    notice: c.notice,
    externalRef: c.external_ref,
    termEnd: c.term_end,
    version: c.version,
    documents: c.docs
  }));
}
function mapAnswer(value) {
  const a = parseResponse(answer, value);
  return {
    requestId: a.request_id,
    contractId: a.contract_id,
    contractName: a.contract_name,
    contractStatus: a.contract_status,
    externalRef: a.external_ref,
    notice: a.notice,
    answer: a.answer,
    status: a.status,
    error: a.error,
    likelyGrievance: a.likely_grievance,
    scope: a.scope,
    citations: a.citations.map((c) => ({
      document: c.document,
      page: c.page,
      endPage: c.end_page,
      article: c.article,
      section: c.section,
      quote: c.quote
    })),
    ...a.usage ? { usage: {
      inputTokens: a.usage.input_tokens,
      outputTokens: a.usage.output_tokens,
      cacheReadInputTokens: a.usage.cache_read_input_tokens,
      cacheCreationInputTokens: a.usage.cache_creation_input_tokens
    } } : {},
    ...a.cost_usd !== void 0 ? { costUsd: a.cost_usd } : {},
    ...a.latency_ms !== void 0 ? { latencyMs: a.latency_ms } : {},
    ...a.ttft_ms !== void 0 ? { timeToFirstTokenMs: a.ttft_ms } : {},
    ...a.model !== void 0 ? { model: a.model } : {},
    ...a.stop_reason !== void 0 ? { stopReason: a.stop_reason } : {}
  };
}
function mapSearch(value) {
  return parseResponse(search, value).results.map((h) => ({
    contractId: h.contract_id,
    contractName: h.contract,
    contractStatus: h.contract_status,
    notice: h.notice,
    document: h.document,
    documentId: h.doc_id,
    page: h.page,
    article: h.article,
    section: h.section,
    snippet: h.snippet
  }));
}

// components/contract-chat/server/plugins/wc-vendors/plugins/contract-chat-foray.ts
async function request(ctx, path, body, timeout = 3e4) {
  const base = forayBaseUrl(ctx.config.data?.baseUrl);
  let response;
  try {
    response = await ctx.http.fetch(`${base}/v1/${path}`, {
      method: body === void 0 ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${ctx.credential.value}`,
        Accept: "application/json",
        ...body === void 0 ? {} : { "Content-Type": "application/json" }
      },
      ...body === void 0 ? {} : { body: JSON.stringify(body) },
      timeoutMs: timeout
    });
  } catch (error) {
    if (isWcEndpointPolicyError(error) || isWcRateLimitError(error) || isMaintenanceModeError(error)) throw error;
    throw new ContractChatProviderError(502, "Could not reach Foray (connection failed or timed out).", "transport_error");
  }
  let data2;
  try {
    data2 = redactCredentialValue(await response.json(), ctx.credential.value);
  } catch {
    throw new ContractChatProviderError(502, `Foray returned invalid JSON (HTTP ${response.status}).`, "malformed_response");
  }
  const envelope = z3.object({
    request_id: z3.string().optional(),
    code: z3.string().optional(),
    error: z3.union([z3.string(), z3.object({ code: z3.string(), message: z3.string() })]).optional()
  }).safeParse(data2);
  if (!response.ok || envelope.success && envelope.data.error && !(data2 && typeof data2 === "object" && "status" in data2)) {
    const error = envelope.success ? envelope.data.error : void 0;
    const code = (envelope.success ? envelope.data.code : void 0) ?? (error && typeof error === "object" ? error.code : `http_${response.status}`);
    const detail = typeof error === "string" ? error : error?.message;
    const requestId = (envelope.success ? envelope.data.request_id : void 0) ?? response.headers.get("x-request-id") ?? void 0;
    throw new ContractChatProviderError(
      response.ok ? 502 : response.status,
      redactCredentialText(`Foray ${code}${requestId ? ` (request ${requestId})` : ""}: ${detail ?? `HTTP ${response.status}`}`, ctx.credential.value),
      redactCredentialText(code, ctx.credential.value),
      requestId ? redactCredentialText(requestId, ctx.credential.value) : void 0
    );
  }
  return data2;
}
registerWcVendorPlugin({
  id: "contract-chat-foray",
  name: "Contract Chat \u2014 Foray",
  description: "Foray contract catalog, chat, search, routing and feedback. Chat and routing are metered; questions are sent to Foray.",
  requiredComponent: "contract.chat.foray",
  service: "Foray Contract Chat",
  httpTransport: "webclient",
  endpointPolicy: {
    requiresAllowlist: true,
    defaultAllowedHosts: ["cba-service.foray-consulting.workers.dev"]
  },
  credential: {
    secretName: "required",
    setupGuidance: "Name an environment secret containing the Foray host bearer token (the raw token, without 'Bearer '). Never put the token in this configuration.",
    setupExample: "FORAY_CONTRACT_CHAT_TOKEN"
  },
  configFields: [{
    name: "baseUrl",
    label: "HTTPS base URL",
    type: "string",
    description: `Defaults to ${forayDefaultUrl}. Other hosts require a deployment destination-policy override.`
  }],
  validateConfig(data2) {
    try {
      forayBaseUrl(data2.baseUrl);
      return { valid: true };
    } catch {
      return { valid: false, errors: ["Foray requires an HTTPS base URL on port 443 without credentials, query or fragment."] };
    }
  },
  operations: {
    "service.test-connection": {
      description: "test Foray credentials using the free authenticated catalog",
      needsWritableDatabase: false,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.empty, effect: "read" },
      async run(ctx) {
        try {
          mapCatalog(await request(ctx, "contracts"));
          return { status: "connected", account: { id: "foray-contract-chat", type: "Authenticated catalog access" } };
        } catch (error) {
          if (!(error instanceof ContractChatProviderError)) throw error;
          return {
            status: error.status === 401 || error.status === 403 ? "misconfigured" : "unreachable",
            error: { message: error.message, code: error.code }
          };
        }
      }
    },
    "contract.chat.catalog": {
      description: "list accessible contracts (free)",
      needsWritableDatabase: false,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.empty, effect: "read" },
      async run(ctx) {
        return mapCatalog(await request(ctx, "contracts"));
      }
    },
    "contract.chat.ask": {
      description: "ask about a contract (metered AI call; sends conversation to Foray)",
      needsWritableDatabase: true,
      externalSideEffect: true,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.ask, effect: "write" },
      async run(ctx, input) {
        const args = validateAsk(input);
        return mapAnswer(await request(ctx, "chat", {
          contract_id: args.contractId,
          role: args.role,
          messages: args.messages,
          user_ref: args.userRef,
          session_ref: args.sessionRef,
          mode: args.mode ?? "whole",
          stream: false
        }, 18e4));
      }
    },
    "contract.chat.search": {
      description: "search published contract pages (free)",
      needsWritableDatabase: false,
      externalSideEffect: false,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.search, effect: "read" },
      async run(ctx, input) {
        const args = parseArgs(searchArgs, input);
        return mapSearch(await request(ctx, "search", { query: args.query, contract_ids: args.contractIds, limit: args.limit }));
      }
    },
    "contract.chat.route": {
      description: "suggest a contract for a question (metered AI call)",
      needsWritableDatabase: true,
      externalSideEffect: true,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.route, effect: "write" },
      async run(ctx, input) {
        const args = parseArgs(routeArgs, input);
        const { route } = parseResponse(z3.object({ route: z3.string().min(1) }), await request(ctx, "route", args));
        return route === "ask" || route === "none" ? { kind: route } : { kind: "contract", contractId: route };
      }
    },
    "contract.chat.feedback": {
      description: "record feedback for a Foray request (remote write)",
      needsWritableDatabase: true,
      externalSideEffect: true,
      cache: { mode: "uncached" },
      manualRun: { argsSchema: manualSchemas.feedback, effect: "write" },
      async run(ctx, input) {
        const args = parseArgs(feedbackArgs, input);
        parseResponse(z3.object({ ok: z3.literal(true) }), await request(ctx, "feedback", {
          request_id: args.requestId,
          rating: args.rating,
          comment: args.comment
        }));
        return { ok: true, persisted: true };
      }
    }
  }
});

// components/freeman/server/plugins/wc-vendors/plugins/sitespecific-freeman-authorization.ts
init_registry();
init_errors();
var FREEMAN_AUTHORIZATION_PLUGIN_ID = "sitespecific-freeman-authorization";
var FREEMAN_AUTHORIZATION_COMPONENT_ID = "sitespecific.freeman.authorization";
var REQUEST_TIMEOUT_MS = 15e3;
var REDACTED = "(redacted)";
var FreemanAuthorizationConfigurationError = class extends WcVendorError {
  constructor(message2) {
    super(503, message2);
    this.name = "FreemanAuthorizationConfigurationError";
  }
};
function readSettings(ctx) {
  const data2 = ctx.config.data && typeof ctx.config.data === "object" ? ctx.config.data : {};
  const url = typeof data2.authorizationUrl === "string" ? data2.authorizationUrl.trim() : "";
  if (!url) {
    throw new FreemanAuthorizationConfigurationError(
      `Freeman authorization connection '${ctx.config.name ?? ctx.config.id}' is missing: authorizationUrl.`
    );
  }
  return { url };
}
function credentialScrubber(token) {
  const candidates = /* @__PURE__ */ new Set([token, JSON.stringify(token).slice(1, -1)]);
  const ordered = Array.from(candidates).filter(Boolean).sort((a, b) => b.length - a.length);
  const text2 = (value) => {
    let scrubbed = value;
    for (const candidate of ordered) {
      scrubbed = scrubbed.split(candidate).join(REDACTED);
    }
    return scrubbed;
  };
  const deep = (value) => {
    if (typeof value === "string") return text2(value);
    if (Array.isArray(value)) return value.map(deep);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, nested]) => [
          text2(key),
          deep(nested)
        ])
      );
    }
    return value;
  };
  return { text: text2, deep: (value) => deep(value) };
}
async function fetchFreemanAuthorization(ctx, bearerToken) {
  const { url } = readSettings(ctx);
  const authenticated = bearerToken !== void 0;
  const scrub = credentialScrubber(bearerToken ?? "");
  let response;
  try {
    response = await ctx.http.fetch(url, {
      method: "GET",
      headers: authenticated ? { Authorization: `Bearer ${bearerToken}` } : void 0,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return {
      success: false,
      outcome: "network_error",
      error: scrub.text(
        timedOut ? `No answer within ${REQUEST_TIMEOUT_MS / 1e3}s` : error instanceof Error ? error.message : "Unknown network error"
      )
    };
  }
  if (!authenticated) {
    return response.status === 401 ? { success: true, outcome: "success", status: response.status } : {
      success: false,
      outcome: "unexpected_ping_status",
      status: response.status,
      error: `Expected HTTP 401 but received HTTP ${response.status}.`
    };
  }
  const rawBody = await response.text().catch(() => "");
  let parsed;
  try {
    parsed = scrub.deep(JSON.parse(rawBody));
  } catch {
    return {
      success: false,
      outcome: "malformed_response",
      status: response.status,
      error: "The Freeman authorization service returned malformed JSON."
    };
  }
  if (!response.ok) {
    return {
      success: false,
      outcome: "http_error",
      status: response.status,
      response: parsed,
      error: `The Freeman authorization service returned HTTP ${response.status}.`
    };
  }
  return {
    success: true,
    outcome: "success",
    status: response.status,
    response: parsed
  };
}
var operations = {
  "service.test-connection": {
    description: "check the Freeman authorization endpoint",
    needsWritableDatabase: false,
    manualRun: {
      argsSchema: {
        type: "object",
        properties: {},
        additionalProperties: false
      },
      effect: "read"
    },
    run: async (ctx, _args) => {
      if (!ctx.config.data || typeof ctx.config.data !== "object") {
        return { status: "misconfigured", error: { message: "Freeman authorization URL is not configured." } };
      }
      try {
        const result = await fetchFreemanAuthorization(ctx);
        return result.success ? { status: "connected" } : {
          status: "unreachable",
          error: { message: result.error ?? "Freeman authorization request failed." }
        };
      } catch (error) {
        if (error instanceof FreemanAuthorizationConfigurationError) {
          return {
            status: "misconfigured",
            error: { message: error.message }
          };
        }
        return {
          status: "unreachable",
          error: { message: error instanceof Error ? error.message : String(error) }
        };
      }
    }
  },
  "sitespecific.freeman.authorization.bearer": {
    description: "authorize a bearer token with Freeman",
    needsWritableDatabase: false,
    manualRun: {
      argsSchema: {
        type: "object",
        properties: {
          bearerCredential: {
            type: "string",
            title: "Bearer credential",
            minLength: 1,
            pattern: "\\S"
          }
        },
        required: ["bearerCredential"],
        additionalProperties: false
      },
      uiSchema: {
        bearerCredential: {
          "ui:widget": "password"
        }
      },
      effect: "read"
    },
    run: (ctx, args) => {
      const bearerToken = args.bearerCredential.trim();
      if (!bearerToken) {
        throw new WcVendorError(400, "Bearer credential is required.");
      }
      return fetchFreemanAuthorization(ctx, bearerToken);
    }
  }
};
var freemanAuthorizationVendorPlugin = {
  id: FREEMAN_AUTHORIZATION_PLUGIN_ID,
  httpTransport: "webclient",
  endpointPolicy: { requiresAllowlist: true, defaultAllowedHosts: ["*.freeman.com"] },
  name: "Freeman Bearer Authorization",
  description: "Bearer authorization service for Freeman integrations.",
  requiredComponent: FREEMAN_AUTHORIZATION_COMPONENT_ID,
  credential: {
    secretName: "none"
  },
  configFields: [
    {
      name: "authorizationUrl",
      label: "Bearer Authorization URL",
      type: "string",
      required: true
    }
  ],
  validateConfig(data2) {
    const url = typeof data2.authorizationUrl === "string" ? data2.authorizationUrl.trim() : "";
    if (!url) return { valid: true };
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return {
          valid: false,
          errors: [
            "Bearer Authorization URL must be an http or https URL."
          ]
        };
      }
    } catch {
      return {
        valid: false,
        errors: ["Bearer Authorization URL must be a valid absolute URL."]
      };
    }
    return { valid: true };
  },
  service: "Freeman Authorization",
  operations
};
registerWcVendorPlugin(freemanAuthorizationVendorPlugin);

// components/freeman/server/plugins/wc-vendors/plugins/sitespecific-freeman-edls-migrate.ts
init_registry();
init_errors();
import { randomBytes } from "crypto";
var FREEMAN_EDLS_MIGRATE_PLUGIN_ID = "sitespecific-freeman-edls-migrate";
var FREEMAN_EDLS_MIGRATE_COMPONENT_ID = "sitespecific.freeman.edls_migrate";
var FREEMAN_EDLS_MIGRATE_OPERATION = "sitespecific.freeman.edls.migrate";
var FREEMAN_EDLS_MIGRATE_RAWDATA_ACTION = "sirius_freeman_rawdata";
var FREEMAN_EDLS_FETCH_SHEETS_OPERATION = "sitespecific.freeman.edls.fetch_sheets";
var FREEMAN_EDLS_FETCH_SHEETS_ACTION = "sirius_freeman_edls_passport_export";
var FREEMAN_EDLS_MIGRATE_PING_ACTION = "sirius_service_ping";
var FREEMAN_EDLS_MIGRATE_TIMEOUT_MS = 15e3;
var FREEMAN_EDLS_CREDENTIAL_KEYS = [
  "accessToken",
  "employerToken"
];
var FREEMAN_EDLS_MIN_TOKEN_LENGTH = 8;
var FreemanEdlsConfigurationError = class extends WcVendorError {
  constructor(message2) {
    super(503, message2);
    this.name = "FreemanEdlsConfigurationError";
  }
};
function configData(ctx) {
  const data2 = ctx.config.data;
  return data2 && typeof data2 === "object" ? data2 : {};
}
function readSettings2(ctx) {
  const data2 = configData(ctx);
  const read = (key) => typeof data2[key] === "string" ? data2[key].trim() : "";
  const settings = {
    url: read("url"),
    accountId: read("accountId"),
    employerId: read("employerId")
  };
  const missing = Object.keys(settings).filter(
    (key) => !settings[key]
  );
  if (missing.length > 0) {
    throw new FreemanEdlsConfigurationError(
      `Freeman EDLS connection '${ctx.config.name ?? ctx.config.id}' is missing: ${missing.join(", ")}.`
    );
  }
  return settings;
}
function readCredential(ctx) {
  const secretName = ctx.credential.secretName ?? "(unnamed)";
  const shape = `a JSON object carrying ${FREEMAN_EDLS_CREDENTIAL_KEYS.join(" and ")}`;
  const raw = ctx.credential.value.trim();
  if (!raw) {
    throw new FreemanEdlsConfigurationError(
      `Freeman EDLS credential secret '${secretName}' is not set. Create it as ${shape}.`
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new FreemanEdlsConfigurationError(
      `Freeman EDLS credential secret '${secretName}' is not valid JSON. It must be ${shape}.`
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new FreemanEdlsConfigurationError(
      `Freeman EDLS credential secret '${secretName}' must be ${shape}.`
    );
  }
  const record = parsed;
  const missing = FREEMAN_EDLS_CREDENTIAL_KEYS.filter((key) => {
    const value = record[key];
    return typeof value !== "string" || value.trim() === "";
  });
  if (missing.length > 0) {
    throw new FreemanEdlsConfigurationError(
      `Freeman EDLS credential secret '${secretName}' is missing: ${missing.join(", ")}. It must be ${shape}.`
    );
  }
  const tooShort = FREEMAN_EDLS_CREDENTIAL_KEYS.filter(
    (key) => record[key].trim().length < FREEMAN_EDLS_MIN_TOKEN_LENGTH
  );
  if (tooShort.length > 0) {
    throw new FreemanEdlsConfigurationError(
      `Freeman EDLS credential secret '${secretName}' has an implausibly short value for: ${tooShort.join(", ")}. Each token must be at least ${FREEMAN_EDLS_MIN_TOKEN_LENGTH} characters.`
    );
  }
  return {
    accessToken: record.accessToken.trim(),
    employerToken: record.employerToken.trim()
  };
}
var REDACTED2 = "(redacted)";
function credentialScrubber2(secrets) {
  const candidates = /* @__PURE__ */ new Set();
  for (const secret of secrets) {
    if (!secret) continue;
    candidates.add(secret);
    candidates.add(JSON.stringify(secret).slice(1, -1));
  }
  const ordered = Array.from(candidates).sort((a, b) => b.length - a.length);
  const text2 = (value) => {
    let result = value;
    for (const secret of ordered) result = result.split(secret).join(REDACTED2);
    return result;
  };
  const deep = (value) => {
    if (typeof value === "string") return text2(value);
    if (Array.isArray(value)) return value.map(deep);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, nested]) => [
          text2(key),
          deep(nested)
        ])
      );
    }
    return value;
  };
  return { text: text2, deep: (value) => deep(value) };
}
function extractRemoteMessages(parsed) {
  if (Array.isArray(parsed)) {
    const strings = parsed.filter(
      (entry) => typeof entry === "string"
    );
    return strings.length > 0 ? strings : void 0;
  }
  if (parsed && typeof parsed === "object") {
    const messages = parsed.drupal_messages;
    if (Array.isArray(messages)) {
      const strings = messages.filter(
        (message2) => typeof message2 === "string"
      );
      return strings.length > 0 ? strings : void 0;
    }
  }
  return void 0;
}
function echoReturned(parsed, token) {
  if (!parsed || typeof parsed !== "object") return false;
  const data2 = parsed.data;
  if (!data2 || typeof data2 !== "object") return false;
  return Object.values(data2).some(
    (value) => value === token
  );
}
function fetchSheetsFilters(args) {
  const filters = {};
  if (args.start_date !== void 0) {
    const startDate = args.start_date.trim();
    if (!startDate) {
      throw new WcVendorError(400, "start_date must be a non-empty string.");
    }
    filters.start_date = startDate;
  }
  if (args.page !== void 0) {
    if (!Number.isInteger(args.page) || args.page < 0) {
      throw new WcVendorError(400, "page must be a non-negative integer.");
    }
    filters.page = String(args.page);
  }
  if (args.limit !== void 0) {
    if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 100) {
      throw new WcVendorError(
        400,
        "limit must be an integer between 1 and 100."
      );
    }
    filters.limit = String(args.limit);
  }
  const status2 = args.status === void 0 ? "lock" : args.status.trim();
  if (!status2) {
    throw new WcVendorError(400, "status must be a non-empty string.");
  }
  filters.status = status2;
  return filters;
}
async function performFreemanEdlsRequest(ctx, action, args, echoToken) {
  const started = Date.now();
  const timestamp = (/* @__PURE__ */ new Date()).toISOString();
  const settings = readSettings2(ctx);
  const credential = readCredential(ctx);
  const basic = Buffer.from(
    `${settings.accountId}:${credential.accessToken}`
  ).toString("base64");
  const scrub = credentialScrubber2([
    credential.accessToken,
    credential.employerToken,
    basic
  ]);
  const body = [action, ...args];
  const request2 = {
    url: settings.url,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${REDACTED2}`
    },
    authUser: settings.accountId,
    body: scrub.deep(body)
  };
  const base = { action, request: request2, timestamp };
  const echo = echoToken === void 0 ? void 0 : { sent: echoToken, returned: false };
  let response;
  try {
    response = await ctx.http.fetch(settings.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${basic}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(FREEMAN_EDLS_MIGRATE_TIMEOUT_MS)
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return {
      ...base,
      success: false,
      outcome: "network_error",
      echo,
      error: scrub.text(
        timedOut ? `No answer within ${FREEMAN_EDLS_MIGRATE_TIMEOUT_MS / 1e3}s` : error instanceof Error ? error.message : "Unknown error"
      ),
      durationMs: Date.now() - started
    };
  }
  const responseHeaders = {};
  response.headers.forEach((value, key) => {
    responseHeaders[scrub.text(key)] = scrub.text(value);
  });
  const responseDiagnostics = {
    status: response.status,
    statusText: scrub.text(response.statusText),
    headers: responseHeaders
  };
  const rawBody = scrub.text(await response.text().catch(() => ""));
  let parsed;
  let isJson = false;
  try {
    parsed = scrub.deep(JSON.parse(rawBody));
    isJson = true;
  } catch {
  }
  const remoteMessages = isJson ? extractRemoteMessages(parsed) : void 0;
  const common = {
    ...base,
    response: responseDiagnostics,
    data: isJson ? parsed : void 0,
    rawBody: isJson ? void 0 : rawBody,
    remoteMessages,
    echo: echo && isJson ? { sent: echo.sent, returned: echoReturned(parsed, echo.sent) } : echo,
    durationMs: Date.now() - started
  };
  if (!response.ok) {
    return {
      ...common,
      success: false,
      outcome: "http_error",
      error: remoteMessages?.length ? `HTTP ${response.status}: ${remoteMessages.join(" ")}` : `HTTP ${response.status} ${responseDiagnostics.statusText}`
    };
  }
  const envelopeSuccess = isJson && parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed.success : void 0;
  if (envelopeSuccess === true) {
    return { ...common, success: true, outcome: "success" };
  }
  if (envelopeSuccess === false) {
    return {
      ...common,
      success: false,
      outcome: "remote_failure",
      error: remoteMessages?.length ? `The legacy system reported a failure: ${remoteMessages.join(" ")}` : "The legacy system reported a failure."
    };
  }
  return {
    ...common,
    success: false,
    outcome: "unrecognized_response",
    error: "The legacy system answered HTTP 200 with a body that does not carry a success flag."
  };
}
var remoteOperations = {
  [FREEMAN_EDLS_MIGRATE_OPERATION]: {
    description: "read a page from the legacy Freeman EDLS system",
    needsWritableDatabase: false,
    run: (ctx, args) => performFreemanEdlsRequest(ctx, FREEMAN_EDLS_MIGRATE_RAWDATA_ACTION, [
      args.table,
      args.orderColumn,
      String(args.limit),
      String(args.offset)
    ])
  },
  [FREEMAN_EDLS_FETCH_SHEETS_OPERATION]: {
    description: "read Freeman EDLS sheets for data migration",
    needsWritableDatabase: false,
    manualRun: {
      argsSchema: {
        type: "object",
        properties: {
          start_date: {
            type: "string",
            minLength: 1,
            description: "Date and time in any format accepted by PHP strtotime()."
          },
          page: {
            type: "integer",
            minimum: 0
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 100
          },
          status: {
            type: "string",
            minLength: 1,
            default: "lock"
          }
        },
        additionalProperties: false
      },
      effect: "read"
    },
    run: (ctx, args) => {
      const settings = readSettings2(ctx);
      const credential = readCredential(ctx);
      return performFreemanEdlsRequest(
        ctx,
        FREEMAN_EDLS_FETCH_SHEETS_ACTION,
        [
          settings.employerId,
          credential.employerToken,
          JSON.stringify(fetchSheetsFilters(args))
        ]
      );
    }
  }
};
var freemanEdlsMigrateVendorPlugin = {
  id: FREEMAN_EDLS_MIGRATE_PLUGIN_ID,
  httpTransport: "webclient",
  endpointPolicy: { requiresAllowlist: true, defaultAllowedHosts: ["*.freeman.com"] },
  name: "Freeman EDLS Migration",
  description: "Connection to Freeman's legacy EDLS system for staging historical sheets.",
  requiredComponent: FREEMAN_EDLS_MIGRATE_COMPONENT_ID,
  credential: {
    secretName: "required",
    setupGuidance: "Enter the environment-secret name here, not a token or JSON value. The value stored in that secret must be a JSON object containing both Freeman EDLS tokens:",
    setupExample: '{"accessToken":"<access-token>","employerToken":"<employer-token>"}'
  },
  configFields: [
    {
      name: "url",
      label: "Service URL",
      type: "string",
      required: true
    },
    {
      name: "accountId",
      label: "Account ID",
      type: "string",
      required: true
    },
    {
      name: "employerId",
      label: "Employer ID",
      type: "string",
      required: true
    }
  ],
  validateConfig(data2) {
    const url = typeof data2.url === "string" ? data2.url.trim() : "";
    if (!url) return { valid: true };
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return {
          valid: false,
          errors: ["Service URL must be an http or https URL."]
        };
      }
    } catch {
      return {
        valid: false,
        errors: ["Service URL must be a valid absolute URL."]
      };
    }
    return { valid: true };
  },
  service: "Freeman EDLS",
  operations: {
    ...remoteOperations,
    "service.test-connection": {
      description: "test the legacy Freeman EDLS connection",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      async run(ctx) {
        try {
          const token = randomBytes(8).toString("hex");
          const result = await performFreemanEdlsRequest(
            ctx,
            FREEMAN_EDLS_MIGRATE_PING_ACTION,
            [token],
            token
          );
          if (result.success && result.echo?.returned) {
            const settings = readSettings2(ctx);
            return {
              connected: true,
              account: {
                id: `${settings.accountId} @ ${new URL(settings.url).hostname}`,
                capabilities: [
                  {
                    label: `Ping answered and echoed payload in ${result.durationMs}ms`,
                    enabled: true
                  }
                ]
              }
            };
          }
          return {
            connected: false,
            error: {
              message: result.error ?? (result.success ? "The legacy service answered but did not echo the ping payload." : "The legacy Freeman EDLS service did not answer the ping."),
              code: result.response ? String(result.response.status) : void 0
            }
          };
        } catch (error) {
          if (error instanceof FreemanEdlsConfigurationError) {
            return {
              connected: false,
              error: { message: error.message }
            };
          }
          throw error;
        }
      }
    }
  }
};
registerWcVendorPlugin(freemanEdlsMigrateVendorPlugin);

// server/plugins/wc-vendors/index.ts
init_core();
init_logger();
init_registry();
init_endpoint_policy();
init_types();
import { z as z4 } from "zod";

// server/modules/ledger/payment-gateway-definition.ts
var PAYMENT_GATEWAY_OPERATIONS = [
  "payments.customer.create",
  "payments.customer.retrieve",
  "payments.customer.details",
  "payments.setup-session.create",
  "payments.payment-method.attach",
  "payments.payment-method.summary",
  "payments.payment-method.details",
  "payments.payment-method.detach"
];
function isPaymentGatewayPlugin(plugin) {
  return PAYMENT_GATEWAY_OPERATIONS.every(
    (name) => plugin.operations[name] !== void 0
  );
}

// server/plugins/wc-vendors/index.ts
init_btu_cardcheck();
init_env_registry();
init_registry();

// server/plugins/wc-vendors/plugins/stripe.ts
init_registry();
import Stripe from "stripe";
function client(ctx) {
  return new Stripe(ctx.credential.value, {
    httpClient: Stripe.createFetchHttpClient((url, init) => ctx.http.fetch(String(url), init))
  });
}
function configData2(ctx) {
  const data2 = ctx.config.data;
  return data2 && typeof data2 === "object" ? data2 : {};
}
function dashboardBaseUrl(ctx) {
  return ctx.credential.value.startsWith("sk_test_") ? "https://dashboard.stripe.com/test" : "https://dashboard.stripe.com";
}
var GatewaySetupError = class extends Error {
  constructor(message2) {
    super(message2);
    this.statusCode = 400;
    this.name = "GatewaySetupError";
  }
};
var STRIPE_PAYMENT_TYPES = [
  { id: "card", name: "Credit/Debit Card", description: "Accept Visa, Mastercard, Amex, and other cards", setupEligible: true },
  { id: "us_bank_account", name: "US Bank Account (ACH)", description: "ACH direct debit payments", setupEligible: true },
  { id: "cashapp", name: "Cash App Pay", description: "Accept payments via Cash App", setupEligible: true },
  { id: "paypal", name: "PayPal", description: "Accept payments via PayPal", setupEligible: false },
  { id: "link", name: "Link", description: "Stripe's one-click payment method", setupEligible: true },
  { id: "affirm", name: "Affirm", description: "Buy now, pay later with Affirm", setupEligible: false },
  { id: "afterpay_clearpay", name: "Afterpay / Clearpay", description: "Buy now, pay later", setupEligible: false },
  { id: "klarna", name: "Klarna", description: "Buy now, pay later with Klarna", setupEligible: false },
  { id: "alipay", name: "Alipay", description: "Popular payment method in China", setupEligible: false },
  { id: "wechat_pay", name: "WeChat Pay", description: "Popular payment method in China", setupEligible: false },
  { id: "ideal", name: "iDEAL", description: "Popular payment method in Netherlands", setupEligible: false },
  { id: "sepa_debit", name: "SEPA Direct Debit", description: "European bank debits", setupEligible: true },
  { id: "bancontact", name: "Bancontact", description: "Popular payment method in Belgium", setupEligible: false },
  { id: "giropay", name: "Giropay", description: "Popular payment method in Germany", setupEligible: false },
  { id: "eps", name: "EPS", description: "Popular payment method in Austria", setupEligible: false },
  { id: "p24", name: "Przelewy24", description: "Popular payment method in Poland", setupEligible: false },
  { id: "blik", name: "BLIK", description: "Mobile payment method in Poland", setupEligible: false },
  { id: "acss_debit", name: "ACSS Debit", description: "Pre-authorized debit in Canada", setupEligible: true },
  { id: "au_becs_debit", name: "BECS Direct Debit", description: "Direct debit in Australia", setupEligible: true },
  { id: "bacs_debit", name: "Bacs Direct Debit", description: "Direct debit in UK", setupEligible: true },
  { id: "fpx", name: "FPX", description: "Online banking in Malaysia", setupEligible: false },
  { id: "grabpay", name: "GrabPay", description: "Popular digital wallet in Southeast Asia", setupEligible: false },
  { id: "paynow", name: "PayNow", description: "Real-time payment in Singapore", setupEligible: false },
  { id: "promptpay", name: "PromptPay", description: "Real-time payment in Thailand", setupEligible: false },
  { id: "pix", name: "Pix", description: "Instant payment method in Brazil", setupEligible: false },
  { id: "boleto", name: "Boleto", description: "Cash-based voucher payment in Brazil", setupEligible: false },
  { id: "oxxo", name: "OXXO", description: "Cash-based voucher payment in Mexico", setupEligible: false },
  { id: "konbini", name: "Konbini", description: "Cash payment at convenience stores in Japan", setupEligible: false },
  { id: "customer_balance", name: "Customer Balance", description: "Use customer account balance", setupEligible: false },
  { id: "sofort", name: "Sofort", description: "Bank redirect in Europe (deprecated, use Klarna)", setupEligible: false }
];
var SETUP_ELIGIBLE_TYPE_IDS = new Set(
  STRIPE_PAYMENT_TYPES.filter((t) => t.setupEligible).map((t) => t.id)
);
var stripeWcVendorPlugin = {
  id: "stripe",
  httpTransport: "webclient",
  name: "Stripe",
  description: "Stripe payment gateway. Each configuration names the secret that holds the Stripe API credentials.",
  requiredComponent: "ledger.stripe",
  addComponentId: "stripe:StripeAddPaymentMethod",
  credential: {
    secretName: "required",
    setupGuidance: "The named secret must contain one Stripe secret API key, for example sk_test_<your-key> or sk_live_<your-key>."
  },
  // The publishable key the browser needs to load Stripe Elements. Stored in
  // the config's `data` json (no schema change). Required: there is no env
  // fallback anymore, so a Stripe config without it cannot collect a card.
  configFields: [
    {
      name: "publishableKey",
      label: "Publishable Key",
      type: "string",
      required: true
    }
  ],
  // Presence of the publishable key is enforced generically (configFields
  // `required`); here we add the Stripe-specific format check. A test/live key
  // always starts with `pk_`, never the secret `sk_`/`rk_` prefixes.
  validateConfig(data2) {
    const key = typeof data2.publishableKey === "string" ? data2.publishableKey.trim() : "";
    if (key && !key.startsWith("pk_")) {
      return {
        valid: false,
        errors: ['Publishable Key must start with "pk_".']
      };
    }
    return { valid: true };
  },
  // Catalog of Stripe payment method types the editor offers (defined at module
  // scope so the setup flow can share the `setupEligible` markers).
  supportedPaymentTypes: STRIPE_PAYMENT_TYPES,
  // Stripe as the maintenance guard and the web client framework name it.
  // Declaring it is what puts every operation below on the framework.
  service: "Stripe",
  operations: {
    "service.test-connection": {
      description: "test connection",
      // Nothing is recorded, and an operator diagnosing a credential on a
      // read-only connection is exactly who needs this to still work.
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      async run(ctx) {
        try {
          const c = client(ctx);
          const account = await c.accounts.retrieve();
          const balance = await c.balance.retrieve();
          return {
            connected: true,
            account: {
              id: account.id,
              email: account.email,
              country: account.country,
              defaultCurrency: account.default_currency,
              type: account.type,
              capabilities: [
                { label: "Charges Enabled", enabled: !!account.charges_enabled },
                { label: "Payouts Enabled", enabled: !!account.payouts_enabled },
                { label: "Details Submitted", enabled: !!account.details_submitted }
              ]
            },
            balances: [
              ...balance.available.map((b) => ({
                label: "Available",
                amount: b.amount,
                currency: b.currency
              })),
              ...balance.pending.map((b) => ({
                label: "Pending",
                amount: b.amount,
                currency: b.currency
              }))
            ],
            testMode: ctx.credential.value.startsWith("sk_test_")
          };
        } catch (error) {
          return {
            connected: false,
            error: {
              message: error.message || "Failed to connect to Stripe",
              type: error.type,
              code: error.code
            }
          };
        }
      }
    },
    "payments.customer.create": {
      description: "create a customer",
      // A customer created at Stripe and not written down here is created
      // again on the next request, leaving an orphan behind each time.
      needsWritableDatabase: true,
      async run(ctx, input) {
        const customer = await client(ctx).customers.create({
          name: input.name,
          metadata: input.metadata ?? {}
        });
        return { customerRef: customer.id };
      }
    },
    "payments.customer.retrieve": {
      description: "check a customer still exists",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            customerRef: {
              type: "string",
              title: "Customer reference",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["customerRef"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(ctx, { customerRef }) {
        try {
          const customer = await client(ctx).customers.retrieve(customerRef);
          return { exists: !customer.deleted };
        } catch (error) {
          if (error.code === "resource_missing") {
            return { exists: false };
          }
          throw error;
        }
      }
    },
    "payments.customer.details": {
      description: "read customer details",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            customerRef: {
              type: "string",
              title: "Customer reference",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["customerRef"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(ctx, { customerRef }) {
        const customer = await client(ctx).customers.retrieve(
          customerRef
        );
        if (customer.deleted) {
          const err = new Error("Customer has been deleted at Stripe");
          err.code = "resource_missing";
          throw err;
        }
        const c = customer;
        return {
          id: c.id,
          name: c.name ?? null,
          email: c.email ?? null,
          created: c.created ?? null,
          currency: c.currency ?? null,
          balance: c.balance ?? null,
          delinquent: c.delinquent ?? null,
          providerUrl: `${dashboardBaseUrl(ctx)}/customers/${c.id}`
        };
      }
    },
    "payments.setup-session.create": {
      description: "start collecting a payment method",
      // This opens a flow that ends in a stored payment method. Letting
      // somebody type their card details knowing the result cannot be saved
      // wastes their time and leaves a dangling SetupIntent at Stripe.
      needsWritableDatabase: true,
      async run(ctx, args) {
        const data2 = configData2(ctx);
        const configured = Array.isArray(data2.paymentTypes) ? data2.paymentTypes : ["card", "us_bank_account"];
        const ineligible = configured.filter((t) => !SETUP_ELIGIBLE_TYPE_IDS.has(t));
        if (ineligible.length > 0) {
          throw new GatewaySetupError(
            `These payment types can't be saved as a reusable payment method: ${ineligible.join(", ")}. Edit the gateway configuration and keep a card or bank account type.`
          );
        }
        if (configured.length === 0) {
          throw new GatewaySetupError(
            "This gateway has no payment types that can be saved as a reusable payment method. Edit the gateway configuration and enable a card or bank account type."
          );
        }
        const paymentTypes = configured;
        const setupIntent = await client(ctx).setupIntents.create({
          customer: args.customerRef,
          payment_method_types: paymentTypes
        });
        const publishableKey = typeof data2.publishableKey === "string" ? data2.publishableKey : "";
        return {
          clientSecret: setupIntent.client_secret ?? "",
          publicConfig: {
            publishableKey,
            paymentTypes
          }
        };
      }
    },
    "payments.payment-method.attach": {
      description: "attach a payment method",
      // The method is attached at Stripe and then recorded here; an attach
      // that cannot be recorded is a method nobody can ever use or remove.
      needsWritableDatabase: true,
      async run(ctx, args) {
        await client(ctx).paymentMethods.attach(args.methodToken, {
          customer: args.customerRef
        });
      }
    },
    "payments.payment-method.summary": {
      description: "read a payment method summary",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            methodRef: {
              type: "string",
              title: "Payment method reference",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["methodRef"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(ctx, { methodRef }) {
        const pm = await client(ctx).paymentMethods.retrieve(methodRef);
        return {
          type: pm.type,
          card: pm.card ? {
            brand: pm.card.brand,
            last4: pm.card.last4,
            expMonth: pm.card.exp_month,
            expYear: pm.card.exp_year
          } : null,
          us_bank_account: pm.us_bank_account ? {
            bank_name: pm.us_bank_account.bank_name,
            last4: pm.us_bank_account.last4,
            account_holder_type: pm.us_bank_account.account_holder_type,
            account_type: pm.us_bank_account.account_type
          } : null,
          billing_details: pm.billing_details
        };
      }
    },
    "payments.payment-method.details": {
      description: "read payment method details",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            methodRef: {
              type: "string",
              title: "Payment method reference",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["methodRef"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(ctx, { methodRef }) {
        const pm = await client(ctx).paymentMethods.retrieve(methodRef);
        return {
          paymentMethod: pm,
          providerUrl: `${dashboardBaseUrl(ctx)}/payment_methods/${pm.id}`
        };
      }
    },
    "payments.payment-method.detach": {
      description: "remove a payment method",
      // Detaching at Stripe without deleting the row here leaves a stored
      // method pointing at nothing, which the list then reports as missing.
      needsWritableDatabase: true,
      async run(ctx, { methodRef }) {
        await client(ctx).paymentMethods.detach(methodRef);
      }
    }
  }
};
registerWcVendorPlugin(stripeWcVendorPlugin);

// server/plugins/wc-vendors/plugins/dummy.ts
init_registry();
import { randomBytes as randomBytes2 } from "crypto";
var DUMMY_METHOD_PREFIX = "dummy_pm_";
var ALLOWED_TOKEN_KEYS = ["brand", "last4", "expMonth", "expYear"];
var ALLOWED_BRANDS = [
  "visa",
  "mastercard",
  "amex",
  "discover",
  "diners",
  "jcb",
  "card"
];
function decodeMethodRef(methodRef) {
  if (typeof methodRef !== "string" || !methodRef.startsWith(DUMMY_METHOD_PREFIX)) {
    throw new Error("Malformed dummy payment-method reference");
  }
  const encoded = methodRef.slice(DUMMY_METHOD_PREFIX.length);
  if (encoded.length === 0 || encoded.length > 512) {
    throw new Error("Malformed dummy payment-method reference");
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  } catch {
    throw new Error("Malformed dummy payment-method reference");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Malformed dummy payment-method reference");
  }
  const obj = parsed;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_TOKEN_KEYS.includes(key)) {
      throw new Error("Dummy payment-method reference has unexpected fields");
    }
  }
  const { brand, last4, expMonth, expYear } = obj;
  if (typeof brand !== "string" || !ALLOWED_BRANDS.includes(brand)) {
    throw new Error("Dummy payment-method reference has an invalid brand");
  }
  if (typeof last4 !== "string" || !/^\d{4}$/.test(last4)) {
    throw new Error("Dummy payment-method reference has an invalid last4");
  }
  if (typeof expMonth !== "number" || !Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) {
    throw new Error("Dummy payment-method reference has an invalid expiry month");
  }
  if (typeof expYear !== "number" || !Number.isInteger(expYear) || expYear < 2e3 || expYear > 2100) {
    throw new Error("Dummy payment-method reference has an invalid expiry year");
  }
  return { brand, last4, expMonth, expYear };
}
var dummyWcVendorPlugin = {
  id: "dummy",
  name: "Dummy (Testing)",
  description: "A fake payment gateway for testing the full payment lifecycle without a real provider. Stores only the card brand, expiry, and last 4 digits.",
  requiredComponent: "ledger.dummy_gateway",
  addComponentId: "dummy:DummyAddPaymentMethod",
  credential: { secretName: "none" },
  supportedPaymentTypes: [
    {
      id: "card",
      name: "Credit/Debit Card",
      description: "Hand-typed test card (no real charges are made)"
    }
  ],
  // No `service`: there is no outside system here. Every answer below is
  // synthesized in this process, so there is no call to refuse during
  // maintenance and nothing to count on the web client figures. Naming a
  // vendor would put a service the site does not talk to into the one list the
  // maintenance guard and the framework share.
  //
  // `needsWritableDatabase` is still declared on each operation, because it
  // describes the operation rather than the transport, and it becomes live the
  // moment a plugin of this shape does name a service.
  operations: {
    "service.test-connection": {
      description: "test connection",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      async run() {
        return {
          connected: true,
          account: {
            id: "dummy_account",
            type: "test",
            defaultCurrency: "usd",
            capabilities: [{ label: "Test Mode", enabled: true }]
          },
          testMode: true
        };
      }
    },
    "payments.customer.create": {
      description: "create a customer",
      needsWritableDatabase: true,
      async run() {
        return { customerRef: `dummy_cus_${randomBytes2(8).toString("hex")}` };
      }
    },
    "payments.customer.retrieve": {
      description: "check a customer still exists",
      needsWritableDatabase: false,
      async run() {
        return { exists: true };
      }
    },
    "payments.customer.details": {
      description: "read customer details",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            customerRef: {
              type: "string",
              title: "Customer reference",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["customerRef"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(_ctx, { customerRef }) {
        return {
          id: customerRef,
          name: null,
          email: null,
          created: Math.floor(Date.now() / 1e3),
          currency: "usd",
          balance: 0,
          delinquent: false
        };
      }
    },
    "payments.setup-session.create": {
      description: "start collecting a payment method",
      needsWritableDatabase: true,
      async run() {
        return {
          clientSecret: `dummy_setup_${randomBytes2(8).toString("hex")}`,
          publicConfig: { gateway: "dummy" }
        };
      }
    },
    "payments.payment-method.attach": {
      description: "attach a payment method",
      needsWritableDatabase: true,
      async run(_ctx, args) {
        decodeMethodRef(args.methodToken);
      }
    },
    "payments.payment-method.summary": {
      description: "read a payment method summary",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            methodRef: {
              type: "string",
              title: "Payment method reference",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["methodRef"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(_ctx, { methodRef }) {
        const card = decodeMethodRef(methodRef);
        return {
          type: "card",
          card: {
            brand: card.brand,
            last4: card.last4,
            expMonth: card.expMonth,
            expYear: card.expYear
          },
          billing_details: { name: null, email: null }
        };
      }
    },
    "payments.payment-method.details": {
      description: "read payment method details",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            methodRef: {
              type: "string",
              title: "Payment method reference",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["methodRef"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(_ctx, { methodRef }) {
        const card = decodeMethodRef(methodRef);
        return {
          paymentMethod: {
            id: methodRef,
            type: "card",
            card: {
              brand: card.brand,
              last4: card.last4,
              exp_month: card.expMonth,
              exp_year: card.expYear
            }
          }
        };
      }
    },
    "payments.payment-method.detach": {
      description: "remove a payment method",
      needsWritableDatabase: true,
      async run() {
      }
    }
  }
};
registerWcVendorPlugin(dummyWcVendorPlugin);

// server/plugins/wc-vendors/index.ts
init_sitespecific_t631();

// server/plugins/wc-vendors/plugins/postal.ts
init_registry();

// server/services/comm/providers/postal/index.ts
function buildCanonicalAddress(address) {
  const parts = [
    address.addressLine1.trim().toUpperCase(),
    address.addressLine2?.trim().toUpperCase() || "",
    address.city.trim().toUpperCase(),
    address.state.trim().toUpperCase(),
    address.zip.trim().toUpperCase(),
    address.country.trim().toUpperCase()
  ].filter(Boolean);
  return parts.join("|");
}

// server/plugins/wc-vendors/plugins/postal.ts
function configData3(ctx) {
  return ctx.config.data && typeof ctx.config.data === "object" ? ctx.config.data : {};
}
function configuredReturnAddress(ctx) {
  const candidate = configData3(ctx).defaultReturnAddress;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return void 0;
  return candidate;
}
function authHeader(apiKey) {
  return {
    Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`,
    "Content-Type": "application/json"
  };
}
function isDeliverable(value) {
  return value === "deliverable" || value === "deliverable_unnecessary_unit" || value === "deliverable_incorrect_unit" || value === "deliverable_missing_unit";
}
function withoutRecipient(result) {
  const stripped = { ...result };
  if (stripped.normalizedAddress) {
    const { name: _name, company: _company, ...rest } = stripped.normalizedAddress;
    stripped.normalizedAddress = rest;
  }
  if (stripped.rawResponse && typeof stripped.rawResponse === "object") {
    const { recipient: _recipient, ...rest } = stripped.rawResponse;
    stripped.rawResponse = rest;
  }
  return stripped;
}
async function cachedLobVerify(ctx, address) {
  const result = await lobVerify(ctx, address);
  if (result.rawResponse === void 0 || result.error) {
    return {
      answered: false,
      value: result,
      error: result.error || "The provider answered without a Lob response"
    };
  }
  return {
    answered: true,
    value: withoutRecipient(result)
  };
}
async function lobVerify(ctx, address) {
  const key = ctx.credential.value;
  if (!key) return { valid: false, deliverable: false, error: "Lob credential is not configured" };
  const response = await ctx.http.fetch("https://api.lob.com/v1/us_verifications", {
    method: "POST",
    headers: authHeader(key),
    body: JSON.stringify({
      recipient: address.name,
      primary_line: address.addressLine1,
      secondary_line: address.addressLine2 || "",
      city: address.city,
      state: address.state,
      zip_code: address.zip
    })
  });
  const data2 = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      valid: false,
      deliverable: false,
      error: `Lob API error: ${response.status} - ${JSON.stringify(data2)}`,
      rawResponse: data2
    };
  }
  if (typeof data2.valid_address !== "boolean" || typeof data2.deliverability !== "string") {
    return {
      valid: false,
      deliverable: false,
      error: "Lob answered without a complete verification result",
      rawResponse: data2
    };
  }
  const components = data2.components || {};
  const analysis = data2.deliverability_analysis || {};
  const hasComponents = components.city && components.state && components.zip_code;
  const normalizedAddress = hasComponents ? {
    name: address.name,
    company: address.company,
    addressLine1: data2.primary_line,
    addressLine2: data2.secondary_line || void 0,
    city: components.city,
    state: components.state,
    zip: components.zip_code + (components.zip_code_plus_4 ? `-${components.zip_code_plus_4}` : ""),
    country: "US"
  } : { ...address };
  const testMode = key.startsWith("test_");
  const hasOriginalFields = Boolean(
    address.addressLine1 && address.city && address.state && address.zip
  );
  const testModeValid = testMode && hasOriginalFields;
  return {
    valid: data2.valid_address === true || testModeValid,
    deliverable: isDeliverable(data2.deliverability) || testModeValid,
    canonicalAddress: buildCanonicalAddress(normalizedAddress),
    normalizedAddress,
    deliverabilityAnalysis: {
      dpvMatchCode: analysis.dpv_match_code,
      dpvFootnotes: analysis.dpv_footnotes,
      dpvCmra: analysis.dpv_cmra,
      dpvVacant: analysis.dpv_vacant,
      dpvActive: analysis.dpv_active,
      lacsLinkCode: analysis.lacs_link_code,
      lacsLinkIndicator: analysis.lacs_link_indicator,
      suiteReturnCode: analysis.suite_return_code,
      primaryNumber: components.primary_number,
      streetPredirection: components.street_predirection,
      streetName: components.street_name,
      streetSuffix: components.street_suffix,
      streetPostdirection: components.street_postdirection,
      secondaryDesignator: components.secondary_designator,
      secondaryNumber: components.secondary_number,
      pmbDesignator: components.pmb_designator,
      pmbNumber: components.pmb_number,
      extraSecondaryDesignator: components.extra_secondary_designator,
      extraSecondaryNumber: components.extra_secondary_number,
      city: components.city,
      state: components.state,
      zipCode: components.zip_code,
      zipCodePlus4: components.zip_code_plus_4,
      zipCodeType: components.zip_code_type,
      deliveryPointBarcode: components.delivery_point_barcode,
      addressType: components.address_type,
      recordType: components.record_type,
      defaultBuildingAddress: components.default_building_address,
      county: components.county,
      countyFips: components.county_fips,
      carrierRoute: components.carrier_route,
      carrierRouteType: components.carrier_route_type,
      latitude: components.latitude,
      longitude: components.longitude
    },
    rawResponse: data2
  };
}
async function lobSend(ctx, params) {
  const key = ctx.credential.value;
  if (!key) return { success: false, error: "Lob credential is not configured" };
  const options = params.options;
  const letterData = {
    description: params.description || "Letter",
    to: {
      name: params.to.name,
      company: params.to.company,
      address_line1: params.to.addressLine1,
      address_line2: params.to.addressLine2,
      address_city: params.to.city,
      address_state: params.to.state,
      address_zip: params.to.zip,
      address_country: params.to.country || "US"
    },
    from: {
      name: params.from.name,
      company: params.from.company,
      address_line1: params.from.addressLine1,
      address_line2: params.from.addressLine2,
      address_city: params.from.city,
      address_state: params.from.state,
      address_zip: params.from.zip,
      address_country: params.from.country || "US"
    },
    color: options?.color || false,
    double_sided: options?.doubleSided || false,
    mail_type: options?.mailType || "usps_first_class",
    use_type: options?.useType || "operational"
  };
  if (options?.extraService) letterData.extra_service = options.extraService;
  if (options?.returnEnvelope !== void 0) letterData.return_envelope = options.returnEnvelope;
  if (options?.perforatedPage !== void 0) letterData.perforated_page = options.perforatedPage;
  if (options?.customEnvelope) letterData.custom_envelope = options.customEnvelope;
  if (params.templateId) {
    letterData.template_id = params.templateId;
    if (params.mergeVariables) letterData.merge_variables = params.mergeVariables;
  } else if (params.file) {
    letterData.file = params.file;
  }
  if (params.metadata) letterData.metadata = params.metadata;
  const response = await ctx.http.fetch("https://api.lob.com/v1/letters", {
    method: "POST",
    headers: authHeader(key),
    body: JSON.stringify(letterData)
  });
  const data2 = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      success: false,
      error: `Lob API error: ${response.status} - ${JSON.stringify(data2)}`
    };
  }
  return {
    success: true,
    letterId: data2.id,
    status: "created",
    expectedDeliveryDate: data2.expected_delivery_date ? new Date(data2.expected_delivery_date) : void 0,
    trackingNumber: data2.tracking_number || void 0,
    carrier: data2.carrier,
    details: {
      vendorConfigId: ctx.config.id,
      url: data2.url,
      dateCreated: data2.date_created,
      sendDate: data2.send_date,
      thumbnails: data2.thumbnails
    }
  };
}
async function lobStatus(ctx, letterId) {
  const key = ctx.credential.value;
  if (!key) throw new Error("Lob credential is not configured");
  const response = await ctx.http.fetch(`https://api.lob.com/v1/letters/${encodeURIComponent(letterId)}`, {
    headers: authHeader(key)
  });
  const data2 = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Lob API error: ${response.status} - ${JSON.stringify(data2)}`);
  const trackingEvents = (data2.tracking_events || []).map((event) => ({
    id: event.id,
    type: event.type,
    name: event.name,
    time: new Date(event.time),
    location: event.location,
    details: JSON.stringify(event.details)
  }));
  return {
    status: data2.deleted ? "cancelled" : trackingEvents.length ? trackingEvents[trackingEvents.length - 1].type : "processing",
    trackingEvents
  };
}
async function lobTest(ctx) {
  const key = ctx.credential.value;
  if (!key.trim()) {
    return {
      status: "misconfigured",
      error: { message: "Lob credential is not configured" }
    };
  }
  return {
    status: "unsupported",
    error: {
      message: "Lob has no non-destructive connection probe; address verification sends a POST and is not used for testing."
    }
  };
}
var LOB_POSTAL_PLUGIN_ID = "lob";
var LOCAL_POSTAL_PLUGIN_ID = "local-postal";
var lobWcVendorPlugin = {
  id: LOB_POSTAL_PLUGIN_ID,
  httpTransport: "webclient",
  name: "Lob",
  description: "Lob postal mail and address verification.",
  credential: {
    secretName: "required",
    setupGuidance: "The named secret must contain a Lob API key (test_... or live_...)."
  },
  service: "Lob",
  configFields: [
    {
      name: "webhookSecretName",
      label: "Webhook Signing Secret Name",
      type: "string",
      description: "Environment secret name containing the Lob webhook signing secret, not the API key. Callbacks are refused without it. Never use the debugger's public 'secret' value."
    }
  ],
  operations: {
    "service.test-connection": {
      description: "test connection",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      run: (ctx) => lobTest(ctx)
    },
    "communications.postal.address.verify": {
      description: "verify a postal address",
      needsWritableDatabase: true,
      cache: {
        mode: "cached",
        freshFor: 180 * 24 * 60 * 60 * 1e3,
        failureRememberedFor: 5 * 60 * 1e3,
        requestKey: (address) => buildCanonicalAddress(address)
      },
      run: cachedLobVerify
    },
    "communications.postal.send": {
      description: "send a postal letter",
      needsWritableDatabase: true,
      run: (ctx, params) => lobSend(ctx, params)
    },
    "communications.postal.letter.status": {
      description: "poll letter status",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            letterId: {
              type: "string",
              title: "Letter ID",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["letterId"],
          additionalProperties: false
        },
        effect: "read"
      },
      run: (ctx, { letterId }) => lobStatus(ctx, letterId)
    },
    "communications.postal.letter.cancel": {
      description: "cancel a postal letter",
      needsWritableDatabase: true,
      run: async (ctx, { letterId }) => {
        const key = ctx.credential.value;
        if (!key) return { success: false, error: "Lob credential is not configured" };
        const response = await ctx.http.fetch(`https://api.lob.com/v1/letters/${encodeURIComponent(letterId)}`, {
          method: "DELETE",
          headers: authHeader(key)
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          return { success: false, error: `Lob API error: ${response.status} - ${JSON.stringify(error)}` };
        }
        return { success: true };
      }
    },
    "communications.postal.template.list": {
      description: "list postal templates",
      needsWritableDatabase: false,
      run: async (ctx) => {
        const key = ctx.credential.value;
        if (!key) return [];
        const response = await ctx.http.fetch("https://api.lob.com/v1/templates?limit=100", {
          headers: authHeader(key)
        });
        const data2 = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(`Lob API error: ${response.status} - ${JSON.stringify(data2)}`);
        return (data2.data || []).map((template) => ({
          id: template.id,
          description: template.description || "Untitled Template",
          dateCreated: new Date(template.date_created),
          dateModified: new Date(template.date_modified),
          metadata: template.metadata
        }));
      }
    },
    "communications.postal.return-address.default": {
      description: "read the default postal return address",
      needsWritableDatabase: false,
      run: async (ctx) => configuredReturnAddress(ctx)
    }
  }
};
function localVerify(address) {
  if (!address.addressLine1 || !address.city || !address.state || !address.zip || !address.country) {
    return { valid: false, deliverable: false, error: "Missing required address fields" };
  }
  if (!/^\d{5}(-\d{4})?$/.test(address.zip)) {
    return { valid: false, deliverable: false, error: "Invalid ZIP code format (expected 5 digits or 5+4)" };
  }
  if (!/^[A-Z]{2}$/i.test(address.state)) {
    return { valid: false, deliverable: false, error: "Invalid state format (expected 2-letter state code)" };
  }
  const normalizedAddress = {
    ...address,
    addressLine1: address.addressLine1.trim().toUpperCase(),
    addressLine2: address.addressLine2?.trim().toUpperCase(),
    city: address.city.trim().toUpperCase(),
    state: address.state.trim().toUpperCase(),
    zip: address.zip.trim(),
    country: address.country.trim().toUpperCase()
  };
  return {
    valid: true,
    deliverable: true,
    canonicalAddress: buildCanonicalAddress(normalizedAddress),
    normalizedAddress,
    deliverabilityAnalysis: {
      dpvMatchCode: "Y",
      city: normalizedAddress.city,
      state: normalizedAddress.state,
      zipCode: normalizedAddress.zip.substring(0, 5),
      zipCodePlus4: normalizedAddress.zip.length > 5 ? normalizedAddress.zip.substring(6) : void 0,
      addressType: "residential"
    }
  };
}
var localWcVendorPlugin = {
  id: LOCAL_POSTAL_PLUGIN_ID,
  name: "Local Postal (Testing Only)",
  description: "In-process postal provider for testing; no mail is sent.",
  credential: { secretName: "none" },
  singleton: true,
  operations: {
    "service.test-connection": {
      description: "test connection",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      run: async () => ({
        connected: true,
        testMode: true,
        account: { id: "local-postal", type: "test" }
      })
    },
    "communications.postal.address.verify": {
      description: "verify a postal address",
      needsWritableDatabase: false,
      run: async (_ctx, address) => localVerify(address)
    },
    "communications.postal.template.list": {
      description: "list postal templates",
      needsWritableDatabase: false,
      run: async () => []
    },
    "communications.postal.return-address.default": {
      description: "read the default postal return address",
      needsWritableDatabase: false,
      run: async (ctx) => configuredReturnAddress(ctx)
    }
  }
};
registerWcVendorPlugin(lobWcVendorPlugin);
registerWcVendorPlugin(localWcVendorPlugin);

// server/plugins/wc-vendors/plugins/email.ts
init_registry();
var SENDGRID_EMAIL_PLUGIN_ID = "sendgrid";
var LOCAL_EMAIL_PLUGIN_ID = "local-email";
var LEGACY_LOCAL_EMAIL_PLUGIN_ID = "local";
var EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
function configData4(ctx) {
  return ctx.config.data ?? {};
}
function configuredFrom(ctx) {
  const data2 = configData4(ctx);
  return typeof data2.defaultFromEmail === "string" && data2.defaultFromEmail.trim() ? {
    email: data2.defaultFromEmail.trim(),
    name: typeof data2.defaultFromName === "string" && data2.defaultFromName.trim() ? data2.defaultFromName.trim() : void 0
  } : void 0;
}
function validateEmail(email) {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) return { valid: false, error: "Email address is required" };
  if (!EMAIL_REGEX.test(trimmed)) {
    return { valid: false, error: "Invalid email address format" };
  }
  const [localPart, domain] = trimmed.split("@");
  if (!domain || !domain.includes(".")) {
    return { valid: false, error: "Email domain must include a TLD" };
  }
  if (localPart.length > 64 || trimmed.length > 254) {
    return { valid: false, error: "Email address is too long" };
  }
  return { valid: true, formatted: trimmed };
}
function sendGridKey(ctx) {
  const key = ctx.credential.value.trim();
  if (!key) {
    throw new Error("SendGrid credential secret is not configured");
  }
  if (!key.startsWith("SG.")) {
    throw new Error("SendGrid credential is malformed");
  }
  return key;
}
async function testSendGridConnection(ctx) {
  let key;
  try {
    key = sendGridKey(ctx);
  } catch (error) {
    return {
      status: "misconfigured",
      error: {
        message: error instanceof Error ? error.message : "SendGrid credential is not configured."
      }
    };
  }
  try {
    const response = await ctx.http.fetch("https://api.sendgrid.com/v3/user/profile", {
      headers: { Authorization: `Bearer ${key}` }
    });
    if (response.ok) return { status: "connected" };
    if (response.status === 401 || response.status === 403) {
      return {
        status: "misconfigured",
        error: { message: `SendGrid rejected the credential (HTTP ${response.status}).` }
      };
    }
    return {
      status: "unreachable",
      error: { message: `SendGrid profile probe returned HTTP ${response.status}.` }
    };
  } catch (error) {
    return {
      status: "unreachable",
      error: {
        message: error instanceof Error ? error.message : "SendGrid profile probe failed."
      }
    };
  }
}
async function sendGridEmail(ctx, args) {
  const from = args.from ?? configuredFrom(ctx);
  if (!from) {
    return {
      success: false,
      error: "No from address specified and no default from address configured"
    };
  }
  const key = sendGridKey(ctx);
  const recipients = Array.isArray(args.to) ? args.to : [args.to];
  const message2 = {
    to: recipients.map((recipient) => ({
      email: recipient.email,
      name: recipient.name
    })),
    from: { email: from.email, name: from.name },
    subject: args.subject
  };
  if (args.text) message2.text = args.text;
  if (args.html) message2.html = args.html;
  if (args.replyTo) message2.replyTo = args.replyTo;
  if (args.cc?.length) message2.cc = args.cc;
  if (args.bcc?.length) message2.bcc = args.bcc;
  if (args.statusCallbackUrl) {
    message2.custom_args = { callback_url: args.statusCallbackUrl };
  }
  try {
    const content = [
      ...args.text ? [{ type: "text/plain", value: args.text }] : [],
      ...args.html ? [{ type: "text/html", value: args.html }] : []
    ];
    const response = await ctx.http.fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        personalizations: [{
          to: message2.to,
          ...args.cc?.length ? { cc: args.cc } : {},
          ...args.bcc?.length ? { bcc: args.bcc } : {}
        }],
        from: message2.from,
        subject: args.subject,
        content,
        ...args.replyTo ? { reply_to: args.replyTo } : {},
        ...message2.custom_args ? { custom_args: message2.custom_args } : {}
      })
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => void 0);
      return { success: false, error: failure?.errors?.[0]?.message ?? `SendGrid returned HTTP ${response.status}` };
    }
    return {
      success: true,
      messageId: response.headers.get("x-message-id") ?? void 0,
      status: "sent",
      details: { statusCode: response.status, vendorConfigId: ctx.config.id }
    };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.body?.errors?.[0]?.message || error?.message || "Failed to send email",
      details: {
        errorCode: error?.code,
        response: error?.response?.body
      }
    };
  }
}
var commonOperations = {
  "communications.email.validate": {
    description: "validate an email address",
    needsWritableDatabase: false,
    manualRun: {
      argsSchema: {
        type: "object",
        properties: { email: { type: "string", format: "email" } },
        required: ["email"],
        additionalProperties: false
      },
      effect: "read"
    },
    async run(_ctx, args) {
      return validateEmail(args.email);
    }
  },
  "communications.email.sender.default": {
    description: "read the configured default sender",
    needsWritableDatabase: false,
    manualRun: {
      argsSchema: { type: "object", properties: {}, additionalProperties: false },
      effect: "read"
    },
    async run(ctx, _args) {
      return configuredFrom(ctx);
    }
  }
};
var sendGridOperations = {
  ...commonOperations,
  "communications.email.send": {
    description: "send an email",
    needsWritableDatabase: true,
    async run(ctx, args) {
      return sendGridEmail(ctx, args);
    }
  },
  "service.test-connection": {
    description: "test the SendGrid connection",
    needsWritableDatabase: false,
    manualRun: {
      argsSchema: { type: "object", properties: {}, additionalProperties: false },
      effect: "read"
    },
    async run(ctx, _args) {
      return testSendGridConnection(ctx);
    }
  },
  "communications.email.configuration.read": {
    description: "read SendGrid configuration",
    needsWritableDatabase: false,
    async run(ctx, _args) {
      try {
        const key = sendGridKey(ctx);
        const from = configuredFrom(ctx);
        return {
          connected: true,
          provider: "sendgrid",
          apiKeyConfigured: true,
          apiKeyMasked: `${key.substring(0, 8)}...${key.substring(key.length - 4)}`,
          defaultFromEmail: from?.email,
          defaultFromName: from?.name
        };
      } catch (error) {
        return {
          connected: false,
          provider: "sendgrid",
          error: error?.message || "SendGrid not configured"
        };
      }
    }
  }
};
var localOperations = {
  ...commonOperations,
  "service.test-connection": {
    description: "test the local email provider",
    needsWritableDatabase: false,
    manualRun: {
      argsSchema: { type: "object", properties: {}, additionalProperties: false },
      effect: "read"
    },
    async run(_ctx, _args) {
      return {
        status: "connected"
      };
    }
  },
  "communications.email.configuration.read": {
    description: "read local email configuration",
    needsWritableDatabase: false,
    async run(ctx, _args) {
      const from = configuredFrom(ctx);
      return {
        connected: true,
        provider: "local",
        capabilities: ["email-validation"],
        defaultFromEmail: from?.email,
        defaultFromName: from?.name
      };
    }
  }
};
var sendGridPlugin = {
  id: SENDGRID_EMAIL_PLUGIN_ID,
  httpTransport: "webclient",
  name: "SendGrid Email",
  description: "Send email through SendGrid.",
  credential: {
    secretName: "required",
    setupGuidance: "Name the secret containing the SendGrid API key. The secret value is never stored in plugin configuration."
  },
  configFields: [
    {
      name: "webhookPublicKey",
      label: "Webhook Verification Public Key",
      type: "string",
      description: "Base64 public key from SendGrid's Signed Event Webhook settings. Callbacks are refused without it."
    },
    {
      name: "defaultFromEmail",
      label: "Default From Email",
      type: "string",
      description: "Sender address used when a message does not provide one."
    },
    {
      name: "defaultFromName",
      label: "Default From Name",
      type: "string"
    }
  ],
  validateConfig(data2) {
    const email = typeof data2.defaultFromEmail === "string" ? data2.defaultFromEmail.trim() : "";
    if (email && !validateEmail(email).valid) {
      return { valid: false, errors: ["Default From Email must be a valid email address."] };
    }
    return { valid: true };
  },
  service: "SendGrid",
  operations: sendGridOperations
};
var localPlugin = {
  id: LOCAL_EMAIL_PLUGIN_ID,
  name: "Local Email",
  description: "Validate email locally without an external delivery service.",
  credential: { secretName: "none" },
  configFields: [
    {
      name: "defaultFromEmail",
      label: "Default From Email",
      type: "string"
    },
    {
      name: "defaultFromName",
      label: "Default From Name",
      type: "string"
    }
  ],
  validateConfig(data2) {
    const email = typeof data2.defaultFromEmail === "string" ? data2.defaultFromEmail.trim() : "";
    if (email && !validateEmail(email).valid) {
      return { valid: false, errors: ["Default From Email must be a valid email address."] };
    }
    return { valid: true };
  },
  operations: localOperations
};
registerWcVendorPlugin(sendGridPlugin);
registerWcVendorPlugin(localPlugin);
registerWcVendorPlugin({
  ...localPlugin,
  id: LEGACY_LOCAL_EMAIL_PLUGIN_ID
});

// server/plugins/wc-vendors/plugins/sms-twilio.ts
import twilio from "twilio";

// server/services/webclient/twilio-http.ts
import RequestClient from "twilio/lib/base/RequestClient.js";
var WcTwilioHttpClient = class extends RequestClient {
  constructor(http) {
    super();
    this.http = http;
  }
  async request(opts) {
    const url = new URL(opts.uri);
    const append = (target, values) => {
      for (const [key, value2] of Object.entries(values ?? {})) {
        if (value2 === void 0 || value2 === null) continue;
        for (const item of Array.isArray(value2) ? value2 : [value2]) {
          target.append(key, String(item));
        }
      }
    };
    append(url.searchParams, opts.params);
    const headers = new Headers(opts.headers);
    headers.set("Authorization", opts.authStrategy ? await opts.authStrategy.getAuthString() : `Basic ${Buffer.from(`${opts.username ?? ""}:${opts.password ?? ""}`).toString("base64")}`);
    let body;
    if (opts.data !== void 0 && opts.data !== null) {
      if (headers.get("content-type")?.includes("application/json")) {
        body = JSON.stringify(opts.data);
      } else {
        const form = new URLSearchParams();
        append(form, opts.data);
        body = form.toString();
        headers.set("Content-Type", "application/x-www-form-urlencoded");
      }
    }
    const response = await this.http.fetch(url, {
      method: opts.method,
      headers,
      body,
      ...opts.timeout ? { signal: AbortSignal.timeout(opts.timeout) } : {}
    });
    const text2 = await response.text();
    let value = text2;
    try {
      value = JSON.parse(text2);
    } catch {
    }
    const answer2 = {
      statusCode: response.status,
      body: value,
      headers: Object.fromEntries(response.headers),
      toString() {
        return "HTTP " + this.statusCode + " " + this.body;
      }
    };
    this.lastResponse = answer2;
    return answer2;
  }
};

// server/plugins/wc-vendors/plugins/sms-twilio.ts
init_registry();
import { parsePhoneNumber } from "libphonenumber-js";
init_phone_validation_settings();
var DAY_MS = 24 * 60 * 60 * 1e3;
function data(ctx) {
  return ctx.config.data && typeof ctx.config.data === "object" ? ctx.config.data : {};
}
function accountSid(ctx) {
  return typeof data(ctx).accountSid === "string" ? data(ctx).accountSid.trim() : "";
}
function fromNumber(ctx) {
  return typeof data(ctx).fromNumber === "string" ? data(ctx).fromNumber.trim() : "";
}
function client2(ctx) {
  const sid = accountSid(ctx);
  if (!sid) throw new Error("Twilio account SID is not configured");
  if (!ctx.credential.value) throw new Error("Twilio auth token is not configured");
  return twilio(sid, ctx.credential.value, { httpClient: new WcTwilioHttpClient(ctx.http) });
}
var twilioSmsPlugin = {
  id: "twilio",
  httpTransport: "webclient",
  name: "Twilio SMS",
  description: "Twilio SMS delivery. The account SID and sending number are configuration values; the named secret contains the auth token.",
  credential: {
    secretName: "required",
    setupGuidance: "The named secret must contain the Twilio auth token. Account SID and the Twilio sending phone number are entered as configuration values."
  },
  configFields: [
    {
      name: "accountSid",
      label: "Twilio Account SID",
      type: "string",
      required: true
    },
    {
      name: "fromNumber",
      label: "Twilio From Number",
      type: "string",
      required: true
    }
  ],
  validateConfig(config) {
    const sid = typeof config.accountSid === "string" ? config.accountSid.trim() : "";
    const from = typeof config.fromNumber === "string" ? config.fromNumber.trim() : "";
    const errors = [];
    if (sid && !sid.startsWith("AC")) {
      errors.push('Twilio Account SID must start with "AC".');
    }
    if (from && !from.startsWith("+")) {
      errors.push("Twilio From Number must be an E.164 phone number.");
    }
    return errors.length ? { valid: false, errors } : { valid: true };
  },
  service: "Twilio",
  operations: {
    "service.test-connection": {
      description: "test Twilio connection",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      async run(ctx) {
        try {
          const accounts = await client2(ctx).api.accounts.list({ limit: 1 });
          const account = accounts[0];
          if (!account) {
            return {
              connected: false,
              error: { message: "No Twilio account found" }
            };
          }
          return {
            connected: true,
            account: {
              id: account.sid,
              type: account.status
            },
            testMode: false
          };
        } catch (error) {
          return {
            connected: false,
            error: {
              message: error?.message || "Failed to connect to Twilio",
              code: error?.code ? String(error.code) : void 0
            }
          };
        }
      }
    },
    "communications.sms.configuration.read": {
      description: "read Twilio account configuration",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {},
          additionalProperties: false
        },
        effect: "read"
      },
      async run(ctx) {
        const accounts = await client2(ctx).api.accounts.list({ limit: 1 });
        const account = accounts[0];
        return {
          connected: !!account,
          accountSid: account?.sid ?? accountSid(ctx),
          accountName: account?.friendlyName,
          configuredPhoneNumber: fromNumber(ctx),
          defaultFromNumber: fromNumber(ctx)
        };
      }
    },
    "communications.phone.validate": {
      description: "look up a phone number with Twilio",
      needsWritableDatabase: true,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            phoneNumber: {
              type: "string",
              title: "Phone number",
              minLength: 1,
              pattern: "\\S"
            }
          },
          required: ["phoneNumber"],
          additionalProperties: false
        },
        effect: "read"
      },
      cache: {
        mode: "cached",
        freshFor: async () => revalidateAfterDays(await getPhoneValidationSettings()) * DAY_MS,
        failureRememberedFor: 5 * 60 * 1e3,
        requestKey: ({ phoneNumber }) => phoneNumber
      },
      async run(ctx, { phoneNumber }) {
        let parsed;
        try {
          parsed = parsePhoneNumber(phoneNumber, "US");
        } catch {
          parsed = void 0;
        }
        if (!parsed || !parsed.isValid()) {
          return {
            answered: false,
            value: { valid: false, error: "Invalid phone number format." },
            error: "Phone number was rejected locally before the provider lookup"
          };
        }
        const e164 = parsed.format("E.164");
        const result = await client2(ctx).lookups.v2.phoneNumbers(e164).fetch({
          fields: "line_type_intelligence"
        });
        if (typeof result.valid !== "boolean") {
          return {
            answered: false,
            error: "Provider answered without a validity result"
          };
        }
        const lineType = result.lineTypeIntelligence?.type?.toLowerCase();
        const value = {
          valid: result.valid,
          formatted: result.phoneNumber,
          countryCode: result.countryCode,
          nationalNumber: parsed.nationalNumber,
          type: result.lineTypeIntelligence?.type,
          carrier: result.lineTypeIntelligence?.carrierName,
          smsPossible: lineType !== "landline" && lineType !== "unknown",
          voicePossible: lineType !== "unknown"
        };
        if (value.valid && result.lineTypeIntelligence === void 0) {
          return {
            answered: false,
            error: "Provider answered without line-type intelligence"
          };
        }
        return { answered: true, value };
      }
    },
    "communications.sms.send": {
      description: "send an SMS with Twilio",
      needsWritableDatabase: true,
      async run(ctx, params) {
        const from = params.from || fromNumber(ctx);
        if (!from) return { success: false, error: "No Twilio from phone number configured" };
        try {
          const messageParams = {
            to: params.to,
            from,
            body: params.body
          };
          if (params.statusCallbackUrl) {
            messageParams.statusCallback = params.statusCallbackUrl;
          }
          const message2 = await client2(ctx).messages.create(messageParams);
          return {
            success: true,
            messageId: message2.sid,
            status: message2.status,
            details: {
              dateSent: message2.dateSent,
              direction: message2.direction
            }
          };
        } catch (error) {
          return {
            success: false,
            error: error?.message || "Failed to send SMS",
            details: {
              code: error?.code,
              moreInfo: error?.moreInfo
            }
          };
        }
      }
    },
    "communications.phone.list": {
      description: "list Twilio phone numbers",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {},
          additionalProperties: false
        },
        effect: "read"
      },
      async run(ctx) {
        const numbers = await client2(ctx).incomingPhoneNumbers.list({ limit: 50 });
        return numbers.map((number) => ({
          sid: number.sid,
          phoneNumber: number.phoneNumber,
          friendlyName: number.friendlyName,
          capabilities: {
            sms: !!number.capabilities?.sms,
            voice: !!number.capabilities?.voice,
            mms: !!number.capabilities?.mms
          }
        }));
      }
    }
  }
};
registerWcVendorPlugin(twilioSmsPlugin);

// server/plugins/wc-vendors/plugins/sms-local.ts
init_registry();
import { parsePhoneNumber as parsePhoneNumber2 } from "libphonenumber-js";
var localSmsPlugin = {
  id: "sms-local",
  name: "Local SMS",
  description: "Local SMS provider for phone-number validation; it does not deliver messages.",
  credential: { secretName: "none" },
  operations: {
    "service.test-connection": {
      description: "test local SMS provider",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      async run() {
        return {
          connected: true,
          account: { id: "sms-local", type: "local" }
        };
      }
    },
    "communications.phone.validate": {
      description: "validate a phone number locally",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: { phoneNumber: { type: "string", minLength: 1 } },
          required: ["phoneNumber"],
          additionalProperties: false
        },
        effect: "read"
      },
      async run(_ctx, { phoneNumber }) {
        const parsed = parsePhoneNumber2(phoneNumber, "US");
        if (!parsed || !parsed.isValid()) {
          return { valid: false, error: "Invalid phone number format." };
        }
        return {
          valid: true,
          formatted: parsed.format("E.164"),
          countryCode: parsed.country,
          nationalNumber: parsed.nationalNumber,
          type: parsed.getType() || "unknown",
          smsPossible: true,
          voicePossible: true
        };
      }
    }
  }
};
registerWcVendorPlugin(localSmsPlugin);

// server/plugins/wc-vendors/index.ts
init_google_geocoding();

// server/plugins/wc-vendors/plugins/openstates.ts
init_env_registry();

// server/services/civic-types.ts
var CivicApiError = class extends Error {
  constructor(message2, statusCode, apiErrorCode) {
    super(message2);
    this.statusCode = statusCode;
    this.apiErrorCode = apiErrorCode;
    this.name = "CivicApiError";
  }
};

// server/plugins/wc-vendors/plugins/openstates.ts
init_registry();
init_credential_redaction();
var OPENSTATES_PLUGIN_ID = "openstates";
var OPENSTATES_LOOKUP_OPERATION = "civic.legislator.lookup";
registerEnvironmentVariables([{
  name: "OPEN_STATES_API_KEY",
  description: "Legacy OpenStates key available for an OpenStates connection.",
  secret: true,
  category: "sitespecific.btu.political",
  changeTakesEffect: "immediate"
}]);
function classifyLevel(orgClassification, divisionId, title) {
  if (orgClassification === "government" || divisionId.includes("/cd:")) return "federal";
  if (/^ocd-division\/country:us\/state:\w+$/.test(divisionId)) {
    const lowerTitle = title.toLowerCase();
    return lowerTitle.includes("senator") || lowerTitle.includes("representative") ? "federal" : "state";
  }
  if (divisionId.includes("/sldl:") || divisionId.includes("/sldu:")) return "state";
  if (divisionId.includes("/place:") || divisionId.includes("/county:")) return "local";
  if (["legislature", "upper", "lower"].includes(orgClassification) && divisionId.includes("/state:")) {
    return "state";
  }
  return "other";
}
function parseResponse2(data2) {
  const officials = [];
  for (const person of data2.results ?? []) {
    const role = person.current_role;
    if (!role) continue;
    const divisionId = role.division_id || "";
    const title = role.title || "";
    const district = role.district || "";
    const jurisdiction = person.jurisdiction?.name || "";
    const phones = Array.from(new Set(
      (person.offices ?? []).map((office) => office.voice).filter(Boolean)
    ));
    const emails = Array.from(new Set([
      person.email,
      ...(person.offices ?? []).map((office) => office.email)
    ].filter(Boolean)));
    officials.push({
      name: person.name || "Unknown",
      officeName: district ? `${title}, District ${district} - ${jurisdiction}`.trim() : `${title} - ${jurisdiction}`.trim(),
      level: classifyLevel(role.org_classification || "", divisionId, title),
      division: jurisdiction,
      party: person.party?.[0]?.name || null,
      phones,
      emails,
      photoUrl: person.image || null,
      urls: (person.links ?? []).flatMap((link) => link.url ? [link.url] : []),
      channels: [],
      ocdDivisionId: divisionId
    });
  }
  return officials;
}
async function lookupLegislators(ctx, args) {
  const params = new URLSearchParams({
    lat: String(args.lat),
    lng: String(args.lng),
    apikey: ctx.credential.value
  });
  let response;
  try {
    response = await ctx.http.fetch(`https://v3.openstates.org/people.geo?${params}`);
  } catch (error) {
    throw new CivicApiError(
      redactCredentialText(
        error instanceof Error ? error.message : String(error),
        ctx.credential.value
      ),
      502
    );
  }
  if (!response.ok) {
    let errorBody;
    try {
      errorBody = redactCredentialText(
        await response.text(),
        ctx.credential.value
      );
    } catch (error) {
      throw new CivicApiError(
        redactCredentialText(
          error instanceof Error ? error.message : String(error),
          ctx.credential.value
        ),
        response.status
      );
    }
    if (response.status === 429) {
      throw new CivicApiError(
        "Open States API rate limit exceeded. Please try again later.",
        429
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new CivicApiError(
        "Open States API key is invalid or unauthorized.",
        403
      );
    }
    throw new CivicApiError(
      `Open States API error (${response.status}): ${errorBody}`,
      response.status
    );
  }
  let data2;
  try {
    data2 = redactCredentialValue(
      await response.json(),
      ctx.credential.value
    );
  } catch {
    throw new CivicApiError("Open States returned a response that is not valid JSON.", 502);
  }
  return parseResponse2(data2);
}
registerWcVendorPlugin({
  id: OPENSTATES_PLUGIN_ID,
  httpTransport: "webclient",
  name: "OpenStates",
  description: "Looks up state legislators by geographic coordinates.",
  requiredComponent: "sitespecific.btu.political",
  credential: {
    secretName: "required",
    setupGuidance: "Name a secret containing an OpenStates API v3 key.",
    setupExample: "OPEN_STATES_API_KEY"
  },
  service: "OpenStates",
  operations: {
    "service.test-connection": {
      description: "test the OpenStates connection",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      run: async (ctx) => ctx.credential.value.trim() ? { status: "unsupported", error: { message: "OpenStates has no non-destructive credential-only probe." } } : { status: "misconfigured", error: { message: "OpenStates API key is not configured." } }
    },
    [OPENSTATES_LOOKUP_OPERATION]: {
      description: "look up state legislators",
      needsWritableDatabase: true,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            lat: { type: "number", minimum: -90, maximum: 90 },
            lng: { type: "number", minimum: -180, maximum: 180 }
          },
          required: ["lat", "lng"],
          additionalProperties: false
        },
        effect: "read"
      },
      cache: { mode: "uncached" },
      run: lookupLegislators
    }
  }
});

// server/plugins/wc-vendors/plugins/census-geocoder.ts
init_registry();
var DAY_MS2 = 24 * 60 * 60 * 1e3;
var CENSUS_GEOCODER_PLUGIN_ID = "census-geocoder";
var CENSUS_DISTRICT_OPERATION = "civic.district.lookup";
function censusDistrictsRequestKey(args) {
  return `${args.lat.toFixed(5)},${args.lng.toFixed(5)}`;
}
function extractDistricts(data2) {
  const geos = data2.result?.geographies;
  if (!geos) return null;
  let state = "";
  let cd = "";
  let sldu = "";
  let sldl = "";
  for (const [layerName, results] of Object.entries(geos)) {
    if (!results?.length) continue;
    const geo = results[0];
    if (geo.STATE && !state) state = geo.STATE;
    const lowerLayer = layerName.toLowerCase();
    if (lowerLayer.includes("congressional")) {
      cd = geo.CD || geo.BASENAME || cd;
    }
    if (lowerLayer.includes("state legislative") && lowerLayer.includes("upper") || lowerLayer.includes("sldu")) {
      sldu = geo.SLDU || geo.BASENAME || "";
    }
    if (lowerLayer.includes("state legislative") && lowerLayer.includes("lower") || lowerLayer.includes("sldl")) {
      sldl = geo.SLDL || geo.BASENAME || "";
    }
  }
  if (!state || !cd && !sldu && !sldl) return null;
  return { state, cd, sldu, sldl, districtKey: `${state}|${cd}|${sldu}|${sldl}` };
}
async function lookupDistricts(ctx, args) {
  const url = `https://geocoding.geo.census.gov/geocoder/geographies/coordinates?x=${args.lng}&y=${args.lat}&benchmark=Public_AR_Current&vintage=Current_Current&layers=all&format=json`;
  const response = await ctx.http.fetch(url, { signal: AbortSignal.timeout(15e3) });
  if (!response.ok) {
    return {
      answered: false,
      error: `Census Geocoder returned ${response.status}`
    };
  }
  const data2 = await response.json();
  return { answered: true, value: extractDistricts(data2) };
}
registerWcVendorPlugin({
  id: CENSUS_GEOCODER_PLUGIN_ID,
  httpTransport: "webclient",
  name: "US Census Geocoder",
  description: "Looks up current electoral districts for geographic coordinates.",
  requiredComponent: "sitespecific.btu.political",
  credential: { secretName: "none" },
  service: "Census",
  operations: {
    "service.test-connection": {
      description: "test the Census Geocoder connection",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: { type: "object", properties: {}, additionalProperties: false },
        effect: "read"
      },
      run: async () => ({
        status: "unsupported",
        error: { message: "Census Geocoder has no credential or non-destructive connection probe." }
      })
    },
    [CENSUS_DISTRICT_OPERATION]: {
      description: "look up census districts",
      needsWritableDatabase: false,
      manualRun: {
        argsSchema: {
          type: "object",
          properties: {
            lat: { type: "number", minimum: -90, maximum: 90 },
            lng: { type: "number", minimum: -180, maximum: 180 }
          },
          required: ["lat", "lng"],
          additionalProperties: false
        },
        effect: "read"
      },
      cache: {
        mode: "cached",
        freshFor: 90 * DAY_MS2,
        failureRememberedFor: 5 * 60 * 1e3,
        requestKey: censusDistrictsRequestKey
      },
      run: lookupDistricts
    }
  }
});

// server/plugins/wc-vendors/index.ts
var kindRegistered = false;
var ASSIGNED_OPERATIONS_DESCRIPTION = "Used only when application code requests any eligible configuration for an operation. Manual runs and explicitly selected configurations are not restricted by this list.";
function assignedOperationsField(choices) {
  return {
    name: "operations",
    label: "Assigned operations",
    description: ASSIGNED_OPERATIONS_DESCRIPTION,
    type: "string",
    multiple: true,
    options: { choices }
  };
}
function registerWcVendorPluginKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "wc-vendors",
    registry: wcVendorRegistry,
    label: "Webclient Vendors",
    description: "Outside systems this site calls through the web client framework (e.g. Stripe). Each configuration names the secret that holds its API credentials.",
    // No kind-wide component gate, deliberately. A webclient vendor is any
    // outside system this site calls, so the kind cannot belong to one
    // domain's component: a site with the ledger switched off may still call
    // vendors that have nothing to do with payments. Gating is per-plugin
    // instead — each plugin declares its own `requiredComponent` (Stripe wants
    // `ledger.stripe`), and the routes below enforce it on the resolved
    // plugin. This mirrors the `web-service` kind, the other component-neutral
    // kind. Do not reintroduce a gate here or in the generic config router.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.id.localeCompare(b.id),
    // Decoration happens only after the generic manifest route's kind and
    // per-plugin gates. Do not put deployment settings in public catalogs.
    decorateEntries: (entries) => entries.map((entry) => {
      const plugin = wcVendorRegistry.get(entry.id);
      return {
        ...entry,
        effectiveDestinationPolicy: describeVendorDestinationPolicy(
          plugin,
          (id) => wcVendorRegistry.has(id)
        )
      };
    }),
    // Delegate provider-specific config validation (e.g. Stripe's `pk_`
    // publishable-key prefix) to the plugin. The generic create/update path
    // already enforces required per-plugin fields from `configFields`; this
    // covers format checks beyond presence.
    validateConfig: (plugin, config) => {
      const vendor = plugin;
      const data2 = config ?? {};
      const secretName = typeof data2.secretName === "string" ? data2.secretName.trim() : "";
      if (vendor.credential.secretName === "required" && !secretName) {
        return { valid: false, errors: ["Secret Name is required."] };
      }
      if (data2.operations !== void 0) {
        if (!Array.isArray(data2.operations) || data2.operations.some(
          (operation) => typeof operation !== "string" || !operation.trim()
        )) {
          return {
            valid: false,
            errors: ["Assigned operations must be a list of operation IDs."]
          };
        }
        const supported = new Set(Object.keys(vendor.operations));
        const unsupported = data2.operations.filter(
          (operation) => typeof operation === "string" && !supported.has(operation)
        );
        if (unsupported.length > 0) {
          return {
            valid: false,
            errors: [
              `Unsupported operation assignment(s) for "${vendor.name}": ${unsupported.join(", ")}. Supported: ${Array.from(supported).join(", ") || "(none)"}.`
            ]
          };
        }
      }
      const paymentCatalog = vendor.supportedPaymentTypes ?? [];
      const eligiblePaymentTypes = paymentCatalog.filter(
        (option) => option.setupEligible !== false
      );
      if (isPaymentGatewayPlugin(vendor) && eligiblePaymentTypes.length > 0) {
        if (!Array.isArray(data2.paymentTypes) || data2.paymentTypes.length === 0 || data2.paymentTypes.some(
          (paymentType) => typeof paymentType !== "string" || !paymentType.trim()
        )) {
          return {
            valid: false,
            errors: ["Accepted Payment Types requires at least one payment type."]
          };
        }
        const knownIds = new Set(paymentCatalog.map((option) => option.id));
        const unknown = data2.paymentTypes.filter(
          (paymentType) => typeof paymentType === "string" && !knownIds.has(paymentType)
        );
        if (unknown.length > 0) {
          return {
            valid: false,
            errors: [`Unknown payment type(s): ${unknown.join(", ")}.`]
          };
        }
        const ineligibleIds = new Set(
          paymentCatalog.filter((option) => option.setupEligible === false).map((option) => option.id)
        );
        const ineligible = data2.paymentTypes.filter(
          (paymentType) => typeof paymentType === "string" && ineligibleIds.has(paymentType)
        );
        if (ineligible.length > 0) {
          return {
            valid: false,
            errors: [
              `Payment type(s) cannot be saved as reusable methods: ${ineligible.join(", ")}.`
            ]
          };
        }
      }
      return vendor.validateConfig ? vendor.validateConfig(data2) : { valid: true };
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "wc-vendors",
    configSchema: z4.object({
      ...baseConfigSchemaShape,
      secretName: z4.string().nullable().optional(),
      // The generic editor sends this envelope field at the top level; the
      // adapter folds it into data.operations below. A comma-separated string
      // is accepted as well because the generic static multi-select uses a
      // string while it is in the form state.
      operations: z4.preprocess(
        (value) => typeof value === "string" ? value.split(",").map((operation) => operation.trim()).filter(Boolean) : value,
        z4.array(z4.string().min(1)).nullable().optional()
      ),
      // Accepted payment method types for this config (e.g. ["card",
      // "us_bank_account"]). Lives in `data`; the provider declares the catalog
      // of valid options. Optional so generic create/update without it leaves
      // any existing value untouched.
      paymentTypes: z4.array(z4.string()).optional()
    }),
    // No `secretName` filter: it lives in `data` and the generic search
    // dispatcher only filters base columns + subsidiary tables, so declaring
    // one here would be silently ignored. The base filters (pluginId, enabled,
    // siriusId) are sufficient for this kind.
    searchParamsSchema: z4.object({
      ...baseSearchSchemaShape
    }),
    toRows: (input) => {
      const data2 = {
        ...input.data && typeof input.data === "object" ? input.data : {}
      };
      const requirement = wcVendorRegistry.get(input.pluginId)?.credential.secretName;
      if (requirement === "none" || input.secretName === null) {
        delete data2.secretName;
      } else if (input.secretName !== void 0) {
        data2.secretName = input.secretName;
      }
      if (input.paymentTypes !== void 0) {
        data2.paymentTypes = input.paymentTypes;
      }
      if (input.operations === null) {
        delete data2.operations;
      } else if (input.operations !== void 0) {
        data2.operations = Array.from(
          new Set(input.operations.map((operation) => operation.trim()))
        );
      }
      return {
        base: {
          pluginKind: "wc-vendors",
          pluginId: input.pluginId,
          enabled: input.enabled,
          name: input.name,
          ordering: input.ordering,
          // Fold `secretName` (and, when supplied, `paymentTypes`) into `data`
          // (the authoritative store for these fields) while preserving any other
          // data the caller supplied. `paymentTypes` is folded conditionally so a
          // generic update that omits it leaves any existing list untouched.
          data: data2
        },
        // Empty subsidiary — the FK-target table has no columns yet. Returning an
        // (empty) object is what makes the generic CRUD path call
        // `upsertSubsidiary("wc-vendors", { id })`, so every config has a row
        // and stays visible through the inner-joined generic search.
        subsidiary: {}
      };
    },
    // Lift `data.secretName` back to the top-level flat shape clients send, so
    // round-tripping a config (read -> PATCH) keeps the field populated.
    hydrate: (envelope) => {
      const base = { ...envelope.config };
      const data2 = base.data ?? {};
      return {
        ...base,
        secretName: data2.secretName ?? "",
        paymentTypes: Array.isArray(data2.paymentTypes) ? data2.paymentTypes : [],
        // Keep an unassigned config absent at the data/API boundary. Besides
        // making "absent means none" explicit, this lets a partial generic
        // update preserve existing assignments when it does not mention them.
        ...Array.isArray(data2.operations) ? { operations: data2.operations } : {}
      };
    },
    envelopeFields: [
      { name: "secretName", label: "Secret Name", type: "string" },
      assignedOperationsField(
        Array.from(
          new Map(
            wcVendorRegistry.list().flatMap(
              (plugin) => Object.entries(plugin.operations).map(([value, operation]) => [
                value,
                {
                  value,
                  label: `${plugin.name}: ${operation?.description ?? value}`
                }
              ])
            )
          ).values()
        )
      )
    ],
    envelopeFieldsForPlugin: (plugin) => {
      const credential = plugin.credential;
      const requirement = credential.secretName;
      const vendor = plugin;
      const fields = [
        assignedOperationsField(
          Object.entries(vendor.operations).flatMap(
            ([value, operation]) => operation ? [{ value, label: operation.description }] : []
          )
        )
      ];
      if (requirement !== "none") {
        fields.unshift({
          name: "secretName",
          label: "Secret Name",
          type: "string",
          required: requirement === "required",
          description: credential.setupGuidance,
          example: credential.setupExample
        });
      }
      const eligiblePaymentTypes = (vendor.supportedPaymentTypes ?? []).filter(
        (option) => option.setupEligible !== false
      );
      if (isPaymentGatewayPlugin(vendor) && eligiblePaymentTypes.length > 0) {
        fields.push({
          name: "paymentTypes",
          label: "Accepted Payment Types",
          description: "Payment method types this configuration accepts when adding a reusable payment method.",
          type: "string",
          required: true,
          multiple: true,
          multipleStorage: "array",
          options: {
            choices: eligiblePaymentTypes.map((option) => ({
              value: option.id,
              label: option.name
            }))
          }
        });
      }
      return fields;
    }
  });
  kindRegistered = true;
}
async function backfillWcVendorSubsidiaries() {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const { withFrameworkWrite } = await import("./request-context-DCGVGT6S.js");
  const configs = await storage.pluginConfigs.getByKind("wc-vendors");
  for (const cfg of configs) {
    try {
      const envelope = await storage.pluginConfigs.getWithSubsidiary(cfg.id);
      if (!envelope || envelope.subsidiary) continue;
      await withFrameworkWrite(
        () => storage.pluginConfigs.upsertSubsidiary("wc-vendors", { id: cfg.id })
      );
      logger.info(`Backfilled wc-vendors subsidiary for config ${cfg.id}`, {
        service: "wc-vendor-plugins"
      });
    } catch (error) {
      logger.error(`Failed to backfill wc-vendors subsidiary for config ${cfg.id}`, {
        service: "wc-vendor-plugins",
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}
var CIVIC_CONFIG_MIGRATION_LOCK = "wc-vendors:civic-config-migration";
var WC_OPERATION_ASSIGNMENT_MIGRATION_LOCK = "wc-vendors:canonical-operation-assignments";
function planLegacyCivicWcVendorConfigs(input) {
  const configs = [];
  const has = (pluginId) => input.existingPluginIds.has(pluginId);
  let ambiguousGoogleSecretNames = [];
  if (!has("google-geocoding")) {
    const candidates = Array.from(new Set([
      input.configuredGoogleSecretName?.trim(),
      "GOOGLE_MAPS_API_KEY",
      "GOOGLE_CIVICS_API_KEY"
    ].filter(
      (name) => Boolean(name) && input.availableSecretNames.has(name)
    )));
    if (candidates.length === 1) {
      configs.push({
        pluginId: "google-geocoding",
        name: "Google Geocoding",
        secretName: candidates[0]
      });
    } else if (candidates.length > 1) {
      ambiguousGoogleSecretNames = candidates;
    }
  }
  if (!has("openstates") && input.availableSecretNames.has("OPEN_STATES_API_KEY")) {
    configs.push({
      pluginId: "openstates",
      name: "OpenStates",
      secretName: "OPEN_STATES_API_KEY"
    });
  }
  if (!has("census-geocoder")) {
    configs.push({
      pluginId: "census-geocoder",
      name: "US Census Geocoder"
    });
  }
  return { configs, ambiguousGoogleSecretNames };
}
async function migrateLegacyCivicWcVendorConfigs() {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const { withFrameworkWrite } = await import("./request-context-DCGVGT6S.js");
  await withFrameworkWrite(
    () => storage.advisoryLock.withTransactionLock(CIVIC_CONFIG_MIGRATION_LOCK, async () => {
      const existingRows = await storage.pluginConfigs.getByKind("wc-vendors");
      const existingPluginIds = new Set(existingRows.map((row) => row.pluginId));
      const addressConfig = await storage.variables.getByName("address_validation_config");
      const addressValue = addressConfig?.value && typeof addressConfig.value === "object" ? addressConfig.value : {};
      const google = addressValue.google && typeof addressValue.google === "object" ? addressValue.google : {};
      const configuredName = typeof google.apiKeyName === "string" ? google.apiKeyName.trim() : "";
      if (configuredName) {
        registerEnvironmentVariable({
          name: configuredName,
          description: "Legacy Google Maps key available for a Google Geocoding connection.",
          secret: true,
          category: "core",
          changeTakesEffect: "immediate"
        });
      }
      const available = new Set(
        listEnvironmentVariables().filter((entry) => entry.isSet).map((entry) => entry.name)
      );
      const plan = planLegacyCivicWcVendorConfigs({
        existingPluginIds,
        availableSecretNames: available,
        configuredGoogleSecretName: configuredName
      });
      for (const config of plan.configs) {
        const row = await storage.pluginConfigs.create({
          pluginKind: "wc-vendors",
          pluginId: config.pluginId,
          enabled: true,
          name: config.name,
          ordering: 0,
          data: config.secretName ? { secretName: config.secretName } : {}
        });
        await storage.pluginConfigs.upsertSubsidiary("wc-vendors", { id: row.id });
      }
      if (plan.ambiguousGoogleSecretNames.length > 1) {
        logger.error(
          "Google Geocoding connection was not migrated because several legacy credential names are active",
          {
            service: "wc-vendor-plugins",
            secretNames: plan.ambiguousGoogleSecretNames
          }
        );
      }
    })
  );
}
var BTU_SCRAPE_CONFIG_MIGRATION_LOCK = "wc-vendors:btu-scrape-config-migration";
function planLegacyBtuScrapeWcVendorConfig(input) {
  if (input.hasExistingConfig || !input.username?.trim() || !input.passwordSecretIsSet) {
    return null;
  }
  return {
    secretName: "BTU_SCRAPER_PASSWORD",
    siteUrl: LEGACY_BTU_SITE_URL,
    username: input.username.trim(),
    chromiumPath: LEGACY_BTU_CHROMIUM_PATH
  };
}
async function migrateLegacyBtuScrapeWcVendorConfig() {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const { withFrameworkWrite } = await import("./request-context-DCGVGT6S.js");
  const { getEnvironmentVariable } = await import("./env-registry-4DPQQ6T6.js");
  await withFrameworkWrite(
    () => storage.advisoryLock.withTransactionLock(
      BTU_SCRAPE_CONFIG_MIGRATION_LOCK,
      async () => {
        const existing = await storage.pluginConfigs.getByKindAndPlugin(
          "wc-vendors",
          BTU_CARDCHECK_PLUGIN_ID
        );
        const passwordMeta = listEnvironmentVariables().find(
          (entry) => entry.name === "BTU_SCRAPER_PASSWORD"
        );
        const data2 = planLegacyBtuScrapeWcVendorConfig({
          hasExistingConfig: existing.length > 0,
          username: getEnvironmentVariable("BTU_SCRAPER_USERNAME"),
          passwordSecretIsSet: passwordMeta?.isSet === true
        });
        if (!data2) return;
        const row = await storage.pluginConfigs.create({
          pluginKind: "wc-vendors",
          pluginId: BTU_CARDCHECK_PLUGIN_ID,
          enabled: true,
          name: "BTU Card Check",
          ordering: 0,
          data: data2
        });
        await storage.pluginConfigs.upsertSubsidiary("wc-vendors", { id: row.id });
      }
    )
  );
}
async function migrateWcVendorOperationAssignments() {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const { withFrameworkWrite } = await import("./request-context-DCGVGT6S.js");
  const { runInTransaction } = await import("./transaction-context-RWGVGO2I.js");
  await withFrameworkWrite(
    () => storage.advisoryLock.withTransactionLock(
      WC_OPERATION_ASSIGNMENT_MIGRATION_LOCK,
      () => runInTransaction(async () => {
        const configs = await storage.pluginConfigs.getByKind("wc-vendors");
        for (const config of configs) {
          const data2 = config.data && typeof config.data === "object" ? config.data : {};
          if (!Array.isArray(data2.operations)) continue;
          const migrated = canonicalizeWcVendorAssignmentData(data2);
          if (migrated === data2) continue;
          await storage.pluginConfigs.update(config.id, {
            data: migrated
          });
        }
        const eventNotifierConfigs = await storage.pluginConfigs.getByKind("event-notifier");
        for (const config of eventNotifierConfigs) {
          if (config.pluginId !== "wc-usage-alert") continue;
          const data2 = config.data && typeof config.data === "object" ? config.data : {};
          const migrated = canonicalizeWcUsageAlertRulesData(data2);
          if (migrated === data2) continue;
          await storage.pluginConfigs.update(config.id, {
            data: migrated
          });
        }
      })
    )
  );
}
function canonicalizeWcVendorAssignmentData(data2) {
  const assignedOperations = data2.operations;
  if (!Array.isArray(assignedOperations)) return data2;
  const operations2 = Array.from(
    new Set(
      assignedOperations.map(
        (operation) => typeof operation === "string" ? canonicalizeWcVendorOperationName(operation) : operation
      )
    )
  );
  const changed = operations2.length !== assignedOperations.length || operations2.some((operation, index) => operation !== assignedOperations[index]);
  return changed ? { ...data2, operations: operations2 } : data2;
}
function canonicalizeWcUsageAlertRulesData(data2) {
  const rules = data2.rules;
  if (!Array.isArray(rules)) return data2;
  let changed = false;
  const nextRules = rules.map((rule) => {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) return rule;
    const record = rule;
    if (typeof record.requestType !== "string") return rule;
    const canonical = canonicalizeWcVendorOperationName(record.requestType);
    if (canonical === record.requestType) return rule;
    changed = true;
    return { ...record, requestType: canonical };
  });
  return changed ? { ...data2, rules: nextRules } : data2;
}

export {
  FREEMAN_EDLS_MIGRATE_PLUGIN_ID,
  FREEMAN_EDLS_MIGRATE_COMPONENT_ID,
  FREEMAN_EDLS_MIGRATE_OPERATION,
  FREEMAN_EDLS_FETCH_SHEETS_OPERATION,
  PAYMENT_GATEWAY_OPERATIONS,
  isPaymentGatewayPlugin,
  CivicApiError,
  OPENSTATES_PLUGIN_ID,
  OPENSTATES_LOOKUP_OPERATION,
  CENSUS_GEOCODER_PLUGIN_ID,
  CENSUS_DISTRICT_OPERATION,
  registerWcVendorPluginKind,
  backfillWcVendorSubsidiaries,
  planLegacyCivicWcVendorConfigs,
  migrateLegacyCivicWcVendorConfigs,
  planLegacyBtuScrapeWcVendorConfig,
  migrateLegacyBtuScrapeWcVendorConfig,
  migrateWcVendorOperationAssignments,
  canonicalizeWcVendorAssignmentData,
  canonicalizeWcUsageAlertRulesData
};
