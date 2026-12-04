import {
  authorizeRecordGoUser,
  presentRecordGo,
  recordGoHref,
  resolveRecordGoIdentifier
} from "./chunk-QC6IIIMJ.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  init_json_schema_validator,
  validateAgainstSchema
} from "./chunk-4IM5HZUL.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  PluginRegistry,
  isPluginComponentEnabledAsync
} from "./chunk-ZCCRDS4B.js";
import {
  checkAccess,
  getAccessStorage,
  init_access_policy_evaluator
} from "./chunk-AEREPK3C.js";
import {
  init_component_cache,
  init_storage,
  isComponentEnabledSync,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  createUnifiedOptionsStorage,
  init_unified_options
} from "./chunk-HN6H6RFX.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  contacts,
  dispatchJobGroups,
  edlsAssignments,
  edlsCrews,
  edlsSheets,
  facilities,
  getTodayYmd,
  grievanceWorkers,
  grievances,
  init_date,
  init_schema11 as init_schema2,
  init_schema8 as init_schema,
  optionsDepartment,
  optionsWorkerIdType,
  phoneNumbers,
  workerIds,
  workers
} from "./chunk-FJFQW5GF.js";

// shared/quicksearch.ts
var QUICKSEARCH_MIN_QUERY_LENGTH = 2;

// server/plugins/quicksearch/runner.ts
init_storage();
init_logger();
init_access_policy_evaluator();
init_core();

// server/plugins/quicksearch/registry.ts
init_core();
init_json_schema_validator();
var quicksearchPluginRegistry = new PluginRegistry({
  kind: "quicksearch",
  getMetadata: (p) => p,
  toManifestEntry: (p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    icon: p.icon,
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    hidden: p.hidden,
    needsReadOnlyDb: p.needsReadOnlyDb,
    hasSettings: !!p.settingsSchema
  })
});
function registerQuicksearchPlugin(plugin) {
  quicksearchPluginRegistry.register(plugin);
}
async function resolveQuicksearchSchema(plugin) {
  if (!plugin.settingsSchema) return void 0;
  return typeof plugin.settingsSchema === "function" ? await plugin.settingsSchema() : plugin.settingsSchema;
}
async function resolveQuicksearchUiSchema(plugin) {
  if (!plugin.uiSchema) return void 0;
  return typeof plugin.uiSchema === "function" ? await plugin.uiSchema() : plugin.uiSchema;
}
async function validateQuicksearchSettings(plugin, payload) {
  const schema = await resolveQuicksearchSchema(plugin);
  if (!schema) return { valid: true };
  const result = validateAgainstSchema(schema, payload);
  if (result.valid) return { valid: true };
  return { valid: false, errors: result.errors ?? ["Invalid settings"] };
}

// server/plugins/quicksearch/runner.ts
var SERVICE = "quicksearch";
var QUICKSEARCH_RESULT_LIMIT = 8;
var QUICKSEARCH_BUDGET_MS = 2500;
var TIMED_OUT = /* @__PURE__ */ Symbol("quicksearch-timeout");
async function withBudget(work, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function applyPermissionGates(plugin, userId, settings) {
  const gates = plugin.permissionGatedOptions;
  if (!gates) return settings;
  const accessStorage = getAccessStorage();
  const out = { ...settings };
  for (const [key, permission] of Object.entries(gates)) {
    if (!out[key]) continue;
    const allowed = accessStorage ? await accessStorage.hasPermission(userId, permission) : false;
    if (!allowed) out[key] = false;
  }
  return out;
}
async function runQuicksearch(user, rawQuery) {
  const query = rawQuery.trim();
  if (query.length < QUICKSEARCH_MIN_QUERY_LENGTH) {
    return { query, groups: [], failures: [] };
  }
  const roles = await storage.users.getUserRoles(user.id);
  const roleIds = roles.map((r) => r.id);
  const envelopes = await storage.pluginConfigs.search("quicksearch", {
    enabled: true,
    roleIn: roleIds
  });
  const runnables = [];
  const groups = [];
  const failures = [];
  for (const { config } of envelopes) {
    const plugin = quicksearchPluginRegistry.get(config.pluginId);
    if (!plugin) continue;
    try {
      if (!await isPluginComponentEnabledAsync(plugin)) continue;
      if (plugin.requiredPolicy) {
        const access = await checkAccess(plugin.requiredPolicy, user);
        if (!access.granted) continue;
      }
      const stored = config.data ?? {};
      runnables.push({
        plugin,
        configId: config.id,
        label: config.name || plugin.name,
        settings: await applyPermissionGates(plugin, user.id, stored)
      });
    } catch (error) {
      logger.error("Quicksearch could not decide whether a searcher may run", {
        service: SERVICE,
        pluginId: plugin.id,
        configId: config.id,
        error: error instanceof Error ? error.message : String(error)
      });
      failures.push({
        configId: config.id,
        pluginId: plugin.id,
        label: config.name || plugin.name,
        reason: "error"
      });
    }
  }
  const settled = await Promise.all(
    runnables.map(async (runnable) => {
      try {
        const outcome = await withBudget(
          runnable.plugin.search({
            query,
            // Ask for one more than we will show so the group can honestly
            // report that it was truncated.
            limit: QUICKSEARCH_RESULT_LIMIT,
            user,
            settings: runnable.settings,
            configId: runnable.configId,
            storage
          }),
          QUICKSEARCH_BUDGET_MS
        );
        if (outcome === TIMED_OUT) {
          logger.warn("Quicksearch plugin exceeded its budget", {
            service: SERVICE,
            pluginId: runnable.plugin.id,
            configId: runnable.configId,
            budgetMs: QUICKSEARCH_BUDGET_MS
          });
          return { runnable, reason: "timeout" };
        }
        return { runnable, results: outcome };
      } catch (error) {
        logger.error("Quicksearch plugin failed", {
          service: SERVICE,
          pluginId: runnable.plugin.id,
          configId: runnable.configId,
          error: error instanceof Error ? error.message : String(error)
        });
        return { runnable, reason: "error" };
      }
    })
  );
  for (const outcome of settled) {
    const { runnable } = outcome;
    if ("reason" in outcome) {
      failures.push({
        configId: runnable.configId,
        pluginId: runnable.plugin.id,
        label: runnable.label,
        reason: outcome.reason
      });
      continue;
    }
    const results = (outcome.results ?? []).map((result) => ({
      ...result,
      href: result.href ?? recordGoHref(result.id)
    }));
    if (results.length === 0) continue;
    groups.push({
      configId: runnable.configId,
      pluginId: runnable.plugin.id,
      label: runnable.label,
      icon: runnable.plugin.icon,
      results: results.slice(0, QUICKSEARCH_RESULT_LIMIT),
      truncated: results.length > QUICKSEARCH_RESULT_LIMIT
    });
  }
  return { query, groups, failures };
}
async function userHasQuicksearch(user) {
  const roles = await storage.users.getUserRoles(user.id);
  const envelopes = await storage.pluginConfigs.search("quicksearch", {
    enabled: true,
    roleIn: roles.map((r) => r.id)
  });
  for (const { config } of envelopes) {
    const plugin = quicksearchPluginRegistry.get(config.pluginId);
    if (!plugin) continue;
    try {
      if (!await isPluginComponentEnabledAsync(plugin)) continue;
      if (plugin.requiredPolicy) {
        const access = await checkAccess(plugin.requiredPolicy, user);
        if (!access.granted) continue;
      }
    } catch (error) {
      logger.error("Quicksearch availability gate failed", {
        service: SERVICE,
        pluginId: plugin.id,
        configId: config.id,
        error: error instanceof Error ? error.message : String(error)
      });
      continue;
    }
    return true;
  }
  return false;
}

// server/plugins/quicksearch/index.ts
init_logger();
init_core();
import { z } from "zod";

// server/plugins/quicksearch/plugins/worker.ts
init_schema2();
init_unified_options();
import { and, eq, inArray, or, sql as sql2 } from "drizzle-orm";

// server/plugins/quicksearch/sql.ts
import { sql } from "drizzle-orm";
function correlated(column) {
  return sql`${column.table}.${sql.identifier(column.name)}`;
}

// server/plugins/quicksearch/plugins/worker.ts
function digitsOf(value) {
  return value.replace(/\D/g, "");
}
var MIN_PHONE_DIGITS = 7;
function planWorkerSearch(rawQuery, settings) {
  const query = rawQuery.trim();
  const digits = digitsOf(query);
  const idTypeIds = Array.isArray(settings.idTypeIds) ? settings.idTypeIds.filter((v) => typeof v === "string" && v.length > 0) : [];
  const numeric = /^\d+$/.test(query) && Number.isSafeInteger(Number(query));
  const workerIdValue = idTypeIds.length > 0 && query.length > 0 ? query : null;
  const phoneDigits = settings.searchPhone === true && digits.length >= MIN_PHONE_DIGITS ? digits : null;
  let ssn = null;
  if (settings.searchSsn === true) {
    if (digits.length === 9) ssn = { mode: "full", digits };
    else if (digits.length === 4) ssn = { mode: "last4", digits };
  }
  return {
    name: query,
    siriusId: numeric ? Number(query) : null,
    workerIdTypeIds: idTypeIds,
    workerIdValue,
    phoneDigits,
    ssn
  };
}
async function settingsSchema() {
  const types = await createUnifiedOptionsStorage().list("worker-id-type");
  const idTypes = Array.isArray(types) ? types : [];
  return {
    type: "object",
    properties: {
      idTypeIds: {
        type: "array",
        title: "Worker ID types to search",
        description: "Identifiers of these types are matched exactly \u2014 a partial identifier finds nothing.",
        items: {
          type: "string",
          oneOf: idTypes.map((t) => ({ const: t.id, title: t.name }))
        },
        uniqueItems: true,
        default: []
      },
      searchPhone: {
        type: "boolean",
        title: "Search phone numbers",
        description: "Matches on digits only, so formatting does not matter. Requires the 'staff' permission, which is what grants access to contact details.",
        default: false
      },
      searchSsn: {
        type: "boolean",
        title: "Search Social Security Numbers",
        description: "Full number or last four, matched exactly. Additionally requires the 'workers.ssn' permission, and the number itself is never shown in a result.",
        default: false
      }
    },
    additionalProperties: false
  };
}
function describeMatch(flags, idTypeName) {
  if (flags.matchedSsn) return "SSN";
  if (flags.matchedWorkerId) return idTypeName ?? "Worker ID";
  if (flags.matchedPhone) return "Phone";
  if (flags.matchedSiriusId) return "Worker number";
  if (flags.matchedName) return "Name";
  return void 0;
}
function buildWorkerSearchQuery(client, plan, limit) {
  const workerId = correlated(workers.id);
  const workerContactId = correlated(workers.contactId);
  const nameMatch = sql2`${contacts.displayName} ILIKE ${`%${plan.name}%`}`;
  const siriusIdMatch = plan.siriusId !== null ? sql2`${workers.siriusId} = ${plan.siriusId}` : sql2`false`;
  const workerIdMatch = plan.workerIdValue !== null ? sql2`EXISTS (
          SELECT 1 FROM ${workerIds} wi
          WHERE wi.worker_id = ${workerId}
            AND wi.type_id IN (${sql2.join(
    plan.workerIdTypeIds.map((id) => sql2`${id}`),
    sql2`, `
  )})
            AND wi.value = ${plan.workerIdValue}
        )` : sql2`false`;
  const phoneMatch = plan.phoneDigits !== null ? sql2`EXISTS (
          SELECT 1 FROM ${phoneNumbers} pn
          WHERE pn.contact_id = ${workerContactId}
            AND regexp_replace(pn.phone_number, '[^0-9]', '', 'g') LIKE ${`%${plan.phoneDigits}`}
        )` : sql2`false`;
  const ssnMatch = plan.ssn === null ? sql2`false` : plan.ssn.mode === "full" ? sql2`regexp_replace(${workers.ssn}, '[^0-9]', '', 'g') = ${plan.ssn.digits}` : sql2`right(regexp_replace(${workers.ssn}, '[^0-9]', '', 'g'), 4) = ${plan.ssn.digits}`;
  const clauses = [nameMatch, siriusIdMatch, workerIdMatch, phoneMatch, ssnMatch];
  return client.select({
    id: workers.id,
    siriusId: workers.siriusId,
    displayName: contacts.displayName,
    matchedName: nameMatch,
    matchedSiriusId: siriusIdMatch,
    matchedWorkerId: workerIdMatch,
    matchedPhone: phoneMatch,
    matchedSsn: ssnMatch
  }).from(workers).innerJoin(contacts, eq(workers.contactId, contacts.id)).where(or(...clauses)).orderBy(contacts.displayName).limit(limit + 1);
}
var workerQuicksearchPlugin = {
  id: "worker",
  name: "Workers",
  description: "Find a worker by name, worker number, a configured worker ID type, and optionally phone or SSN.",
  icon: "users",
  needsReadOnlyDb: true,
  settingsSchema,
  // The runner forces these off for a user without the permission, BEFORE the
  // search runs. `searchPhone` is tied to `staff` because that is the
  // permission the `contact.view` policy grants contact details on.
  permissionGatedOptions: {
    searchPhone: "staff",
    searchSsn: "workers.ssn"
  },
  async search(ctx) {
    const plan = planWorkerSearch(ctx.query, ctx.settings);
    const rows = await ctx.storage.readOnly.query(
      async (client) => buildWorkerSearchQuery(client, plan, ctx.limit)
    );
    if (rows.length === 0) return [];
    const rowIds = rows.map((r) => r.id);
    const idDetails = /* @__PURE__ */ new Map();
    const matchedIdValue = plan.workerIdValue;
    if (matchedIdValue !== null && rows.some((r) => r.matchedWorkerId)) {
      const detailRows = await ctx.storage.readOnly.query(
        async (client) => client.select({
          workerId: workerIds.workerId,
          value: workerIds.value,
          typeName: optionsWorkerIdType.name
        }).from(workerIds).innerJoin(optionsWorkerIdType, eq(workerIds.typeId, optionsWorkerIdType.id)).where(
          and(
            inArray(workerIds.workerId, rowIds),
            inArray(workerIds.typeId, plan.workerIdTypeIds),
            eq(workerIds.value, matchedIdValue)
          )
        )
      );
      for (const d of detailRows) {
        if (!idDetails.has(d.workerId)) {
          idDetails.set(d.workerId, { value: d.value, typeName: d.typeName });
        }
      }
    }
    const phoneDetails = /* @__PURE__ */ new Map();
    if (plan.phoneDigits !== null && rows.some((r) => r.matchedPhone)) {
      const digits = plan.phoneDigits;
      const detailRows = await ctx.storage.readOnly.query(
        async (client) => client.select({ workerId: workers.id, phoneNumber: phoneNumbers.phoneNumber }).from(workers).innerJoin(phoneNumbers, eq(phoneNumbers.contactId, workers.contactId)).where(
          and(
            inArray(workers.id, rowIds),
            sql2`regexp_replace(${phoneNumbers.phoneNumber}, '[^0-9]', '', 'g') LIKE ${`%${digits}`}`
          )
        )
      );
      for (const d of detailRows) {
        if (!phoneDetails.has(d.workerId)) phoneDetails.set(d.workerId, d.phoneNumber);
      }
    }
    return rows.map((r) => {
      const flags = {
        matchedName: r.matchedName === true,
        matchedSiriusId: r.matchedSiriusId === true,
        matchedWorkerId: r.matchedWorkerId === true,
        matchedPhone: r.matchedPhone === true,
        matchedSsn: r.matchedSsn === true
      };
      const detail = idDetails.get(r.id) ?? null;
      const phone = phoneDetails.get(r.id) ?? null;
      const subtitle = [`#${r.siriusId}`];
      if (flags.matchedWorkerId && detail) {
        subtitle.push(`${detail.typeName ?? "ID"} ${detail.value}`);
      }
      if (flags.matchedPhone && phone) subtitle.push(phone);
      return {
        id: r.id,
        title: r.displayName || `Worker #${r.siriusId}`,
        subtitle: subtitle.join(" \xB7 "),
        matchedOn: describeMatch(flags, detail?.typeName ?? null)
      };
    });
  }
};
registerQuicksearchPlugin(workerQuicksearchPlugin);

// server/plugins/quicksearch/plugins/grievance.ts
init_schema2();
init_schema();
import { or as or2, sql as sql3 } from "drizzle-orm";
var MIN_SIRIUS_ID_DIGITS = 8;
function planGrievanceSearch(rawQuery) {
  const query = rawQuery.trim();
  const digits = query.replace(/\D/g, "");
  return {
    classDescription: query,
    workerName: query,
    siriusId: digits.length >= MIN_SIRIUS_ID_DIGITS ? query : null
  };
}
function describeMatch2(row) {
  if (row.matchedSiriusId) return "Grievance number";
  if (row.matchedWorker) return "Worker";
  if (row.matchedClass) return "Class description";
  return void 0;
}
function buildGrievanceSearchQuery(client, plan, limit) {
  const query = plan.classDescription;
  const grievanceId = correlated(grievances.id);
  const siriusIdMatch = plan.siriusId !== null ? sql3`${grievances.siriusId} = ${plan.siriusId}` : sql3`false`;
  const classMatch = sql3`${grievances.classDescription} ILIKE ${`%${query}%`}`;
  const workerMatch = sql3`EXISTS (
    SELECT 1
    FROM ${grievanceWorkers} gw
    JOIN ${workers} w ON w.id = gw.worker_id
    JOIN ${contacts} c ON c.id = w.contact_id
    WHERE gw.grievance_id = ${grievanceId}
      AND c.display_name ILIKE ${`%${plan.workerName}%`}
  )`;
  const clauses = [siriusIdMatch, classMatch, workerMatch];
  return client.select({
    id: grievances.id,
    siriusId: grievances.siriusId,
    classDescription: grievances.classDescription,
    matchedSiriusId: siriusIdMatch,
    matchedClass: classMatch,
    matchedWorker: workerMatch,
    // The name of a worker on the grievance, preferring the primary one,
    // so a "matched on worker" row says WHICH worker.
    workerName: sql3`(
        SELECT c.display_name
        FROM ${grievanceWorkers} gw
        JOIN ${workers} w ON w.id = gw.worker_id
        JOIN ${contacts} c ON c.id = w.contact_id
        WHERE gw.grievance_id = ${grievanceId}
        ORDER BY gw."primary" DESC NULLS LAST, c.display_name
        LIMIT 1
      )`
  }).from(grievances).where(or2(...clauses)).orderBy(sql3`${grievances.siriusId} DESC`).limit(limit + 1);
}
var grievanceQuicksearchPlugin = {
  id: "grievance",
  name: "Grievances",
  description: "Find a grievance by its number, by the name of a worker on it, or by its class description.",
  icon: "gavel",
  // Grievances are an optional component and staff-only: a config naming this
  // searcher simply does not run where either is missing.
  requiredComponent: "grievance",
  requiredPolicy: "staff",
  needsReadOnlyDb: true,
  async search(ctx) {
    const plan = planGrievanceSearch(ctx.query);
    const rows = await ctx.storage.readOnly.query(
      async (client) => buildGrievanceSearchQuery(client, plan, ctx.limit)
    );
    return rows.map((r) => {
      const row = {
        id: r.id,
        siriusId: r.siriusId,
        classDescription: r.classDescription,
        matchedSiriusId: r.matchedSiriusId === true,
        matchedClass: r.matchedClass === true,
        matchedWorker: r.matchedWorker === true,
        workerName: r.workerName ?? null
      };
      const subtitleParts = [];
      if (row.workerName) subtitleParts.push(row.workerName);
      if (row.classDescription) subtitleParts.push(row.classDescription);
      return {
        id: row.id,
        title: row.siriusId,
        subtitle: subtitleParts.join(" \xB7 ") || null,
        matchedOn: describeMatch2(row)
      };
    });
  }
};
registerQuicksearchPlugin(grievanceQuicksearchPlugin);

// server/plugins/quicksearch/plugins/edls-sheet.ts
init_schema2();
init_date();
import { and as and2, asc, eq as eq2, gte, ne, or as or3, sql as sql4 } from "drizzle-orm";

// shared/utils/edls-sheet-label.ts
function formatEdlsSheetLabel(sheet) {
  const title = sheet.title.trim();
  const number = /^#?\s*(\d+)$/.exec(title);
  return `${sheet.ymd} - ${number ? `#${number[1]}` : title}`;
}

// server/plugins/quicksearch/plugins/edls-sheet.ts
init_unified_options();
init_component_cache();
var STATUS_LABELS = {
  draft: "Draft",
  request: "Requested",
  lock: "Scheduled",
  reserved: "Reserved",
  trash: "Trash"
};
function planEdlsSheetSearch(rawQuery, settings) {
  const query = rawQuery.trim();
  const idTypeIds = Array.isArray(settings.idTypeIds) ? settings.idTypeIds.filter((v) => typeof v === "string" && v.length > 0) : [];
  const workerIdValue = idTypeIds.length > 0 && query.length > 0 ? query : null;
  return {
    title: query,
    workerName: query,
    workerIdTypeIds: idTypeIds,
    workerIdValue
  };
}
async function settingsSchema2() {
  const types = await createUnifiedOptionsStorage().list("worker-id-type");
  const idTypes = Array.isArray(types) ? types : [];
  return {
    type: "object",
    properties: {
      idTypeIds: {
        type: "array",
        title: "Worker ID types to search",
        description: "A sheet is found when a worker on it carries one of these identifiers. Identifiers are matched exactly \u2014 a partial identifier finds nothing.",
        items: {
          type: "string",
          oneOf: idTypes.map((t) => ({ const: t.id, title: t.name }))
        },
        uniqueItems: true,
        default: []
      }
    },
    additionalProperties: false
  };
}
function describeMatch3(row) {
  if (row.matchedWorkerId) return row.idTypeName ?? "Worker ID";
  if (row.matchedWorkerName) return row.workerName ?? "Worker";
  if (row.matchedTitle) return "Title";
  return void 0;
}
var edlsSheetQuicksearchPlugin = {
  id: "edls-sheet",
  name: "EDLS Sheets",
  description: "Find an upcoming EDLS sheet by its title, by the name of a worker assigned to it, or by a configured worker ID type.",
  icon: "calendar-days",
  // EDLS is an optional component, and the sheets list itself is behind
  // `edls.any`: a config naming this searcher simply does not run where either
  // is missing.
  requiredComponent: "edls",
  requiredPolicy: "edls.any",
  needsReadOnlyDb: true,
  settingsSchema: settingsSchema2,
  async search(ctx) {
    const plan = planEdlsSheetSearch(ctx.query, ctx.settings);
    const contains = `%${plan.title}%`;
    const titleMatch = sql4`${edlsSheets.title} ILIKE ${contains}`;
    const workerNameMatch = sql4`EXISTS (
      SELECT 1
      FROM ${edlsCrews} c
      JOIN ${edlsAssignments} a ON a.crew_id = c.id
      JOIN ${workers} w ON w.id = a.worker_id
      JOIN ${contacts} ct ON ct.id = w.contact_id
      WHERE c.sheet_id = ${edlsSheets.id}
        AND ct.display_name ILIKE ${contains}
    )`;
    const idTypeList = plan.workerIdTypeIds.length > 0 ? sql4.join(
      plan.workerIdTypeIds.map((id) => sql4`${id}`),
      sql4`, `
    ) : null;
    const workerIdMatch = plan.workerIdValue !== null && idTypeList !== null ? sql4`EXISTS (
            SELECT 1
            FROM ${edlsCrews} c
            JOIN ${edlsAssignments} a ON a.crew_id = c.id
            JOIN ${workerIds} wi ON wi.worker_id = a.worker_id
            WHERE c.sheet_id = ${edlsSheets.id}
              AND wi.type_id IN (${idTypeList})
              AND wi.value = ${plan.workerIdValue}
          )` : sql4`false`;
    const matchedWorkerName = sql4`(
      SELECT ct.display_name
      FROM ${edlsCrews} c
      JOIN ${edlsAssignments} a ON a.crew_id = c.id
      JOIN ${workers} w ON w.id = a.worker_id
      JOIN ${contacts} ct ON ct.id = w.contact_id
      WHERE c.sheet_id = ${edlsSheets.id}
        AND ct.display_name ILIKE ${contains}
      ORDER BY ct.display_name
      LIMIT 1
    )`;
    const matchedIdTypeName = plan.workerIdValue !== null && idTypeList !== null ? sql4`(
            SELECT t.name
            FROM ${edlsCrews} c
            JOIN ${edlsAssignments} a ON a.crew_id = c.id
            JOIN ${workerIds} wi ON wi.worker_id = a.worker_id
            JOIN ${optionsWorkerIdType} t ON t.id = wi.type_id
            WHERE c.sheet_id = ${edlsSheets.id}
              AND wi.type_id IN (${idTypeList})
              AND wi.value = ${plan.workerIdValue}
            ORDER BY t.name
            LIMIT 1
          )` : sql4`NULL::text`;
    const jobGroupName = isComponentEnabledSync("dispatch.job_group") ? sql4`(
          SELECT jg.name FROM ${dispatchJobGroups} jg WHERE jg.id = ${edlsSheets.jobGroupId}
        )` : sql4`NULL::text`;
    const clauses = [titleMatch, workerNameMatch, workerIdMatch];
    const today = getTodayYmd();
    const rows = await ctx.storage.readOnly.query(
      async (client) => client.select({
        id: edlsSheets.id,
        title: edlsSheets.title,
        ymd: edlsSheets.ymd,
        status: edlsSheets.status,
        departmentName: optionsDepartment.name,
        facilityName: facilities.name,
        jobGroupName,
        matchedTitle: titleMatch,
        matchedWorkerName: workerNameMatch,
        matchedWorkerId: workerIdMatch,
        workerName: matchedWorkerName,
        idTypeName: matchedIdTypeName
      }).from(edlsSheets).leftJoin(optionsDepartment, eq2(edlsSheets.departmentId, optionsDepartment.id)).leftJoin(facilities, eq2(edlsSheets.facilityId, facilities.id)).where(
        and2(
          or3(...clauses),
          // Never a past sheet, whatever was typed.
          gte(edlsSheets.ymd, today),
          ne(edlsSheets.status, "trash")
        )
      ).orderBy(asc(edlsSheets.ymd), asc(edlsSheets.title)).limit(ctx.limit + 1)
    );
    return rows.map((r) => {
      const row = {
        id: r.id,
        title: r.title,
        ymd: r.ymd,
        status: r.status,
        departmentName: r.departmentName ?? null,
        jobGroupName: r.jobGroupName ?? null,
        facilityName: r.facilityName ?? null,
        matchedTitle: r.matchedTitle === true,
        matchedWorkerName: r.matchedWorkerName === true,
        matchedWorkerId: r.matchedWorkerId === true,
        workerName: r.workerName ?? null,
        idTypeName: r.idTypeName ?? null
      };
      const subtitleParts = [];
      if (row.departmentName) subtitleParts.push(row.departmentName);
      if (row.jobGroupName) subtitleParts.push(row.jobGroupName);
      if (row.facilityName) subtitleParts.push(row.facilityName);
      return {
        id: row.id,
        title: formatEdlsSheetLabel(row),
        subtitle: subtitleParts.join(" \xB7 "),
        badges: [STATUS_LABELS[row.status] ?? row.status],
        matchedOn: describeMatch3(row)
      };
    });
  }
};
registerQuicksearchPlugin(edlsSheetQuicksearchPlugin);

// server/plugins/quicksearch/plugins/go.ts
var goQuicksearchPlugin = {
  id: "go",
  name: "Go",
  description: "Go to a record by its ID, metadata ID, record sequence, or copied record badge.",
  icon: "search",
  async search(ctx) {
    const resolution = await resolveRecordGoIdentifier(ctx.query);
    if (resolution.kind !== "resolved") return [];
    if (!await authorizeRecordGoUser(ctx.user, resolution)) return [];
    const presentation = presentRecordGo(resolution);
    if (!presentation) return [];
    return [
      {
        ...presentation,
        matchedOn: "Record identifier"
      }
    ];
  }
};
registerQuicksearchPlugin(goQuicksearchPlugin);

// server/plugins/quicksearch/index.ts
var kindRegistered = false;
function registerQuicksearchKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "quicksearch",
    registry: quicksearchPluginRegistry,
    label: "Quicksearch",
    description: "Record types a user can search from anywhere in the app, and the roles each search is offered to.",
    // The manifest drives the administrative configuration page only — the
    // search itself never reads it — so it is administrator-only.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.name.localeCompare(b.name),
    // Attach each searcher's settings form so the generic plugin-config admin
    // UI can render it against a config row's `data`.
    decorateEntries: async (entries) => Promise.all(
      entries.map(async (entry) => {
        const plugin = quicksearchPluginRegistry.get(entry.id);
        if (!plugin) return entry;
        return {
          ...entry,
          configSchema: await resolveQuicksearchSchema(plugin),
          uiSchema: await resolveQuicksearchUiSchema(plugin)
        };
      })
    ),
    validateConfig: async (plugin, config) => validateQuicksearchSettings(plugin, config)
  });
  registerPluginConfigAdapter({
    pluginKind: "quicksearch",
    configSchema: z.object({
      ...baseConfigSchemaShape,
      roles: z.array(z.string().min(1)).min(1)
    }),
    searchParamsSchema: z.object({
      ...baseSearchSchemaShape,
      // The envelope field is named `roles`, so the generic filter bar sends
      // `roles=<roleId>`; map it onto the storage `role` contains-filter.
      roles: z.string().optional(),
      role: z.string().optional(),
      roleIn: z.array(z.string()).optional()
    }).transform(({ roles, ...rest }) => ({
      ...rest,
      ...roles !== void 0 ? { role: roles } : {}
    })),
    toRows: (input) => ({
      base: {
        pluginKind: "quicksearch",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      },
      subsidiary: {
        roles: input.roles
      }
    }),
    envelopeFields: [
      {
        name: "roles",
        label: "Offered to roles",
        type: "string",
        required: true,
        filterable: true,
        multiple: true,
        options: {
          endpoint: "/api/admin/roles",
          valueKey: "id",
          labelKey: "name"
        }
      }
    ]
  });
  kindRegistered = true;
}
function initializeQuicksearchPluginSystem() {
  registerQuicksearchKind();
  logger.info("Quicksearch plugins registered", {
    service: "quicksearch",
    plugins: quicksearchPluginRegistry.listIds()
  });
}

export {
  QUICKSEARCH_MIN_QUERY_LENGTH,
  runQuicksearch,
  userHasQuicksearch,
  initializeQuicksearchPluginSystem
};
