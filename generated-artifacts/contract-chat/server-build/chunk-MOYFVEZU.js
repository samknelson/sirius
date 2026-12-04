import {
  getWebServiceContext
} from "./chunk-B74GEMEW.js";
import {
  registerWebServicePlugin,
  webServiceRegistry
} from "./chunk-QPM34KYR.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  edlsSheetStatusEnum,
  init_date,
  init_schema10 as init_schema,
  parseYmdParts,
  ymdToLocalDate
} from "./chunk-FJFQW5GF.js";

// server/plugins/web-service/index.ts
init_logger();
init_core();
import { z as z2 } from "zod";

// server/plugins/web-service/plugins/ping.ts
function hasRequestBody(headers) {
  if (typeof headers["transfer-encoding"] === "string") return true;
  const length = headers["content-length"];
  return typeof length === "string" && /^\d+$/.test(length) && Number(length) > 0;
}
function runPing({ req, res }) {
  const headers = req.headers;
  const contentType = typeof headers["content-type"] === "string" ? headers["content-type"] : null;
  res.json({
    ok: true,
    method: req.method.toUpperCase(),
    receivedAt: (/* @__PURE__ */ new Date()).toISOString(),
    // The content type is reported because it is what decided how (and
    // whether) the body below was parsed — a body sent as text/plain is not
    // parsed by this app and arrives here as an empty object.
    contentType,
    query: req.query ?? {},
    body: hasRequestBody(headers) ? req.body ?? null : null
  });
}
registerWebServicePlugin({
  id: "ping-v1",
  name: "Ping",
  description: "Connectivity test: echoes back the request method, query and body exactly as this server parsed them.",
  order: 1,
  operations: [
    {
      name: "ping",
      methods: ["GET", "POST"],
      description: "Echoes the request. Send any query parameters, and on POST any JSON or form body; the response reports what the server parsed.",
      // No request schema: the point of ping is that ANY body is accepted, so
      // any shape declared here would be a lie about what it refuses.
      responseSchema: {
        type: "object",
        title: "Ping echo",
        required: ["ok", "method", "receivedAt", "contentType", "query", "body"],
        properties: {
          ok: { type: "boolean", const: true },
          method: { type: "string", enum: ["GET", "POST"] },
          receivedAt: {
            type: "string",
            format: "date-time",
            description: "When this server handled the request."
          },
          contentType: {
            type: ["string", "null"],
            description: "The Content-Type header as received; null when none was sent. This is what decided how the body below was parsed."
          },
          query: {
            type: "object",
            description: "The parsed query string. A parameter repeated in the URL appears as an array."
          },
          body: {
            type: ["object", "array", "string", "number", "boolean", "null"],
            description: "The parsed request body, or null when no body was sent or the content type was one this server does not parse."
          }
        }
      },
      handler: runPing
    }
  ]
});

// server/plugins/web-service/plugins/swagger.ts
init_storage();
async function runSwagger({ res }) {
  const context = getWebServiceContext();
  if (!context) {
    res.status(500).json({
      error: "Cannot identify the calling client",
      code: "NO_REQUEST_CONTEXT"
    });
    return;
  }
  const client = await storage.wsClients.get(context.clientId);
  if (!client) {
    res.status(500).json({
      error: "Cannot identify the calling client",
      code: "CLIENT_NOT_FOUND"
    });
    return;
  }
  const { buildClientOpenApiDocument } = await import("./openapi-UYG4TETV.js");
  res.json(await buildClientOpenApiDocument(client));
}
registerWebServicePlugin({
  id: "swagger-v1",
  name: "Swagger",
  description: "Publishes an OpenAPI document describing every web service the calling client is granted.",
  order: 2,
  operations: [
    {
      name: "swagger",
      methods: ["GET"],
      description: "Returns an OpenAPI 3.1 document for the authenticated client. It describes only the services that client is granted, and never contains a credential.",
      responseSchema: {
        type: "object",
        title: "OpenAPI document",
        description: "An OpenAPI 3.1 document.",
        required: ["openapi", "info", "paths"],
        properties: {
          openapi: { type: "string", examples: ["3.1.0"] },
          info: { type: "object" },
          servers: { type: "array", items: { type: "object" } },
          components: { type: "object" },
          security: { type: "array", items: { type: "object" } },
          paths: { type: "object" }
        }
      },
      handler: runSwagger
    }
  ]
});

// server/plugins/web-service/plugins/edls-sheet-export.ts
init_schema();
init_storage();
import { z } from "zod";

// server/modules/webservices/edls-passport-export-mapper.ts
init_date();
var WEEKDAYS_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
var WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
var MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var STATUS_LABELS = {
  draft: "Draft",
  request: "Requested",
  lock: "Scheduled",
  reserved: "Reserved",
  trash: "Trash"
};
function pad2(value) {
  return String(value).padStart(2, "0");
}
function formatUserReference(user) {
  if (!user) return null;
  if (user.email) return user.email;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return name || null;
}
function formatRfc2822(date) {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes < 0 ? "-" : "+";
  const absOffset = Math.abs(offsetMinutes);
  const offset = `${sign}${pad2(Math.floor(absOffset / 60))}${pad2(absOffset % 60)}`;
  return `${WEEKDAYS_SHORT[date.getDay()]}, ${pad2(date.getDate())} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())} ${offset}`;
}
function formatLongDate(ymd) {
  const { year, month, day } = parseYmdParts(ymd);
  const weekday = WEEKDAYS_LONG[ymdToLocalDate(ymd).getDay()];
  return `${weekday}, ${MONTHS_LONG[month - 1]} ${day}, ${year}`;
}
function formatHourMinute(time) {
  if (!time) return null;
  return time.slice(0, 5);
}
function mapAssignment(assignment) {
  return {
    worker_name: [assignment.workerFamily ?? "", assignment.workerGiven ?? ""].join(", "),
    worker_ms: assignment.memberStatusCode,
    worker_id: assignment.workerSiriusId,
    worker_empid: assignment.employeeId,
    assignment_extra: {
      time: assignment.startTime,
      classification: assignment.classificationName,
      note: assignment.note
    }
  };
}
function mapCrew(crew) {
  return {
    uuid: crew.id,
    name: crew.title,
    task: crew.taskName ?? "",
    start_time: formatHourMinute(crew.startTime),
    end_time: formatHourMinute(crew.endTime),
    checkin_location: crew.location,
    count: crew.workerCount,
    crewlead: crew.crewleadSiriusId ?? "",
    supervisor: formatUserReference(crew.supervisorUser),
    assignments: crew.assignments.map(mapAssignment)
  };
}
function mapSheet(sheet) {
  return {
    uuid: sheet.id,
    nid: sheet.id,
    title: sheet.title,
    version: `${sheet.id}::${sheet.latestSnapshotId ?? ""}`,
    status: STATUS_LABELS[sheet.status],
    employer: sheet.employerName,
    supervisor: formatUserReference(sheet.supervisorUser),
    creator: formatUserReference(sheet.creatorUser),
    changed_date: formatRfc2822(sheet.changed),
    date: formatLongDate(sheet.ymd),
    event: sheet.jobGroupName,
    event_status: sheet.showStatusName,
    dept: sheet.departmentName,
    job_number: sheet.title,
    facility: sheet.facilityName,
    hall: null,
    count: `${sheet.assignedCount} / ${sheet.workerCount}`,
    notes: sheet.notes ?? "",
    crews: sheet.crews.map(mapCrew)
  };
}
function buildPassportExportEnvelope(page, paging, now = /* @__PURE__ */ new Date()) {
  return {
    success: true,
    ts: Math.floor(now.getTime() / 1e3),
    is_remote: true,
    data: {
      success: true,
      data: {
        paging: {
          total_records: String(page.total),
          page: paging.page,
          limit: paging.limit,
          offset: paging.page * paging.limit
        },
        sheets: page.sheets.map(mapSheet)
      }
    },
    minilog: "",
    drupal_messages: []
  };
}

// server/plugins/web-service/plugins/edls-sheet-export.ts
var DEFAULT_EXPORT_LIMIT = 100;
var MAX_EXPORT_LIMIT = 500;
var genericBodySchema = z.tuple([z.string(), z.string(), z.string(), z.string()]);
var passportExportFilterSchema = z.object({
  status: z.enum(edlsSheetStatusEnum).optional(),
  start_date: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional()
});
function parseNonNegativeInt(value, fallback) {
  if (value === void 0 || value.trim() === "") return fallback;
  if (!/^\d+$/.test(value.trim())) return null;
  return Number(value.trim());
}
async function runPassportExport({ req, res }) {
  const bodyResult = genericBodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    res.status(400).json({
      error: "Invalid request body: expected a JSON array of four strings",
      code: "INVALID_BODY"
    });
    return;
  }
  const [, , , filterJson] = bodyResult.data;
  let filterRaw;
  try {
    filterRaw = JSON.parse(filterJson);
  } catch {
    res.status(400).json({
      error: "Invalid filter: element 4 must be a JSON-encoded object",
      code: "INVALID_FILTER"
    });
    return;
  }
  const filterResult = passportExportFilterSchema.safeParse(filterRaw);
  if (!filterResult.success) {
    res.status(400).json({
      error: "Invalid filter: status must be a valid EDLS sheet status; start_date, page and limit must be strings",
      code: "INVALID_FILTER",
      details: filterResult.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message
      }))
    });
    return;
  }
  const filter = filterResult.data;
  let changedSince = null;
  if (filter.start_date !== void 0 && filter.start_date.trim() !== "") {
    const parsed = new Date(filter.start_date.trim());
    if (Number.isNaN(parsed.getTime())) {
      res.status(400).json({
        error: `Invalid start_date '${filter.start_date}'`,
        code: "INVALID_START_DATE"
      });
      return;
    }
    changedSince = parsed;
  }
  const page = parseNonNegativeInt(filter.page, 0);
  if (page === null) {
    res.status(400).json({
      error: `Invalid page '${filter.page}': expected a non-negative integer`,
      code: "INVALID_PAGE"
    });
    return;
  }
  const requestedLimit = parseNonNegativeInt(filter.limit, DEFAULT_EXPORT_LIMIT);
  if (requestedLimit === null || requestedLimit === 0) {
    res.status(400).json({
      error: `Invalid limit '${filter.limit}': expected a positive integer`,
      code: "INVALID_LIMIT"
    });
    return;
  }
  const limit = Math.min(requestedLimit, MAX_EXPORT_LIMIT);
  try {
    const result = await storage.edlsSheets.getPassportExportPage({ changedSince, page, limit, status: filter.status });
    res.json(buildPassportExportEnvelope(result, { page, limit }));
  } catch {
    res.status(500).json({
      error: "Failed to build passport export",
      code: "EXPORT_ERROR"
    });
  }
}
registerWebServicePlugin({
  id: "edls-sheet-export-v1",
  name: "Sheet Export v1",
  description: "Legacy EDLS passport export: paginated sheet assignments in the Freeman v1 envelope.",
  requiredComponent: "edls",
  order: 10,
  operations: [
    {
      name: "v1_sheet_export",
      methods: ["POST"],
      description: "Passport export. POST the legacy positional body [operation, ignored, ignored, JSON filter] where the filter may carry status, start_date, page and limit as strings. Status defaults to lock (Scheduled).",
      // The legacy shape is the contract, quirks and all: a four-string array
      // whose last element is itself JSON, a string-valued total_records, and
      // a double-wrapped payload. Documented as it IS, not as it should be.
      requestSchema: {
        type: "array",
        title: "Legacy positional arguments",
        description: "Four strings. Elements 1-3 are legacy identifiers and are ignored; element 4 is a JSON-encoded filter object.",
        minItems: 4,
        maxItems: 4,
        items: [
          { type: "string", description: "Legacy operation name. Accepted and ignored \u2014 the URL names the operation." },
          { type: "string", description: "Legacy identifier. Accepted and ignored." },
          { type: "string", description: "Legacy identifier. Accepted and ignored." },
          {
            type: "string",
            description: 'JSON-encoded filter object. Every value is a string. Supported keys: status (draft, request, lock, reserved, trash; default "lock"; use "reserved" for layoff sheets), start_date (any parseable date; only sheets changed since then), page (zero-based, default "0"), limit (default "100", capped at 500). Example: {"status":"reserved","start_date":"2026-01-01","page":"0","limit":"100"}'
          }
        ]
      },
      responseSchema: {
        type: "object",
        title: "Legacy passport export envelope",
        required: ["success", "ts", "is_remote", "data"],
        properties: {
          success: { type: "boolean", const: true },
          ts: { type: "integer", description: "Unix timestamp, in seconds, of this response." },
          is_remote: { type: "boolean", const: true },
          data: {
            type: "object",
            description: "Legacy double wrapper: the payload sits at data.data.",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", const: true },
              data: {
                type: "object",
                required: ["paging", "sheets"],
                properties: {
                  paging: {
                    type: "object",
                    required: ["total_records", "page", "limit", "offset"],
                    properties: {
                      total_records: {
                        type: "string",
                        description: "Total matching sheets, as a STRING \u2014 a legacy quirk."
                      },
                      page: { type: "integer", description: "Zero-based page number echoed back." },
                      limit: { type: "integer", description: "Page size actually applied, capped at 500." },
                      offset: { type: "integer" }
                    }
                  },
                  sheets: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        uuid: { type: "string" },
                        nid: { type: "string", description: "Same value as uuid." },
                        title: { type: "string" },
                        version: {
                          type: "string",
                          description: "'<sheet id>::<latest snapshot id>'; the second half is empty when the sheet has never been snapshotted."
                        },
                        status: { type: "string", enum: ["Draft", "Requested", "Scheduled", "Reserved", "Trash"], description: "Display label of the sheet's actual status." },
                        employer: { type: ["string", "null"] },
                        supervisor: { type: ["string", "null"], description: "User email, falling back to name; null when neither is available." },
                        creator: { type: ["string", "null"], description: "User email, falling back to name; null when neither is available." },
                        changed_date: { type: "string", description: "RFC-2822 style, in the server's local zone." },
                        date: { type: "string", description: "Long form, e.g. 'Tuesday, May 19, 2026'." },
                        event: { type: ["string", "null"] },
                        event_status: { type: ["string", "null"] },
                        dept: { type: ["string", "null"] },
                        job_number: { type: "string" },
                        facility: { type: ["string", "null"] },
                        hall: { type: "null", description: "Always null." },
                        count: { type: "string", description: "'<assigned> / <planned>'." },
                        notes: { type: "string" },
                        crews: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              uuid: { type: "string" },
                              name: { type: "string" },
                              task: { type: "string" },
                              start_time: { type: ["string", "null"], description: "HH:MM." },
                              end_time: { type: ["string", "null"], description: "HH:MM." },
                              checkin_location: { type: ["string", "null"] },
                              count: { type: "integer", description: "Planned worker count." },
                              crewlead: { type: "string" },
                              supervisor: { type: ["string", "null"], description: "User email, falling back to name; null when neither is available." },
                              assignments: {
                                type: "array",
                                items: {
                                  type: "object",
                                  properties: {
                                    worker_name: { type: "string", description: "'Family, Given'." },
                                    worker_ms: { type: ["string", "null"], description: "Member status code." },
                                    worker_id: { type: ["integer", "null"] },
                                    worker_empid: { type: ["string", "null"] },
                                    assignment_extra: {
                                      type: "object",
                                      properties: {
                                        time: { type: ["string", "null"] },
                                        classification: { type: ["string", "null"] },
                                        note: { type: ["string", "null"] }
                                      }
                                    }
                                  }
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          minilog: { type: "string", description: "Always empty." },
          drupal_messages: { type: "array", description: "Always empty." }
        }
      },
      handler: runPassportExport
    }
  ]
});

// server/plugins/web-service/index.ts
var kindRegistered = false;
function registerWebServiceKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "web-service",
    registry: webServiceRegistry,
    label: "Web Services",
    description: "Externally callable services. Each configuration is an independently enable-able web service addressed at /api/ws/<configuration>/<operation>.",
    // Web service configuration is admin-only infrastructure, exactly like the
    // clients and credentials that call it.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    // Resolve the manifest's `enabled` flag from the unified `plugin_configs`
    // store. A plugin may back several configurations; the canonical one for
    // the manifest flag is the first by (ordering, id) — matching the other
    // multi-instance kinds.
    decorateEntries: async (entries) => {
      const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
      const configs = await storage2.pluginConfigs.getByKind("web-service");
      const firstByPlugin = /* @__PURE__ */ new Map();
      for (const c of configs) {
        const cur = firstByPlugin.get(c.pluginId);
        if (!cur || c.ordering < cur.ordering || c.ordering === cur.ordering && c.id < cur.id) {
          firstByPlugin.set(c.pluginId, c);
        }
      }
      return entries.map((entry) => ({
        ...entry,
        enabled: firstByPlugin.get(entry.id)?.enabled ?? false
      }));
    },
    // Validate a configuration's editable settings against the plugin's own
    // JSON schema. `alias` is an envelope field the adapter folds into `data`,
    // so it is stripped before the impl's schema sees the payload.
    validateConfig: async (plugin, config) => {
      if (!plugin.configSchema) return { valid: true };
      const { validateAgainstSchema } = await import("./json-schema-validator-3OCVYHDP.js");
      const { alias: _alias, ...rest } = config ?? {};
      const result = validateAgainstSchema(plugin.configSchema, rest);
      return { valid: result.valid, errors: result.errors };
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "web-service",
    configSchema: z2.object({
      ...baseConfigSchemaShape,
      // Blank / whitespace-only means "no alias" so an emptied field clears it
      // rather than minting an unaddressable empty-string alias.
      alias: z2.preprocess(
        (v) => typeof v === "string" && v.trim() === "" ? null : v,
        z2.string().trim().regex(
          /^[a-z0-9][a-z0-9_.-]*$/,
          'Alias must be lowercase letters, digits, "_", "." or "-", starting with a letter or digit'
        ).nullable().optional()
      )
    }),
    searchParamsSchema: z2.object({
      ...baseSearchSchemaShape
    }),
    toRows: (input) => {
      const dataObj = input.data && typeof input.data === "object" ? input.data : {};
      const rawAlias = typeof input.alias === "string" ? input.alias : typeof dataObj.alias === "string" ? dataObj.alias : null;
      const alias = rawAlias && rawAlias.trim() !== "" ? rawAlias.trim() : null;
      return {
        base: {
          pluginKind: "web-service",
          pluginId: input.pluginId,
          enabled: input.enabled,
          name: input.name,
          ordering: input.ordering,
          data: { ...dataObj, alias }
        }
      };
    },
    // Lift `data.alias` back to the top-level flat shape the admin form sends,
    // so read -> PATCH round-trips.
    hydrate: (envelope) => {
      const base = { ...envelope.config };
      const data = base.data ?? {};
      return { ...base, alias: typeof data.alias === "string" ? data.alias : null };
    },
    envelopeFields: [
      {
        name: "alias",
        label: "Alias",
        type: "string"
        // Optional: a configuration is always reachable by its id. The alias
        // is the stable address that survives a database rebuild.
      }
    ]
  });
  kindRegistered = true;
}
function initializeWebServiceSystem() {
  registerWebServiceKind();
  logger.info("Web service plugins registered", {
    service: "web-service",
    plugins: webServiceRegistry.listIds()
  });
}

export {
  initializeWebServiceSystem
};
