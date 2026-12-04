import {
  collectStatus,
  systemStatusPluginRegistry
} from "./chunk-KQLD4NIS.js";
import {
  FREEMAN_EDLS_FETCH_SHEETS_OPERATION,
  FREEMAN_EDLS_MIGRATE_COMPONENT_ID,
  FREEMAN_EDLS_MIGRATE_OPERATION,
  FREEMAN_EDLS_MIGRATE_PLUGIN_ID
} from "./chunk-BYLB4DQH.js";
import {
  init_registry,
  recomputeDenormEntity
} from "./chunk-6UZGSNXX.js";
import {
  init_wizards
} from "./chunk-LS5MREIR.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  wizardPluginRegistry
} from "./chunk-GUXMWZHR.js";
import {
  init_json_schema_validator,
  validateAgainstSchema
} from "./chunk-4IM5HZUL.js";
import {
  init_components,
  isComponentEnabled,
  requireComponent
} from "./chunk-MDAB2VDS.js";
import {
  getEffectiveUser,
  init_masquerade
} from "./chunk-NF2H36KS.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  getPluginConfigAdapter,
  init_config_adapter,
  listPluginConfigAdapters,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  PluginRegistry,
  enforcePluginGating
} from "./chunk-ZCCRDS4B.js";
import {
  checkAccess,
  definePolicy,
  getAccessStorage,
  init_access_policies,
  init_access_policy_evaluator,
  registerPolicy,
  requireAccess
} from "./chunk-AEREPK3C.js";
import {
  init_commStatus,
  init_component_cache,
  init_database,
  init_sheets,
  init_storage,
  isComponentEnabledSync,
  storage,
  validate
} from "./chunk-ENP6X6TC.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  getPluginKind,
  init_kinds,
  listPluginKindRegistrations,
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  createUnifiedOptionsStorage,
  init_unified_options
} from "./chunk-HN6H6RFX.js";
import {
  getRequestContext,
  init_request_context,
  requestContext,
  withFrameworkWrite
} from "./chunk-7WLAAWRF.js";
import {
  init_maintenance_flag,
  isMaintenanceActive,
  isMaintenanceModeError,
  sendIfMaintenanceRefusal
} from "./chunk-467LYBH2.js";
import {
  eventBus,
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context,
  runInSavepoint,
  runInTransaction,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  addDaysYmd,
  bargainingUnits,
  cardchecks,
  contacts,
  dispatchJobGroups,
  edlsAssignments,
  edlsCrews,
  edlsSheets,
  employers,
  facilities,
  getTodayYmd,
  init_date,
  init_schema11 as init_schema3,
  init_schema2 as init_schema,
  optionsClassifications,
  optionsDepartment,
  optionsEdlsShowStatus,
  optionsEdlsTasks,
  optionsEmploymentStatus,
  optionsWorkerMs,
  users,
  wizardEmployerMonthly,
  wizards,
  workerHours,
  workerIds,
  workerStewardAssignments,
  workers
} from "./chunk-FJFQW5GF.js";
import {
  init_schema as init_schema2,
  insertFreemanCrewleadSchema
} from "./chunk-PQQP2OFH.js";
import {
  __export
} from "./chunk-R4ZCV5SP.js";

// components/freeman/server/startup.ts
var startup_exports = {};
__export(startup_exports, {
  registerRoutes: () => registerRoutes,
  start: () => start
});

// components/freeman/server/modules/sitespecific/freeman/second-shift.ts
init_database();
init_unified_options();
init_components();
function defaultDeps() {
  return { storage, unifiedOptions: createUnifiedOptionsStorage() };
}
async function resolveConfig(deps) {
  const [idTypeRows, msRows] = await Promise.all([
    deps.unifiedOptions.list("worker-id-type"),
    deps.unifiedOptions.list("worker-ms")
  ]);
  const freemanType = idTypeRows.find((r) => r.siriusId === "freeman_ein");
  const secondType = idTypeRows.find((r) => r.siriusId === "2nd");
  const secondMs = msRows.find((r) => r.siriusId === "2nd");
  const missingTypes = [];
  if (!freemanType) missingTypes.push("freeman_ein");
  if (!secondType) missingTypes.push("2nd");
  const missingMemberStatuses = [];
  if (!secondMs) missingMemberStatuses.push("2nd");
  if (missingTypes.length > 0 || missingMemberStatuses.length > 0) {
    return { ok: false, missingTypes, missingMemberStatuses };
  }
  return {
    ok: true,
    freemanTypeId: freemanType.id,
    secondTypeId: secondType.id,
    secondMsId: secondMs.id,
    secondMsIndustryId: secondMs.industryId
  };
}
function configErrorResponse(cfg) {
  return {
    configError: {
      missingTypes: cfg.missingTypes,
      missingMemberStatuses: cfg.missingMemberStatuses
    }
  };
}
async function buildSourceEligibility(deps, workerId, freemanTypeId, secondTypeId) {
  const ids = await deps.storage.workerIds.getWorkerIdsByWorkerId(workerId);
  const freemanRow = ids.find((row) => row.typeId === freemanTypeId);
  const secondRow = ids.find((row) => row.typeId === secondTypeId);
  return {
    source: {
      hasFreemanId: !!freemanRow,
      has2ndId: !!secondRow
    },
    freemanValue: freemanRow?.value ?? null,
    secondValue: secondRow?.value ?? null
  };
}
async function resolvePartner(deps, workerId, value) {
  const partner = await deps.storage.workers.getWorker(workerId);
  if (!partner) return null;
  const contact = await deps.storage.contacts.getContact(partner.contactId);
  const displayName = contact?.displayName ?? "(unknown)";
  return { workerId: partner.id, displayName, value };
}
async function findSecondShiftFrom(deps, workerId) {
  const cfg = await resolveConfig(deps);
  if (!cfg.ok) return configErrorResponse(cfg);
  const { source: source2, secondValue } = await buildSourceEligibility(
    deps,
    workerId,
    cfg.freemanTypeId,
    cfg.secondTypeId
  );
  if (!secondValue) return { link: null, source: source2 };
  const match = await deps.storage.workerIds.getWorkerIdByTypeAndValue(
    cfg.freemanTypeId,
    secondValue
  );
  if (!match || match.workerId === workerId) return { link: null, source: source2 };
  const link = await resolvePartner(deps, match.workerId, secondValue);
  return { link, source: source2 };
}
async function findSecondShiftTo(deps, workerId) {
  const cfg = await resolveConfig(deps);
  if (!cfg.ok) return configErrorResponse(cfg);
  const { source: source2, freemanValue } = await buildSourceEligibility(
    deps,
    workerId,
    cfg.freemanTypeId,
    cfg.secondTypeId
  );
  if (!freemanValue) return { link: null, source: source2 };
  const match = await deps.storage.workerIds.getWorkerIdByTypeAndValue(
    cfg.secondTypeId,
    freemanValue
  );
  if (!match || match.workerId === workerId) return { link: null, source: source2 };
  const link = await resolvePartner(deps, match.workerId, freemanValue);
  return { link, source: source2 };
}
function buildDesiredComponents(sourceContact) {
  const family = sourceContact.family ?? null;
  return {
    title: sourceContact.title ?? null,
    given: sourceContact.given ?? null,
    middle: sourceContact.middle ?? null,
    family: family ? `${family} 2nd` : "2nd",
    generational: sourceContact.generational ?? null,
    credentials: sourceContact.credentials ?? null
  };
}
function nameComponentsDiffer(a, b) {
  return (a.title ?? null) !== (b.title ?? null) || (a.given ?? null) !== (b.given ?? null) || (a.middle ?? null) !== (b.middle ?? null) || (a.family ?? null) !== (b.family ?? null) || (a.generational ?? null) !== (b.generational ?? null) || (a.credentials ?? null) !== (b.credentials ?? null);
}
function todayDateString() {
  const d = /* @__PURE__ */ new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function componentsToInput(c) {
  const out = {};
  if (c.title) out.title = c.title;
  if (c.given) out.given = c.given;
  if (c.middle) out.middle = c.middle;
  if (c.family) out.family = c.family;
  if (c.generational) out.generational = c.generational;
  if (c.credentials) out.credentials = c.credentials;
  return out;
}
async function syncSecondShift(deps, primaryWorkerId) {
  const cfg = await resolveConfig(deps);
  if (!cfg.ok) {
    return {
      configError: {
        missingTypes: cfg.missingTypes,
        missingMemberStatuses: cfg.missingMemberStatuses
      }
    };
  }
  const primary = await deps.storage.workers.getWorker(primaryWorkerId);
  if (!primary) {
    return {
      error: { code: "WORKER_NOT_FOUND", message: "Worker not found." }
    };
  }
  const { source: source2, freemanValue, secondValue } = await buildSourceEligibility(
    deps,
    primaryWorkerId,
    cfg.freemanTypeId,
    cfg.secondTypeId
  );
  if (secondValue) {
    return {
      error: {
        code: "HAS_2ND_ID",
        message: "Cannot create a shadow of a shadow: this worker already has a 2nd ID."
      }
    };
  }
  if (!freemanValue) {
    return {
      error: {
        code: "MISSING_FREEMAN_ID",
        message: "Worker is missing a Freeman ID; cannot create a 2nd shift shadow."
      }
    };
  }
  const sourceContact = await deps.storage.contacts.getContact(primary.contactId);
  const desired = buildDesiredComponents(sourceContact ?? {});
  const existing = await deps.storage.workerIds.getWorkerIdByTypeAndValue(
    cfg.secondTypeId,
    freemanValue
  );
  let shadowWorkerId;
  if (existing) {
    shadowWorkerId = existing.workerId;
    const shadowWorker = await deps.storage.workers.getWorker(shadowWorkerId);
    if (shadowWorker) {
      const shadowContact = await deps.storage.contacts.getContact(shadowWorker.contactId);
      if (!shadowContact || nameComponentsDiffer(desired, shadowContact)) {
        await deps.storage.workers.updateWorkerContactNameComponents(
          shadowWorkerId,
          componentsToInput(desired)
        );
      }
    }
  } else {
    const initialDisplayName = [desired.given, desired.family].filter(Boolean).join(" ") || "2nd";
    const created = await deps.storage.workers.createWorker(initialDisplayName);
    shadowWorkerId = created.id;
    await deps.storage.workers.updateWorkerContactNameComponents(
      shadowWorkerId,
      componentsToInput(desired)
    );
    await deps.storage.workerIds.createWorkerId({
      workerId: shadowWorkerId,
      typeId: cfg.secondTypeId,
      value: freemanValue
    });
  }
  const mshEntries = await deps.storage.workerMsh.getWorkerMsh(shadowWorkerId);
  const latestForIndustry = pickLatestForIndustry(mshEntries, cfg.secondMsIndustryId);
  if (!latestForIndustry || latestForIndustry.msId !== cfg.secondMsId) {
    await deps.storage.workerMsh.createWorkerMsh({
      workerId: shadowWorkerId,
      date: todayDateString(),
      msId: cfg.secondMsId,
      industryId: cfg.secondMsIndustryId
    });
  }
  const refreshedContact = await deps.storage.contacts.getContact(
    (await deps.storage.workers.getWorker(shadowWorkerId))?.contactId ?? ""
  );
  const displayName = refreshedContact?.displayName ?? "(unknown)";
  return {
    link: { workerId: shadowWorkerId, displayName, value: freemanValue },
    // Eligibility reflects the *primary's* state, which is unchanged by sync.
    source: source2
  };
}
function pickLatestForIndustry(entries, industryId) {
  const filtered = entries.filter((e) => e.industryId === industryId && e.msId);
  if (filtered.length === 0) return null;
  filtered.sort((a, b) => {
    const da = a.date ?? "";
    const db = b.date ?? "";
    if (da !== db) return db.localeCompare(da);
    const ca = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const cb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (ca !== cb) return cb - ca;
    return (b.id ?? "").localeCompare(a.id ?? "");
  });
  const top = filtered[0];
  return { msId: top.msId, date: top.date ?? "" };
}
function registerFreemanSecondShiftRoutes(app, requireAuth, requireAccess2) {
  const freemanComponent = requireComponent("sitespecific.freeman");
  const viewerGate = requireAccess2("edls.any");
  const coordinatorGate = requireAccess2("edls.coordinator");
  async function handleGet(req, res, finder) {
    try {
      const deps = defaultDeps();
      const workerId = req.params.id;
      const worker = await deps.storage.workers.getWorker(workerId);
      if (!worker) {
        return res.status(404).json({ message: "Worker not found" });
      }
      const result = await finder(deps, workerId);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to resolve second shift link";
      res.status(500).json({ message });
    }
  }
  app.get(
    "/api/workers/:id/sitespecific/freeman/2nd-from",
    requireAuth,
    freemanComponent,
    viewerGate,
    (req, res) => handleGet(req, res, findSecondShiftFrom)
  );
  app.get(
    "/api/workers/:id/sitespecific/freeman/2nd-to",
    requireAuth,
    freemanComponent,
    viewerGate,
    (req, res) => handleGet(req, res, findSecondShiftTo)
  );
  app.put(
    "/api/workers/:id/sitespecific/freeman/2nd-to",
    requireAuth,
    freemanComponent,
    coordinatorGate,
    async (req, res) => {
      try {
        const deps = defaultDeps();
        const workerId = req.params.id;
        const worker = await deps.storage.workers.getWorker(workerId);
        if (!worker) {
          return res.status(404).json({ message: "Worker not found" });
        }
        const result = await syncSecondShift(deps, workerId);
        if ("configError" in result) {
          return res.status(409).json(result);
        }
        if ("error" in result) {
          return res.status(400).json({ message: result.error.message, code: result.error.code });
        }
        res.json(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to sync second shift worker";
        res.status(500).json({ message });
      }
    }
  );
}

// components/freeman/server/modules/sitespecific/freeman/crewleads.ts
init_components();
init_storage();
init_schema2();

// components/freeman/server/modules/sitespecific/freeman/crewleads-transfer.ts
init_storage();
init_transaction_context();
import { createHash } from "node:crypto";
import { z } from "zod";

// shared/optionsTransfer.ts
function summarizeOptionsImport(items) {
  const summary = { create: 0, update: 0, unchanged: 0, delete: 0, skipped: 0 };
  for (const item of items) {
    summary[item.action] += 1;
  }
  return summary;
}
function optionsImportHasWrites(items) {
  return items.some(
    (item) => item.action === "create" || item.action === "update" || item.action === "delete"
  );
}

// components/freeman/shared/freemanCrewleadsTransfer.ts
var CREW_LEADS_TRANSFER_TYPE = "freeman-crew-leads";
function planCrewLeadsImport(text3, mode, existing) {
  const errors = [];
  const items = [];
  const fail = (position, message) => errors.push({ position, name: null, message });
  const input = text3.replace(/^\uFEFF/, "").trim();
  const records = [];
  let explicitEmpty = false;
  if (!input) {
    fail(null, "Paste JSON or Name | Sirius ID lines. Blank input cannot clear the list.");
  } else if (/^[{["]|^(null|true|false)\b/.test(input)) {
    try {
      const json = JSON.parse(input);
      const envelope = json;
      const list2 = Array.isArray(json) ? json : envelope?.type === CREW_LEADS_TRANSFER_TYPE ? envelope.records : void 0;
      if (!Array.isArray(list2)) {
        fail(null, `Expected a records array with type "${CREW_LEADS_TRANSFER_TYPE}", or a bare JSON array.`);
      } else {
        explicitEmpty = list2.length === 0;
        list2.forEach((raw, i) => records.push({ raw, position: i + 1 }));
      }
    } catch {
      fail(null, "Invalid JSON. Fix its syntax before importing.");
    }
  } else {
    input.split(/\r\n|\n|\r/).forEach((line, i) => {
      if (!line.trim()) return;
      const fields = line.split(/[|\t]/);
      if (fields.length !== 2) {
        fail(i + 1, "Expected exactly Name | Sirius ID (or two tab-separated values).");
      } else {
        records.push({ raw: { name: fields[0], siriusId: fields[1] }, position: i + 1 });
      }
    });
  }
  const bySirius = /* @__PURE__ */ new Map();
  for (const row of existing) {
    const key = row.siriusId.trim();
    const matches = bySirius.get(key) ?? [];
    matches.push(row);
    bySirius.set(key, matches);
  }
  for (const [key, matches] of bySirius) {
    if (!key || matches.length > 1) fail(null, `Existing Sirius ID "${key}" is blank or ambiguous. Correct existing records first.`);
  }
  const seen = /* @__PURE__ */ new Map();
  for (const { raw, position } of records) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      fail(position, "Expected a record with string name and siriusId fields.");
      continue;
    }
    const record2 = raw;
    if (typeof record2.name !== "string" || !record2.name.trim() || typeof record2.siriusId !== "string" || !record2.siriusId.trim()) {
      fail(position, "Name and Sirius ID must both be non-empty strings. Quote JSON IDs to preserve leading zeroes.");
      continue;
    }
    const name = record2.name.trim();
    const siriusId = record2.siriusId.trim();
    if (seen.has(siriusId)) {
      fail(position, `Duplicate Sirius ID "${siriusId}" (first appears at row ${seen.get(siriusId)}).`);
      continue;
    }
    seen.set(siriusId, position);
    const row = bySirius.get(siriusId)?.[0];
    const changes = !row ? [{ field: "name", from: null, to: name }, { field: "siriusId", from: null, to: siriusId }] : row.name === name ? [] : [{ field: "name", from: row.name, to: name }];
    items.push({
      position,
      name,
      siriusId,
      existingId: row?.id ?? null,
      changes,
      action: !row ? "create" : changes.length ? "update" : "unchanged"
    });
  }
  if (mode === "replace" && errors.length === 0) {
    for (const row of existing) {
      if (!seen.has(row.siriusId.trim())) items.push({
        position: null,
        name: row.name,
        siriusId: row.siriusId,
        existingId: row.id,
        action: "delete",
        changes: []
      });
    }
  }
  return { items, errors, summary: summarizeOptionsImport(items), clearAll: mode === "replace" && explicitEmpty };
}

// components/freeman/server/modules/sitespecific/freeman/crewleads-transfer.ts
var inputSchema = z.object({
  text: z.string().max(2e6),
  mode: z.enum(["merge", "replace"]),
  token: z.string().optional(),
  confirmDeletion: z.boolean().optional()
});
function registerCrewLeadsTransferRoutes(app, readGates, writeGates) {
  const base = "/api/sitespecific/freeman/crewleads";
  const crewleads = storage.freemanCrewleads;
  app.get(`${base}/export`, ...readGates, async (_req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const records = (await crewleads.getAll()).map(({ name, siriusId }) => ({ name, siriusId }));
      res.json({ type: CREW_LEADS_TRANSFER_TYPE, exportedAt: (/* @__PURE__ */ new Date()).toISOString(), records });
    } catch {
      res.status(500).json({ message: "Could not export crew leads." });
    }
  });
  for (const operation of ["preview", "apply"]) {
    app.post(`${base}/import/${operation}`, ...writeGates, async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const parsed = inputSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Invalid import request.", errors: parsed.error.flatten() });
      const { text: text3, mode, token: expectedToken, confirmDeletion } = parsed.data;
      try {
        const result = await runInTransaction(async () => {
          if (operation === "apply") await crewleads.lockForImport();
          const rows = await crewleads.getAll();
          const plan = planCrewLeadsImport(text3, mode, rows);
          const token = createHash("sha256").update(JSON.stringify({
            text: text3,
            mode,
            rows: rows.map(({ id, siriusId, name }) => ({ id, siriusId, name })).sort((a, b) => a.id.localeCompare(b.id))
          })).digest("hex");
          const response = { ...plan, token, applied: false };
          if (operation === "preview" || plan.errors.length) return response;
          if (expectedToken !== token) return {
            ...response,
            stale: true,
            errors: [{ position: null, name: null, message: "The list or input has changed. Preview again and confirm the new changes." }]
          };
          if (plan.summary.delete > 0 && !confirmDeletion) return {
            ...response,
            errors: [{ position: null, name: null, message: "Confirm the previewed deletions before applying." }]
          };
          for (const item of plan.items) {
            if (item.action === "create") await crewleads.create({ name: item.name, siriusId: item.siriusId });
            if (item.action === "update" && item.existingId) {
              if (!await crewleads.update(item.existingId, { name: item.name })) throw new Error("Record disappeared");
            }
            if (item.action === "delete" && item.existingId) {
              if (!await crewleads.delete(item.existingId)) throw new Error("Record disappeared");
            }
          }
          return { ...response, applied: true };
        });
        res.json(result);
      } catch {
        res.status(500).json({ message: "The import could not be applied. No records were changed. Preview again before retrying." });
      }
    });
  }
}

// components/freeman/server/modules/sitespecific/freeman/crewleads.ts
function registerFreemanCrewleadsRoutes(app, requireAuth, requirePermission, requireAccess2) {
  const crewleadsStorage = storage.freemanCrewleads;
  const componentMiddleware = requireComponent("sitespecific.freeman");
  const viewerGate = requireAccess2("edls.any");
  const managerGate = requirePermission("edls.manager");
  registerCrewLeadsTransferRoutes(
    app,
    [requireAuth, componentMiddleware, viewerGate],
    [requireAuth, componentMiddleware, managerGate]
  );
  const tableUnavailable = (res) => res.status(503).json({
    message: "Freeman Crew Leads table does not exist. Please enable the Freeman component first."
  });
  app.get(
    "/api/sitespecific/freeman/crewleads",
    requireAuth,
    componentMiddleware,
    viewerGate,
    async (_req, res) => {
      try {
        if (!await crewleadsStorage.tableExists()) return tableUnavailable(res);
        const records = await crewleadsStorage.getAll();
        res.json(records);
      } catch (error) {
        console.error("Failed to fetch Freeman crew leads:", error);
        res.status(500).json({ message: "Failed to fetch crew leads" });
      }
    }
  );
  app.get(
    "/api/sitespecific/freeman/crewleads/:id",
    requireAuth,
    componentMiddleware,
    viewerGate,
    async (req, res) => {
      try {
        if (!await crewleadsStorage.tableExists()) return tableUnavailable(res);
        const record2 = await crewleadsStorage.get(req.params.id);
        if (!record2) return res.status(404).json({ message: "Crew lead not found" });
        res.json(record2);
      } catch (error) {
        console.error("Failed to fetch Freeman crew lead:", error);
        res.status(500).json({ message: "Failed to fetch crew lead" });
      }
    }
  );
  app.post(
    "/api/sitespecific/freeman/crewleads",
    requireAuth,
    componentMiddleware,
    managerGate,
    async (req, res) => {
      try {
        if (!await crewleadsStorage.tableExists()) return tableUnavailable(res);
        const parsed = insertFreemanCrewleadSchema.parse(req.body);
        const record2 = await crewleadsStorage.create(parsed);
        res.status(201).json(record2);
      } catch (error) {
        if (error?.name === "ZodError") {
          return res.status(400).json({ message: "Invalid data", errors: error.errors });
        }
        if (error?.code === "23505") {
          return res.status(409).json({ message: "A crew lead with this Sirius ID already exists" });
        }
        console.error("Failed to create Freeman crew lead:", error);
        res.status(500).json({ message: "Failed to create crew lead" });
      }
    }
  );
  const updateHandler = async (req, res) => {
    try {
      if (!await crewleadsStorage.tableExists()) return tableUnavailable(res);
      const parsed = insertFreemanCrewleadSchema.partial().parse(req.body);
      const record2 = await crewleadsStorage.update(req.params.id, parsed);
      if (!record2) return res.status(404).json({ message: "Crew lead not found" });
      res.json(record2);
    } catch (error) {
      if (error?.name === "ZodError") {
        return res.status(400).json({ message: "Invalid data", errors: error.errors });
      }
      if (error?.code === "23505") {
        return res.status(409).json({ message: "A crew lead with this Sirius ID already exists" });
      }
      console.error("Failed to update Freeman crew lead:", error);
      res.status(500).json({ message: "Failed to update crew lead" });
    }
  };
  app.put(
    "/api/sitespecific/freeman/crewleads/:id",
    requireAuth,
    componentMiddleware,
    managerGate,
    updateHandler
  );
  app.patch(
    "/api/sitespecific/freeman/crewleads/:id",
    requireAuth,
    componentMiddleware,
    managerGate,
    updateHandler
  );
  app.delete(
    "/api/sitespecific/freeman/crewleads/:id",
    requireAuth,
    componentMiddleware,
    managerGate,
    async (req, res) => {
      try {
        if (!await crewleadsStorage.tableExists()) return tableUnavailable(res);
        const success = await crewleadsStorage.delete(req.params.id);
        if (!success) return res.status(404).json({ message: "Crew lead not found" });
        res.json({ success: true });
      } catch (error) {
        console.error("Failed to delete Freeman crew lead:", error);
        res.status(500).json({ message: "Failed to delete crew lead" });
      }
    }
  );
}

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/routes.ts
init_components();
init_storage();
init_logger();
init_maintenance_flag();
import { randomUUID as randomUUID2 } from "node:crypto";
import { z as z3 } from "zod";

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/sweep.ts
init_storage();
init_transaction_context();

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/paging.ts
init_webclient();
var FREEMAN_EDLS_MIGRATE_PAGE_SIZE = 500;
var FREEMAN_EDLS_MIGRATE_MAX_PAGES = 200;
function buildRawDataRequest(table, orderColumn, limit, offset) {
  return {
    table,
    orderColumn,
    limit,
    offset
  };
}
function extractPageRows(result) {
  if (!result.success) {
    return { ok: false, rows: [], result, error: result.error ?? "The legacy system refused the request." };
  }
  const inner = result.data?.data;
  if (!inner || typeof inner !== "object" || Array.isArray(inner)) {
    return {
      ok: false,
      rows: [],
      result,
      error: "The legacy system answered without a data section."
    };
  }
  const section = inner;
  if (section.success !== true) {
    return {
      ok: false,
      rows: [],
      result,
      error: section.success === false ? "The legacy system reported the query itself failed." : "The legacy system answered without saying whether the query succeeded."
    };
  }
  if (!Array.isArray(section.records)) {
    return {
      ok: false,
      rows: [],
      result,
      error: "The legacy system answered without a row list."
    };
  }
  const rows = [];
  for (const record2 of section.records) {
    if (!record2 || typeof record2 !== "object" || Array.isArray(record2)) {
      return {
        ok: false,
        rows: [],
        result,
        error: "The legacy system returned something that is not a row."
      };
    }
    rows.push(record2);
  }
  return { ok: true, rows, result };
}
async function fetchLegacyPage(table, orderColumn, limit, offset) {
  const response = await wcRequest({
    vendor: { pluginId: FREEMAN_EDLS_MIGRATE_PLUGIN_ID },
    operation: FREEMAN_EDLS_MIGRATE_OPERATION,
    args: buildRawDataRequest(table, orderColumn, limit, offset)
  });
  if (response.outcome !== "success" || !response.value) {
    throw response.cause ?? new Error(
      response.error ?? "The legacy Freeman EDLS request was not attempted."
    );
  }
  const result = response.value;
  return extractPageRows(result);
}
async function readLegacyTable(options) {
  const pageSize = options.pageSize ?? FREEMAN_EDLS_MIGRATE_PAGE_SIZE;
  const maxPages = options.maxPages ?? FREEMAN_EDLS_MIGRATE_MAX_PAGES;
  let pages = 0;
  let rowsRead = 0;
  let rowsKept = 0;
  while (pages < maxPages) {
    const page = await fetchLegacyPage(
      options.table,
      options.orderColumn,
      pageSize,
      pages * pageSize
    );
    pages += 1;
    if (!page.ok) {
      return {
        table: options.table,
        stoppedBecause: "refused",
        complete: false,
        pages,
        rowsRead,
        rowsKept,
        error: page.error,
        failure: page.result
      };
    }
    rowsRead += page.rows.length;
    const kept = await options.onRows(page.rows);
    rowsKept += typeof kept === "number" ? kept : page.rows.length;
    if (page.rows.length < pageSize) {
      return {
        table: options.table,
        stoppedBecause: "complete",
        complete: true,
        pages,
        rowsRead,
        rowsKept
      };
    }
  }
  return {
    table: options.table,
    stoppedBecause: "page_cap",
    complete: false,
    pages,
    rowsRead,
    rowsKept,
    error: `Stopped after the ${maxPages}-page limit; the table has more rows than expected.`
  };
}

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/sweep.ts
var FREEMAN_EDLS_NODE_TABLE = "node";
var FREEMAN_EDLS_NODE_ORDER_COLUMN = "nid";
var FREEMAN_EDLS_SHEET_NODE_TYPE = "sirius_edls_sheet";
var FREEMAN_EDLS_FIELD_TABLES = [
  { table: "field_data_field_sirius_edls_sheet_status", label: "Sheet status" },
  { table: "field_data_field_grievance_rep_assignee", label: "Rep assignee" },
  { table: "field_data_field_grievance_rep_watching", label: "Rep watching" },
  { table: "field_data_field_sirius_date_start", label: "Start date" },
  { table: "field_data_field_sirius_dispatch_job_group", label: "Job group" },
  { table: "field_data_field_grievance_department_tid", label: "Department" },
  { table: "field_data_field_sirius_job_number", label: "Job number" },
  { table: "field_data_field_sirius_dispatch_facility", label: "Facility" },
  { table: "field_data_field_sirius_count", label: "Count" },
  { table: "field_data_field_sirius_json", label: "Sirius JSON" }
];
var FREEMAN_EDLS_FIELD_ORDER_COLUMN = "entity_id";
function nowStamp() {
  return { started: Date.now(), timestamp: (/* @__PURE__ */ new Date()).toISOString() };
}
function text(value) {
  return value === null || value === void 0 ? "" : String(value);
}
async function runFreemanEdlsNodeSweep() {
  const { started, timestamp } = nowStamp();
  const sheets = [];
  const read = await readLegacyTable({
    table: FREEMAN_EDLS_NODE_TABLE,
    orderColumn: FREEMAN_EDLS_NODE_ORDER_COLUMN,
    onRows: (rows) => {
      let kept = 0;
      for (const row of rows) {
        if (text(row.type) !== FREEMAN_EDLS_SHEET_NODE_TYPE) continue;
        const nid = text(row.nid);
        if (!nid) continue;
        sheets.push({ nid, type: text(row.type), node: row });
        kept += 1;
      }
      return kept;
    }
  });
  const base = {
    reads: [read],
    nodesRead: read.rowsRead,
    sheetsFound: sheets.length,
    timestamp
  };
  if (!read.complete) {
    return {
      ...base,
      complete: false,
      error: read.error ?? "The legacy node table could not be read in full.",
      sheetsStaged: 0,
      sheetsRemoved: 0,
      durationMs: Date.now() - started
    };
  }
  const { sheetsStaged, sheetsRemoved } = await runInTransaction(async () => {
    const written = await storage.freemanEdlsMigrateStaging.upsertNodes(sheets);
    const removed = await storage.freemanEdlsMigrateStaging.deleteNidsNotIn(
      sheets.map((sheet) => sheet.nid)
    );
    return { sheetsStaged: written, sheetsRemoved: removed };
  });
  return {
    ...base,
    complete: true,
    sheetsStaged,
    sheetsRemoved,
    durationMs: Date.now() - started
  };
}
async function runFreemanEdlsFieldSweep() {
  const { started, timestamp } = nowStamp();
  const stagedNids = await storage.freemanEdlsMigrateStaging.listNids();
  const wanted = new Set(stagedNids);
  const reads = [];
  const perTable = [];
  const collected = /* @__PURE__ */ new Map();
  if (wanted.size === 0) {
    return {
      complete: false,
      error: "No sheets are staged yet. Run the node sweep first.",
      reads,
      perTable,
      stagedSheets: 0,
      sheetsUpdated: 0,
      durationMs: Date.now() - started,
      timestamp
    };
  }
  for (const { table, label } of FREEMAN_EDLS_FIELD_TABLES) {
    const read = await readLegacyTable({
      table,
      orderColumn: FREEMAN_EDLS_FIELD_ORDER_COLUMN,
      onRows: (rows) => {
        let kept = 0;
        for (const row of rows) {
          if (text(row.entity_type) !== "node") continue;
          if (text(row.deleted) !== "0") continue;
          const nid = text(row.entity_id);
          if (!wanted.has(nid)) continue;
          let forNode = collected.get(nid);
          if (!forNode) {
            forNode = {};
            collected.set(nid, forNode);
          }
          (forNode[table] ??= []).push(row);
          kept += 1;
        }
        return kept;
      }
    });
    reads.push(read);
    perTable.push({
      table,
      label,
      rowsRead: read.rowsRead,
      rowsKept: read.rowsKept,
      complete: read.complete,
      error: read.error
    });
    if (!read.complete) {
      return {
        complete: false,
        error: `${label} (${table}): ${read.error ?? "could not be read in full."}`,
        reads,
        perTable,
        stagedSheets: wanted.size,
        sheetsUpdated: 0,
        durationMs: Date.now() - started,
        timestamp
      };
    }
  }
  const sheetsUpdated = await runInTransaction(async () => {
    let updatedCount = 0;
    for (const nid of stagedNids) {
      const updated = await storage.freemanEdlsMigrateStaging.setFieldRows(
        nid,
        collected.get(nid) ?? {}
      );
      if (updated) updatedCount += 1;
    }
    return updatedCount;
  });
  return {
    complete: true,
    reads,
    perTable,
    stagedSheets: wanted.size,
    sheetsUpdated,
    durationMs: Date.now() - started,
    timestamp
  };
}

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/import.ts
init_storage();
init_transaction_context();
init_sheets();
init_webclient();
init_logger();
init_request_context();
init_maintenance_flag();
init_components();
import { createHash as createHash2, randomUUID } from "crypto";
import { isDeepStrictEqual } from "node:util";
import { z as z2 } from "zod";
import { and, asc, eq, sql } from "drizzle-orm";

// server/modules/edls/supervisor-context.ts
init_storage();
init_access_policy_evaluator();
async function getEdlsSettings() {
  const variable = await storage.variables.getByName("edls_settings");
  if (!variable?.value) {
    return { supervisor_role: null, employer: null, worker_id_type: null };
  }
  try {
    const parsed = typeof variable.value === "string" ? JSON.parse(variable.value) : variable.value;
    return {
      supervisor_role: typeof parsed.supervisor_role === "string" ? parsed.supervisor_role : null,
      employer: typeof parsed.employer === "string" ? parsed.employer : null,
      worker_id_type: typeof parsed.worker_id_type === "string" ? parsed.worker_id_type : null
    };
  } catch {
    return { supervisor_role: null, employer: null, worker_id_type: null };
  }
}
async function getSupervisorOptions(supervisorRoleId) {
  if (!supervisorRoleId) {
    return [];
  }
  const usersWithRole = await storage.users.getUsersWithRole(supervisorRoleId);
  return usersWithRole.map((user) => ({
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email
  }));
}
async function getAssigneeOptions() {
  const permissions = ["edls.coordinator", "edls.manager", "edls.supervisor", "edls.worker.advisor"];
  const users2 = await storage.users.getUsersWithAnyPermission(permissions);
  return users2.map((user) => ({
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email
  }));
}
async function getSupervisorContext(userId, sheetId) {
  const settings = await getEdlsSettings();
  const [options, assigneeOptions] = await Promise.all([
    getSupervisorOptions(settings.supervisor_role),
    getAssigneeOptions()
  ]);
  const currentUserInList = options.some((opt) => opt.id === userId);
  let canManage = false;
  if (sheetId) {
    const user = await storage.users.getUser(userId);
    if (user) {
      const result = await checkAccess("edls.sheet.manage", user, sheetId);
      canManage = result.granted;
    }
  } else {
    const isAdmin = await storage.users.userHasPermission(userId, "admin");
    const isManager = await storage.users.userHasPermission(userId, "edls.manager");
    const isCoordinator = await storage.users.userHasPermission(userId, "edls.coordinator");
    const isWorkerAdvisor = await storage.users.userHasPermission(userId, "edls.worker.advisor");
    const isSupervisor = await storage.users.userHasPermission(userId, "edls.supervisor");
    canManage = isAdmin || isManager || isCoordinator || isWorkerAdvisor || isSupervisor;
  }
  const enforcedSupervisorId = !canManage && currentUserInList ? userId : null;
  return {
    options,
    assigneeOptions,
    canManage,
    enforcedSupervisorId,
    currentUserInList
  };
}
function validateSupervisorForSave(context, submittedSupervisorId, currentUserId) {
  if (context.canManage) {
    if (!submittedSupervisorId) {
      return { valid: false, supervisorId: null, error: "Supervisor is required" };
    }
    const validOption = context.options.find((opt) => opt.id === submittedSupervisorId);
    if (!validOption) {
      return { valid: false, supervisorId: null, error: "Selected supervisor is not valid" };
    }
    return { valid: true, supervisorId: submittedSupervisorId };
  }
  if (context.currentUserInList) {
    return { valid: true, supervisorId: currentUserId };
  }
  return {
    valid: false,
    supervisorId: null,
    error: "You do not have permission to save this sheet"
  };
}

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/import.ts
init_registry();
init_schema3();

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/job-number.ts
var NO_JOB_NUMBER = "(no job number)";
function importedJobNumber(source2) {
  for (const key of ["job_number", "jobNumber"]) {
    const value = source2[key];
    const explicit = typeof value === "string" || typeof value === "number" ? String(value).trim().match(/^#?\s*(\d+)$/)?.[1] : void 0;
    if (explicit) return explicit;
  }
  for (const key of ["title", "name"]) {
    const value = source2[key];
    if (typeof value !== "string") continue;
    const fromTitle = value.trim().match(/^.+?\s+\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*#(\d+)$/)?.[1];
    if (fromTitle) return fromTitle;
  }
  return NO_JOB_NUMBER;
}

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/import.ts
var FREEMAN_MIGRATE_STATUSES = ["draft", "request", "lock", "reserved"];
var LEGACY_FREEMAN_MIGRATE_STATUSES = [...FREEMAN_MIGRATE_STATUSES, "trash"];
var FREEMAN_MIGRATE_STATUS_VARIABLE = "SITESPECIFIC_FREEMAN_MIGRATE_STATUS";
var FREEMAN_MIGRATE_RUN_VARIABLE = "SITESPECIFIC_FREEMAN_MIGRATE_RUN";
var FREEMAN_MIGRATE_PROGRESS_VARIABLE = "SITESPECIFIC_FREEMAN_MIGRATE_PROGRESS";
var EPOCH = "1970-01-01T00:00:00.000Z";
var INITIAL_START_DATE = "1970-01-02T00:00:00.000Z";
var INITIAL_START_YMD = INITIAL_START_DATE.slice(0, 10);
var resetMigrateStateSchema = z2.object({
  startDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date in YYYY-MM-DD format.").refine(
    (value) => {
      if (value < INITIAL_START_YMD) return false;
      const parsed = /* @__PURE__ */ new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    },
    `Choose a real calendar date on or after ${INITIAL_START_YMD}.`
  )
}).strict();
var progressSchema = z2.object({
  startDate: z2.string(),
  page: z2.number().int().nonnegative(),
  sweepStartedAt: z2.string().nullable()
});
var migrateStateSchema = z2.object({
  statuses: z2.record(z2.enum(FREEMAN_MIGRATE_STATUSES), progressSchema)
}).strict();
var legacyMigrateStateSchema = z2.object({
  statuses: z2.record(z2.enum(LEGACY_FREEMAN_MIGRATE_STATUSES), progressSchema)
}).strict();
var runSchema = z2.object({ limit: z2.number().int().min(1).max(100).default(100) }).strict();
var supervisorEmailSchema = z2.string().email();
var lifecycleSchema = z2.enum(["idle", "starting", "running", "stopping", "stopped", "completed", "failed"]);
var FreemanRunOwnershipError = class extends Error {
};
function emptyRecordCounts() {
  return {
    crews: { created: 0, updated: 0 },
    assignments: { created: 0, updated: 0 },
    workers: { created: 0, updated: 0 }
  };
}
function addRecordCounts(target, source2) {
  for (const kind of ["crews", "assignments"]) {
    target[kind].created += source2[kind].created;
    target[kind].updated += source2[kind].updated;
  }
}
var FreemanMigrateReportedError = class extends Error {
  constructor(report, options) {
    super(report.message, options);
    this.report = report;
    this.name = "FreemanMigrateReportedError";
  }
};
function reportedError(stage, code, message, details, cause) {
  return new FreemanMigrateReportedError(
    { stage, code, message, ...details ? { details } : {} },
    cause === void 0 ? void 0 : { cause }
  );
}
function safeDatabaseIdentifier(value) {
  if (typeof value !== "string") return void 0;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(value) ? value : void 0;
}
function errorChain(error) {
  const chain = [];
  const seen = /* @__PURE__ */ new Set();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current) && chain.length < 8) {
    seen.add(current);
    const item = current;
    chain.push(item);
    current = item.cause;
  }
  return chain;
}
function safeCanonicalSaveDiagnostic(error) {
  const chain = errorChain(error);
  const domainValidation = chain.find(
    (item) => item.name === "DomainValidationError" && Array.isArray(item.errors)
  );
  if (domainValidation) {
    const issues = domainValidation.errors.flatMap((issue) => {
      if (!issue || typeof issue !== "object") return [];
      const item = issue;
      const field = safeDatabaseIdentifier(item.field) ?? "record";
      const code = safeDatabaseIdentifier(item.code) ?? "validation_failed";
      const explanations = {
        WORKER_COUNT_MISMATCH: "The sheet worker count must equal the sum of its crew worker counts."
      };
      return [`${field} (${code}): ${explanations[code] ?? "The value was rejected."}`];
    }).slice(0, 5);
    return {
      details: issues.length ? `Storage validation rejected the sheet: ${issues.join("; ")}` : "Storage validation rejected the sheet.",
      log: {
        causeKind: "domain_validation",
        causeCode: safeDatabaseIdentifier(
          domainValidation.errors[0]?.code
        )
      }
    };
  }
  const databaseError = chain.find(
    (item) => typeof item.code === "string" && /^[0-9A-Z]{5}$/.test(item.code)
  );
  if (databaseError) {
    const causeCode = databaseError.code;
    const constraint = safeDatabaseIdentifier(databaseError.constraint);
    const table = safeDatabaseIdentifier(databaseError.table);
    const column = safeDatabaseIdentifier(databaseError.column);
    const explanation = {
      "22001": "A value is longer than the database field allows.",
      "22P02": "A value has an invalid database format.",
      "23502": "A required database field is missing.",
      "23503": "A referenced record no longer exists.",
      "23505": "A database uniqueness rule was violated.",
      "23514": "A database validation rule was violated."
    };
    const fields = [
      `database code ${causeCode}`,
      ...constraint ? [`constraint ${constraint}`] : [],
      ...table ? [`table ${table}`] : [],
      ...column ? [`column ${column}`] : []
    ];
    return {
      details: `${explanation[causeCode] ?? "The database rejected the save."} (${fields.join(", ")}).`,
      log: { causeKind: "database", causeCode, constraint, table, column }
    };
  }
  const knownStorageMessage = chain.map((item) => item.message).find(
    (message) => message === "Target sheet disappeared during import." || message === "The same worker is assigned more than once on this date." || message === "A worker already has an assignment on this date."
  );
  return {
    details: typeof knownStorageMessage === "string" ? knownStorageMessage : "The storage layer rejected the save without a recognized database code. See the server log entry for this sheet.",
    log: { causeKind: "storage" }
  };
}
function nextCursorAfterReport(cursor, sweepStartedAt, report) {
  if (report.interrupted) return cursor;
  return report.complete ? { startDate: sweepStartedAt, page: 0, sweepStartedAt: null } : { startDate: cursor.startDate, page: cursor.page + 1, sweepStartedAt };
}
function reportHasFatalFailure(report) {
  return report.statuses.some((status) => Boolean(status.error));
}
function sourceIdentity(source2) {
  const sheet = record(source2);
  return {
    nid: sourceNid(pick(sheet, "nid", "node_id", "nodeId", "id")) ?? void 0,
    title: importedJobNumber(sheet)
  };
}
function sheetFailure(error) {
  if (error instanceof FreemanMigrateReportedError) return error.report;
  if (error instanceof z2.ZodError) {
    return {
      stage: "validation",
      code: "validation_failed",
      message: "The sheet did not pass EDLS validation.",
      details: error.issues.slice(0, 5).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ")
    };
  }
  const message = error instanceof Error ? error.message : "";
  const relationPrefixes = [
    "Ambiguous facility value",
    "Ambiguous lookup value",
    "No department could be resolved",
    "The Freeman employee ID type is not configured",
    "More than one worker matches the normalized Freeman EIN",
    "More than one worker matches the normalized Teamsters 631 ID",
    "More than one migrated worker has the same Freeman source identity",
    "Freeman EIN conflict",
    "No employment status is configured",
    "More than one Freeman crew lead has the same source ID"
  ];
  if (relationPrefixes.some((prefix) => message.startsWith(prefix))) {
    return {
      stage: "relation_resolution",
      code: "relation_resolution_failed",
      message
    };
  }
  const validationMessages = /* @__PURE__ */ new Set([
    "The same worker is assigned more than once on this date.",
    "A worker already has an assignment on this date."
  ]);
  if (validationMessages.has(message)) {
    return { stage: "validation", code: "validation_failed", message };
  }
  return {
    stage: "processing",
    code: "unexpected_sheet_error",
    message: "The sheet could not be processed because of an unexpected local error."
  };
}
function assignmentOmission(error, crewIndex, assignmentIndex, phase) {
  if (phase === "save") {
    const diagnostic = safeCanonicalSaveDiagnostic(error);
    return {
      crewIndex,
      assignmentIndex,
      stage: "canonical_save",
      code: "assignment_save_failed",
      message: "The assignment could not be saved and was omitted.",
      details: diagnostic.details
    };
  }
  const failure = sheetFailure(error);
  const messages = {
    relation_resolution: "The assignment's worker or classification could not be resolved.",
    validation: "The assignment did not pass EDLS validation."
  };
  return {
    crewIndex,
    assignmentIndex,
    stage: failure.stage,
    code: "assignment_preparation_failed",
    message: messages[failure.stage] ?? "The assignment could not be prepared and was omitted.",
    ...failure.stage === "validation" && failure.details ? { details: failure.details } : {}
  };
}
function statusFailure(error) {
  if (error instanceof FreemanMigrateReportedError) return error.report;
  return {
    stage: "processing",
    code: "unexpected_status_error",
    message: "This status could not be processed because of an unexpected local error."
  };
}
function initialState(startDate = INITIAL_START_DATE) {
  return { statuses: Object.fromEntries(FREEMAN_MIGRATE_STATUSES.map((status) => [
    status,
    { startDate, page: 0, sweepStartedAt: null }
  ])) };
}
function normalize(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}
function text2(value) {
  const result = String(value ?? "").trim();
  return result || null;
}
function sourceNid(value) {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}
function pick(record2, ...keys) {
  for (const key of keys) if (record2[key] !== void 0 && record2[key] !== null) return record2[key];
  return void 0;
}
function record(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function list(value) {
  return Array.isArray(value) ? value : [];
}
function parseDate(value) {
  const source2 = text2(value);
  if (!source2) return EPOCH.slice(0, 10);
  const date = new Date(source2);
  return Number.isNaN(date.getTime()) ? source2.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? EPOCH.slice(0, 10) : date.toISOString().slice(0, 10);
}
function parseTime(value) {
  const source2 = text2(value);
  if (!source2) return "00:00:00";
  const match = source2.match(/(?:T|\s)?(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return "00:00:00";
  return `${match[1].padStart(2, "0")}:${match[2]}:${match[3] ?? "00"}`;
}
function numberValue(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}
var fetchedPageSuccessSchema = z2.object({
  success: z2.literal(true),
  data: z2.object({
    success: z2.literal(true),
    data: z2.object({
      // Identity and field validation are deliberately per-sheet. One malformed
      // row must not suppress the report for every other row on the page.
      sheets: z2.array(z2.record(z2.unknown())),
      paging: z2.unknown().optional()
    }).passthrough()
  }).passthrough()
}).passthrough();
var fetchedPageFailureSchema = z2.object({
  success: z2.literal(true),
  data: z2.object({
    success: z2.literal(false),
    msg: z2.string().optional()
  }).passthrough()
}).passthrough();
function remoteRefusalReason(message) {
  const normalized = normalize(message);
  if (!normalized) return void 0;
  if (normalized.includes("start date") && normalized.includes("strtotime")) {
    return "Freeman rejected the requested start date as invalid.";
  }
  if (normalized.includes("token") || normalized.includes("credential")) {
    return "Freeman rejected the configured connection credentials.";
  }
  if (normalized.includes("status")) {
    return "Freeman rejected the requested sheet status.";
  }
  return void 0;
}
function structuralShape(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return Array.isArray(value) ? "array" : typeof value;
  }
  const root = value;
  const rootKeys = Object.keys(root).sort().slice(0, 12);
  const data = record(root.data);
  const dataKeys = Object.keys(data).sort().slice(0, 12);
  return [
    `root keys: ${rootKeys.join(", ") || "(none)"}`,
    `data keys: ${dataKeys.join(", ") || "(none)"}`
  ].join("; ");
}
function unwrapSheets(value) {
  const remoteFailure = fetchedPageFailureSchema.safeParse(value);
  if (remoteFailure.success) {
    throw reportedError(
      "fetch",
      "remote_failure",
      "Freeman rejected the sheet-page request.",
      remoteRefusalReason(remoteFailure.data.data.msg)
    );
  }
  const parsed = fetchedPageSuccessSchema.safeParse(value);
  if (!parsed.success) {
    const issuePaths = parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ");
    throw reportedError(
      "response",
      "malformed_response",
      "Freeman returned JSON, but it did not match the sheet-page response contract.",
      `${issuePaths}. ${structuralShape(value)}`
    );
  }
  return {
    sheets: parsed.data.data.data.sheets,
    responseShape: "success.data.success.data.sheets"
  };
}
async function readState() {
  const variable = await storage.variables.getByName(FREEMAN_MIGRATE_STATUS_VARIABLE);
  if (!variable?.value) return initialState();
  try {
    const parsed = typeof variable.value === "string" ? JSON.parse(variable.value) : variable.value;
    const result = legacyMigrateStateSchema.safeParse(parsed);
    if (!result.success) return initialState();
    return {
      statuses: Object.fromEntries(
        FREEMAN_MIGRATE_STATUSES.map((status) => {
          const cursor = result.data.statuses[status] ?? {
            startDate: INITIAL_START_DATE,
            page: 0,
            sweepStartedAt: null
          };
          return [
            status,
            cursor.startDate === EPOCH ? { ...cursor, startDate: INITIAL_START_DATE } : cursor
          ];
        })
      )
    };
  } catch {
    return initialState();
  }
}
async function writeState(state) {
  const value = JSON.stringify(state);
  const existing = await storage.variables.getByName(FREEMAN_MIGRATE_STATUS_VARIABLE);
  if (existing) await storage.variables.update(existing.id, { value });
  else await storage.variables.create({ name: FREEMAN_MIGRATE_STATUS_VARIABLE, value });
}
async function resolveNamed(table, name, create, extra = {}) {
  if (!name) return null;
  const client = getClient();
  const rows = await client.select().from(table).orderBy(asc(table.name));
  const matches = rows.filter(
    (row) => normalize(row.name) === normalize(name) && Object.entries(extra).every(
      ([key, value]) => value === void 0 || value === null || String(row[key] ?? "") === String(value)
    )
  );
  if (matches.length > 1) throw new Error(`Ambiguous lookup value "${name}".`);
  if (matches.length === 1) return matches[0].id;
  if (!create) return `planned:${normalize(name)}`;
  const [created] = await client.insert(table).values({ name, ...extra }).returning({ id: table.id });
  return created?.id ?? null;
}
async function resolveOptionalExistingNamed(table, name, label) {
  if (!name) return null;
  const rows = await getClient().select().from(table).orderBy(asc(table.name));
  const matches = rows.filter((row) => normalize(row.name) === normalize(name));
  if (matches.length > 1) throw new Error(`Ambiguous ${label} value "${name}".`);
  return matches[0]?.id ?? null;
}
async function resolveSupervisor(name, live) {
  if (!name) return null;
  const client = getClient();
  const sourceValue = name.trim();
  const parsedEmail = supervisorEmailSchema.safeParse(sourceValue);
  if (parsedEmail.success) {
    const normalizedEmail = parsedEmail.data.toLowerCase();
    if (live) {
      await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${normalizedEmail}, 0))`);
    }
    const existing2 = await storage.users.getUserByEmail(parsedEmail.data);
    if (existing2) return existing2.id;
    if (!live) return `planned:${normalizedEmail}`;
    const [created2] = await client.insert(users).values({
      email: parsedEmail.data,
      firstName: null,
      lastName: null,
      accountStatus: "pending",
      isActive: false
    }).onConflictDoNothing().returning({ id: users.id });
    if (created2) return created2.id;
    const conflicting = await storage.users.getUserByEmail(parsedEmail.data);
    return conflicting?.id ?? null;
  }
  const parts = name.split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? name;
  const lastName = parts.slice(1).join(" ") || null;
  const rows = await client.select().from(users);
  const matches = rows.filter((u) => normalize(`${u.firstName ?? ""} ${u.lastName ?? ""}`) === normalize(name));
  if (matches.length > 1) {
    throw reportedError(
      "relation_resolution",
      "ambiguous_supervisor",
      "More than one existing user matches this sheet's supervisor name."
    );
  }
  if (matches.length === 1) return matches[0].id;
  if (!live) return `planned:${normalize(name)}`;
  const normalizedName = normalize(name);
  const key = normalizedName.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown";
  const digest = createHash2("sha256").update(normalizedName).digest("hex").slice(0, 16);
  const email = `freeman-migration-${key.slice(0, 40)}-${digest}@invalid.example`;
  const [created] = await client.insert(users).values({
    email,
    firstName,
    lastName,
    accountStatus: "pending",
    isActive: false,
    data: {
      freemanMigration: {
        placeholder: true,
        sourceDisplayName: name
      }
    }
  }).onConflictDoNothing().returning({ id: users.id });
  if (created) return created.id;
  const existing = await storage.users.getUserByEmail(email);
  return existing?.id ?? null;
}
function parseWorkerName(source2) {
  const given = text2(pick(source2, "given", "first_name", "firstName"));
  const family = text2(pick(source2, "family", "last_name", "lastName"));
  const raw = text2(pick(source2, "worker_name", "display_name", "displayName", "name")) ?? "Freeman migration worker";
  if (!given && !family && raw.includes(",")) {
    const [familyPart, givenPart] = raw.split(",", 2);
    return { displayName: raw, given: text2(givenPart), family: text2(familyPart) };
  }
  return { displayName: raw, given, family };
}
function clonePlanState(state) {
  return {
    workers: new Map(state.workers),
    workersByName: new Map(
      [...state.workersByName].map(([key, ids]) => [key, new Set(ids)])
    ),
    nextWorkerNumber: state.nextWorkerNumber,
    assignmentOwners: new Map(state.assignmentOwners),
    replacedSheetIds: new Set(state.replacedSheetIds)
  };
}
function replacePlanState(target, source2) {
  target.workers = source2.workers;
  target.workersByName = source2.workersByName;
  target.nextWorkerNumber = source2.nextWorkerNumber;
  target.assignmentOwners = source2.assignmentOwners;
  target.replacedSheetIds = source2.replacedSheetIds;
}
function workerNameKey(given, family) {
  return `${given.trim().toLowerCase()}\0${family.trim().toLowerCase()}`;
}
async function resolveWorker(source2, live, employerId, ymd, idTypes, planState) {
  const employeeId = text2(pick(source2, "worker_empid", "employee_id", "employeeId"));
  const normalizedEin = employeeId?.replace(/\D/g, "") || null;
  if (!normalizedEin) {
    throw new Error("The Freeman assignment has no usable employee EIN.");
  }
  if (live) {
    await getClient().execute(sql`LOCK TABLE ${workerIds} IN SHARE ROW EXCLUSIVE MODE`);
  }
  const t631Id = text2(pick(source2, "worker_id", "workerId"));
  const normalizedT631 = t631Id?.replace(/\D/g, "") || null;
  const einAlias = `freeman_ein:${normalizedEin}`;
  const assertCanAttachEin = async (workerId) => {
    const ids = await storage.workerIds.getWorkerIdsByWorkerId(workerId);
    const plannedOtherEin = !live && [...planState?.workers.entries() ?? []].some(([alias, owner]) => owner === workerId && alias.startsWith("freeman_ein:") && alias !== einAlias);
    if (ids.some((id) => id.typeId === idTypes.ein) || plannedOtherEin) {
      throw new Error("Freeman EIN conflict: matched worker already has a different EIN; identity left unchanged.");
    }
  };
  const matchByDigits = async (typeId, digits, label) => {
    if (!digits) return null;
    const matches = await storage.workerIds.getWorkerIdsByTypeAndDigits(typeId, digits);
    const workerIds2 = [...new Set(matches.map((match) => match.workerId))];
    if (workerIds2.length > 1) {
      throw new Error(`More than one worker matches the normalized ${label} ${digits}.`);
    }
    return workerIds2[0] ?? null;
  };
  const existingEinWorkerId = await matchByDigits(
    idTypes.ein,
    normalizedEin,
    "Freeman EIN"
  );
  const plannedEinWorkerId = !live ? planState?.workers.get(einAlias) : void 0;
  const einWorkerId = existingEinWorkerId ?? plannedEinWorkerId;
  if (einWorkerId) {
    if (live) await ensureWorkerEmployment(einWorkerId, employerId, ymd);
    return { id: einWorkerId, kind: "updated" };
  }
  const existingT631WorkerId = await matchByDigits(
    idTypes.t631,
    normalizedT631,
    "Teamsters 631 ID"
  );
  const plannedT631WorkerId = !live && normalizedT631 ? planState?.workers.get(`t631:${normalizedT631}`) : void 0;
  const t631WorkerId = existingT631WorkerId ?? plannedT631WorkerId;
  if (t631WorkerId) {
    await assertCanAttachEin(t631WorkerId);
    if (live) {
      await storage.workerIds.createWorkerId({
        workerId: t631WorkerId,
        typeId: idTypes.ein,
        value: normalizedEin
      });
    } else {
      planState?.workers.set(einAlias, t631WorkerId);
    }
    if (live) await ensureWorkerEmployment(t631WorkerId, employerId, ymd);
    return { id: t631WorkerId, kind: "updated" };
  }
  const parsedName = parseWorkerName(source2);
  const { displayName, family, given } = parsedName;
  if (!given || !family) {
    throw new Error(
      "The Freeman assignment did not match a worker by ID and does not have both a first and last name."
    );
  }
  const nameKey = workerNameKey(given, family);
  const persistedNameMatches = await storage.workers.getWorkerIdsByExactName(given, family);
  const plannedNameMatches = !live ? [...planState?.workersByName.get(nameKey) ?? []] : [];
  const nameMatches = [.../* @__PURE__ */ new Set([...persistedNameMatches, ...plannedNameMatches])];
  if (nameMatches.length > 1) {
    throw new Error(
      `More than one worker matches the normalized name ${given.trim()} ${family.trim()}.`
    );
  }
  const nameWorkerId = nameMatches[0];
  if (nameWorkerId) {
    await assertCanAttachEin(nameWorkerId);
    if (live) {
      await storage.workerIds.createWorkerId({
        workerId: nameWorkerId,
        typeId: idTypes.ein,
        value: normalizedEin
      });
      await ensureWorkerEmployment(nameWorkerId, employerId, ymd);
    } else {
      planState?.workers.set(einAlias, nameWorkerId);
    }
    return {
      id: nameWorkerId,
      kind: nameWorkerId.startsWith("planned-worker:") ? "created" : "updated"
    };
  }
  const memberStatusSiriusId = text2(pick(source2, "worker_ms"));
  const [memberStatus] = memberStatusSiriusId ? await getClient().select({
    id: optionsWorkerMs.id,
    industryId: optionsWorkerMs.industryId
  }).from(optionsWorkerMs).where(eq(optionsWorkerMs.siriusId, memberStatusSiriusId)).limit(1) : [];
  if (!live) {
    const id = `planned-worker:${einAlias}`;
    if (planState) planState.nextWorkerNumber++;
    planState?.workers.set(einAlias, id);
    if (planState) {
      const ids = planState.workersByName.get(nameKey) ?? /* @__PURE__ */ new Set();
      ids.add(id);
      planState.workersByName.set(nameKey, ids);
    }
    return { id, kind: "created" };
  }
  const worker = await storage.workers.createWorkerWithNameParts({ given, family, displayName });
  await storage.workerIds.createWorkerId({
    workerId: worker.id,
    typeId: idTypes.ein,
    value: normalizedEin
  });
  await storage.workerEdls.setActive(worker.id, false);
  if (memberStatus) {
    await storage.workerMsh.createWorkerMsh({
      workerId: worker.id,
      date: ymd,
      msId: memberStatus.id,
      industryId: memberStatus.industryId
    });
  }
  await ensureWorkerEmployment(worker.id, employerId, ymd);
  return { id: worker.id, kind: "created" };
}
async function ensureWorkerEmployment(workerId, employerId, ymd) {
  const client = getClient();
  await storage.workerEdls.ensure(workerId);
  const statuses = await getClient().select().from(optionsEmploymentStatus);
  const employmentStatus = statuses.find((status) => status.employed) ?? statuses[0];
  if (!employmentStatus) throw new Error("No employment status is configured for worker association.");
  const date = /* @__PURE__ */ new Date(`${ymd}T00:00:00Z`);
  const values = {
    workerId,
    employerId,
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: 1,
    employmentStatusId: employmentStatus.id,
    hours: null,
    home: false
  };
  const [existingHours] = await client.select({ id: workerHours.id }).from(workerHours).where(and(
    eq(workerHours.workerId, workerId),
    eq(workerHours.employerId, employerId),
    eq(workerHours.year, values.year),
    eq(workerHours.month, values.month),
    eq(workerHours.day, 1)
  ));
  const inserted = existingHours ? [] : await client.insert(workerHours).values(values).onConflictDoNothing({
    target: [
      workerHours.workerId,
      workerHours.employerId,
      workerHours.year,
      workerHours.month,
      workerHours.day
    ]
  }).returning({ id: workerHours.id });
  const expected = await storage.workerHours.getCurrentEmployment(workerId);
  const actual = await storage.workerEmploymentDenorm.getByWorker(workerId);
  const canonical = (rows) => rows.map(({ employerId: employerId2, home, jobTitle }) => ({ employerId: employerId2, home, jobTitle })).sort((a, b) => a.employerId.localeCompare(b.employerId));
  if (inserted.length || !isDeepStrictEqual(canonical(expected), canonical(actual))) {
    await recomputeDenormEntity("worker_employment", workerId);
  }
  return employmentStatus.id;
}
function sourceCrew(sheet) {
  return list(pick(sheet, "crews", "crew", "groups", "crew_groups"));
}
function sourceAssignments(crew) {
  return list(pick(crew, "assignments", "workers", "crew_workers", "crewWorkers"));
}
function sourceCrewIdentity(crew, index) {
  const sourceId = text2(pick(crew, "uuid", "id"));
  return sourceId ? `source:${sourceId}` : `sequence:${index}`;
}
function incrementCount(counts, key) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}
function consumeCount(counts, key) {
  const remaining = counts.get(key) ?? 0;
  if (remaining <= 0) return false;
  if (remaining === 1) counts.delete(key);
  else counts.set(key, remaining - 1);
  return true;
}
async function resolveCrewlead(siriusId, live) {
  if (!siriusId) return null;
  const matches = (await storage.freemanCrewleads.getAll()).filter((crewlead) => crewlead.siriusId === siriusId);
  if (matches.length > 1) throw new Error("More than one Freeman crew lead has the same source ID.");
  if (matches[0]) return matches[0].id;
  if (!live) return `planned-crewlead:${siriusId}`;
  const created = await storage.freemanCrewleads.create({
    siriusId,
    name: `Freeman crew lead ${siriusId}`,
    data: { freemanMigration: { placeholder: true, sourceSiriusId: siriusId } }
  });
  return created.id;
}
async function reconcileSheet(source2, status, live, employerId, idTypes, planState) {
  const sheet = record(source2);
  const nid = sourceNid(pick(sheet, "nid", "node_id", "nodeId", "id"));
  if (!nid) {
    throw reportedError(
      "source",
      "invalid_nid",
      "Freeman returned a sheet without a valid source nid."
    );
  }
  const client = getClient();
  if (live) {
    await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"freeman-edls:" + nid}, 0))`);
  }
  const title = importedJobNumber(sheet);
  const ymd = parseDate(pick(sheet, "ymd", "date", "start_date", "startDate"));
  const departmentName = text2(pick(sheet, "dept", "department", "department_name", "departmentName"));
  const departmentId = await resolveNamed(optionsDepartment, departmentName, live) ?? await resolveNamed(optionsDepartment, "Freeman Migration", live);
  if (!departmentId) throw new Error("No department could be resolved.");
  const supervisor = await resolveSupervisor(text2(pick(sheet, "supervisor", "supervisor_name", "supervisorName")), live);
  const showStatusId = await resolveNamed(optionsEdlsShowStatus, text2(pick(sheet, "event_status", "show_status", "showStatus", "show_status_name")), live);
  const facilityId = await resolveOptionalExistingNamed(
    facilities,
    text2(pick(sheet, "facility", "facility_name", "facilityName")),
    "facility"
  );
  const jobGroupId = await resolveNamed(dispatchJobGroups, text2(pick(sheet, "event", "job_group", "jobGroup", "job_group_name")), live, {
    startYmd: ymd,
    endYmd: ymd
  });
  const crews = sourceCrew(sheet);
  const omittedAssignments = [];
  const crewPlans = [];
  for (let index = 0; index < crews.length; index++) {
    const crew = record(crews[index]);
    const assignments = sourceAssignments(crew);
    const crewIdentity = sourceCrewIdentity(crew, index);
    const freemanCrewLeadId = await resolveCrewlead(
      text2(pick(crew, "crewlead", "crew_lead", "crewLead")),
      live
    );
    const workersResolved = [];
    for (let assignmentIndex = 0; assignmentIndex < assignments.length; assignmentIndex++) {
      const assignment = assignments[assignmentIndex];
      const assignmentRecord = record(assignment);
      const assignmentPlanState = !live && planState ? clonePlanState(planState) : planState;
      const prepare = async () => {
        const resolvedWorker = await resolveWorker(
          assignmentRecord,
          live,
          employerId,
          ymd,
          idTypes,
          assignmentPlanState
        );
        const extra = record(assignmentRecord.assignment_extra);
        const classificationId = await resolveNamed(
          optionsClassifications,
          text2(pick(extra, "classification")),
          live
        );
        return { resolvedWorker, extra, classificationId };
      };
      try {
        const prepared = live ? await runInSavepoint(prepare) : await prepare();
        if (assignmentPlanState && planState && assignmentPlanState !== planState) {
          replacePlanState(planState, assignmentPlanState);
        }
        if (prepared.resolvedWorker) {
          workersResolved.push({
            workerId: prepared.resolvedWorker.id,
            workerKind: prepared.resolvedWorker.kind,
            sourceIndex: assignmentIndex,
            data: {
              startTime: text2(pick(prepared.extra, "time")),
              note: text2(pick(prepared.extra, "note")),
              classificationId: prepared.classificationId,
              freemanMigration: { source: assignmentRecord }
            }
          });
        }
      } catch (error) {
        omittedAssignments.push(
          assignmentOmission(error, index, assignmentIndex, "preparation")
        );
      }
    }
    const count = numberValue(pick(crew, "worker_count", "workerCount", "count"), workersResolved.length);
    const taskId = await resolveNamed(optionsEdlsTasks, text2(pick(crew, "task", "task_name", "taskName")), live, { departmentId });
    crewPlans.push({
      identity: crewIdentity,
      input: {
        title: text2(pick(crew, "title", "name")) ?? `Freeman crew ${index + 1}`,
        workerCount: Math.max(count, workersResolved.length),
        location: text2(pick(crew, "checkin_location", "location", "venue")),
        startTime: parseTime(pick(crew, "start_time", "startTime", "start")),
        endTime: parseTime(pick(crew, "end_time", "endTime", "end")),
        supervisor: await resolveSupervisor(text2(pick(crew, "supervisor", "supervisor_name", "supervisorName")), live) ?? supervisor,
        taskId,
        data: {
          freemanCrewLeadId,
          freemanMigration: { source: crew }
        }
      },
      assignments: workersResolved
    });
  }
  const crewInputs = crewPlans.map((plan) => plan.input);
  const finalWorkerCount = crewInputs.reduce(
    (sum, crew) => sum + Number(crew.workerCount ?? 0),
    0
  );
  const staged = await storage.freemanEdlsMigrateStaging.getByNid(nid);
  const mappedTarget = text2(record(staged?.data).targetSheetId);
  const [mapped] = mappedTarget ? await client.select().from(edlsSheets).where(eq(edlsSheets.id, mappedTarget)) : [];
  const [existingByNid] = await client.select().from(edlsSheets).where(sql`${edlsSheets.data}->'freemanMigration'->>'nid' = ${nid}`);
  const existing = mapped ?? existingByNid;
  const records = emptyRecordCounts();
  const workerKinds = /* @__PURE__ */ new Map();
  for (const plan of crewPlans) {
    for (const assignment of plan.assignments) {
      const previous = workerKinds.get(assignment.workerId);
      workerKinds.set(
        assignment.workerId,
        previous === "created" || assignment.workerKind === "created" ? "created" : "updated"
      );
    }
  }
  for (const kind of workerKinds.values()) records.workers[kind]++;
  const existingCrewIdentityCounts = /* @__PURE__ */ new Map();
  const existingCrewIds = /* @__PURE__ */ new Map();
  const desiredCrewIdentities = /* @__PURE__ */ new Set();
  for (const plan of crewPlans) {
    if (desiredCrewIdentities.has(plan.identity)) {
      throw reportedError("source", "ambiguous_crew_identity", "More than one source crew has the same identity.");
    }
    desiredCrewIdentities.add(plan.identity);
  }
  const existingAssignmentWorkerCounts = /* @__PURE__ */ new Map();
  if (existing) {
    const existingCrews = await storage.edlsCrews.getBySheetId(existing.id);
    for (const existingCrew of existingCrews) {
      const migration = record(record(existingCrew.data).freemanMigration);
      const existingSource = record(migration.source);
      const identity = sourceCrewIdentity(existingSource, existingCrew.sequence);
      if (existingCrewIds.has(identity)) {
        throw reportedError("relation_resolution", "ambiguous_crew_identity", "More than one stored crew matches the same source identity.");
      }
      existingCrewIds.set(identity, existingCrew.id);
      incrementCount(existingCrewIdentityCounts, identity);
      for (const assignment of await storage.edlsAssignments.getByCrewId(existingCrew.id)) {
        incrementCount(existingAssignmentWorkerCounts, assignment.workerId);
      }
    }
  }
  for (const plan of crewPlans) {
    plan.input.id = existingCrewIds.get(plan.identity);
    if (consumeCount(existingCrewIdentityCounts, plan.identity)) records.crews.updated++;
    else records.crews.created++;
    for (const assignment of plan.assignments) {
      if (consumeCount(existingAssignmentWorkerCounts, assignment.workerId)) {
        assignment.recordKind = "updated";
        records.assignments.updated++;
      } else {
        assignment.recordKind = "created";
        records.assignments.created++;
      }
    }
  }
  if (!live) {
    await validate.validateOrThrow({
      workerCount: finalWorkerCount,
      _crews: crewInputs
    });
    const seenAssignments = /* @__PURE__ */ new Set();
    const assignmentKeys = [];
    const assignmentOwner = existing?.id ?? `planned-sheet:${nid}`;
    for (let crewIndex = 0; crewIndex < crewPlans.length; crewIndex++) {
      const plan = crewPlans[crewIndex];
      const acceptedAssignments = [];
      for (const assignment of plan.assignments) {
        const key = `${ymd}:${assignment.workerId}`;
        let error;
        if (seenAssignments.has(key)) {
          error = new Error("The same worker is assigned more than once on this date.");
        }
        const plannedOwner = planState?.assignmentOwners.get(key);
        if (!error && plannedOwner && plannedOwner !== assignmentOwner) {
          error = new Error("A worker already has an assignment on this date.");
        }
        if (!error && !assignment.workerId.startsWith("planned-worker:")) {
          const conflicts = await client.select({
            sheetId: edlsCrews.sheetId
          }).from(edlsAssignments).innerJoin(edlsCrews, eq(edlsAssignments.crewId, edlsCrews.id)).where(and(
            eq(edlsAssignments.ymd, ymd),
            eq(edlsAssignments.workerId, assignment.workerId)
          ));
          if (conflicts.some((conflict) => conflict.sheetId !== existing?.id && !planState?.replacedSheetIds.has(conflict.sheetId))) {
            error = new Error("A worker already has an assignment on this date.");
          }
        }
        if (error) {
          omittedAssignments.push(
            assignmentOmission(error, crewIndex, assignment.sourceIndex, "preparation")
          );
          if (assignment.recordKind) records.assignments[assignment.recordKind]--;
          continue;
        }
        seenAssignments.add(key);
        assignmentKeys.push(key);
        acceptedAssignments.push(assignment);
      }
      plan.assignments = acceptedAssignments;
    }
    if (planState) {
      for (const [key, owner] of planState.assignmentOwners) {
        if (owner === assignmentOwner) planState.assignmentOwners.delete(key);
      }
      for (const key of assignmentKeys) {
        planState.assignmentOwners.set(key, assignmentOwner);
      }
      if (existing) planState.replacedSheetIds.add(existing.id);
    }
    return {
      kind: existing ? "updated" : "created",
      records,
      workers: Array.from(workerKinds, ([id, kind]) => ({ id, kind })),
      omittedAssignments
    };
  }
  const data = {
    freemanMigration: {
      nid,
      status,
      source: sheet,
      sourceWorkerCount: numberValue(pick(sheet, "worker_count", "workerCount", "count"))
    }
  };
  let result;
  try {
    result = await storage.edlsSheets.replaceFromImport(existing?.id, {
      employerId,
      departmentId,
      title,
      ymd,
      status,
      supervisor,
      assignee: supervisor,
      jobGroupId,
      facilityId,
      showStatusId,
      workerCount: finalWorkerCount,
      notes: text2(pick(sheet, "notes")),
      data,
      notificationsEnabled: false
    }, crewPlans.map((plan) => ({
      crew: plan.input,
      assignments: plan.assignments.map((assignment) => ({
        ymd,
        workerId: assignment.workerId,
        data: assignment.data
      }))
    })));
  } catch (error) {
    const diagnostic = safeCanonicalSaveDiagnostic(error);
    throw reportedError(
      "canonical_save",
      "canonical_save_failed",
      "The canonical EDLS sheet and its roster could not be saved.",
      diagnostic.details,
      error
    );
  }
  const targetId = result.sheet.id;
  for (const omission of result.omittedAssignments) {
    const omitted = crewPlans[omission.crewIndex]?.assignments[omission.assignmentIndex];
    const sourceIndex = omitted?.sourceIndex ?? omission.assignmentIndex;
    if (omitted?.recordKind) records.assignments[omitted.recordKind]--;
    omittedAssignments.push(
      assignmentOmission(
        omission.error,
        omission.crewIndex,
        sourceIndex,
        "save"
      )
    );
  }
  const stagedData = record(staged?.data);
  if (stagedData.targetSheetId !== targetId || !isDeepStrictEqual(stagedData.passportSheet, sheet)) {
    await storage.freemanEdlsMigrateStaging.setTargetSheetId(nid, targetId, sheet);
  }
  return {
    kind: result.kind,
    sheetId: targetId,
    records,
    workers: Array.from(workerKinds, ([id, kind]) => ({ id, kind })),
    omittedAssignments
  };
}
var STATUS_LABELS = {
  draft: "Draft",
  request: "Requested",
  lock: "Scheduled",
  reserved: "Reserved"
};
async function runStatus(status, cursor, limit, mode, employerId, idTypes, planState, shouldStop, diagnostics, onProgress, importWrite = runInTransaction) {
  await onProgress?.({ status, page: cursor.page, phase: "fetching" });
  const result = await wcRequest({
    vendor: { pluginId: FREEMAN_EDLS_MIGRATE_PLUGIN_ID },
    operation: FREEMAN_EDLS_FETCH_SHEETS_OPERATION,
    args: { start_date: cursor.startDate, page: cursor.page, limit, status },
    mode: "force"
  });
  if (result.outcome !== "success" || !result.value) {
    throw reportedError(
      "fetch",
      "request_failed",
      "The request to Freeman could not be completed."
    );
  }
  if (!result.value.success) {
    const outcomeMessages = {
      network_error: "The Freeman service did not answer the request.",
      http_error: "The Freeman service returned an HTTP error.",
      remote_failure: "Freeman reported that the request failed.",
      unrecognized_response: "Freeman returned an unrecognized response."
    };
    const responseStatus = result.value.response?.status;
    throw reportedError(
      "fetch",
      result.value.outcome,
      outcomeMessages[result.value.outcome] ?? "Freeman answered, but did not return a successful sheet page.",
      responseStatus ? `HTTP status ${responseStatus}.` : void 0
    );
  }
  const unwrapped = unwrapSheets(result.value.data);
  const sheets = unwrapped.sheets;
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  const records = emptyRecordCounts();
  const statusWorkers = /* @__PURE__ */ new Map();
  const sheetResults = [];
  let stoppedEarly = false;
  for (const sheet of sheets) {
    if (mode === "live" && shouldStop && await shouldStop()) {
      stoppedEarly = true;
      break;
    }
    const identity = sourceIdentity(sheet);
    await onProgress?.({ status, page: cursor.page, phase: "processing", sheet: identity, pageSize: sheets.length });
    try {
      const sheetPlanState = mode === "test" ? {
        workers: new Map(planState.workers),
        workersByName: new Map(
          [...planState.workersByName].map(([key, ids]) => [key, new Set(ids)])
        ),
        nextWorkerNumber: planState.nextWorkerNumber,
        assignmentOwners: new Map(planState.assignmentOwners),
        replacedSheetIds: new Set(planState.replacedSheetIds)
      } : void 0;
      const reconciled = mode === "live" ? await importWrite(() => reconcileSheet(sheet, status, true, employerId, idTypes)) : await reconcileSheet(sheet, status, false, employerId, idTypes, sheetPlanState);
      if (sheetPlanState) {
        planState.workers = sheetPlanState.workers;
        planState.workersByName = sheetPlanState.workersByName;
        planState.nextWorkerNumber = sheetPlanState.nextWorkerNumber;
        planState.assignmentOwners = sheetPlanState.assignmentOwners;
        planState.replacedSheetIds = sheetPlanState.replacedSheetIds;
      }
      if (reconciled.kind === "created") created++;
      else if (reconciled.kind === "updated") updated++;
      else unchanged++;
      addRecordCounts(records, reconciled.records);
      for (const worker of reconciled.workers) {
        const previous = statusWorkers.get(worker.id);
        statusWorkers.set(
          worker.id,
          previous === "created" || worker.kind === "created" ? "created" : "updated"
        );
      }
      sheetResults.push({
        ...identity,
        ...reconciled.sheetId ? { sheetId: reconciled.sheetId } : {},
        sourceStatus: status,
        outcome: mode === "test" ? reconciled.kind === "created" ? "would_create" : "would_update" : reconciled.kind,
        records: reconciled.records,
        ...reconciled.omittedAssignments.length ? { omittedAssignments: reconciled.omittedAssignments } : {}
      });
    } catch (error) {
      if (error instanceof FreemanRunOwnershipError) throw error;
      const failure = sheetFailure(error);
      const diagnostic = error instanceof FreemanMigrateReportedError && error.report.code === "canonical_save_failed" ? safeCanonicalSaveDiagnostic(error.cause) : void 0;
      logger.error("Freeman EDLS sheet import failed", {
        service: "freeman-edls-migrate",
        correlationId: diagnostics?.correlationId,
        mode,
        limit,
        status,
        page: cursor.page,
        nid: identity.nid,
        stage: failure.stage,
        code: failure.code,
        error: error instanceof Error ? error.message : String(error),
        ...diagnostic?.log ?? {}
      });
      sheetResults.push({
        ...identity,
        sourceStatus: status,
        outcome: "failed",
        stage: failure.stage,
        code: failure.code,
        message: failure.message,
        details: failure.details
      });
    }
    await onProgress?.({
      status,
      page: cursor.page,
      phase: "processing",
      sheet: identity,
      pageSize: sheets.length,
      result: sheetResults[sheetResults.length - 1]
    });
  }
  await onProgress?.({ status, page: cursor.page, phase: "finished", pageSize: sheets.length });
  if (!stoppedEarly && mode === "live" && shouldStop) {
    stoppedEarly = await shouldStop();
  }
  const interrupted = stoppedEarly && sheetResults.length < sheets.length;
  const failed = sheetResults.filter((sheet) => sheet.outcome === "failed").length;
  for (const kind of statusWorkers.values()) records.workers[kind]++;
  return {
    fetched: interrupted ? sheetResults.length : sheets.length,
    valid: sheetResults.length - failed,
    created,
    updated,
    unchanged,
    failed,
    records,
    complete: !interrupted && sheets.length < limit,
    stoppedEarly,
    interrupted,
    fetch: {
      outcome: "success",
      source: result.source,
      responseShape: unwrapped.responseShape
    },
    sheets: sheetResults
  };
}
async function getFreemanMigrateStatus() {
  let run = await readRunControl();
  const stopRequested = await readStopRequest();
  if (stopRequested && isActiveLifecycle(run.lifecycle)) {
    run = { ...run, lifecycle: "stopping", stopRequested: true };
  }
  const heartbeatStale = isActiveLifecycle(run.lifecycle) && (!run.heartbeatAt || Date.now() - new Date(run.heartbeatAt).getTime() > 2 * 6e4);
  const progress = await readBatchProgress();
  return {
    variableName: FREEMAN_MIGRATE_STATUS_VARIABLE,
    statuses: (await readState()).statuses,
    run,
    recovery: {
      enabled: run.recoveryEnabled && !stopRequested && isActiveLifecycle(run.lifecycle),
      heartbeatStale,
      deferredReason: isMaintenanceActive() && run.recoveryEnabled ? "Waiting for maintenance mode to end." : run.deferredReason,
      resumedAt: run.resumedAt,
      resumeCount: run.resumeCount
    },
    currentBatch: progress?.runStartedAt === run.startedAt && progress.batchNumber > run.batchCount ? progress : null,
    warning: "Legacy paging uses mutable offsets; records can move during a sweep. Failed sheets do not stop later pages; fix the cause and use Start Over to replay them."
  };
}
async function resetFreemanMigrateStatus(raw) {
  const input = resetMigrateStateSchema.parse(raw);
  const startDate = `${input.startDate}T00:00:00.000Z`;
  const control = await readRunControl();
  if (isActiveLifecycle(control.lifecycle)) {
    throw new FreemanMigrateConflictError("Migration progress cannot be reset while a live run is active.");
  }
  return withFreemanMigrateLock(async () => {
    await assertNoActiveFreemanMigrate();
    const state = initialState(startDate);
    await writeState(state);
    await writeRunControl(emptyRunControl());
    await writeStopRequest(false);
    return getFreemanMigrateStatus();
  });
}
var backgroundRun = null;
async function runFreemanMigrateUnlocked(mode, raw, shouldStop, diagnostics, onProgress, importWrite, saveState = writeState) {
  const { limit } = runSchema.parse(raw ?? {});
  const startedAt = (/* @__PURE__ */ new Date()).toISOString();
  const started = Date.now();
  const state = await readState();
  const next = structuredClone(state);
  const statuses = [];
  const planState = {
    workers: /* @__PURE__ */ new Map(),
    workersByName: /* @__PURE__ */ new Map(),
    nextWorkerNumber: 0,
    assignmentOwners: /* @__PURE__ */ new Map(),
    replacedSheetIds: /* @__PURE__ */ new Set()
  };
  let stoppedEarly = false;
  let employerId = null;
  let workerIdTypes = null;
  let setupError;
  try {
    const [ein, t631] = await Promise.all([
      storage.workerIds.getTypeIdBySiriusId("freeman_ein"),
      storage.workerIds.getTypeIdBySiriusId("t631")
    ]);
    if (!ein || !t631) {
      setupError = {
        stage: "relation_resolution",
        code: "missing_worker_id_types",
        message: !ein && !t631 ? "The Freeman EIN and Teamsters 631 worker ID types are not configured." : !ein ? "The Freeman EIN worker ID type is not configured." : "The Teamsters 631 worker ID type is not configured."
      };
    } else {
      workerIdTypes = { ein, t631 };
    }
    const settings = await getEdlsSettings();
    if (!settings.employer) {
      setupError ??= {
        stage: "relation_resolution",
        code: "missing_edls_employer",
        message: "No employer is configured in EDLS settings."
      };
    } else {
      const employer = await storage.employers.getEmployer(settings.employer);
      if (employer) employerId = employer.id;
      else {
        setupError ??= {
          stage: "relation_resolution",
          code: "edls_employer_not_found",
          message: "The employer configured in EDLS settings was not found."
        };
      }
    }
  } catch (error) {
    logger.error("Freeman EDLS migration setup failed", {
      service: "freeman-edls-migrate",
      correlationId: diagnostics?.correlationId,
      mode,
      limit,
      stage: "relation_resolution",
      code: "setup_failed",
      error: error instanceof Error ? error.message : String(error)
    });
    setupError = {
      stage: "relation_resolution",
      code: "setup_failed",
      message: "The local EDLS migration setup could not be read."
    };
  }
  for (const status of FREEMAN_MIGRATE_STATUSES) {
    if (mode === "live" && shouldStop && await shouldStop()) {
      stoppedEarly = true;
      break;
    }
    const cursor = state.statuses[status] ?? { startDate: INITIAL_START_DATE, page: 0, sweepStartedAt: null };
    const request = {
      status,
      page: cursor.page,
      limit,
      startDate: cursor.startDate,
      sweepStartedAt: cursor.sweepStartedAt
    };
    if (setupError || !employerId || !workerIdTypes) {
      statuses.push({
        status,
        label: STATUS_LABELS[status],
        fetched: 0,
        valid: 0,
        created: 0,
        updated: 0,
        unchanged: 0,
        failed: 0,
        records: emptyRecordCounts(),
        page: cursor.page,
        nextPage: cursor.page,
        complete: false,
        request,
        fetch: { outcome: "failed" },
        error: setupError ?? {
          stage: "relation_resolution",
          code: "setup_failed",
          message: "The local EDLS migration setup is incomplete."
        },
        sheets: []
      });
      continue;
    }
    try {
      const sweepStartedAt = cursor.sweepStartedAt ?? (/* @__PURE__ */ new Date()).toISOString();
      const activeCursor = { ...cursor, sweepStartedAt };
      const report = await runStatus(
        status,
        activeCursor,
        limit,
        mode,
        employerId,
        workerIdTypes,
        planState,
        shouldStop,
        diagnostics,
        onProgress,
        importWrite
      );
      const complete = report.complete;
      next.statuses[status] = nextCursorAfterReport(cursor, sweepStartedAt, report);
      statuses.push({
        status,
        label: STATUS_LABELS[status],
        ...report,
        page: cursor.page,
        nextPage: next.statuses[status].page,
        request: { ...request, sweepStartedAt }
      });
      if (report.stoppedEarly) {
        stoppedEarly = true;
        break;
      }
    } catch (error) {
      if (error instanceof FreemanRunOwnershipError) throw error;
      const failure = statusFailure(error);
      logger.error("Freeman EDLS status import failed", {
        service: "freeman-edls-migrate",
        correlationId: diagnostics?.correlationId,
        mode,
        limit,
        status,
        page: cursor.page,
        startDate: cursor.startDate,
        stage: failure.stage,
        code: failure.code,
        error: error instanceof Error ? error.message : String(error)
      });
      statuses.push({
        status,
        label: STATUS_LABELS[status],
        fetched: 0,
        valid: 0,
        created: 0,
        updated: 0,
        unchanged: 0,
        failed: 0,
        records: emptyRecordCounts(),
        page: cursor.page,
        nextPage: cursor.page,
        complete: false,
        request,
        fetch: {
          outcome: "failed",
          ...error instanceof FreemanMigrateReportedError && error.report.stage === "response" ? { source: "network" } : {}
        },
        error: failure,
        sheets: []
      });
    }
  }
  if (!stoppedEarly && mode === "live" && shouldStop) {
    stoppedEarly = await shouldStop();
  }
  if (mode === "live") await saveState(next);
  return {
    correlationId: diagnostics?.correlationId,
    mode,
    limit,
    stoppedEarly,
    statuses,
    startedAt,
    durationMs: Date.now() - started
  };
}
async function runFreemanMigrate(mode, raw, diagnostics) {
  if (mode === "test") return runFreemanMigrateUnlocked(mode, raw, void 0, diagnostics);
  return withFreemanMigrateLock(async (lock) => {
    await assertNoActiveFreemanMigrate();
    const { limit } = runSchema.parse(raw ?? {});
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const control = { ...emptyRunControl(), runId: randomUUID(), lifecycle: "running", startedAt: now, heartbeatAt: now, limit };
    await withControlLock(async () => {
      await writeStopRequest(false);
      await writeRunControl(control);
    });
    const guard = createRunGuard(control.runId, lock);
    try {
      return await runTrackedBatch(limit, control, guard, false, diagnostics);
    } catch (error) {
      if (!(error instanceof FreemanRunOwnershipError)) {
        await guard.assertOwned();
        await changeRun(control.runId, (latest) => ({
          ...latest,
          lifecycle: "failed",
          finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
          error: "The live batch stopped because of an unexpected local error. Start again to resume."
        }));
      }
      throw error;
    }
  });
}
async function withFreemanMigrateLock(fn) {
  const lock = await storage.advisoryLock.tryAcquireSession(
    "freeman-edls-migrate-run",
    { timeoutMs: 0 }
  );
  if (!lock) throw new FreemanMigrateConflictError("A Freeman migration run is already in progress.");
  try {
    return await fn(lock);
  } finally {
    await lock.release();
  }
}
var FREEMAN_MIGRATE_STOP_VARIABLE = "SITESPECIFIC_FREEMAN_MIGRATE_STOP";
async function readRunControl() {
  const variable = await storage.variables.getByName(FREEMAN_MIGRATE_RUN_VARIABLE);
  if (!variable?.value) return emptyRunControl();
  try {
    const value = typeof variable.value === "string" ? JSON.parse(variable.value) : variable.value;
    return runControlSchema.parse(value);
  } catch {
    return emptyRunControl();
  }
}
function emptyRunControl() {
  return {
    runId: null,
    recoveryEnabled: false,
    actorId: null,
    originalActorId: null,
    resumedAt: null,
    resumeCount: 0,
    deferredReason: null,
    lifecycle: "idle",
    limit: null,
    stopRequested: false,
    startedAt: null,
    finishedAt: null,
    heartbeatAt: null,
    batchCount: 0,
    totals: { fetched: 0, valid: 0, created: 0, updated: 0, unchanged: 0, failed: 0, records: emptyRecordCounts() },
    latestBatch: null,
    error: null
  };
}
var FreemanMigrateConflictError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "FreemanMigrateConflictError";
  }
};
async function writeRunControl(state) {
  const value = JSON.stringify(state);
  const existing = await storage.variables.getByName(FREEMAN_MIGRATE_RUN_VARIABLE);
  if (existing) await storage.variables.update(existing.id, { value });
  else await storage.variables.create({ name: FREEMAN_MIGRATE_RUN_VARIABLE, value });
}
var runControlSchema = z2.object({
  runId: z2.string().nullable().default(null),
  recoveryEnabled: z2.boolean().default(false),
  actorId: z2.string().nullable().default(null),
  originalActorId: z2.string().nullable().default(null),
  resumedAt: z2.string().nullable().default(null),
  resumeCount: z2.number().int().nonnegative().default(0),
  deferredReason: z2.string().nullable().default(null),
  lifecycle: lifecycleSchema,
  limit: z2.number().int().min(1).max(100).nullable(),
  stopRequested: z2.boolean(),
  startedAt: z2.string().nullable(),
  finishedAt: z2.string().nullable(),
  heartbeatAt: z2.string().nullable(),
  batchCount: z2.number().int().nonnegative(),
  totals: z2.object({
    fetched: z2.number().int().nonnegative(),
    valid: z2.number().int().nonnegative(),
    created: z2.number().int().nonnegative(),
    updated: z2.number().int().nonnegative(),
    unchanged: z2.number().int().nonnegative().default(0),
    failed: z2.number().int().nonnegative(),
    records: z2.object({
      crews: z2.object({ created: z2.number(), updated: z2.number() }),
      assignments: z2.object({ created: z2.number(), updated: z2.number() }),
      workers: z2.object({ created: z2.number(), updated: z2.number() })
    })
  }),
  latestBatch: z2.unknown().nullable(),
  error: z2.string().nullable()
}).strict();
var batchProgressSchema = z2.object({
  runStartedAt: z2.string(),
  batchNumber: z2.number().int().positive(),
  updatedAt: z2.string(),
  status: z2.enum(FREEMAN_MIGRATE_STATUSES),
  page: z2.number().int().nonnegative(),
  phase: z2.enum(["fetching", "processing", "finished"]),
  sheet: z2.object({ nid: z2.string().optional(), title: z2.string() }).nullable(),
  pageSize: z2.number().int().nonnegative().nullable(),
  completedSheets: z2.number().int().nonnegative(),
  created: z2.number().int().nonnegative(),
  updated: z2.number().int().nonnegative(),
  unchanged: z2.number().int().nonnegative(),
  failed: z2.number().int().nonnegative(),
  outcomes: z2.array(z2.object({
    nid: z2.string().optional(),
    sheetId: z2.string().optional(),
    title: z2.string(),
    sourceStatus: z2.enum(FREEMAN_MIGRATE_STATUSES),
    outcome: z2.enum(["created", "updated", "unchanged", "failed", "would_create", "would_update"]),
    message: z2.string().optional(),
    details: z2.string().optional(),
    omittedAssignments: z2.array(z2.object({
      crewIndex: z2.number(),
      assignmentIndex: z2.number(),
      message: z2.string(),
      details: z2.string().optional()
    })).optional()
  }))
}).strict();
async function readBatchProgress() {
  const row = await storage.variables.getByName(FREEMAN_MIGRATE_PROGRESS_VARIABLE);
  if (!row?.value) return null;
  try {
    return batchProgressSchema.parse(typeof row.value === "string" ? JSON.parse(row.value) : row.value);
  } catch {
    return null;
  }
}
async function writeBatchProgress(progress) {
  const value = JSON.stringify(progress);
  const row = await storage.variables.getByName(FREEMAN_MIGRATE_PROGRESS_VARIABLE);
  if (row) await storage.variables.update(row.id, { value });
  else await storage.variables.create({ name: FREEMAN_MIGRATE_PROGRESS_VARIABLE, value });
}
async function readStopRequest() {
  const variable = await storage.variables.getByName(FREEMAN_MIGRATE_STOP_VARIABLE);
  return variable?.value === true || variable?.value === "true";
}
async function assertNoActiveFreemanMigrate() {
  const control = await readRunControl();
  if (isActiveLifecycle(control.lifecycle)) {
    throw new FreemanMigrateConflictError("This action is unavailable while the live Freeman migration is active.");
  }
}
var startReserved = false;
function addReportTotals(control, report) {
  for (const status of report.statuses) {
    control.totals.fetched += status.fetched;
    control.totals.valid += status.valid;
    control.totals.created += status.created;
    control.totals.updated += status.updated;
    control.totals.unchanged += status.unchanged;
    control.totals.failed += status.failed;
    for (const kind of ["crews", "assignments", "workers"]) {
      control.totals.records[kind].created += status.records[kind].created;
      control.totals.records[kind].updated += status.records[kind].updated;
    }
  }
}
function isActiveLifecycle(value) {
  return value === "starting" || value === "running" || value === "stopping";
}
async function writeStopRequest(requested) {
  const value = requested ? "true" : "false";
  const existing = await storage.variables.getByName(FREEMAN_MIGRATE_STOP_VARIABLE);
  if (existing) await storage.variables.update(existing.id, { value });
  else await storage.variables.create({ name: FREEMAN_MIGRATE_STOP_VARIABLE, value });
}
function withControlLock(fn) {
  return storage.advisoryLock.withTransactionLock("freeman-edls-migrate-control", fn);
}
async function changeRun(runId, change) {
  await withControlLock(async () => {
    const current = await readRunControl();
    if (current.runId !== runId) throw new FreemanRunOwnershipError("The migration run has changed.");
    await writeRunControl(await change(current));
  });
}
async function executionEligibility(control) {
  if (isMaintenanceActive()) return { reason: "Waiting for maintenance mode to end." };
  for (const component of ["edls", "sitespecific.freeman", FREEMAN_EDLS_MIGRATE_COMPONENT_ID]) {
    if (!await isComponentEnabled(component)) return { reason: "Waiting for the required migration components to be enabled." };
  }
  const actor = control.actorId ? await storage.users.getUser(control.actorId) : void 0;
  if (!actor?.isActive || !await storage.users.userHasPermission(actor.id, "admin")) {
    return { reason: "The initiating user is unavailable, inactive, or no longer has admin permission. Stop this run and start again as an authorized administrator." };
  }
  const original = control.originalActorId ? await storage.users.getUser(control.originalActorId) : void 0;
  if (control.originalActorId && !original?.isActive) return { reason: "The original initiating account is unavailable or inactive." };
  return { actor, original, reason: null };
}
function createRunGuard(runId, lock, background = false) {
  const assertOwned = async () => {
    try {
      await lock.assertHeld();
      if ((await readRunControl()).runId !== runId) throw new Error("Run changed.");
    } catch {
      throw new FreemanRunOwnershipError("The migration no longer owns its execution lock.");
    }
  };
  const write = (fn) => storage.advisoryLock.withTransactionLock(
    "freeman-edls-migrate-work",
    async () => {
      await assertOwned();
      const result = await fn();
      await assertOwned();
      return result;
    }
  );
  const shouldStop = async () => {
    await assertOwned();
    const current = await readRunControl();
    if (current.lifecycle === "stopping" || await readStopRequest()) return true;
    if (background) {
      const { reason } = await executionEligibility(current);
      if (reason) {
        await changeRun(runId, (latest) => ({ ...latest, deferredReason: reason }));
        return true;
      }
    }
    return false;
  };
  return { assertOwned, write, shouldStop };
}
async function runTrackedBatch(limit, control, guard, background, diagnostics) {
  let heartbeatWrite = Promise.resolve();
  const heartbeat = setInterval(() => {
    heartbeatWrite = heartbeatWrite.then(async () => {
      await guard.assertOwned();
      await changeRun(control.runId, (latest) => isActiveLifecycle(latest.lifecycle) ? { ...latest, heartbeatAt: (/* @__PURE__ */ new Date()).toISOString() } : latest);
    }).catch(() => {
      logger.warn("Freeman migration heartbeat could not be persisted", {
        service: "freeman-edls-migrate"
      });
    });
  }, 3e4);
  const progress = {
    runStartedAt: control.startedAt,
    batchNumber: control.batchCount + 1,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    status: "draft",
    page: 0,
    phase: "fetching",
    sheet: null,
    pageSize: null,
    completedSheets: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    failed: 0,
    outcomes: []
  };
  let nextState;
  try {
    const report = await runFreemanMigrateUnlocked("live", { limit }, guard.shouldStop, diagnostics, async (event) => {
      progress.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      progress.status = event.status;
      progress.page = event.page;
      progress.phase = event.phase;
      progress.sheet = event.sheet ?? null;
      progress.pageSize = event.pageSize ?? null;
      if (event.result) {
        progress.completedSheets++;
        if (event.result.outcome === "created") progress.created++;
        else if (event.result.outcome === "updated") progress.updated++;
        else if (event.result.outcome === "unchanged") progress.unchanged++;
        else if (event.result.outcome === "failed") progress.failed++;
        progress.outcomes.push(event.result);
      }
      await guard.write(() => writeBatchProgress(progress));
    }, guard.write, async (state) => {
      nextState = state;
    });
    await guard.write(() => changeRun(control.runId, async (latest) => {
      const stop = latest.lifecycle === "stopping" || await readStopRequest();
      const deferred = background && !stop && Boolean(latest.deferredReason);
      const failed = reportHasFatalFailure(report);
      const completed = !background || !report.stoppedEarly && report.statuses.length === FREEMAN_MIGRATE_STATUSES.length && report.statuses.every((status) => status.complete);
      addReportTotals(latest, report);
      latest.batchCount++;
      latest.latestBatch = report;
      latest.heartbeatAt = (/* @__PURE__ */ new Date()).toISOString();
      if (failed || stop || completed && !deferred) {
        latest.lifecycle = failed ? "failed" : stop ? "stopped" : "completed";
        latest.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
        latest.recoveryEnabled = false;
        latest.stopRequested = false;
        latest.deferredReason = null;
        latest.error = failed ? "The latest batch failed. Review its failure details, then start again to retry." : null;
        await writeStopRequest(false);
      }
      if (nextState) await writeState(nextState);
      return latest;
    }));
    return report;
  } finally {
    clearInterval(heartbeat);
    await heartbeatWrite;
  }
}
async function executeBackgroundRun(runId, limit, lock) {
  const guard = createRunGuard(runId, lock, true);
  try {
    await guard.assertOwned();
    while (true) {
      const control = await readRunControl();
      if (await guard.shouldStop()) {
        await guard.write(() => settleStop(runId));
        return;
      }
      await runTrackedBatch(limit, control, guard, true);
      const latest = await readRunControl();
      if (!isActiveLifecycle(latest.lifecycle) || latest.deferredReason) return;
    }
  } catch (error) {
    if (!(error instanceof FreemanRunOwnershipError)) {
      await guard.assertOwned();
      await changeRun(runId, async (latest) => {
        if (latest.lifecycle === "stopping" || await readStopRequest()) {
          await writeStopRequest(false);
          return { ...latest, lifecycle: "stopped", recoveryEnabled: false, stopRequested: false, finishedAt: (/* @__PURE__ */ new Date()).toISOString() };
        }
        if (isMaintenanceActive()) return latest;
        return {
          ...latest,
          lifecycle: "failed",
          recoveryEnabled: false,
          finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
          error: "The background migration stopped because of an unexpected local error. Start again to resume."
        };
      });
      logger.error("Freeman background migration failed", { service: "freeman-edls-migrate" });
    }
  } finally {
    await lock.release();
  }
}
async function settleStop(runId) {
  await changeRun(runId, async (latest) => {
    if (latest.lifecycle !== "stopping" && !await readStopRequest()) return latest;
    await writeStopRequest(false);
    return {
      ...latest,
      lifecycle: "stopped",
      recoveryEnabled: false,
      stopRequested: false,
      finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
      deferredReason: null
    };
  });
}
function launchBackground(control, lock) {
  backgroundRun = runOutsideTransaction(async () => {
    const eligible = await executionEligibility(control);
    if (!eligible.actor || eligible.reason) {
      await lock.release();
      return;
    }
    await requestContext.run({
      userId: eligible.actor.id,
      userEmail: eligible.actor.email ?? void 0,
      originalUserId: eligible.original?.id,
      originalUserEmail: eligible.original?.email ?? void 0,
      suppressNotifications: true
    }, () => executeBackgroundRun(control.runId, control.limit, lock));
  }).catch(() => {
    logger.error("Freeman migration worker could not continue", { service: "freeman-edls-migrate" });
  }).finally(async () => {
    await lock.release();
    backgroundRun = null;
  });
}
async function startFreemanMigrate(raw) {
  const { limit } = runSchema.parse(raw ?? {});
  if (startReserved || backgroundRun) {
    throw new FreemanMigrateConflictError("A Freeman migration run is already in progress.");
  }
  startReserved = true;
  let lock = null;
  try {
    lock = await storage.advisoryLock.tryAcquireSession(
      "freeman-edls-migrate-run",
      { timeoutMs: 0 }
    );
    if (!lock) {
      throw new FreemanMigrateConflictError("A Freeman migration run is already in progress.");
    }
    const context = getRequestContext();
    const control = {
      ...emptyRunControl(),
      runId: randomUUID(),
      recoveryEnabled: true,
      actorId: context?.userId ?? null,
      originalActorId: context?.originalUserId ?? null,
      lifecycle: "running",
      limit,
      startedAt: (/* @__PURE__ */ new Date()).toISOString(),
      heartbeatAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const eligible = await executionEligibility(control);
    if (eligible.reason) throw new FreemanMigrateConflictError(eligible.reason);
    await withControlLock(async () => {
      const existing = await readRunControl();
      if (isActiveLifecycle(existing.lifecycle) && (existing.recoveryEnabled || existing.heartbeatAt && Date.now() - Date.parse(existing.heartbeatAt) <= 12e4)) {
        throw new FreemanMigrateConflictError("A Freeman migration run is already in progress. Stop it before starting another.");
      }
      await writeStopRequest(false);
      await writeRunControl(control);
    });
    const runLock = lock;
    lock = null;
    launchBackground(control, runLock);
    return getFreemanMigrateStatus();
  } finally {
    if (lock) await lock.release();
    startReserved = false;
  }
}
async function stopFreemanMigrate() {
  await withControlLock(async () => {
    const control = await readRunControl();
    if (!isActiveLifecycle(control.lifecycle)) return;
    await writeStopRequest(true);
    await writeRunControl({ ...control, lifecycle: "stopping", stopRequested: true, recoveryEnabled: false });
  });
  await recoverFreemanMigrate();
  return getFreemanMigrateStatus();
}
async function recoverFreemanMigrate() {
  return runOutsideTransaction(async () => {
    if (startReserved || backgroundRun || isMaintenanceActive()) return;
    startReserved = true;
    let lock = null;
    try {
      const candidate = await readRunControl();
      if (!isActiveLifecycle(candidate.lifecycle) || !candidate.recoveryEnabled && candidate.lifecycle !== "stopping") return;
      lock = await storage.advisoryLock.tryAcquireSession("freeman-edls-migrate-run", { timeoutMs: 0 });
      if (!lock) return;
      await lock.assertHeld();
      let launch;
      await withControlLock(async () => {
        const current = await readRunControl();
        if (current.runId !== candidate.runId || !isActiveLifecycle(current.lifecycle)) return;
        if (current.lifecycle === "stopping" || await readStopRequest()) {
          await writeStopRequest(false);
          await writeRunControl({
            ...current,
            lifecycle: "stopped",
            recoveryEnabled: false,
            stopRequested: false,
            finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
            deferredReason: null
          });
          return;
        }
        if (!current.recoveryEnabled || !current.runId || !current.limit) return;
        const { reason } = await executionEligibility(current);
        if (reason) {
          await writeRunControl({ ...current, deferredReason: reason });
          return;
        }
        launch = {
          ...current,
          lifecycle: "running",
          deferredReason: null,
          heartbeatAt: (/* @__PURE__ */ new Date()).toISOString(),
          resumedAt: (/* @__PURE__ */ new Date()).toISOString(),
          resumeCount: current.resumeCount + 1
        };
        await writeRunControl(launch);
      });
      if (launch) {
        const runLock = lock;
        lock = null;
        launchBackground(launch, runLock);
      }
    } finally {
      if (lock) await lock.release();
      startReserved = false;
    }
  });
}

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/routes.ts
function failureMessage(error, fallback) {
  void error;
  return fallback;
}
function sendMigrationFailure(res, error, fallback) {
  if (error instanceof FreemanMigrateConflictError) {
    res.status(409).json({ message: error.message });
    return;
  }
  res.status(500).json({ message: failureMessage(error, fallback) });
}
function registerFreemanEdlsMigrateRoutes(app, requireAuth, requirePermission) {
  const edlsComponent = requireComponent("edls");
  const freemanComponent = requireComponent("sitespecific.freeman");
  const migrateComponent = requireComponent(FREEMAN_EDLS_MIGRATE_COMPONENT_ID);
  const gate = [
    requireAuth,
    requirePermission("admin"),
    edlsComponent,
    freemanComponent,
    migrateComponent
  ];
  app.get(
    "/api/sitespecific/freeman/edls-migrate/sources",
    ...gate,
    async (_req, res) => {
      res.json({
        nodeTable: FREEMAN_EDLS_NODE_TABLE,
        sheetNodeType: FREEMAN_EDLS_SHEET_NODE_TYPE,
        fieldTables: FREEMAN_EDLS_FIELD_TABLES
      });
    }
  );
  app.post(
    "/api/sitespecific/freeman/edls-migrate/sweep/nodes",
    ...gate,
    async (_req, res) => {
      try {
        await assertNoActiveFreemanMigrate();
        res.json(await withFreemanMigrateLock(runFreemanEdlsNodeSweep));
      } catch (error) {
        if (sendIfMaintenanceRefusal(res, error)) return;
        sendMigrationFailure(res, error, "Failed to sweep the legacy node table");
      }
    }
  );
  app.post(
    "/api/sitespecific/freeman/edls-migrate/sweep/fields",
    ...gate,
    async (_req, res) => {
      try {
        await assertNoActiveFreemanMigrate();
        res.json(await withFreemanMigrateLock(runFreemanEdlsFieldSweep));
      } catch (error) {
        if (sendIfMaintenanceRefusal(res, error)) return;
        sendMigrationFailure(res, error, "Failed to sweep the legacy field tables");
      }
    }
  );
  app.get(
    "/api/sitespecific/freeman/edls-migrate/staged",
    ...gate,
    async (_req, res) => {
      try {
        const rows = await storage.freemanEdlsMigrateStaging.listAll();
        res.json({ count: rows.length, rows });
      } catch (error) {
        res.status(500).json({
          message: failureMessage(error, "Failed to read the staged rows")
        });
      }
    }
  );
  app.delete(
    "/api/sitespecific/freeman/edls-migrate/staged",
    ...gate,
    async (_req, res) => {
      try {
        await assertNoActiveFreemanMigrate();
        const deleted = await withFreemanMigrateLock(
          () => storage.freemanEdlsMigrateStaging.deleteAll()
        );
        res.json({ deleted });
      } catch (error) {
        sendMigrationFailure(res, error, "Failed to clear the staged rows");
      }
    }
  );
  app.get(
    "/api/sitespecific/freeman/edls-migrate/import/status",
    ...gate,
    async (_req, res) => {
      try {
        res.set("Cache-Control", "private, no-store");
        res.json(await getFreemanMigrateStatus());
      } catch (error) {
        res.status(500).json({ message: failureMessage(error, "Failed to read migration progress") });
      }
    }
  );
  app.post(
    "/api/sitespecific/freeman/edls-migrate/import/start",
    ...gate,
    async (req, res) => {
      try {
        res.status(202).json(await startFreemanMigrate({ limit: req.body?.limit }));
      } catch (error) {
        if (sendIfMaintenanceRefusal(res, error)) return;
        if (error instanceof FreemanMigrateConflictError) {
          res.status(409).json({ message: error.message });
        } else {
          res.status(400).json({ message: failureMessage(error, "The live migration could not be started") });
        }
      }
    }
  );
  app.post(
    "/api/sitespecific/freeman/edls-migrate/import/stop",
    ...gate,
    async (_req, res) => {
      try {
        res.json(await stopFreemanMigrate());
      } catch (error) {
        res.status(500).json({ message: failureMessage(error, "Failed to request a safe stop") });
      }
    }
  );
  app.post(
    "/api/sitespecific/freeman/edls-migrate/import/reset",
    ...gate,
    async (req, res) => {
      try {
        res.json(await resetFreemanMigrateStatus(req.body));
      } catch (error) {
        if (error instanceof z3.ZodError) {
          res.status(400).json({ message: "Choose a valid start date on or after January 2, 1970." });
          return;
        }
        sendMigrationFailure(res, error, "Failed to reset migration progress");
      }
    }
  );
  app.post(
    "/api/sitespecific/freeman/edls-migrate/import/run",
    ...gate,
    async (req, res) => {
      const correlationId = randomUUID2();
      const endpoint = req.originalUrl || req.path;
      const mode = req.body?.mode;
      const limit = req.body?.limit;
      try {
        if (mode !== "test" && mode !== "live") {
          throw new z3.ZodError([{
            code: "custom",
            path: ["mode"],
            message: "mode must be test or live"
          }]);
        }
        res.json(await runFreemanMigrate(mode, { limit }, { correlationId }));
      } catch (error) {
        sendOneBatchFailure(res, error, {
          correlationId,
          endpoint,
          mode,
          limit
        });
      }
    }
  );
}
function isDatabaseError(error) {
  let current = error;
  const seen = /* @__PURE__ */ new Set();
  for (let depth = 0; current && typeof current === "object" && depth < 8; depth++) {
    if (seen.has(current)) break;
    seen.add(current);
    const value = current;
    if (typeof value.code === "string" && /^[0-9A-Z]{5}$/.test(value.code)) return true;
    current = value.cause;
  }
  return false;
}
function oneBatchFailure(error) {
  if (error instanceof z3.ZodError) {
    return {
      httpStatus: 400,
      stage: "request_validation",
      code: "invalid_run_request",
      message: "The migration request was invalid.",
      details: error.issues.slice(0, 5).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ")
    };
  }
  if (isMaintenanceModeError(error)) {
    return {
      httpStatus: error.statusCode,
      stage: "maintenance",
      code: "maintenance_refusal",
      message: error.message
    };
  }
  if (error instanceof FreemanMigrateConflictError) {
    return {
      httpStatus: 409,
      stage: "conflict",
      code: "migration_already_running",
      message: error.message
    };
  }
  if (isDatabaseError(error)) {
    return {
      httpStatus: 500,
      stage: "database",
      code: "database_failure",
      message: "The migration failed while reading or writing local data."
    };
  }
  return {
    httpStatus: 500,
    stage: "request",
    code: "unexpected_migration_failure",
    message: "The migration request failed unexpectedly."
  };
}
function sendOneBatchFailure(res, error, context) {
  const failure = oneBatchFailure(error);
  logger.error("Freeman EDLS one-batch migration failed", {
    service: "freeman-edls-migrate",
    ...context,
    stage: failure.stage,
    code: failure.code,
    error: safeUnexpectedError(error)
  });
  res.status(failure.httpStatus).json({
    success: false,
    message: failure.message,
    stage: failure.stage,
    code: failure.code,
    correlationId: context.correlationId,
    ...failure.details ? { details: failure.details } : {}
  });
}
function safeStackFrames(error) {
  const frames = error.stack?.split("\n").slice(1).filter((line) => /^\s*at\s+/.test(line)).slice(0, 30).map((line) => line.trim());
  return frames?.length ? frames : void 0;
}
function safeUnexpectedError(error) {
  if (!(error instanceof Error)) return { valueType: typeof error };
  const value = error;
  const safeIdentifier = (candidate) => typeof candidate === "string" && /^[A-Za-z0-9_.-]{1,128}$/.test(candidate) ? candidate : void 0;
  return {
    name: error.name,
    stackFrames: safeStackFrames(error),
    code: safeIdentifier(value.code),
    constraint: safeIdentifier(value.constraint),
    table: safeIdentifier(value.table),
    cause: value.cause instanceof Error ? {
      name: value.cause.name,
      stackFrames: safeStackFrames(value.cause)
    } : void 0
  };
}

// components/freeman/server/modules/sitespecific/freeman/edls-migrate/recovery.ts
init_event_bus();
init_logger();
var initialized = false;
async function initializeFreemanMigrateRecovery() {
  if (initialized) return;
  initialized = true;
  const check = async () => {
    try {
      await recoverFreemanMigrate();
    } catch {
      logger.warn("Freeman migration recovery check could not complete", { service: "freeman-edls-migrate" });
    }
  };
  eventBus.on({
    name: "freeman-edls-migrate-recovery",
    description: "Resumes an explicitly requested Freeman background import after interruption; respects stops, current authorization, components, maintenance, and the execution lock.",
    event: "cron.tick.10m" /* CRON_TICK_10M */,
    handler: check
  });
  await check();
}

// components/freeman/server/startup.ts
var registerRoutes = (app, auth, permission, access) => {
  registerFreemanSecondShiftRoutes(app, auth, access);
  registerFreemanCrewleadsRoutes(app, auth, permission, access);
  registerFreemanEdlsMigrateRoutes(app, auth, permission);
};
var start = async ({ roles }) => {
  if (roles.has("api-user")) await initializeFreemanMigrateRecovery();
};

// server/generated/component-packages.ts
var packageStartups = [startup_exports];

// shared/catalog/component.ts
var source = null;
function setCatalogComponentSource(next) {
  if (source) {
    throw new Error(
      "Catalog component source is already wired. It is supplied once, during startup \u2014 replacing it would silently change what every catalog offers."
    );
  }
  source = next;
}
function requireSource() {
  if (!source) {
    throw new Error(
      "Catalog component source is not wired. Call setCatalogComponentSource() during startup before reading any catalog."
    );
  }
  return source;
}
function isCatalogComponentEnabled(componentId) {
  return requireSource().isEnabled(componentId);
}
function assertCatalogComponentSource() {
  requireSource();
}
function getCatalogComponentRevision() {
  return requireSource().getRevision();
}

// shared/catalog/registry.ts
var AUDIENCES = ["signed-out", "signed-in", "gated"];
var catalogs = /* @__PURE__ */ new Map();
var registrationEpoch = 0;
var closed = false;
var PROCESS_ID = Math.random().toString(36).slice(2, 10);
function defineCatalog(definition) {
  const { id, label, audience, viewPermission, restrictedPermission } = definition;
  if (!id || !id.trim()) {
    throw new Error("Catalog id is required.");
  }
  if (!label || !label.trim()) {
    throw new Error(`Catalog '${id}' requires a label.`);
  }
  if (!AUDIENCES.includes(audience)) {
    throw new Error(
      `Catalog '${id}' declares an unknown audience '${audience}'. Expected one of: ${AUDIENCES.join(", ")}.`
    );
  }
  if (typeof definition.entries !== "function") {
    throw new Error(
      `Catalog '${id}' must declare entries as a function. Entries are derived on every read so component switching takes effect without a restart.`
    );
  }
  if (audience === "gated" && !viewPermission?.trim()) {
    throw new Error(
      `Catalog '${id}' has audience 'gated' and must declare a viewPermission.`
    );
  }
  if (audience !== "gated" && viewPermission) {
    throw new Error(
      `Catalog '${id}' declares a viewPermission but its audience is '${audience}', so the permission would never be checked. Use audience 'gated', or drop the permission.`
    );
  }
  if (restrictedPermission !== void 0 && !restrictedPermission.trim()) {
    throw new Error(
      `Catalog '${id}' declares an empty restrictedPermission. Name a permission, or omit the field entirely.`
    );
  }
  return definition;
}
function registerCatalog(definition) {
  const validated = defineCatalog(definition);
  if (closed) {
    throw new Error(
      `Cannot register catalog '${validated.id}': catalog registration closed at the end of startup. Register it from the startup sequence.`
    );
  }
  if (catalogs.has(validated.id)) {
    throw new Error(`Catalog '${validated.id}' is already registered.`);
  }
  catalogs.set(validated.id, validated);
  registrationEpoch++;
  return validated;
}
function getCatalogDefinition(id) {
  return catalogs.get(id);
}
function listCatalogDefinitions() {
  return Array.from(catalogs.values());
}
function closeCatalogRegistration() {
  if (closed) return;
  closed = true;
  registrationEpoch++;
}
function getCatalogVersion() {
  return `${PROCESS_ID}:${registrationEpoch}:${getCatalogComponentRevision()}`;
}

// shared/catalog/types.ts
var ANONYMOUS_VIEWER = {
  authenticated: false,
  hasPermission: () => false
};

// shared/catalog/read.ts
function declaredEntries(definition) {
  const produced = definition.entries();
  const seen = /* @__PURE__ */ new Set();
  for (const entry of produced) {
    if (!entry.id || !entry.id.trim()) {
      throw new Error(`Catalog '${definition.id}' produced an entry with no id.`);
    }
    if (seen.has(entry.id)) {
      throw new Error(
        `Catalog '${definition.id}' produced entry id '${entry.id}' twice.`
      );
    }
    seen.add(entry.id);
    if (entry.restricted !== void 0 && !definition.restrictedPermission) {
      throw new Error(
        `Catalog '${definition.id}' entry '${entry.id}' carries restricted detail, but the catalog declares no restrictedPermission. Declare the permission that guards it, or move the detail into \`detail\`.`
      );
    }
  }
  return produced;
}
function deriveCatalogEntries(definition) {
  assertCatalogComponentSource();
  return declaredEntries(definition).filter(
    (entry) => !entry.component || isCatalogComponentEnabled(entry.component)
  );
}
function decideCatalogAccess(definition, viewer) {
  switch (definition.audience) {
    case "signed-out":
      break;
    case "signed-in":
      if (!viewer.authenticated) {
        return { allowed: false, reason: "This catalog requires signing in." };
      }
      break;
    case "gated": {
      if (!viewer.authenticated) {
        return { allowed: false, reason: "This catalog requires signing in." };
      }
      const permission = definition.viewPermission;
      if (!permission) {
        return {
          allowed: false,
          reason: "This catalog is gated but names no permission."
        };
      }
      if (!viewer.hasPermission(permission)) {
        return {
          allowed: false,
          reason: `This catalog requires the '${permission}' permission.`
        };
      }
      break;
    }
    default:
      return { allowed: false, reason: "This catalog declares no audience." };
  }
  const tier = definition.restrictedPermission && viewer.authenticated && viewer.hasPermission(definition.restrictedPermission) ? "restricted" : "public";
  return { allowed: true, tier };
}
function projectEntry(entry, tier) {
  return {
    id: entry.id,
    name: entry.name,
    ...entry.description !== void 0 ? { description: entry.description } : {},
    ...entry.component !== void 0 ? { component: entry.component } : {},
    ...entry.detail !== void 0 ? { detail: entry.detail } : {},
    ...tier === "restricted" && entry.restricted !== void 0 ? { restricted: entry.restricted } : {}
  };
}
function resolveCatalog(definition, tier, entries) {
  return {
    id: definition.id,
    label: definition.label,
    ...definition.description !== void 0 ? { description: definition.description } : {},
    audience: definition.audience,
    tier,
    entries: entries.map((entry) => projectEntry(entry, tier))
  };
}
function readCatalog(id, viewer) {
  const definition = getCatalogDefinition(id);
  if (!definition) {
    return { ok: false, reason: "unknown", message: `Unknown catalog '${id}'.` };
  }
  const access = decideCatalogAccess(definition, viewer);
  if (!access.allowed) {
    return { ok: false, reason: "denied", message: access.reason };
  }
  return {
    ok: true,
    catalog: resolveCatalog(definition, access.tier, deriveCatalogEntries(definition))
  };
}
function readCatalogDeclaration(id, viewer) {
  const definition = getCatalogDefinition(id);
  if (!definition) {
    return { ok: false, reason: "unknown", message: `Unknown catalog '${id}'.` };
  }
  const access = decideCatalogAccess(definition, viewer);
  if (!access.allowed) {
    return { ok: false, reason: "denied", message: access.reason };
  }
  return {
    ok: true,
    catalog: resolveCatalog(definition, access.tier, declaredEntries(definition))
  };
}
function catalogPermissionNames(id) {
  const definition = getCatalogDefinition(id);
  if (!definition) return [];
  return Array.from(
    new Set(
      [definition.viewPermission, definition.restrictedPermission].filter(
        (name) => typeof name === "string" && name.length > 0
      )
    )
  );
}
function allCatalogPermissionNames() {
  return Array.from(
    new Set(listCatalogDefinitions().flatMap((d) => catalogPermissionNames(d.id)))
  );
}
function listCatalogsFor(viewer) {
  const summaries = [];
  for (const definition of listCatalogDefinitions()) {
    const access = decideCatalogAccess(definition, viewer);
    if (!access.allowed) continue;
    summaries.push({
      id: definition.id,
      label: definition.label,
      ...definition.description !== void 0 ? { description: definition.description } : {},
      audience: definition.audience,
      tier: access.tier,
      // The count is of what is on offer, matching what `readCatalog` will
      // return — not of what is declared. An index that counted declarations
      // would promise rows the drill-in then does not show.
      entryCount: deriveCatalogEntries(definition).length
    });
  }
  return summaries;
}

// server/modules/trust/provider-edi-dashboard.ts
init_storage();
init_components();
init_access_policy_evaluator();
init_wizards();
var WIZARD_TYPE = "trust_provider_edi";
var COMPONENT = "trust.providers.edi";
function stepReachedAt(wizard) {
  const progress = wizard.data?.progress ?? {};
  let latest = null;
  for (const entry of Object.values(progress)) {
    if (entry?.completedAt && (!latest || entry.completedAt > latest)) {
      latest = entry.completedAt;
    }
  }
  if (latest) return latest;
  const d = wizard.date;
  return d ? new Date(d).toISOString() : null;
}
function summarizeWizard(wizard) {
  const data = wizard.data ?? {};
  const plugin = wizardPluginRegistry.get(WIZARD_TYPE);
  const step = plugin?.steps.find((s) => s.id === wizard.currentStep);
  const recordCount = data.delivery?.rowCount ?? data.reportMeta?.recordCount ?? data.recordCount ?? null;
  return {
    wizardId: wizard.id,
    status: wizard.status,
    currentStep: wizard.currentStep,
    currentStepName: step?.name ?? wizard.currentStep,
    stepReachedAt: stepReachedAt(wizard),
    recordCount: typeof recordCount === "number" ? recordCount : null
  };
}
async function getTrustProviderEdiDashboardRows() {
  const [envelopes, providers, wizards2] = await Promise.all([
    storage.pluginConfigs.search("trust-provider-edi", { enabled: true }),
    storage.trustProviders.getAllTrustProviders(),
    storage.wizards.list({ type: WIZARD_TYPE })
  ]);
  const providerNames = new Map(
    providers.map((p) => [p.id, p.name])
  );
  const latestByConfig = /* @__PURE__ */ new Map();
  for (const w of wizards2) {
    const configId = w.data?.config?.configId;
    if (!configId) continue;
    const prev = latestByConfig.get(configId);
    if (!prev || new Date(w.date) > new Date(prev.date)) {
      latestByConfig.set(configId, w);
    }
  }
  const { trustProviderEdiPluginRegistry } = await import("./registry-IP354ANN.js");
  const rows = envelopes.map((e) => {
    const providerId = e.subsidiary?.providerId ?? null;
    const ediPlugin = trustProviderEdiPluginRegistry.get(e.config.pluginId);
    const latest = latestByConfig.get(e.config.id);
    return {
      configId: e.config.id,
      configName: e.config.name,
      pluginId: e.config.pluginId,
      pluginName: ediPlugin?.name ?? e.config.pluginId,
      providerId,
      providerName: providerId ? providerNames.get(providerId) ?? null : null,
      sftpClientId: e.subsidiary?.sftpClientId ?? null,
      latestWizard: latest ? summarizeWizard(latest) : null
    };
  });
  rows.sort((a, b) => {
    const pa = a.providerName ?? "\uFFFF";
    const pb = b.providerName ?? "\uFFFF";
    const byProvider = pa.localeCompare(pb);
    if (byProvider !== 0) return byProvider;
    return (a.configName ?? a.pluginName).localeCompare(
      b.configName ?? b.pluginName
    );
  });
  return rows;
}
function registerTrustProviderEdiDashboardRoutes(app, requireAuth) {
  app.get(
    "/api/trust/provider-edi/dashboard",
    requireAuth,
    requireComponent(COMPONENT),
    requireAccess("admin"),
    async (_req, res) => {
      try {
        res.json({ rows: await getTrustProviderEdiDashboardRows() });
      } catch (error) {
        res.status(500).json({
          message: error instanceof Error ? error.message : "Failed to load EDI dashboard"
        });
      }
    }
  );
}

// server/plugins/dashboard/index.ts
import { z as z7 } from "zod";

// shared/dashboard-refresh.ts
import { z as z4 } from "zod";
var dashboardRefreshShape = {
  autoRefresh: z4.boolean().default(false),
  refreshIntervalSeconds: z4.number().int().min(10).max(86400).default(30)
};
var dashboardRefreshSchema = z4.object(dashboardRefreshShape);
function normalizeDashboardRefresh(value) {
  const parsed = dashboardRefreshSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : { autoRefresh: false, refreshIntervalSeconds: 30 };
}

// server/plugins/dashboard/index.ts
init_logger();
init_core();

// server/plugins/dashboard/registry.ts
init_logger();
init_storage();
init_transaction_context();
init_request_context();
init_masquerade();
init_access_policy_evaluator();
init_components();
init_json_schema_validator();
init_core();
var SERVICE = "dashboard-plugin-registry";
async function resolveDashboardTargetUser(req, sessionDbUser) {
  const raw = req.query.targetUserId;
  const targetUserId = typeof raw === "string" && raw ? raw : void 0;
  if (!targetUserId) return { ok: true, target: null };
  const staff = await checkAccess("staff", sessionDbUser);
  if (!staff.granted) {
    return {
      ok: false,
      status: 403,
      message: "Staff access required to view another user's dashboard"
    };
  }
  const target = await storage.users.getUser(targetUserId);
  if (!target) {
    return { ok: false, status: 404, message: "Target user not found" };
  }
  return { ok: true, target };
}
async function checkTargetPluginGating(plugin, target) {
  if (plugin.requiredComponent && !await isComponentEnabled(plugin.requiredComponent)) {
    return {
      ok: false,
      status: 403,
      message: `Component '${plugin.requiredComponent}' not enabled`
    };
  }
  if (plugin.requiredPolicy) {
    const policyResult = await checkAccess(plugin.requiredPolicy, target);
    if (!policyResult.granted) {
      return {
        ok: false,
        status: 403,
        message: policyResult.reason || "Access denied"
      };
    }
  }
  const requiredPermissions = plugin.client?.requiredPermissions ?? [];
  if (requiredPermissions.length > 0) {
    let holdsAny = false;
    for (const perm of requiredPermissions) {
      if (await storage.users.userHasPermission(target.id, perm)) {
        holdsAny = true;
        break;
      }
    }
    if (!holdsAny) {
      return {
        ok: false,
        status: 403,
        message: "Target user is not permitted to view this dashboard widget"
      };
    }
  }
  return { ok: true };
}
function pluginToMetadata(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    hidden: !p.client,
    // headless plugins never appear on the manifest
    needsReadOnlyDb: p.needsReadOnlyDb
  };
}
function pluginToManifestEntry(p) {
  const client = p.client;
  if (!client) {
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      componentId: "",
      componentProps: null,
      order: 0,
      fullWidth: false,
      requiredPermissions: [],
      requiredPolicy: p.requiredPolicy,
      requiredComponent: p.requiredComponent,
      hasSettings: !!p.settingsSchema,
      enabledByDefault: false,
      enabled: false,
      hidden: true,
      needsReadOnlyDb: p.needsReadOnlyDb
    };
  }
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    componentId: client.component,
    componentProps: client.componentProps ?? null,
    order: client.order,
    fullWidth: client.fullWidth === true,
    requiredPermissions: client.requiredPermissions ?? [],
    requiredPolicy: p.requiredPolicy,
    requiredComponent: p.requiredComponent,
    hasSettings: !!p.settingsSchema,
    enabledByDefault: client.enabledByDefault !== false,
    enabled: client.enabledByDefault !== false,
    // overridden in decorateEntries
    needsReadOnlyDb: p.needsReadOnlyDb
  };
}
var DashboardPluginRegistry = class extends PluginRegistry {
  constructor() {
    super({
      kind: "dashboard",
      getMetadata: pluginToMetadata,
      toManifestEntry: pluginToManifestEntry,
      allowOverwrite: true
    });
  }
  // Backwards-compatible aliases for legacy call sites.
  getAll() {
    return this.list();
  }
  async resolveSchema(plugin) {
    if (!plugin.settingsSchema) return void 0;
    return typeof plugin.settingsSchema === "function" ? await plugin.settingsSchema() : plugin.settingsSchema;
  }
  async resolveUiSchema(plugin) {
    if (!plugin.uiSchema) return void 0;
    return typeof plugin.uiSchema === "function" ? await plugin.uiSchema() : plugin.uiSchema;
  }
  /**
   * The canonical config row for a plugin: the first by `(ordering, id)`.
   * Under the unified multi-config model an operator may create several rows
   * for one dashboard plugin; the runtime resolves to a single deterministic
   * one. Returns undefined when the plugin has no config row at all.
   */
  async getCanonicalConfig(plugin) {
    const rows = await storage.pluginConfigs.getByKindAndPlugin("dashboard", plugin.id);
    return rows[0];
  }
  /** Enabled state to assume when a plugin has no explicit config row. */
  defaultEnabled(plugin) {
    return plugin.client ? plugin.client.enabledByDefault !== false : false;
  }
  /**
   * One dashboard item per dashboard config row, joined with its owning
   * plugin's display metadata. Headless plugins (no `client` block) and rows
   * whose plugin is no longer registered are skipped. Sorted by the config
   * row's `ordering`, then the plugin's default order, then config id — so the
   * default ordering (all rows at ordering 0) follows each plugin's declared
   * order until an admin overrides it.
   */
  async getConfigItems(roleIds) {
    const envelopes = await storage.pluginConfigs.search("dashboard", {
      roleIn: roleIds
    });
    const items = [];
    for (const { config: cfg, subsidiary } of envelopes) {
      const plugin = this.get(cfg.pluginId);
      if (!plugin || !plugin.client) continue;
      const entry = pluginToManifestEntry(plugin);
      items.push({
        ...entry,
        enabled: cfg.enabled,
        configId: cfg.id,
        configName: cfg.name ?? null,
        ordering: cfg.ordering,
        ...normalizeDashboardRefresh(subsidiary)
      });
    }
    items.sort(
      (a, b) => a.ordering - b.ordering || a.order - b.order || a.configId.localeCompare(b.configId)
    );
    return items;
  }
  /**
   * Idempotently ensure every registered, renderable (non-headless) plugin
   * has at least one config row, so no dashboard item disappears once the
   * dashboard renders per-config instead of per-plugin. Runs at boot after
   * the legacy backfill; plugins that already have a row (backfilled or
   * admin-created) are left untouched.
   */
  async seedDefaultConfigs() {
    for (const plugin of this.list()) {
      if (!plugin.client) continue;
      try {
        await storage.advisoryLock.withTransactionLock(
          `dashboard-config-seed:${plugin.id}`,
          async () => {
            const existing = await storage.pluginConfigs.getByKindAndPlugin(
              "dashboard",
              plugin.id
            );
            if (existing.length > 0) return;
            await withFrameworkWrite(
              () => storage.pluginConfigs.create({
                pluginKind: "dashboard",
                pluginId: plugin.id,
                enabled: this.defaultEnabled(plugin),
                name: null,
                ordering: 0,
                data: plugin.defaultSettings ?? {}
              })
            );
            logger.info(`Seeded default dashboard config for ${plugin.id}`, {
              service: SERVICE
            });
          }
        );
      } catch (error) {
        logger.error(`Failed to seed default dashboard config for ${plugin.id}`, {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }
  /**
   * Idempotently ensure every dashboard config has a roles subsidiary row
   * with a NON-EMPTY roles array. Runs at boot AFTER the legacy/welcome
   * backfills and the default seed, so any config created by those steps also
   * gets roles. The render and search paths inner-join the subsidiary, so a
   * config without one would silently vanish — this guarantees the invariant
   * holds.
   *
   * Roles selection per config without an existing row:
   *   - welcome-messages configs adopt ALL still-valid roles from their
   *     legacy `data.roles` list, then have `roles` stripped from `data`.
   *   - everything else defaults to the first role in the roles table.
   *
   * Configs that already have a subsidiary row are left untouched, so
   * re-running is a no-op.
   */
  async backfillRoleSubsidiaries() {
    const roles = await storage.users.getAllRoles();
    if (roles.length === 0) {
      logger.warn("No roles exist; skipping dashboard role backfill", {
        service: SERVICE
      });
      return;
    }
    const validRoleIds = new Set(roles.map((r) => r.id));
    const firstRoleId = roles[0].id;
    const configs = await storage.pluginConfigs.getByKind("dashboard");
    for (const cfg of configs) {
      try {
        const envelope = await storage.pluginConfigs.getWithSubsidiary(cfg.id);
        if (!envelope || envelope.subsidiary) continue;
        let roleIds = [firstRoleId];
        let stripRoles = false;
        if (cfg.pluginId === "welcome-messages") {
          const data = cfg.data ?? {};
          if ("roles" in data) stripRoles = true;
          const list2 = Array.isArray(data.roles) ? data.roles : [];
          const candidates = list2.filter(
            (r) => typeof r === "string" && validRoleIds.has(r)
          );
          if (candidates.length > 0) roleIds = candidates;
        }
        await withFrameworkWrite(
          () => runInTransaction(async () => {
            await storage.pluginConfigs.upsertSubsidiary("dashboard", {
              id: cfg.id,
              roles: roleIds
            });
            if (stripRoles) {
              const data = { ...cfg.data ?? {} };
              delete data.roles;
              await storage.pluginConfigs.update(cfg.id, { data });
            }
          })
        );
        logger.info(`Backfilled dashboard role for config ${cfg.id}`, {
          service: SERVICE
        });
      } catch (error) {
        logger.error(`Failed to backfill dashboard role for config ${cfg.id}`, {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }
  /**
   * One-shot, idempotent backfill from the legacy `variables` store
   * (`dashboard_plugin_<id>` enabled flag + `dashboard_plugin_<id>_settings`
   * JSON) into unified `plugin_configs` rows, then retirement of the old keys.
   *
   * Runs at boot. For each registered plugin without a config row it creates
   * one from whatever legacy state exists (or, absent any, from
   * `migrateLegacySettings`), with `enabled` defaulting to the plugin's
   * enabledByDefault when no toggle was ever stored — preserving the
   * pre-migration runtime behavior. After backfilling it deletes every
   * `dashboard_plugin_*` variable for handled plugins plus any orphans
   * (variables for plugins no longer registered). Re-running is a no-op.
   */
  async backfillFromLegacyVariables() {
    const plugins = this.list();
    const handled = /* @__PURE__ */ new Set();
    for (const plugin of plugins) {
      try {
        await storage.advisoryLock.withTransactionLock(
          `dashboard-config-seed:${plugin.id}`,
          async () => {
            const existing = await storage.pluginConfigs.getByKindAndPlugin("dashboard", plugin.id);
            if (existing.length > 0) return;
            const enabledVar = await storage.variables.getByName(`dashboard_plugin_${plugin.id}`);
            const settingsVar = await storage.variables.getByName(
              `dashboard_plugin_${plugin.id}_settings`
            );
            let data = settingsVar ? settingsVar.value : void 0;
            const hasLegacy = !!enabledVar || !!settingsVar;
            if (!hasLegacy && plugin.migrateLegacySettings) {
              const migrated = await plugin.migrateLegacySettings();
              if (migrated && typeof migrated === "object" && Object.keys(migrated).length > 0) {
                data = migrated;
              }
            }
            if (data !== void 0 || enabledVar) {
              const enabled = enabledVar ? Boolean(enabledVar.value) : this.defaultEnabled(plugin);
              await withFrameworkWrite(
                () => storage.pluginConfigs.create({
                  pluginKind: "dashboard",
                  pluginId: plugin.id,
                  enabled,
                  name: null,
                  ordering: 0,
                  data: data ?? {}
                })
              );
              logger.info(`Backfilled dashboard plugin config for ${plugin.id}`, { service: SERVICE });
            }
          }
        );
        handled.add(plugin.id);
      } catch (error) {
        logger.error(`Failed to backfill dashboard plugin config for ${plugin.id}`, {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    try {
      const all = await storage.variables.getAll();
      const known = new Set(plugins.map((p) => p.id));
      for (const v of all) {
        if (!v.name.startsWith("dashboard_plugin_")) continue;
        const pid = v.name.replace(/^dashboard_plugin_/, "").replace(/_settings$/, "");
        if (handled.has(pid) || !known.has(pid)) {
          await storage.variables.delete(v.id);
        }
      }
    } catch (error) {
      logger.error("Failed to retire legacy dashboard plugin variables", {
        service: SERVICE,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  /**
   * Dashboard `/content` front-door. Authoritative enforcement point for
   * component + access-policy gating, expressed via the shared helpers
   * in `server/plugins/_core/gating.ts`.
   */
  async runContent(plugin, action, req, res) {
    if (!plugin.content) {
      res.status(404).json({ message: `Plugin '${plugin.id}' has no content resolver` });
      return;
    }
    let resolver;
    if (typeof plugin.content === "function") {
      if (action) {
        res.status(404).json({ message: `Plugin '${plugin.id}' does not support action '${action}'` });
        return;
      }
      resolver = plugin.content;
    } else {
      const key = action ?? "";
      resolver = plugin.content[key];
      if (!resolver) {
        res.status(404).json({
          message: action ? `Plugin '${plugin.id}' has no action '${action}'` : `Plugin '${plugin.id}' requires an action`
        });
        return;
      }
    }
    const user = req.user;
    const session = req.session;
    const { dbUser: sessionDbUser } = await getEffectiveUser(session, user);
    if (!sessionDbUser) {
      res.status(401).json({ message: "User not found" });
      return;
    }
    const targetResult = await resolveDashboardTargetUser(req, sessionDbUser);
    if (!targetResult.ok) {
      res.status(targetResult.status).json({ message: targetResult.message });
      return;
    }
    const target = targetResult.target;
    const meta = pluginToMetadata(plugin);
    if (target) {
      const gate = await checkTargetPluginGating(plugin, target);
      if (!gate.ok) {
        res.status(gate.status).json({ message: gate.message });
        return;
      }
    } else {
      const gating = await enforcePluginGating(meta, req);
      if (!gating.ok) {
        res.status(gating.status).json({ message: gating.message });
        return;
      }
    }
    const dbUser = target ?? sessionDbUser;
    const userRoles = await storage.users.getUserRoles(dbUser.id);
    const configIdRaw = req.query.configId;
    const configId = typeof configIdRaw === "string" && configIdRaw ? configIdRaw : void 0;
    let envelope;
    if (configId) {
      envelope = await storage.pluginConfigs.getWithSubsidiary(configId);
      if (!envelope || envelope.config.pluginKind !== "dashboard" || envelope.config.pluginId !== plugin.id) {
        res.status(404).json({ message: "Dashboard config not found" });
        return;
      }
    } else {
      const canonical = await this.getCanonicalConfig(plugin);
      envelope = canonical ? await storage.pluginConfigs.getWithSubsidiary(canonical.id) : void 0;
    }
    if (!envelope) {
      res.status(404).json({ message: "No dashboard config for this widget" });
      return;
    }
    const userRoleIds = new Set(userRoles.map((r) => r.id));
    const configRoles = envelope.subsidiary?.roles;
    if (!Array.isArray(configRoles) || !configRoles.some((r) => userRoleIds.has(r))) {
      res.status(403).json({ message: "Not authorized to view this dashboard widget" });
      return;
    }
    const settings = envelope.config.data ?? plugin.defaultSettings ?? {};
    const ctx = {
      userId: dbUser.id,
      dbUser,
      userRoles: userRoles.map((r) => ({ id: r.id, name: r.name })),
      query: req.query,
      settings,
      req,
      storage
    };
    const content = await resolver(ctx);
    res.json(content);
  }
  async validateSettings(plugin, payload) {
    const schema = await this.resolveSchema(plugin);
    if (!schema) return { valid: true };
    const result = validateAgainstSchema(schema, payload);
    if (result.valid) return { valid: true };
    return { valid: false, errors: result.errors ?? ["Invalid settings"] };
  }
};
var dashboardPluginRegistry = new DashboardPluginRegistry();
function registerDashboardPlugin(plugin) {
  dashboardPluginRegistry.register(plugin);
}

// server/plugins/dashboard/plugins/welcome-messages.ts
init_logger();
init_storage();
init_transaction_context();
init_request_context();
var SERVICE2 = "dashboard-plugin-welcome-messages";
var LEGACY_VARIABLE_PREFIX = "welcome_message_";
async function buildSchema() {
  return {
    type: "object",
    title: "Welcome Message",
    description: "A welcome message shown to users who hold this config's role. HTML is sanitized for security.",
    properties: {
      message: {
        type: "string",
        title: "Message",
        description: "The welcome message body. Supports basic HTML formatting."
      }
    }
  };
}
function buildUiSchema() {
  return {
    message: { "ui:widget": "htmlEditor" }
  };
}
var welcomeMessagesPlugin = {
  id: "welcome-messages",
  name: "Welcome Messages",
  description: "Display a welcome message to users who hold this config's role",
  settingsSchema: buildSchema,
  uiSchema: buildUiSchema,
  defaultSettings: { message: "" },
  async content(ctx) {
    const settings = ctx.settings ?? {};
    const message = typeof settings.message === "string" ? settings.message : "";
    return { message: message.trim() ? message : null };
  },
  client: {
    component: "welcome-messages:WelcomeMessages",
    order: 1
  }
};
registerDashboardPlugin(welcomeMessagesPlugin);
function isNewShape(data) {
  if (!data || typeof data !== "object") return false;
  return "message" in data || "roles" in data;
}
async function migrateWelcomeMessages() {
  try {
    await storage.advisoryLock.withTransactionLock(
      "dashboard-welcome-message-migration",
      () => migrateWelcomeMessagesLocked()
    );
  } catch (error) {
    logger.error("Failed to migrate welcome messages", {
      service: SERVICE2,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
async function migrateWelcomeMessagesLocked() {
  const rows = await storage.pluginConfigs.getByKindAndPlugin(
    "dashboard",
    welcomeMessagesPlugin.id
  );
  const legacyRows = rows.filter((r) => !isNewShape(r.data));
  const legacyVars = await storage.variables.getByNamePrefix(
    LEGACY_VARIABLE_PREFIX
  );
  if (legacyRows.length === 0 && legacyVars.length === 0) return;
  const roles = await storage.users.getAllRoles();
  const roleNameById = new Map(roles.map((r) => [r.id, r.name]));
  const byRole = /* @__PURE__ */ new Map();
  for (const v of legacyVars) {
    const roleId = v.name.slice(LEGACY_VARIABLE_PREFIX.length);
    if (roleId && typeof v.value === "string" && v.value.trim()) {
      byRole.set(roleId, { message: v.value, enabled: true });
    }
  }
  for (const row of legacyRows) {
    const data = row.data ?? {};
    for (const [roleId, value] of Object.entries(data)) {
      if (typeof value === "string" && value.trim()) {
        byRole.set(roleId, { message: value, enabled: row.enabled });
      }
    }
  }
  await withFrameworkWrite(() => runInTransaction(async () => {
    let ordering = 0;
    for (const [roleId, { message, enabled }] of byRole) {
      await storage.pluginConfigs.create({
        pluginKind: "dashboard",
        pluginId: welcomeMessagesPlugin.id,
        enabled,
        name: roleNameById.get(roleId) ?? null,
        ordering: ordering++,
        data: { message, roles: [roleId] }
      });
    }
    for (const row of legacyRows) {
      await storage.pluginConfigs.delete(row.id);
    }
    await storage.variables.deleteByNamePrefix(LEGACY_VARIABLE_PREFIX);
  }));
  logger.info(
    `Migrated welcome messages: ${byRole.size} per-message config(s) created`,
    { service: SERVICE2 }
  );
}

// server/plugins/dashboard/plugins/reports.ts
init_wizards();
function listReportTypes() {
  const byId = /* @__PURE__ */ new Map();
  for (const p of wizardPluginRegistry.list()) {
    if (!(p.isReport ?? false)) continue;
    if (byId.has(p.id)) continue;
    byId.set(p.id, { name: p.id, displayName: p.name });
  }
  return Array.from(byId.values());
}
async function buildSchema2() {
  const reportTypes = listReportTypes();
  const enumValues = reportTypes.map((t) => t.name);
  const enumNames = reportTypes.map((t) => t.displayName);
  return {
    type: "object",
    title: "Dashboard Reports",
    description: "Choose which reports appear on this card. Who sees the card is controlled by the configuration's role.",
    properties: {
      reports: {
        type: "array",
        title: "Reports",
        uniqueItems: true,
        items: {
          type: "string",
          enum: enumValues,
          enumNames
        }
      }
    }
  };
}
async function buildUiSchema2() {
  const reportTypes = listReportTypes();
  return {
    reports: {
      "ui:widget": "checkboxes",
      items: { "ui:enumNames": reportTypes.map((t) => t.displayName) }
    }
  };
}
function resolveSelectedReports(settings, userRoles) {
  const selected = /* @__PURE__ */ new Set();
  if (!settings || typeof settings !== "object") return selected;
  const config = settings;
  if (Array.isArray(config.reports)) {
    for (const name of config.reports) {
      if (typeof name === "string") selected.add(name);
    }
    return selected;
  }
  for (const role of userRoles) {
    const names = config[role.id];
    if (!Array.isArray(names)) continue;
    for (const name of names) {
      if (typeof name === "string") selected.add(name);
    }
  }
  return selected;
}
async function migrateReportsSettings() {
  const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
  const { logger: logger2 } = await import("./logger-NU5VDMNX.js");
  const { withFrameworkWrite: withFrameworkWrite2 } = await import("./request-context-DCGVGT6S.js");
  try {
    const rows = await storage2.pluginConfigs.getByKindAndPlugin(
      "dashboard",
      "reports"
    );
    let migrated = 0;
    for (const row of rows) {
      const data = row.data ?? {};
      if (Array.isArray(data.reports)) continue;
      const legacyKeys = Object.keys(data).filter(
        (k) => Array.isArray(data[k])
      );
      if (legacyKeys.length === 0) continue;
      const withSub = await storage2.pluginConfigs.getWithSubsidiary(row.id);
      const sub = withSub?.subsidiary ?? null;
      const configRoles = Array.isArray(sub?.roles) ? sub.roles : [];
      const matchedKeys = configRoles.filter((r) => Array.isArray(data[r]));
      let reports;
      if (matchedKeys.length > 0) {
        const merged = /* @__PURE__ */ new Set();
        for (const key of matchedKeys) {
          for (const v of data[key]) {
            if (typeof v === "string") merged.add(v);
          }
        }
        reports = Array.from(merged);
      } else {
        const union = /* @__PURE__ */ new Set();
        for (const key of legacyKeys) {
          for (const v of data[key]) {
            if (typeof v === "string") union.add(v);
          }
        }
        reports = Array.from(union);
      }
      await withFrameworkWrite2(
        () => storage2.pluginConfigs.update(row.id, { data: { reports } })
      );
      migrated++;
    }
    if (migrated > 0) {
      logger2.info(
        `Normalized ${migrated} reports widget config(s) to flat settings shape`,
        { service: "dashboard-plugins" }
      );
    }
  } catch (error) {
    const { logger: logger3 } = await import("./logger-NU5VDMNX.js");
    logger3.error("Failed to normalize reports widget settings", {
      service: "dashboard-plugins",
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
var reportsPlugin = {
  id: "reports",
  name: "Reports",
  description: "Display recent report summaries with links to details",
  settingsSchema: buildSchema2,
  uiSchema: buildUiSchema2,
  defaultSettings: {},
  async content(ctx) {
    const userReportTypeNames = resolveSelectedReports(ctx.settings, ctx.userRoles);
    if (userReportTypeNames.size === 0) return { reports: [] };
    const allReportTypes = new Map(
      listReportTypes().map((t) => [t.name, t])
    );
    const readReportMeta = (data) => {
      if (!data || typeof data !== "object") return null;
      const maybeMeta = data.reportMeta;
      if (!maybeMeta || typeof maybeMeta !== "object") return null;
      const m = maybeMeta;
      return {
        generatedAt: typeof m.generatedAt === "string" ? m.generatedAt : void 0,
        recordCount: typeof m.recordCount === "number" ? m.recordCount : void 0
      };
    };
    const reports = [];
    for (const typeName of Array.from(userReportTypeNames)) {
      const reportType = allReportTypes.get(typeName);
      if (!reportType) continue;
      const wizards2 = await ctx.storage.wizards.list({ type: typeName });
      if (wizards2.length === 0) {
        reports.push({
          type: typeName,
          displayName: reportType.displayName || typeName,
          wizardId: null,
          generatedAt: null,
          recordCount: null
        });
        continue;
      }
      const sorted = [...wizards2].sort((a, b) => {
        const aDate = readReportMeta(a.data)?.generatedAt ?? "";
        const bDate = readReportMeta(b.data)?.generatedAt ?? "";
        return bDate.localeCompare(aDate);
      });
      const w = sorted[0];
      const meta = readReportMeta(w.data);
      reports.push({
        type: typeName,
        displayName: reportType.displayName || typeName,
        wizardId: w.id,
        generatedAt: meta?.generatedAt ?? null,
        recordCount: meta?.recordCount ?? 0
      });
    }
    return { reports };
  },
  client: {
    component: "reports:Reports",
    order: 3
  }
};
registerDashboardPlugin(reportsPlugin);

// server/plugins/dashboard/plugins/bookmarks.ts
var bookmarksPlugin = {
  id: "bookmarks",
  name: "Bookmarks",
  description: "Display user's most recent bookmarks",
  // No policy/component gating: data is scoped to the caller by userId. The
  // widget is still hidden from users without the bookmark/admin permission
  // via the `requiredPermissions` UI hint on the manifest.
  async content(ctx) {
    const bookmarks = await ctx.storage.bookmarks.getEnrichedUserBookmarks(ctx.userId);
    return { bookmarks };
  },
  client: {
    component: "bookmarks:Bookmarks",
    order: 2,
    requiredPermissions: ["bookmark", "admin"]
  }
};
registerDashboardPlugin(bookmarksPlugin);

// server/plugins/dashboard/plugins/employer-monthly-uploads.ts
init_storage();
init_wizards();
init_schema3();
import { and as and2, eq as eq2 } from "drizzle-orm";
async function buildSchema3() {
  const roles = await storage.users.getAllRoles();
  const monthlyTypes = wizardPluginRegistry.list().filter((p) => p.isMonthly);
  const enumValues = monthlyTypes.map((p) => p.id);
  const enumNames = monthlyTypes.map((p) => p.name);
  const properties = {};
  for (const role of roles) {
    properties[role.id] = {
      type: "array",
      title: role.name,
      description: role.description || void 0,
      uniqueItems: true,
      items: {
        type: "string",
        enum: enumValues,
        enumNames
      }
    };
  }
  return {
    type: "object",
    title: "Employer Monthly Uploads",
    description: "Select which monthly wizard types appear on the dashboard for each role.",
    properties
  };
}
async function buildUiSchema3() {
  const roles = await storage.users.getAllRoles();
  const ui = {};
  for (const role of roles) {
    ui[role.id] = { "ui:widget": "checkboxes" };
  }
  return ui;
}
function collectAllowedWizardTypes(config, roleIds) {
  const allowed = /* @__PURE__ */ new Set();
  for (const roleId of roleIds) {
    const types = config[roleId] || [];
    for (const t of types) allowed.add(t);
  }
  return allowed;
}
var employerMonthlyUploadsPlugin = {
  id: "employer-monthly-uploads",
  name: "Employer Monthly Uploads",
  description: "Display employer monthly upload statistics by wizard type",
  settingsSchema: buildSchema3,
  uiSchema: buildUiSchema3,
  defaultSettings: {},
  requiredPolicy: "admin",
  needsReadOnlyDb: true,
  async migrateLegacySettings() {
    const legacy = await storage.variables.getByName("employer_monthly_plugin_config");
    if (!legacy) return null;
    return legacy.value;
  },
  // Single content payload: one /content call returns every wizard type the
  // user can see plus per-type stats for the selected month. Pass `year` and
  // `month` as query params; defaults to the current month if omitted.
  async content(ctx) {
    const { year, month } = ctx.query;
    const now = /* @__PURE__ */ new Date();
    const yearNum = year ? Number(year) : now.getFullYear();
    const monthNum = month ? Number(month) : now.getMonth() + 1;
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2100) {
      throw Object.assign(new Error("Year must be a valid integer between 1900 and 2100"), {
        status: 400
      });
    }
    if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) {
      throw Object.assign(new Error("Month must be a valid integer between 1 and 12"), {
        status: 400
      });
    }
    const config = ctx.settings ?? {};
    const allowed = collectAllowedWizardTypes(
      config,
      ctx.userRoles.map((r) => r.id)
    );
    const wizardTypes = wizardPluginRegistry.list().filter((p) => p.isMonthly && allowed.has(p.id)).map((p) => ({
      name: p.id,
      displayName: p.name,
      isMonthly: true
    }));
    const statsByType = {};
    await Promise.all(
      wizardTypes.map(async (wt) => {
        statsByType[wt.name] = await ctx.storage.readOnly.query(
          async (client) => {
            const allActiveEmployers = await client.select().from(employers).where(eq2(employers.isActive, true));
            const totalActiveEmployers = allActiveEmployers.length;
            const uploadsForPeriod = await client.select({
              employerId: wizardEmployerMonthly.employerId,
              status: wizards.status
            }).from(wizardEmployerMonthly).innerJoin(wizards, eq2(wizardEmployerMonthly.wizardId, wizards.id)).where(
              and2(
                eq2(wizardEmployerMonthly.year, yearNum),
                eq2(wizardEmployerMonthly.month, monthNum),
                eq2(wizards.type, wt.name)
              )
            );
            const byStatus = {
              draft: 0,
              in_progress: 0,
              completed: 0,
              cancelled: 0,
              error: 0
            };
            const employersWithUploads = /* @__PURE__ */ new Set();
            for (const upload of uploadsForPeriod) {
              employersWithUploads.add(upload.employerId);
              if (byStatus[upload.status] !== void 0) {
                byStatus[upload.status]++;
              }
            }
            byStatus["no_upload"] = totalActiveEmployers - employersWithUploads.size;
            return { totalActiveEmployers, byStatus };
          }
        );
      })
    );
    return { year: yearNum, month: monthNum, wizardTypes, statsByType };
  },
  client: {
    component: "employer-monthly-uploads:EmployerMonthlyUploads",
    order: 4,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(employerMonthlyUploadsPlugin);

// server/plugins/dashboard/plugins/wmb-scan-status.ts
var wmbScanStatusPlugin = {
  id: "wmb-scan-status",
  name: "Benefits Scan Status",
  description: "Display running and upcoming monthly benefits scans with links to details",
  requiredComponent: "trust.benefits.scan",
  requiredPolicy: "admin",
  async content(ctx) {
    const statuses = await ctx.storage.wmbScanQueue.getAllMonthStatuses();
    return { statuses };
  },
  client: {
    component: "wmb-scan-status:WmbScanStatus",
    order: 5,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(wmbScanStatusPlugin);

// server/plugins/dashboard/plugins/active-sessions.ts
var activeSessionsPlugin = {
  id: "active-sessions",
  name: "Active Sessions",
  description: "Display count of active users and their sessions",
  async content(ctx) {
    const sessions = await ctx.storage.sessions.getSessions();
    const now = Date.now();
    const active = sessions.filter((s) => new Date(s.expire).getTime() > now);
    const uniqueUsers = /* @__PURE__ */ new Map();
    for (const s of active) {
      if (s.userId && !uniqueUsers.has(s.userId)) uniqueUsers.set(s.userId, s);
    }
    const recentUsers = Array.from(uniqueUsers.values()).sort((a, b) => new Date(b.expire).getTime() - new Date(a.expire).getTime()).slice(0, 5).map((s) => ({
      sid: s.sid,
      userId: s.userId,
      expire: s.expire,
      displayName: [s.userFirstName, s.userLastName].filter(Boolean).join(" ").trim() || s.userEmail || "Unknown User"
    }));
    return {
      activeUserCount: uniqueUsers.size,
      totalSessionCount: active.length,
      recentUsers
    };
  },
  client: {
    component: "active-sessions:ActiveSessions",
    order: 6
  }
};
registerDashboardPlugin(activeSessionsPlugin);

// server/plugins/dashboard/plugins/my-steward.ts
init_schema3();
import { and as and3, eq as eq3 } from "drizzle-orm";
var myStewardPlugin = {
  id: "my-steward",
  name: "My Steward",
  description: "Display stewards assigned to your home employer and bargaining unit",
  requiredComponent: "worker.steward",
  needsReadOnlyDb: true,
  async content(ctx) {
    const dbUser = ctx.dbUser;
    if (!dbUser.email) {
      return { stewards: [], worker: null };
    }
    const worker = await ctx.storage.workers.getWorkerByContactEmail(dbUser.email);
    if (!worker) {
      return { stewards: [], worker: null };
    }
    const employer = worker.denormHomeEmployerId ? await ctx.storage.employers.getEmployer(worker.denormHomeEmployerId) : null;
    const bargainingUnit = worker.bargainingUnitId ? await ctx.storage.bargainingUnits.getBargainingUnitById(worker.bargainingUnitId) : null;
    if (!worker.denormHomeEmployerId || !worker.bargainingUnitId) {
      return {
        stewards: [],
        worker: { id: worker.id },
        employer: employer ? { id: employer.id, name: employer.name } : null,
        bargainingUnit: bargainingUnit ? { id: bargainingUnit.id, name: bargainingUnit.name } : null
      };
    }
    const homeEmployerId = worker.denormHomeEmployerId;
    const workerBargainingUnitId = worker.bargainingUnitId;
    const assignments = await ctx.storage.readOnly.query(
      async (client) => {
        const rows = await client.select({
          id: workerStewardAssignments.id,
          workerId: workerStewardAssignments.workerId,
          displayName: contacts.displayName,
          email: contacts.email
        }).from(workerStewardAssignments).innerJoin(workers, eq3(workerStewardAssignments.workerId, workers.id)).innerJoin(contacts, eq3(workers.contactId, contacts.id)).where(
          and3(
            eq3(workerStewardAssignments.employerId, homeEmployerId),
            eq3(workerStewardAssignments.bargainingUnitId, workerBargainingUnitId)
          )
        );
        return rows.map((row) => ({
          id: row.id,
          workerId: row.workerId,
          displayName: row.displayName,
          email: row.email,
          phone: null
        }));
      }
    );
    const stewardsWithPhones = await Promise.all(
      assignments.map(async (steward) => {
        const stewardWorker = await ctx.storage.workers.getWorker(steward.workerId);
        if (!stewardWorker) return steward;
        const phoneNumbers = await ctx.storage.contacts.phoneNumbers.getPhoneNumbersByContact(
          stewardWorker.contactId
        );
        const primaryPhone = phoneNumbers.find((p) => p.isPrimary)?.phoneNumber || phoneNumbers[0]?.phoneNumber || null;
        return { ...steward, phone: primaryPhone };
      })
    );
    return {
      stewards: stewardsWithPhones,
      worker: { id: worker.id },
      employer: employer ? { id: employer.id, name: employer.name } : null,
      bargainingUnit: bargainingUnit ? { id: bargainingUnit.id, name: bargainingUnit.name } : null
    };
  },
  client: {
    component: "my-steward:MySteward",
    order: 7
  }
};
registerDashboardPlugin(myStewardPlugin);

// server/plugins/dashboard/plugins/btu-dues-status.ts
var btuDuesStatusPlugin = {
  id: "btu-dues-status",
  name: "BTU Dues Status",
  description: "Display summary of most recent BTU dues allocation import with card check comparison",
  requiredComponent: "sitespecific.btu",
  requiredPolicy: "admin",
  content: {
    summary: async (ctx) => {
      const wizards2 = await ctx.storage.wizards.list({ type: "btu_dues_allocation" });
      if (wizards2.length === 0) {
        return { hasData: false };
      }
      const latest = wizards2[0];
      const data = latest.data;
      const processResults = data?.processResults;
      const skippedDuplicateCount = data?.skippedDuplicateCount;
      const transactionDates = data?.transactionDates;
      const comparisonReport = data?.cardCheckComparisonReport;
      return {
        hasData: true,
        wizardId: latest.id,
        wizardName: data?.wizardName || latest.type,
        status: latest.status,
        date: latest.date,
        processResults: processResults ? {
          totalRows: processResults.totalRows ?? 0,
          successCount: processResults.successCount ?? 0,
          failureCount: processResults.failureCount ?? 0,
          completedAt: processResults.completedAt ?? null
        } : null,
        skippedDuplicateCount: skippedDuplicateCount ?? 0,
        transactionDates: transactionDates || [],
        comparisonReport: comparisonReport ? {
          matchingRate: comparisonReport.matchingRate?.length ?? 0,
          mismatchingRate: comparisonReport.mismatchingRate?.length ?? 0,
          noCardCheck: comparisonReport.noCardCheck?.length ?? 0,
          cardCheckMissingRate: comparisonReport.cardCheckMissingRate?.length ?? 0,
          cardCheckNoAllocation: comparisonReport.cardCheckNoAllocation?.length ?? 0,
          workerNotFound: comparisonReport.workerNotFound?.length ?? 0
        } : null
      };
    }
  },
  client: {
    component: "btu-dues-status:BtuDuesStatus",
    order: 9,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(btuDuesStatusPlugin);

// server/plugins/dashboard/plugins/btu-bu-summary.ts
init_schema3();
init_schema();
import { sql as sql2, countDistinct } from "drizzle-orm";
var btuBuSummaryPlugin = {
  id: "btu-bu-summary",
  name: "BTU Bargaining Unit Summary",
  description: "Display workers per bargaining unit with signed card check percentages",
  requiredComponent: "sitespecific.btu",
  requiredPolicy: "admin",
  needsReadOnlyDb: true,
  content: {
    data: async (ctx) => {
      const allBargainingUnits = await ctx.storage.bargainingUnits.getAllBargainingUnits();
      const buMinRateMap = /* @__PURE__ */ new Map();
      for (const bu of allBargainingUnits) {
        const buData = bu.data;
        if (!buData?.accountRates) continue;
        let minRate = null;
        for (const value of Object.values(buData.accountRates)) {
          if (typeof value === "number" && value > 0) {
            if (minRate === null || value < minRate) minRate = value;
          } else if (Array.isArray(value)) {
            for (const entry of value) {
              const r = typeof entry === "object" && entry !== null && "rate" in entry ? entry.rate : null;
              if (typeof r === "number" && r > 0 && (minRate === null || r < minRate)) {
                minRate = r;
              }
            }
          }
        }
        if (minRate !== null) {
          buMinRateMap.set(bu.id, minRate);
        }
      }
      const { units: buResults, unassigned: unassignedResults } = await ctx.storage.readOnly.query(async (client) => {
        const employedWorkerFilter = sql2`${workers.id} IN (
            SELECT DISTINCT ON (wh.worker_id) wh.worker_id
            FROM ${workerHours} wh
            JOIN ${optionsEmploymentStatus} es ON es.id = wh.employment_status_id
            WHERE es.employed = true
            ORDER BY wh.worker_id, wh.year DESC, wh.month DESC, wh.day DESC
          )`;
        const summaryRows = await client.select({
          bargainingUnitId: bargainingUnits.id,
          bargainingUnitName: bargainingUnits.name,
          workerCount: countDistinct(workers.id).as("worker_count"),
          signedWorkerCount: sql2`count(distinct case when ${cardchecks.id} is not null then ${workers.id} end)`.as("signed_worker_count")
        }).from(bargainingUnits).leftJoin(workers, sql2`${workers.bargainingUnitId} = ${bargainingUnits.id} AND ${employedWorkerFilter}`).leftJoin(
          cardchecks,
          sql2`${cardchecks.workerId} = ${workers.id} AND ${cardchecks.status} = 'signed'`
        ).groupBy(bargainingUnits.id, bargainingUnits.name).orderBy(bargainingUnits.name);
        const [unassignedRow] = await client.select({
          workerCount: countDistinct(workers.id).as("worker_count"),
          signedWorkerCount: sql2`count(distinct case when ${cardchecks.id} is not null then ${workers.id} end)`.as("signed_worker_count")
        }).from(workers).leftJoin(
          cardchecks,
          sql2`${cardchecks.workerId} = ${workers.id} AND ${cardchecks.status} = 'signed'`
        ).where(sql2`${workers.bargainingUnitId} is null AND ${employedWorkerFilter}`);
        return {
          units: summaryRows.map((r) => ({
            bargainingUnitId: r.bargainingUnitId,
            bargainingUnitName: r.bargainingUnitName,
            workerCount: Number(r.workerCount ?? 0),
            signedWorkerCount: Number(r.signedWorkerCount ?? 0)
          })),
          unassigned: {
            workerCount: Number(unassignedRow?.workerCount ?? 0),
            signedWorkerCount: Number(unassignedRow?.signedWorkerCount ?? 0)
          }
        };
      });
      const unassignedWorkerCount = unassignedResults.workerCount;
      const unassignedSignedCount = unassignedResults.signedWorkerCount;
      const buWorkers = buResults.reduce((sum, r) => sum + r.workerCount, 0);
      const buSigned = buResults.reduce((sum, r) => sum + r.signedWorkerCount, 0);
      const totalWorkers = buWorkers + unassignedWorkerCount;
      const totalSigned = buSigned + unassignedSignedCount;
      const duesBuVar = await ctx.storage.variables.getByName("organizing_dues_bu_ids");
      const duesBuIds = duesBuVar && Array.isArray(duesBuVar.value) ? duesBuVar.value : [];
      const duesBuIdSet = duesBuIds.length > 0 ? new Set(duesBuIds) : null;
      let totalMissingDuesRevenue = 0;
      let hasDuesRates = false;
      const unitsMapped = buResults.map((r) => {
        const wc = Number(r.workerCount);
        const sc = Number(r.signedWorkerCount);
        const duesRate = buMinRateMap.get(r.bargainingUnitId) ?? null;
        const missingWorkers = wc - sc;
        const includedInDues = !duesBuIdSet || duesBuIdSet.has(r.bargainingUnitId);
        const missingRevenue = includedInDues && duesRate && missingWorkers > 0 ? missingWorkers * duesRate : null;
        if (duesRate) hasDuesRates = true;
        if (missingRevenue) totalMissingDuesRevenue += missingRevenue;
        return {
          id: r.bargainingUnitId,
          name: r.bargainingUnitName,
          workerCount: wc,
          signedCount: sc,
          percentage: wc > 0 ? Math.round(sc / wc * 1e3) / 10 : 0,
          duesRate,
          missingRevenue
        };
      });
      return {
        units: unitsMapped,
        unassigned: unassignedWorkerCount > 0 ? {
          workerCount: unassignedWorkerCount,
          signedCount: unassignedSignedCount,
          percentage: unassignedWorkerCount > 0 ? Math.round(unassignedSignedCount / unassignedWorkerCount * 1e3) / 10 : 0
        } : null,
        totals: {
          workerCount: totalWorkers,
          signedCount: totalSigned,
          percentage: totalWorkers > 0 ? Math.round(totalSigned / totalWorkers * 1e3) / 10 : 0,
          missingDuesRevenue: hasDuesRates ? totalMissingDuesRevenue : null
        }
      };
    }
  },
  client: {
    component: "btu-bu-summary:BtuBuSummary",
    order: 10,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(btuBuSummaryPlugin);

// server/plugins/dashboard/plugins/edls-summary.ts
import { sql as sql3 } from "drizzle-orm";

// shared/edls-assignment-explorer.ts
init_commStatus();
import { z as z6 } from "zod";

// shared/calendar-date.ts
import { z as z5 } from "zod";
var calendarDateSchema = z5.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD").refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}, "Invalid calendar date");

// shared/edls-assignment-explorer.ts
var notifiedOptions = {
  all: "All",
  sent: "Sent",
  failed: "Failed",
  pending: "Pending/unconfirmed",
  none: "Not Notified"
};
var assignmentSheetStatusLabels = {
  draft: "Draft",
  request: "Requested",
  lock: "Scheduled",
  reserved: "Reserved",
  trash: "Trash"
};
var assignmentExplorerQuerySchema = z6.object({
  ymd: calendarDateSchema,
  accepted: z6.enum(["all", "yes", "no", "unanswered"]).default("all"),
  notified: z6.enum(["all", "sent", "failed", "pending", "none"]).default("all"),
  population: z6.enum(["all", "yes", "no"]).default("all"),
  page: z6.coerce.number().int().min(1).max(1e6).default(1),
  pageSize: z6.coerce.number().int().min(1).max(100).default(50)
});

// server/plugins/dashboard/plugins/edls-summary.ts
var edlsSummaryPlugin = {
  id: "edls-summary",
  name: "EDLS Daily Summary",
  description: "Worker assignment counts by member status and sheet status for a selected day",
  requiredComponent: "edls",
  requiredPolicy: "edls.coordinator",
  needsReadOnlyDb: true,
  async content(ctx) {
    const ymd = ctx.query.ymd;
    if (!calendarDateSchema.safeParse(ymd).success || typeof ymd !== "string") {
      throw Object.assign(new Error("ymd query parameter required in YYYY-MM-DD format"), {
        status: 400
      });
    }
    const { assignmentRows, demandRows, industryIds, assignedWorkerIds } = await ctx.storage.readOnly.query(async (client) => {
      const rows = await client.execute(sql3`
        SELECT
          COALESCE(oms.name, 'Unassigned') AS member_status,
          oms.sequence AS ms_sequence,
          s.status AS sheet_status,
          COUNT(DISTINCT a.worker_id)::int AS worker_count
        FROM edls_assignments a
        JOIN edls_crews c ON c.id = a.crew_id
        JOIN edls_sheets s ON s.id = c.sheet_id
        JOIN workers w ON w.id = a.worker_id
        LEFT JOIN LATERAL (
          SELECT oms2.name, oms2.sequence
          FROM options_worker_ms oms2
          JOIN employers emp ON emp.id = s.employer_id
          WHERE oms2.industry_id = emp.industry_id
            AND EXISTS (SELECT 1 FROM worker_msh_denorm wmd WHERE wmd.worker_id = w.id AND wmd.ms_id = oms2.id)
          ORDER BY oms2.sequence ASC NULLS LAST, oms2.name
          LIMIT 1
        ) oms ON true
        WHERE a.ymd = ${ymd}
          AND s.status != 'trash'
        GROUP BY oms.name, oms.sequence, s.status
        ORDER BY oms.sequence NULLS LAST, oms.name
      `);
      const demand2 = await client.execute(sql3`
        SELECT
          s.status AS sheet_status,
          SUM(c.worker_count)::int AS slot_count
        FROM edls_crews c
        JOIN edls_sheets s ON s.id = c.sheet_id
        WHERE s.ymd = ${ymd}
          AND s.status != 'trash'
        GROUP BY s.status
      `);
      const industries = await client.execute(sql3`
        SELECT DISTINCT emp.industry_id AS industry_id
        FROM edls_sheets s
        JOIN employers emp ON emp.id = s.employer_id
        WHERE s.ymd = ${ymd}
          AND s.status != 'trash'
      `);
      const assigned = await client.execute(sql3`
        SELECT DISTINCT a.worker_id AS worker_id
        FROM edls_assignments a
        JOIN edls_crews c ON c.id = a.crew_id
        JOIN edls_sheets s ON s.id = c.sheet_id
        WHERE a.ymd = ${ymd}
          AND s.status != 'trash'
      `);
      return {
        industryIds: industries.rows.map(
          (row) => row.industry_id ?? null
        ),
        assignedWorkerIds: new Set(
          assigned.rows.map((row) => row.worker_id)
        ),
        assignmentRows: rows.rows.map((row) => ({
          memberStatus: row.member_status,
          msSequence: row.ms_sequence === null ? null : Number(row.ms_sequence),
          sheetStatus: row.sheet_status,
          workerCount: Number(row.worker_count ?? 0)
        })),
        demandRows: demand2.rows.map((row) => ({
          sheetStatus: row.sheet_status,
          slotCount: Number(row.slot_count ?? 0)
        }))
      };
    });
    const industryId = industryIds.length === 1 ? industryIds[0] : null;
    const population = await ctx.storage.edlsAssignments.getSummaryPopulation(
      industryId
    );
    const unassigned = {};
    const unassignedSequence = {};
    let unassignedTotal = 0;
    for (const worker of population) {
      if (assignedWorkerIds.has(worker.id)) continue;
      const ms = worker.memberStatusName ?? "Unassigned";
      unassigned[ms] = (unassigned[ms] || 0) + 1;
      if (!(ms in unassignedSequence)) {
        unassignedSequence[ms] = worker.memberStatusSequence ?? null;
      }
      unassignedTotal += 1;
    }
    const memberStatuses = [];
    const seenStatuses = /* @__PURE__ */ new Set();
    const grid = {};
    for (const row of assignmentRows) {
      const ms = row.memberStatus;
      const sheetStatus = row.sheetStatus;
      const count = row.workerCount;
      if (!seenStatuses.has(ms)) {
        seenStatuses.add(ms);
        memberStatuses.push(ms);
      }
      if (!grid[ms]) grid[ms] = {};
      grid[ms][sheetStatus] = count;
    }
    const unassignedOnly = Object.keys(unassigned).filter((ms) => !seenStatuses.has(ms)).sort((a, b) => {
      const sa = unassignedSequence[a];
      const sb = unassignedSequence[b];
      if (sa !== sb) return (sa ?? Infinity) - (sb ?? Infinity);
      return a.localeCompare(b);
    });
    for (const ms of unassignedOnly) {
      seenStatuses.add(ms);
      memberStatuses.push(ms);
    }
    const demand = {};
    for (const row of demandRows) {
      demand[row.sheetStatus] = row.slotCount;
    }
    const assignmentStatus = await ctx.storage.edlsAssignments.getStatusCounts(ymd);
    return { memberStatuses, grid, demand, unassigned, unassignedTotal, assignmentStatus };
  },
  client: {
    component: "edls-summary:EdlsSummary",
    order: 11,
    fullWidth: true
  }
};
registerDashboardPlugin(edlsSummaryPlugin);

// server/plugins/dashboard/plugins/edi-summary.ts
function stateOf(row) {
  const w = row.latestWizard;
  if (!w) return "never run";
  if (w.status === "failed") return "error";
  if (w.status === "completed") return "complete";
  return (w.currentStepName ?? w.currentStep ?? "in progress").toLowerCase();
}
var ediSummaryPlugin = {
  id: "edi-summary",
  name: "EDI",
  description: "Summary of EDI configurations and the state of each one's most recent file run",
  requiredComponent: "trust.providers.edi",
  requiredPolicy: "admin",
  content: {
    // Reuses the exact aggregation behind /api/trust/provider-edi/dashboard
    // so the widget always agrees with the EDI page.
    data: async () => {
      const rows = await getTrustProviderEdiDashboardRows();
      const stateCounts = /* @__PURE__ */ new Map();
      for (const row of rows) {
        const state = stateOf(row);
        stateCounts.set(state, (stateCounts.get(state) ?? 0) + 1);
      }
      return {
        totalConfigs: rows.length,
        // e.g. [{ state: "generate", count: 6 }, { state: "error", count: 1 }, ...]
        stateCounts: Array.from(stateCounts.entries()).map(([state, count]) => ({ state, count })).sort((a, b) => b.count - a.count || a.state.localeCompare(b.state)),
        configs: rows.map((row) => ({
          configId: row.configId,
          name: row.configName || row.pluginName,
          providerName: row.providerName,
          state: stateOf(row),
          stepReachedAt: row.latestWizard?.stepReachedAt ?? null
        }))
      };
    }
  },
  client: {
    component: "edi-summary:EdiSummary",
    order: 40,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(ediSummaryPlugin);

// server/plugins/dashboard/plugins/my-shops.ts
init_access_policy_evaluator();
init_component_cache();
init_schema3();
import { and as and4, or, inArray, eq as eq4, desc } from "drizzle-orm";
var myShopsPlugin = {
  id: "my-shops",
  name: "My Shops",
  description: "Display employers the current user is a contact for, with latest GBHET legal wizard and ledger balances",
  needsReadOnlyDb: true,
  async content(ctx) {
    const dbUser = ctx.dbUser;
    const accessStorage = getAccessStorage();
    if (!accessStorage) {
      throw Object.assign(new Error("Access storage not initialized"), { status: 500 });
    }
    const hasEmployerPerm = await accessStorage.hasPermission(dbUser.id, "employer");
    if (!hasEmployerPerm) {
      throw Object.assign(new Error("Access denied"), { status: 403 });
    }
    if (!dbUser.email) {
      return [];
    }
    const contact = await ctx.storage.contacts.getContactByEmail(dbUser.email);
    if (!contact) {
      return [];
    }
    const employerContactRecords = await ctx.storage.employerContacts.listByContactId(contact.id);
    const employerIds = Array.from(new Set(employerContactRecords.map((ec) => ec.employerId)));
    if (employerIds.length === 0) {
      return [];
    }
    const employersList = await Promise.all(
      employerIds.map((id) => ctx.storage.employers.getEmployer(id))
    );
    const activeEmployers = employersList.filter(
      (emp) => emp !== null && emp !== void 0
    );
    if (activeEmployers.length === 0) {
      return [];
    }
    const activeIds = activeEmployers.map((e) => e.id);
    const gbhetLegalTypes = ["gbhet_legal_workers_monthly", "gbhet_legal_workers_corrections"];
    const latestWizards = await ctx.storage.readOnly.query(
      async (client) => {
        if (activeIds.length === 0 || gbhetLegalTypes.length === 0) {
          return [];
        }
        const rows = await client.select({
          employerId: wizardEmployerMonthly.employerId,
          year: wizardEmployerMonthly.year,
          month: wizardEmployerMonthly.month,
          wizardType: wizards.type,
          completedAt: wizards.date
        }).from(wizardEmployerMonthly).innerJoin(wizards, eq4(wizardEmployerMonthly.wizardId, wizards.id)).where(
          and4(
            inArray(wizardEmployerMonthly.employerId, activeIds),
            or(eq4(wizards.status, "complete"), eq4(wizards.status, "completed")),
            inArray(wizards.type, gbhetLegalTypes)
          )
        ).orderBy(
          desc(wizardEmployerMonthly.year),
          desc(wizardEmployerMonthly.month),
          desc(wizards.date)
        );
        const seen = /* @__PURE__ */ new Set();
        const result = [];
        for (const row of rows) {
          if (seen.has(row.employerId)) continue;
          seen.add(row.employerId);
          result.push(row);
        }
        return result;
      }
    );
    const latestByEmployer = /* @__PURE__ */ new Map();
    for (const row of latestWizards) {
      latestByEmployer.set(row.employerId, row);
    }
    const ledgerEnabled = isComponentEnabledSync("ledger");
    let eaRows = [];
    let balanceMap = /* @__PURE__ */ new Map();
    if (ledgerEnabled) {
      eaRows = await ctx.storage.ledger.ea.getByEntityIdsWithAccount("employer", activeIds);
      const eaIds = eaRows.map((r) => r.eaId);
      balanceMap = await ctx.storage.ledger.entries.getBalancesByEaIds(eaIds);
    }
    return activeEmployers.map((emp) => {
      const latestWiz = latestByEmployer.get(emp.id);
      const empEaRows = eaRows.filter((r) => r.entityId === emp.id);
      return {
        employerId: emp.id,
        employerName: emp.name,
        latestWizard: latestWiz ? {
          type: latestWiz.wizardType,
          year: latestWiz.year,
          month: latestWiz.month,
          completedAt: latestWiz.completedAt?.toISOString() ?? null
        } : null,
        accounts: empEaRows.map((ea) => ({
          accountId: ea.accountId,
          accountName: ea.accountName ?? "Account",
          balance: balanceMap.get(ea.eaId) ?? "0.00"
        }))
      };
    });
  },
  client: {
    component: "my-shops:MyShops",
    order: 8,
    requiredPermissions: ["employer"]
  }
};
registerDashboardPlugin(myShopsPlugin);

// server/plugins/dashboard/plugins/system-status.ts
var systemStatusDashboardPlugin = {
  id: "system-status",
  name: "System Status",
  description: "Roll-up of system health checks with any warnings or errors.",
  requiredPolicy: "admin",
  async content(ctx) {
    const visible = await systemStatusPluginRegistry.listVisibleTo(ctx.req);
    const entries = await collectStatus(visible);
    const problems = entries.filter((e) => e.worstPriority === "warning" || e.worstPriority === "error").flatMap(
      (e) => e.result.messages.filter((m) => m.priority === "warning" || m.priority === "error").map((m) => ({ pluginId: e.id, pluginName: e.name, ...m }))
    );
    return {
      statuses: entries.map((e) => ({
        id: e.id,
        name: e.name,
        worstPriority: e.worstPriority,
        scannedAt: e.result.scannedAt
      })),
      warningCount: problems.filter((p) => p.priority === "warning").length,
      errorCount: problems.filter((p) => p.priority === "error").length,
      problems
    };
  },
  client: {
    component: "system-status:SystemStatus",
    order: 7,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(systemStatusDashboardPlugin);

// server/plugins/dashboard/plugins/wc-usage.ts
init_date();
var WINDOW_DAYS = 7;
var wcUsagePlugin = {
  id: "wc-usage",
  name: "Web Services - Outgoing",
  description: "Outbound calls per external service: today, and over the last 7 days.",
  requiredPolicy: "admin",
  async content(ctx) {
    const today = getTodayYmd();
    const start2 = addDaysYmd(today, -(WINDOW_DAYS - 1));
    const [week, todayCounts] = await Promise.all([
      ctx.storage.wcStats.countsByService({ start: start2, end: today }),
      ctx.storage.wcStats.countsByService({ start: today, end: today })
    ]);
    const todayByService = new Map(todayCounts.map((row) => [row.service, row.calls]));
    const services = week.map((row) => ({
      service: row.service,
      today: todayByService.get(row.service) ?? 0,
      week: row.calls
    })).sort((a, b) => b.week - a.week || a.service.localeCompare(b.service));
    return {
      // Echoed so the card can label its own columns honestly rather than
      // working the window out a second time against a different clock.
      today,
      start: start2,
      end: today,
      windowDays: WINDOW_DAYS,
      services,
      todayTotal: services.reduce((sum, s) => sum + s.today, 0),
      weekTotal: services.reduce((sum, s) => sum + s.week, 0)
    };
  },
  client: {
    component: "wc-usage:WcUsage",
    order: 41,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(wcUsagePlugin);

// server/plugins/dashboard/plugins/ws-usage-byplugin.ts
init_date();
var WINDOW_DAYS2 = 7;
var wsUsageByPluginPlugin = {
  id: "ws-usage-byplugin",
  name: "Web Services - Incoming",
  // The name it shares with the by-client card says which direction the
  // traffic runs; this says which way it is broken out, and in the admin
  // configuration list it is the only thing telling the two cards apart.
  description: "Broken out by service",
  requiredPolicy: "admin",
  async content(ctx) {
    const today = getTodayYmd();
    const usage = await ctx.storage.wsStats.usage({ end: today, days: WINDOW_DAYS2 });
    return {
      // Echoed so the card labels its own columns from the clock that counted
      // the figures, rather than working the window out a second time.
      start: usage.start,
      end: usage.end,
      windowDays: WINDOW_DAYS2,
      // Already busiest-first, and already including a service that was called
      // earlier in the week but not today, which reports zero for today.
      rows: usage.byPlugin.map((row) => ({
        id: row.id,
        label: row.id,
        today: row.today,
        week: row.window
      }))
    };
  },
  client: {
    component: "ws-usage-byplugin:WsUsageByPlugin",
    order: 42,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(wsUsageByPluginPlugin);

// server/plugins/dashboard/plugins/ws-usage-byclient.ts
init_date();
var WINDOW_DAYS3 = 7;
var wsUsageByClientPlugin = {
  id: "ws-usage-byclient",
  name: "Web Services - Incoming",
  // The name it shares with the by-service card says which direction the
  // traffic runs; this says which way it is broken out, and in the admin
  // configuration list it is the only thing telling the two cards apart.
  description: "Broken out by client",
  requiredPolicy: "admin",
  async content(ctx) {
    const today = getTodayYmd();
    const [usage, clients] = await Promise.all([
      ctx.storage.wsStats.usage({ end: today, days: WINDOW_DAYS3 }),
      ctx.storage.wsClients.getAll()
    ]);
    const nameById = new Map(clients.map((client) => [client.id, client.name]));
    return {
      // Echoed so the card labels its own columns from the clock that counted
      // the figures, rather than working the window out a second time.
      start: usage.start,
      end: usage.end,
      windowDays: WINDOW_DAYS3,
      // Already busiest-first, and already including a caller that was busy
      // earlier in the week but not today, which reports zero for today.
      rows: usage.byClient.map((row) => ({
        id: row.id,
        label: nameById.get(row.id) ?? row.id,
        today: row.today,
        week: row.window
      }))
    };
  },
  client: {
    component: "ws-usage-byclient:WsUsageByClient",
    order: 43,
    requiredPermissions: ["admin"]
  }
};
registerDashboardPlugin(wsUsageByClientPlugin);

// server/plugins/dashboard/index.ts
var kindRegistered = false;
function registerDashboardKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "dashboard",
    registry: dashboardPluginRegistry,
    label: "Dashboard Widgets",
    description: "Widgets available on the dashboard, including which users can see them.",
    sortEntries: (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    // Resolve the manifest's `enabled` flag and the settings form schema from
    // the unified `plugin_configs` store. Under the multi-config model a plugin
    // may have several rows; the canonical one is the first by (ordering, id).
    // `configSchema` / `uiSchema` are attached so the generic plugin-config
    // admin UI can render the settings form for a dashboard config row.
    decorateEntries: async (entries) => {
      const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
      const configs = await storage2.pluginConfigs.getByKind("dashboard");
      const firstByPlugin = /* @__PURE__ */ new Map();
      for (const c of configs) {
        const cur = firstByPlugin.get(c.pluginId);
        if (!cur || c.ordering < cur.ordering || c.ordering === cur.ordering && c.id < cur.id) {
          firstByPlugin.set(c.pluginId, c);
        }
      }
      return Promise.all(
        entries.map(async (entry) => {
          const row = firstByPlugin.get(entry.id);
          const enabled = row ? row.enabled : entry.enabledByDefault;
          const plugin = dashboardPluginRegistry.get(entry.id);
          const configSchema = plugin ? await dashboardPluginRegistry.resolveSchema(plugin) : void 0;
          const uiSchema = plugin ? await dashboardPluginRegistry.resolveUiSchema(plugin) : void 0;
          return { ...entry, enabled, configSchema, uiSchema };
        })
      );
    },
    // Validate a unified plugin_configs `data` payload against the dashboard
    // plugin's own JSON schema. Generic CRUD calls this so dashboard configs
    // are never stored with arbitrary, unvalidated settings.
    validateConfig: async (plugin, config) => {
      return dashboardPluginRegistry.validateSettings(plugin, config);
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "dashboard",
    configSchema: z7.object({
      ...baseConfigSchemaShape,
      roles: z7.array(z7.string().min(1)).min(1),
      ...dashboardRefreshShape
    }),
    searchParamsSchema: z7.object({
      ...baseSearchSchemaShape,
      // Admin filter: configs whose roles array contains this role. The
      // envelope field is named `roles`, so the generic filter bar sends
      // `roles=<roleId>`; map it onto the storage `role` contains-filter.
      roles: z7.string().optional(),
      role: z7.string().optional(),
      roleIn: z7.array(z7.string()).optional()
    }).transform(({ roles, ...rest }) => ({
      ...rest,
      ...roles !== void 0 ? { role: roles } : {}
    })),
    toRows: (input) => ({
      base: {
        pluginKind: "dashboard",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      },
      subsidiary: {
        roles: input.roles,
        autoRefresh: input.autoRefresh,
        refreshIntervalSeconds: input.refreshIntervalSeconds
      }
    }),
    envelopeFields: [
      {
        name: "autoRefresh",
        label: "Auto-refresh",
        type: "boolean",
        defaultValue: false,
        description: "Refresh this widget automatically while the dashboard tab is visible."
      },
      {
        name: "refreshIntervalSeconds",
        label: "Refresh interval (seconds)",
        type: "number",
        required: true,
        defaultValue: 30,
        minimum: 10,
        maximum: 86400,
        step: 1,
        enabledWhen: "autoRefresh",
        description: "10 seconds to 24 hours. Fetches widget content; does not force underlying scans to rerun."
      },
      {
        name: "roles",
        label: "Visible to roles",
        type: "string",
        required: true,
        filterable: true,
        multiple: true,
        // `roles` stores role ids; render as a multi-select populated from the
        // roles lookup so the column and filter show readable role names.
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
function registerDashboardPluginSystem() {
  registerDashboardKind();
  logger.info("Dashboard plugins registered", {
    service: "dashboard-plugins",
    plugins: dashboardPluginRegistry.getAll().map((p) => p.id)
  });
}
async function reconcileDashboardPluginSystem() {
  await dashboardPluginRegistry.backfillFromLegacyVariables();
  await migrateWelcomeMessages();
  await dashboardPluginRegistry.seedDefaultConfigs();
  await dashboardPluginRegistry.backfillRoleSubsidiaries();
  await migrateReportsSettings();
}

// shared/catalog-ids.ts
var OPTIONS_LISTS_CATALOG = "options-lists";
var PLUGIN_KINDS_CATALOG = "plugin-kinds";
var TERMINOLOGY_CATALOG = "terminology";
var TOKEN_CONTEXTS_CATALOG = "token-contexts";

// server/plugins/_core/kinds-catalog.ts
init_config_adapter();
init_kinds();
function prettifyKind(kind) {
  return kind.split("-").filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
function registerPluginKindsCatalog() {
  for (const kind of listPluginConfigAdapters()) {
    if (!getPluginKind(kind)) {
      throw new Error(
        `Plugin config adapter '${kind}' has no plugin-kind registration.`
      );
    }
  }
  registerCatalog({
    id: PLUGIN_KINDS_CATALOG,
    label: "Plugin Kinds",
    description: "The kinds of plugins this deployment provides and whether each kind supports stored configuration.",
    audience: "gated",
    viewPermission: "admin",
    entries: () => listPluginKindRegistrations().map((registration) => ({
      id: registration.kind,
      name: registration.label ?? prettifyKind(registration.kind),
      ...registration.description !== void 0 ? { description: registration.description } : {},
      ...registration.requiredComponent !== void 0 ? { component: registration.requiredComponent } : {},
      detail: {
        configurable: getPluginConfigAdapter(registration.kind) !== void 0
      }
    })).sort((a, b) => a.name.localeCompare(b.name))
  });
}

// shared/access-policies/file/read.ts
init_access_policies();
var entityFilesReadAccessResolver = null;
function setEntityFilesReadAccessResolver(resolver) {
  entityFilesReadAccessResolver = resolver;
}
var ENTITY_FILES_PREFIX = "entity-files:";
var policy = definePolicy({
  id: "file.read",
  description: "Download files",
  scope: "entity",
  entityType: "file",
  describeRequirements: () => [
    { attribute: "uploaded this file" },
    { permission: "staff" },
    { permission: "files.read-private" },
    { attribute: "has view access to associated entity" }
  ],
  async evaluate(ctx) {
    const file = await ctx.loadEntity("file", ctx.entityId);
    if (!file) {
      return { granted: false, reason: "File not found" };
    }
    const fileEntityType = file.entityType;
    const fileEntityId = file.entityId;
    if (fileEntityType?.startsWith(ENTITY_FILES_PREFIX)) {
      const contextId = fileEntityType.slice(ENTITY_FILES_PREFIX.length);
      if (!entityFilesReadAccessResolver || !fileEntityId) {
        return { granted: false, reason: "Entity-files access resolver unavailable" };
      }
      const granted = await entityFilesReadAccessResolver(contextId, fileEntityId, ctx);
      return granted ? { granted: true, reason: `Has view access to ${contextId} files` } : { granted: false, reason: `No view access to ${contextId} files` };
    }
    const userContact = await ctx.getUserContact();
    if (userContact && file.uploadedBy === userContact.id) {
      return { granted: true, reason: "File uploader" };
    }
    if (await ctx.hasPermission("staff")) {
      return { granted: true, reason: "Staff access" };
    }
    if (await ctx.hasPermission("files.read-private")) {
      return { granted: true, reason: "Has files.read-private permission" };
    }
    const entityType = file.entityType;
    const entityId = file.entityId;
    if (entityType && entityId) {
      const policyMap = {
        worker: "worker.view",
        employer: "employer.view",
        cardcheck: "cardcheck.view"
      };
      const targetPolicy = policyMap[entityType];
      if (targetPolicy) {
        const hasAccess = await ctx.checkPolicy(targetPolicy, entityId);
        if (hasAccess) {
          return { granted: true, reason: `Has view access to associated ${entityType}` };
        }
      }
      if (entityType === "wizard") {
        const wizard = await ctx.storage.wizards?.getById?.(entityId);
        if (wizard?.entityId) {
          const hasWizardAccess = await ctx.checkPolicy("employer.mine", wizard.entityId);
          if (hasWizardAccess) {
            return { granted: true, reason: "Has access to associated wizard" };
          }
        }
      }
    }
    return { granted: false, reason: "No access to this file" };
  }
});
registerPolicy(policy);

// shared/access-policies/sitespecific/t631/job-interviews.ts
init_access_policies();
async function jobInterviewsAvailable(storage2, job) {
  if (job.jobTypeId) {
    try {
      const rows = await storage2.pluginConfigs.search("dispatch-eligibility", {
        jobType: job.jobTypeId
      });
      if (rows.some(
        (r) => r.config?.pluginId === "sitespecific_t631_interview" && r.config?.enabled
      )) {
        return true;
      }
    } catch {
    }
  }
  try {
    const existing = await storage2.t631Interviews?.getByJob?.(job.id);
    return Array.isArray(existing) && existing.length > 0;
  } catch {
    return false;
  }
}
var policy2 = definePolicy({
  id: "sitespecific.t631.job.interviews",
  description: "View T631 interviews for a dispatch job",
  scope: "entity",
  entityType: "dispatch",
  component: "sitespecific.t631.interviews",
  // The relevance check (interview plugin on the job type / existing rows)
  // must apply to EVERYONE, admins included — the tab is meaningless on
  // non-interview jobs. Admin/staff still get access via the staff grant
  // inside evaluate once relevance passes.
  noAdminBypass: true,
  // Result depends on mutable data (plugin configs, interview rows) that has
  // no cache invalidation hook; don't cache stale visibility for 5 minutes.
  skipCache: true,
  describeRequirements: () => [
    { permission: "staff" },
    { all: [{ permission: "employer" }, { attribute: "associated with the job's employer" }] }
  ],
  async evaluate(ctx) {
    let job;
    if (ctx.entityId) {
      job = await ctx.storage.dispatchJobs?.get?.(ctx.entityId);
    }
    if (!job || !await jobInterviewsAvailable(ctx.storage, job)) {
      return { granted: false, reason: "Interviews are not enabled for this job" };
    }
    if (await ctx.hasAnyPermission(["staff", "admin"])) {
      return { granted: true, reason: "Staff access" };
    }
    if (job.employerId && await ctx.checkPolicy("employer.mine", job.employerId)) {
      return { granted: true, reason: "Associated with this job's employer" };
    }
    return { granted: false, reason: "No access to interviews for this job" };
  }
});
registerPolicy(policy2);

export {
  summarizeOptionsImport,
  optionsImportHasWrites,
  getEdlsSettings,
  getSupervisorContext,
  validateSupervisorForSave,
  packageStartups,
  ANONYMOUS_VIEWER,
  setCatalogComponentSource,
  registerCatalog,
  closeCatalogRegistration,
  getCatalogVersion,
  readCatalog,
  readCatalogDeclaration,
  catalogPermissionNames,
  allCatalogPermissionNames,
  listCatalogsFor,
  resolveDashboardTargetUser,
  checkTargetPluginGating,
  dashboardPluginRegistry,
  calendarDateSchema,
  notifiedOptions,
  assignmentSheetStatusLabels,
  assignmentExplorerQuerySchema,
  registerTrustProviderEdiDashboardRoutes,
  registerDashboardPluginSystem,
  reconcileDashboardPluginSystem,
  setEntityFilesReadAccessResolver,
  jobInterviewsAvailable,
  OPTIONS_LISTS_CATALOG,
  TERMINOLOGY_CATALOG,
  TOKEN_CONTEXTS_CATALOG,
  prettifyKind,
  registerPluginKindsCatalog
};
