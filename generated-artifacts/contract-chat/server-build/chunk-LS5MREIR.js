import {
  buildContentDisposition,
  init_content_disposition
} from "./chunk-RHB7FFJR.js";
import {
  BTU_CARDCHECK_PLUGIN_ID,
  closeBtuCardcheckSession,
  init_btu_cardcheck
} from "./chunk-UI2VKPT4.js";
import {
  init_inapp,
  sendInapp
} from "./chunk-YS7V2ESZ.js";
import {
  init_registry as init_registry3,
  trustProviderEdiPluginRegistry
} from "./chunk-QTTE24QE.js";
import {
  executeChargePlugins,
  getChargePlugin,
  init_charge,
  init_charge_config_resolution,
  init_registry as init_registry2,
  toChargeConfig
} from "./chunk-N6QDHVMJ.js";
import {
  init_email,
  sendEmail
} from "./chunk-UMLUWLC2.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  init_registry,
  registerWizardPlugin,
  wizardPluginRegistry
} from "./chunk-GUXMWZHR.js";
import {
  init_json_schema_validator,
  validateAgainstSchema
} from "./chunk-4IM5HZUL.js";
import {
  getEffectiveUser,
  init_masquerade
} from "./chunk-NF2H36KS.js";
import {
  enforcePluginGating
} from "./chunk-ZCCRDS4B.js";
import {
  checkAccessInline,
  init_access_policy_evaluator
} from "./chunk-AEREPK3C.js";
import {
  createBargainingUnitStorage,
  init_bargaining_units,
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_phone,
  schedulePhoneRevalidation
} from "./chunk-RXS2ZUZL.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  init_kinds,
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  createUnifiedOptionsStorage,
  init_unified_options
} from "./chunk-HN6H6RFX.js";
import {
  fileSystemService,
  init_files
} from "./chunk-VFJF2TO2.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context
} from "./chunk-HVPAGSF3.js";
import {
  db,
  init_db
} from "./chunk-7LNVDT3B.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  addDaysYmd,
  bargainingUnits,
  cardchecks,
  contacts,
  employerContacts,
  employers,
  getTodayYmd,
  init_date,
  init_schema11 as init_schema3,
  init_schema2 as init_schema,
  init_schema3 as init_schema2,
  insertFileSchema,
  optionsEmploymentStatus,
  roles,
  sitespecificBtuEmployerMap,
  trustBenefits,
  trustWmb,
  userRoles,
  users,
  workerEmploymentDenorm,
  workerHours,
  workerIds,
  workers
} from "./chunk-FJFQW5GF.js";
import {
  init_ssn,
  validateSSN
} from "./chunk-6SNW5URQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wizards/types.ts
var init_types = __esm({
  "server/plugins/wizards/types.ts"() {
    "use strict";
  }
});

// server/plugins/wizards/entity-access.ts
async function enforceWizardEntityAccess(plugin, entityId, req) {
  const admin = await checkAccessInline(req, "admin");
  if (admin.granted) return { ok: true };
  const policy = plugin.entityType ? ENTITY_MINE_POLICY[plugin.entityType] : void 0;
  if (!policy) {
    return { ok: false, status: 403, message: "Access denied" };
  }
  if (!entityId) {
    return { ok: false, status: 403, message: "Access denied" };
  }
  const scoped = await checkAccessInline(req, policy, entityId);
  if (!scoped.granted) {
    return { ok: false, status: 403, message: scoped.reason || "Access denied" };
  }
  return { ok: true };
}
var ENTITY_MINE_POLICY;
var init_entity_access = __esm({
  "server/plugins/wizards/entity-access.ts"() {
    "use strict";
    init_access_policy_evaluator();
    ENTITY_MINE_POLICY = {
      employer: "employer.mine"
    };
  }
});

// server/plugins/wizards/dispatcher.ts
import multer from "multer";
async function loadRegisteredWizard(req, res) {
  const wizard = await storage.wizards.getById(req.params.id);
  if (!wizard) {
    res.status(404).json({ message: "Wizard not found" });
    return null;
  }
  const plugin = wizardPluginRegistry.get(wizard.type);
  if (!plugin) {
    res.status(404).json({ message: "This wizard is not a framework wizard" });
    return null;
  }
  const gate = await enforcePluginGating(
    wizardPluginRegistry.getMetadata(plugin),
    req
  );
  if (!gate.ok) {
    res.status(gate.status).json({ message: gate.message });
    return null;
  }
  if (plugin.entityType) {
    const entityGate = await enforceWizardEntityAccess(
      plugin,
      wizard.entityId,
      req
    );
    if (!entityGate.ok) {
      res.status(entityGate.status).json({ message: entityGate.message });
      return null;
    }
  }
  return { wizard, plugin };
}
async function resolveStep(plugin, stepId, req, res) {
  const step = wizardPluginRegistry.getStep(plugin, stepId);
  if (!step) {
    res.status(404).json({ message: `Step '${stepId}' not found` });
    return null;
  }
  if (step.requiredComponent || step.requiredPolicy) {
    const gate = await enforcePluginGating(
      {
        id: `${plugin.id}:${step.id}`,
        name: step.name,
        description: step.description ?? "",
        requiredComponent: step.requiredComponent,
        requiredPolicy: step.requiredPolicy
      },
      req
    );
    if (!gate.ok) {
      res.status(gate.status).json({ message: gate.message });
      return null;
    }
  }
  return step;
}
function buildStepContext(wizard, stepId, input, req, file) {
  return {
    wizardId: wizard.id,
    wizard,
    input,
    file,
    req,
    storage,
    reportProgress: async (percentComplete) => {
      const fresh = await storage.wizards.getById(wizard.id);
      if (!fresh) return;
      const data = fresh.data || {};
      const current = data.progress?.[stepId]?.status;
      if (current === "completed" || current === "failed") return;
      data.progress = data.progress || {};
      data.progress[stepId] = {
        ...data.progress[stepId],
        status: "in_progress",
        percentComplete
      };
      await storage.wizards.update(wizard.id, { data });
    }
  };
}
async function patchProgress(wizardId, stepId, patch) {
  const fresh = await storage.wizards.getById(wizardId);
  if (!fresh) return;
  const data = fresh.data || {};
  data.progress = data.progress || {};
  data.progress[stepId] = { ...data.progress[stepId], ...patch };
  await storage.wizards.update(wizardId, { data });
}
async function persistStepResult(wizardId, stepId, result) {
  const fresh = await storage.wizards.getById(wizardId);
  const data = fresh?.data || {};
  if (result && result.data) Object.assign(data, result.data);
  data.progress = data.progress || {};
  data.progress[stepId] = {
    ...data.progress[stepId],
    status: "completed",
    completedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const updates = { data };
  if (result && result.status) updates.status = result.status;
  return storage.wizards.update(wizardId, updates);
}
function csvEscape(value) {
  if (value === null || value === void 0) return "";
  const str = String(value);
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}
function registerWizardDispatcherRoutes(app, requireAuth) {
  app.post(
    "/api/wizards/:id/dispatch/:stepId/submit",
    requireAuth,
    async (req, res) => {
      try {
        const loaded = await loadRegisteredWizard(req, res);
        if (!loaded) return;
        const step = await resolveStep(
          loaded.plugin,
          req.params.stepId,
          req,
          res
        );
        if (!step) return;
        if (!step.submit) {
          return res.status(400).json({ message: `Step '${step.id}' does not support submit` });
        }
        const input = req.body?.input ?? {};
        const schema = step.getSchema ? step.getSchema(loaded.wizard) : step.schema;
        if (schema) {
          const result = validateAgainstSchema(schema, input);
          if (!result.valid) {
            return res.status(400).json({ message: "Invalid input", errors: result.errors });
          }
        }
        const ctx = buildStepContext(loaded.wizard, step.id, input, req);
        const out = await step.submit(ctx);
        const updated = await persistStepResult(loaded.wizard.id, step.id, out);
        res.json(updated);
      } catch (error) {
        logger.error("Wizard dispatch submit failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
        res.status(500).json({
          message: error instanceof Error ? error.message : "Failed to submit step"
        });
      }
    }
  );
  app.post(
    "/api/wizards/:id/dispatch/:stepId/upload",
    requireAuth,
    upload.single("file"),
    async (req, res) => {
      try {
        const loaded = await loadRegisteredWizard(req, res);
        if (!loaded) return;
        const step = await resolveStep(
          loaded.plugin,
          req.params.stepId,
          req,
          res
        );
        if (!step) return;
        if (!step.submit) {
          return res.status(400).json({ message: `Step '${step.id}' does not support upload` });
        }
        const file = req.file ? {
          originalname: req.file.originalname,
          mimetype: req.file.mimetype,
          size: req.file.size,
          buffer: req.file.buffer
        } : void 0;
        if (!file) {
          return res.status(400).json({ message: "No file uploaded" });
        }
        const ctx = buildStepContext(loaded.wizard, step.id, {}, req, file);
        const out = await step.submit(ctx);
        const updated = await persistStepResult(loaded.wizard.id, step.id, out);
        res.json(updated);
      } catch (error) {
        logger.error("Wizard dispatch upload failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
        res.status(500).json({
          message: error instanceof Error ? error.message : "Failed to upload"
        });
      }
    }
  );
  app.post(
    "/api/wizards/:id/dispatch/:stepId/run",
    requireAuth,
    async (req, res) => {
      const loaded = await loadRegisteredWizard(req, res);
      if (!loaded) return;
      const step = await resolveStep(
        loaded.plugin,
        req.params.stepId,
        req,
        res
      );
      if (!step) return;
      if (!step.run) {
        return res.status(400).json({ message: `Step '${step.id}' does not support run` });
      }
      await patchProgress(loaded.wizard.id, step.id, {
        status: "in_progress",
        percentComplete: 0,
        error: void 0
      });
      res.status(202).json({ started: true });
      const input = req.body?.input ?? {};
      void (async () => {
        try {
          const fresh = await storage.wizards.getById(loaded.wizard.id);
          if (!fresh) return;
          const ctx = buildStepContext(fresh, step.id, input, req);
          const out = await step.run(ctx);
          const after = await storage.wizards.getById(loaded.wizard.id);
          const data = after?.data || {};
          if (out && out.data) Object.assign(data, out.data);
          data.progress = data.progress || {};
          data.progress[step.id] = {
            ...data.progress[step.id],
            status: "completed",
            completedAt: (/* @__PURE__ */ new Date()).toISOString(),
            percentComplete: 100
          };
          const updates = { data };
          if (out && out.status) updates.status = out.status;
          await storage.wizards.update(loaded.wizard.id, updates);
        } catch (error) {
          logger.error("Wizard dispatch run failed", {
            service: SERVICE,
            wizardId: loaded.wizard.id,
            step: step.id,
            error: error instanceof Error ? error.message : String(error)
          });
          await patchProgress(loaded.wizard.id, step.id, {
            status: "failed",
            error: error instanceof Error ? error.message : "Run failed"
          });
        }
      })();
    }
  );
  app.get(
    "/api/wizards/:id/dispatch/:stepId/data",
    requireAuth,
    async (req, res) => {
      try {
        const loaded = await loadRegisteredWizard(req, res);
        if (!loaded) return;
        const step = await resolveStep(
          loaded.plugin,
          req.params.stepId,
          req,
          res
        );
        if (!step) return;
        if (step.getData) {
          const ctx = buildStepContext(loaded.wizard, step.id, {}, req);
          const payload = await step.getData(ctx);
          return res.json(payload);
        }
        if (step.kind !== "results") {
          return res.status(400).json({ message: `Step '${step.id}' does not expose results` });
        }
        const data = loaded.wizard.data || {};
        const reportMeta = data.reportMeta ?? null;
        const rows = await storage.wizards.getReportData(loaded.wizard.id);
        res.json({
          reportMeta,
          columns: reportMeta?.columns ?? [],
          records: rows.map((r) => r.data),
          recordCount: reportMeta?.recordCount ?? rows.length
        });
      } catch (error) {
        logger.error("Wizard dispatch data read failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
        res.status(500).json({ message: "Failed to read step data" });
      }
    }
  );
  app.get(
    "/api/wizards/:id/dispatch/:stepId/export",
    requireAuth,
    async (req, res) => {
      try {
        const loaded = await loadRegisteredWizard(req, res);
        if (!loaded) return;
        const step = await resolveStep(
          loaded.plugin,
          req.params.stepId,
          req,
          res
        );
        if (!step) return;
        let columns;
        let rows;
        if (step.getData) {
          const ctx = buildStepContext(loaded.wizard, step.id, {}, req);
          const payload = await step.getData(ctx);
          columns = payload.columns ?? [];
          rows = payload.records ?? [];
        } else if (step.kind === "results") {
          const data = loaded.wizard.data || {};
          columns = data.reportMeta?.columns ?? [];
          rows = (await storage.wizards.getReportData(loaded.wizard.id)).map((r) => r.data);
        } else {
          return res.status(400).json({ message: `Step '${step.id}' does not expose results` });
        }
        const exportColumns = columns.filter(
          (c) => c.id !== "viewLink" && c.type !== "link"
        );
        const header = exportColumns.map((c) => csvEscape(c.header)).join(",");
        const body = rows.map(
          (row) => exportColumns.map((c) => csvEscape(row?.[c.id])).join(",")
        ).join("\n");
        const csv = exportColumns.length ? `${header}
${body}` : "";
        const filename = `${loaded.plugin.id}-${loaded.wizard.id}.csv`;
        res.setHeader("Content-Type", "text/csv");
        res.setHeader(
          "Content-Disposition",
          buildContentDisposition("attachment", filename)
        );
        res.send(csv);
      } catch (error) {
        logger.error("Wizard dispatch export failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
        res.status(500).json({ message: "Failed to export" });
      }
    }
  );
  app.post(
    "/api/wizards/:id/dispatch/navigate",
    requireAuth,
    async (req, res) => {
      try {
        const loaded = await loadRegisteredWizard(req, res);
        if (!loaded) return;
        const { plugin } = loaded;
        const wizard = await storage.wizards.getById(loaded.wizard.id);
        if (!wizard) {
          return res.status(404).json({ message: "Wizard not found" });
        }
        const direction = req.body?.direction;
        const steps = plugin.steps;
        const currentId = wizard.currentStep || steps[0]?.id;
        const idx = steps.findIndex((s) => s.id === currentId);
        if (idx === -1) {
          return res.status(400).json({ message: "Current step not found in wizard" });
        }
        const data = wizard.data || {};
        data.progress = data.progress || {};
        if (direction === "next") {
          if (idx >= steps.length - 1) {
            return res.status(400).json({ message: "Already on last step" });
          }
          const state = wizardPluginRegistry.stepState(
            plugin,
            steps[idx],
            wizard
          );
          if (state !== "completed") {
            return res.status(400).json({
              message: "Complete the current step before proceeding"
            });
          }
          const next = steps[idx + 1];
          data.progress[currentId] = {
            ...data.progress[currentId],
            status: "completed",
            completedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          if (next.kind !== "run" && data.progress[next.id]?.status !== "completed") {
            data.progress[next.id] = {
              ...data.progress[next.id],
              status: "in_progress"
            };
          }
          const updated = await storage.wizards.update(wizard.id, {
            currentStep: next.id,
            data
          });
          return res.json(updated);
        }
        if (direction === "previous") {
          if (idx <= 0) {
            return res.status(400).json({ message: "Already on first step" });
          }
          const prev = steps[idx - 1];
          const prevStatus = data.progress[prev.id]?.status;
          if (prev.kind !== "run" && prevStatus !== "completed" && prevStatus !== "failed") {
            data.progress[prev.id] = {
              ...data.progress[prev.id],
              status: "in_progress"
            };
          }
          const updated = await storage.wizards.update(wizard.id, {
            currentStep: prev.id,
            data
          });
          return res.json(updated);
        }
        return res.status(400).json({ message: "Invalid direction" });
      } catch (error) {
        logger.error("Wizard dispatch navigate failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error)
        });
        res.status(500).json({ message: "Failed to navigate" });
      }
    }
  );
}
var SERVICE, upload;
var init_dispatcher = __esm({
  "server/plugins/wizards/dispatcher.ts"() {
    "use strict";
    init_storage();
    init_logger();
    init_json_schema_validator();
    init_core();
    init_registry();
    init_content_disposition();
    init_entity_access();
    SERVICE = "wizard-dispatcher";
    upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 500 * 1024 * 1024 }
    });
  }
});

// server/plugins/wizards/engine/base.ts
function createStandardStatuses() {
  return [
    { id: "draft", name: "Draft", description: "Initial state" },
    { id: "in_progress", name: "In Progress", description: "Wizard is actively being worked on" },
    { id: "completed", name: "Completed", description: "Wizard has been completed" },
    { id: "cancelled", name: "Cancelled", description: "Wizard was cancelled" },
    { id: "error", name: "Error", description: "An error occurred during processing" }
  ];
}
var BaseWizard;
var init_base = __esm({
  "server/plugins/wizards/engine/base.ts"() {
    "use strict";
    BaseWizard = class {
      constructor() {
        this.isFeed = false;
        this.isMonthly = false;
      }
      getLaunchArguments() {
        return [];
      }
      validateData(data) {
        return { valid: true };
      }
      async canTransition(fromStatus, toStatus) {
        const statuses = await this.getStatuses();
        const validStatuses = statuses.map((s) => s.id);
        return validStatuses.includes(toStatus);
      }
      async getNextSteps(currentStep) {
        const steps = await this.getSteps();
        const currentIndex = steps.findIndex((s) => s.id === currentStep);
        if (currentIndex === -1 || currentIndex === steps.length - 1) {
          return [];
        }
        return [steps[currentIndex + 1]];
      }
      async getPreviousSteps(currentStep) {
        const steps = await this.getSteps();
        const currentIndex = steps.findIndex((s) => s.id === currentStep);
        if (currentIndex <= 0) {
          return [];
        }
        return [steps[currentIndex - 1]];
      }
    };
  }
});

// server/plugins/wizards/engine/report.ts
var WizardReport;
var init_report = __esm({
  "server/plugins/wizards/engine/report.ts"() {
    "use strict";
    init_base();
    init_storage();
    WizardReport = class extends BaseWizard {
      constructor() {
        super(...arguments);
        this.isReport = true;
      }
      /**
       * Get the field name to use as the primary key for this report
       * Override in subclasses to use a different primary key field
       * @returns Field name (e.g., 'workerId', 'ssn')
       */
      getPrimaryKeyField() {
        return "workerId";
      }
      /**
       * Extract the primary key value from a record
       * Override in subclasses if custom logic is needed
       * @param record The record to extract the primary key from
       * @returns The primary key value
       */
      getPrimaryKeyValue(record) {
        const pkField = this.getPrimaryKeyField();
        const pkValue = record[pkField];
        if (!pkValue) {
          throw new Error(`Record missing ${pkField} - cannot save to report data`);
        }
        return String(pkValue);
      }
      /**
       * Standard three-step flow for report wizards
       */
      getSteps() {
        return [
          {
            id: "inputs",
            name: "Inputs",
            description: "Configure report parameters and filters"
          },
          {
            id: "run",
            name: "Run",
            description: "Execute the report and generate results"
          },
          {
            id: "results",
            name: "Results",
            description: "View and download report results"
          }
        ];
      }
      /**
       * Standard statuses for report wizards
       */
      getStatuses() {
        return createStandardStatuses();
      }
      /**
       * Generate the report by fetching records and saving to wizard_report_data
       * @param wizardId The wizard instance ID
       * @param batchSize Number of records to process per batch
       * @param onProgress Callback for progress updates
       * @returns Report results
       */
      async generateReport(wizardId, batchSize = 100, onProgress) {
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          throw new Error("Wizard not found");
        }
        const wizardData = wizard.data;
        const config = wizardData?.config || {};
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            reportMeta: void 0,
            recordCount: void 0,
            generatedAt: void 0
          }
        });
        const records = await this.fetchRecords(config, batchSize, onProgress);
        const columns = this.getColumns();
        const generatedAt = /* @__PURE__ */ new Date();
        await storage.wizards.deleteReportData(wizardId);
        const pkField = this.getPrimaryKeyField();
        for (const record of records) {
          const pk = this.getPrimaryKeyValue(record);
          await storage.wizards.saveReportData(wizardId, pk, record);
        }
        await storage.wizards.update(wizardId, {
          status: "completed",
          data: {
            ...wizardData,
            reportMeta: {
              generatedAt: generatedAt.toISOString(),
              recordCount: records.length,
              columns,
              primaryKeyField: pkField
            },
            // Legacy fields for backward compatibility - stored as primitives to avoid serialization issues
            recordCount: records.length,
            generatedAt: generatedAt.toISOString(),
            // Store as ISO string to match reportMeta
            progress: {
              ...wizardData?.progress || {},
              run: {
                status: "completed",
                completedAt: generatedAt.toISOString(),
                percentComplete: 100
              }
            }
          }
        });
        const results = {
          totalRecords: records.length,
          recordCount: records.length,
          records,
          generatedAt,
          columns
        };
        return results;
      }
      /**
       * Get the latest report results for a wizard
       * Reconstructs the full report from wizard metadata and individual worker rows
       * @param wizardId The wizard instance ID
       * @returns Report results or null if no report has been generated
       */
      async getReportResults(wizardId) {
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          return null;
        }
        const wizardData = wizard.data;
        if (!wizardData?.reportMeta) {
          return null;
        }
        const { generatedAt: generatedAtISO, recordCount, columns: metaColumns } = wizardData.reportMeta;
        const columns = metaColumns || this.getColumns();
        const generatedAt = new Date(generatedAtISO);
        const reportDataRows = await storage.wizards.getReportData(wizardId);
        const records = reportDataRows.map((row) => row.data);
        const results = {
          totalRecords: recordCount,
          recordCount,
          // Use metadata count, not records.length
          records,
          generatedAt,
          columns
        };
        return results;
      }
    };
  }
});

// server/plugins/wizards/engine/types/report_gbhet_legal_compliance.ts
import { eq, sql, inArray } from "drizzle-orm";
var ReportGbhetLegalCompliance;
var init_report_gbhet_legal_compliance = __esm({
  "server/plugins/wizards/engine/types/report_gbhet_legal_compliance.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_charge_config_resolution();
    init_schema3();
    ReportGbhetLegalCompliance = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_gbhet_legal_compliance";
        this.displayName = "GBHET Legal Compliance Check";
        this.description = "Identifies workers with 80+ hours in a work month who are missing the legal benefit after the 3-month lag (e.g., January work \u2192 April benefit)";
        this.category = "Compliance";
        this.requiredComponent = "sitespecific.gbhet.legal";
      }
      getPrimaryKeyField() {
        return "recordKey";
      }
      getColumns() {
        return [
          {
            id: "siriusId",
            header: "Sirius ID",
            type: "number",
            width: 100
          },
          {
            id: "displayName",
            header: "Worker Name",
            type: "string",
            width: 200
          },
          {
            id: "workMonth",
            header: "Work Month",
            type: "string",
            width: 120
          },
          {
            id: "totalHours",
            header: "Hours",
            type: "number",
            width: 80
          },
          {
            id: "expectedBenefitMonth",
            header: "Expected Benefit Month",
            type: "string",
            width: 160
          },
          {
            id: "employerName",
            header: "Employer",
            type: "string",
            width: 200
          },
          {
            id: "benefitName",
            header: "Missing Benefit",
            type: "string",
            width: 180
          }
        ];
      }
      async fetchRecords(config, batchSize = 100, onProgress) {
        let fromYear;
        let fromMonth;
        let toYear;
        let toMonth;
        if (config.workMonthFrom) {
          const [yearStr, monthStr] = config.workMonthFrom.split("-");
          fromYear = parseInt(yearStr, 10);
          fromMonth = parseInt(monthStr, 10);
        }
        if (config.workMonthTo) {
          const [yearStr, monthStr] = config.workMonthTo.split("-");
          toYear = parseInt(yearStr, 10);
          toMonth = parseInt(monthStr, 10);
        }
        const allPluginConfigs = (await storage.pluginConfigs.search("charge", {
          pluginId: "gbhet-legal-benefit",
          enabled: true
        })).map(toChargeConfig);
        if (allPluginConfigs.length === 0) {
          return [];
        }
        return storage.readOnly.query(async (db2) => {
          const globalConfig = allPluginConfigs.find((c) => c.scope === "global");
          const employerConfigs = allPluginConfigs.filter((c) => c.scope === "employer" && c.employerId);
          const employerConfigMap = /* @__PURE__ */ new Map();
          for (const cfg of employerConfigs) {
            if (cfg.employerId) {
              employerConfigMap.set(cfg.employerId, cfg);
            }
          }
          const getConfigForEmployer = (employerId) => {
            return employerConfigMap.get(employerId) ?? globalConfig;
          };
          const benefitIds = /* @__PURE__ */ new Set();
          for (const cfg of allPluginConfigs) {
            const settings = cfg.settings;
            if (settings?.benefitId) {
              benefitIds.add(settings.benefitId);
            }
          }
          if (benefitIds.size === 0) {
            return [];
          }
          const benefits = await db2.select({ id: trustBenefits.id, name: trustBenefits.name }).from(trustBenefits).where(inArray(trustBenefits.id, Array.from(benefitIds)));
          const benefitNameMap = /* @__PURE__ */ new Map();
          for (const b of benefits) {
            benefitNameMap.set(b.id, b.name);
          }
          const workerMonthlyHoursRaw = await db2.select({
            workerId: workerHours.workerId,
            employerId: workerHours.employerId,
            year: workerHours.year,
            month: workerHours.month,
            totalHours: sql`SUM(${workerHours.hours})`.as("totalHours")
          }).from(workerHours).groupBy(
            workerHours.workerId,
            workerHours.employerId,
            workerHours.year,
            workerHours.month
          ).having(sql`SUM(${workerHours.hours}) >= 80`);
          const workerMonthlyHours = workerMonthlyHoursRaw.filter((entry) => {
            const entryYearMonth = entry.year * 100 + entry.month;
            if (fromYear !== void 0 && fromMonth !== void 0) {
              const fromYearMonth = fromYear * 100 + fromMonth;
              if (entryYearMonth < fromYearMonth) return false;
            }
            if (toYear !== void 0 && toMonth !== void 0) {
              const toYearMonth = toYear * 100 + toMonth;
              if (entryYearMonth > toYearMonth) return false;
            }
            return true;
          });
          if (workerMonthlyHours.length === 0) {
            if (onProgress) {
              onProgress({ processed: 0, total: 0 });
            }
            return [];
          }
          const workerIds2 = Array.from(new Set(workerMonthlyHours.map((e) => e.workerId)));
          const employerIds = Array.from(new Set(workerMonthlyHours.map((e) => e.employerId)));
          const workersData = await db2.select({
            id: workers.id,
            siriusId: workers.siriusId,
            displayName: contacts.displayName
          }).from(workers).innerJoin(contacts, eq(workers.contactId, contacts.id)).where(inArray(workers.id, workerIds2));
          const workerMap = /* @__PURE__ */ new Map();
          for (const w of workersData) {
            workerMap.set(w.id, { siriusId: w.siriusId, displayName: w.displayName });
          }
          const employersData = await db2.select({ id: employers.id, name: employers.name }).from(employers).where(inArray(employers.id, employerIds));
          const employerMap = /* @__PURE__ */ new Map();
          for (const e of employersData) {
            employerMap.set(e.id, e.name);
          }
          const allWmbs = await db2.select({
            workerId: trustWmb.workerId,
            employerId: trustWmb.employerId,
            benefitId: trustWmb.benefitId,
            year: trustWmb.year,
            month: trustWmb.month
          }).from(trustWmb).where(inArray(trustWmb.benefitId, Array.from(benefitIds)));
          const wmbSet = /* @__PURE__ */ new Set();
          for (const wmb of allWmbs) {
            const key = `${wmb.workerId}-${wmb.employerId}-${wmb.benefitId}-${wmb.year}-${wmb.month}`;
            wmbSet.add(key);
          }
          const monthNames = [
            "",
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
          const records = [];
          const total = workerMonthlyHours.length;
          for (let i = 0; i < total; i++) {
            const entry = workerMonthlyHours[i];
            const cfg = getConfigForEmployer(entry.employerId);
            if (!cfg) {
              continue;
            }
            const settings = cfg.settings;
            const benefitId = settings?.benefitId;
            const billingOffsetMonths = settings?.billingOffsetMonths ?? -3;
            const benefitLagMonths = Math.abs(billingOffsetMonths);
            if (!benefitId) {
              continue;
            }
            let benefitMonth = entry.month + benefitLagMonths;
            let benefitYear = entry.year;
            while (benefitMonth > 12) {
              benefitMonth -= 12;
              benefitYear += 1;
            }
            const wmbKey = `${entry.workerId}-${entry.employerId}-${benefitId}-${benefitYear}-${benefitMonth}`;
            if (!wmbSet.has(wmbKey)) {
              const workerInfo = workerMap.get(entry.workerId);
              const employerName = employerMap.get(entry.employerId) ?? "Unknown";
              const benefitName = benefitNameMap.get(benefitId) ?? "Legal Benefit";
              records.push({
                recordKey: `${entry.workerId}-${entry.employerId}-${entry.year}-${entry.month}`,
                workerId: entry.workerId,
                siriusId: workerInfo?.siriusId ?? null,
                displayName: workerInfo?.displayName ?? "Unknown",
                workMonth: `${monthNames[entry.month]} ${entry.year}`,
                totalHours: Number(entry.totalHours),
                expectedBenefitMonth: `${monthNames[benefitMonth]} ${benefitYear}`,
                employerName,
                benefitName
              });
            }
            if (onProgress && (i + 1) % 50 === 0) {
              onProgress({ processed: i + 1, total });
            }
          }
          if (onProgress) {
            onProgress({ processed: total, total });
          }
          return records;
        });
      }
    };
  }
});

// server/plugins/wizards/plugins/report-gbhet-legal-compliance.ts
function readConfig(wizard) {
  const data = wizard.data || {};
  const config = data.config || {};
  return {
    workMonthFrom: config.workMonthFrom || void 0,
    workMonthTo: config.workMonthTo || void 0
  };
}
var report, reportGbhetLegalCompliancePlugin;
var init_report_gbhet_legal_compliance2 = __esm({
  "server/plugins/wizards/plugins/report-gbhet-legal-compliance.ts"() {
    "use strict";
    init_registry();
    init_report_gbhet_legal_compliance();
    report = new ReportGbhetLegalCompliance();
    reportGbhetLegalCompliancePlugin = {
      id: "report_gbhet_legal_compliance",
      name: "GBHET Legal Compliance Check",
      description: "Identifies workers with 80+ hours in a work month who are missing the legal benefit after the 3-month lag (e.g., January work \u2192 April benefit)",
      requiredComponent: "sitespecific.gbhet.legal",
      requiredPolicy: "admin",
      category: "Compliance",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [
        {
          id: "inputs",
          name: "Inputs",
          description: "Configure report parameters and filters",
          kind: "form",
          // Rendered by the shared SchemaForm — no bespoke client component.
          schema: {
            type: "object",
            properties: {
              workMonthFrom: {
                type: "string",
                title: "From Work Month",
                description: "Earliest work month to include, formatted YYYY-MM. Leave blank for all months."
              },
              workMonthTo: {
                type: "string",
                title: "To Work Month",
                description: "Latest work month to include, formatted YYYY-MM. Leave blank for all months."
              }
            }
          },
          uiSchema: {
            workMonthFrom: { "ui:placeholder": "2025-01" },
            workMonthTo: { "ui:placeholder": "2025-12" }
          },
          // Filters are optional, so this step is always satisfiable.
          getState: () => "completed",
          submit: (ctx) => {
            const { workMonthFrom, workMonthTo } = ctx.input;
            return {
              data: {
                config: {
                  workMonthFrom: workMonthFrom || void 0,
                  workMonthTo: workMonthTo || void 0
                }
              }
            };
          }
        },
        {
          id: "run",
          name: "Run",
          description: "Execute the report and generate results",
          kind: "run",
          component: "RunView",
          getState: (wizard) => {
            const data = wizard.data || {};
            const status = data.progress?.run?.status;
            if (status === "completed") return "completed";
            if (status === "failed") return "failed";
            if (status === "in_progress") return "in_progress";
            return "pending";
          },
          run: async (ctx) => {
            const config = readConfig(ctx.wizard);
            const columns = report.getColumns();
            const pkField = report.getPrimaryKeyField();
            const records = await report.fetchRecords(config, 100, (p) => {
              const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
              void ctx.reportProgress(pct);
            });
            await ctx.storage.wizards.deleteReportData(ctx.wizardId);
            for (const record of records) {
              const pk = String(record[pkField]);
              await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, record);
            }
            return {
              status: "completed",
              data: {
                reportMeta: {
                  generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
                  recordCount: records.length,
                  columns,
                  primaryKeyField: pkField
                },
                recordCount: records.length
              }
            };
          }
        },
        {
          id: "results",
          name: "Results",
          description: "View and download report results",
          kind: "results",
          component: "ResultsTable",
          getState: (wizard) => {
            const data = wizard.data || {};
            return data.reportMeta ? "completed" : "pending";
          }
        }
      ]
    };
    registerWizardPlugin(reportGbhetLegalCompliancePlugin);
  }
});

// server/plugins/wizards/engine/types/report_workers_missing_ssn.ts
import { eq as eq2, or, isNull } from "drizzle-orm";
var ReportWorkersMissingSSN;
var init_report_workers_missing_ssn = __esm({
  "server/plugins/wizards/engine/types/report_workers_missing_ssn.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_schema3();
    ReportWorkersMissingSSN = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_workers_missing_ssn";
        this.displayName = "Workers Missing SSN";
        this.description = "Generate a report of all workers with missing or empty Social Security Numbers";
        this.category = "Workers";
      }
      getColumns() {
        return [
          {
            id: "siriusId",
            header: "Sirius ID",
            type: "number",
            width: 120
          },
          {
            id: "displayName",
            header: "Name",
            type: "string",
            width: 250
          },
          {
            id: "email",
            header: "Email",
            type: "string",
            width: 200
          },
          {
            id: "birthDate",
            header: "Birth Date",
            type: "date",
            width: 120
          }
        ];
      }
      async fetchRecords(config, batchSize = 100, onProgress) {
        const workersWithMissingSSN = await storage.readOnly.query(async (db2) => {
          return db2.select({
            workerId: workers.id,
            siriusId: workers.siriusId,
            displayName: contacts.displayName,
            email: contacts.email,
            birthDate: contacts.birthDate
          }).from(workers).innerJoin(contacts, eq2(workers.contactId, contacts.id)).where(
            or(
              isNull(workers.ssn),
              eq2(workers.ssn, "")
            )
          );
        });
        const records = workersWithMissingSSN.map((worker) => ({
          workerId: worker.workerId,
          siriusId: worker.siriusId,
          displayName: worker.displayName || "",
          email: worker.email || "",
          birthDate: worker.birthDate || null
        }));
        if (onProgress) {
          onProgress({
            processed: records.length,
            total: records.length
          });
        }
        return records;
      }
    };
  }
});

// server/plugins/wizards/plugins/report-steps.ts
function buildReportRunStep(report10, readConfig3) {
  return {
    id: "run",
    name: "Run",
    description: "Execute the report and generate results",
    kind: "run",
    component: "RunView",
    getState: (wizard) => {
      const data = wizard.data || {};
      const status = data.progress?.run?.status;
      if (status === "completed") return "completed";
      if (status === "failed") return "failed";
      if (status === "in_progress") return "in_progress";
      return "pending";
    },
    run: async (ctx) => {
      const config = readConfig3(ctx.wizard);
      const columns = report10.getColumns();
      const pkField = report10.getPrimaryKeyField();
      const records = await report10.fetchRecords(config, 100, (p) => {
        const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
        void ctx.reportProgress(pct);
      });
      await ctx.storage.wizards.deleteReportData(ctx.wizardId);
      for (const record of records) {
        const pk = String(record[pkField]);
        await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, record);
      }
      return {
        status: "completed",
        data: {
          reportMeta: {
            generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
            recordCount: records.length,
            columns,
            primaryKeyField: pkField
          },
          recordCount: records.length
        }
      };
    }
  };
}
function buildReportResultsStep() {
  return {
    id: "results",
    name: "Results",
    description: "View and download report results",
    kind: "results",
    component: "ResultsTable",
    getState: (wizard) => {
      const data = wizard.data || {};
      return data.reportMeta ? "completed" : "pending";
    }
  };
}
function buildGenericInputsStep(description) {
  return {
    id: "inputs",
    name: "Inputs",
    description,
    kind: "form",
    schema: { type: "object", properties: {} },
    getState: () => "completed",
    submit: () => ({ data: { config: {} } })
  };
}
var init_report_steps = __esm({
  "server/plugins/wizards/plugins/report-steps.ts"() {
    "use strict";
  }
});

// server/plugins/wizards/plugins/report-workers-missing-ssn.ts
var report2, reportWorkersMissingSsnPlugin;
var init_report_workers_missing_ssn2 = __esm({
  "server/plugins/wizards/plugins/report-workers-missing-ssn.ts"() {
    "use strict";
    init_registry();
    init_report_workers_missing_ssn();
    init_report_steps();
    report2 = new ReportWorkersMissingSSN();
    reportWorkersMissingSsnPlugin = {
      id: "report_workers_missing_ssn",
      name: "Workers Missing SSN",
      description: "Generate a report of all workers with missing or empty Social Security Numbers",
      requiredPolicy: "admin",
      category: "Workers",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [
        buildGenericInputsStep(
          "This report analyzes all workers in the system. Continue to run it."
        ),
        buildReportRunStep(report2, () => ({})),
        buildReportResultsStep()
      ]
    };
    registerWizardPlugin(reportWorkersMissingSsnPlugin);
  }
});

// server/plugins/wizards/engine/types/report_workers_invalid_ssn.ts
import { eq as eq3, and as and2, isNotNull, ne } from "drizzle-orm";
var ReportWorkersInvalidSSN;
var init_report_workers_invalid_ssn = __esm({
  "server/plugins/wizards/engine/types/report_workers_invalid_ssn.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_schema3();
    init_ssn();
    ReportWorkersInvalidSSN = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_workers_invalid_ssn";
        this.displayName = "Workers with Invalid SSN";
        this.description = "Generate a report of all workers with invalid Social Security Numbers (fails SSA validation rules)";
        this.category = "Workers";
      }
      getColumns() {
        return [
          {
            id: "siriusId",
            header: "Sirius ID",
            type: "number",
            width: 120
          },
          {
            id: "displayName",
            header: "Name",
            type: "string",
            width: 250
          },
          {
            id: "ssn",
            header: "SSN",
            type: "string",
            width: 130
          },
          {
            id: "validationError",
            header: "Validation Error",
            type: "string",
            width: 300
          },
          {
            id: "email",
            header: "Email",
            type: "string",
            width: 200
          }
        ];
      }
      async fetchRecords(config, batchSize = 100, onProgress) {
        const workersWithSSN = await storage.readOnly.query(async (db2) => {
          return db2.select({
            workerId: workers.id,
            siriusId: workers.siriusId,
            ssn: workers.ssn,
            displayName: contacts.displayName,
            email: contacts.email
          }).from(workers).innerJoin(contacts, eq3(workers.contactId, contacts.id)).where(
            and2(
              isNotNull(workers.ssn),
              ne(workers.ssn, "")
            )
          );
        });
        const records = [];
        const total = workersWithSSN.length;
        for (let i = 0; i < total; i++) {
          const worker = workersWithSSN[i];
          const validation = validateSSN(worker.ssn);
          if (!validation.valid) {
            records.push({
              workerId: worker.workerId,
              siriusId: worker.siriusId,
              displayName: worker.displayName || "",
              ssn: worker.ssn,
              validationError: validation.error || "Unknown validation error",
              email: worker.email || ""
            });
          }
          if (onProgress && (i + 1) % batchSize === 0) {
            onProgress({
              processed: i + 1,
              total
            });
          }
        }
        if (onProgress) {
          onProgress({
            processed: total,
            total
          });
        }
        return records;
      }
    };
  }
});

// server/plugins/wizards/plugins/report-workers-invalid-ssn.ts
var report3, reportWorkersInvalidSsnPlugin;
var init_report_workers_invalid_ssn2 = __esm({
  "server/plugins/wizards/plugins/report-workers-invalid-ssn.ts"() {
    "use strict";
    init_registry();
    init_report_workers_invalid_ssn();
    init_report_steps();
    report3 = new ReportWorkersInvalidSSN();
    reportWorkersInvalidSsnPlugin = {
      id: "report_workers_invalid_ssn",
      name: "Workers with Invalid SSN",
      description: "Generate a report of all workers with invalid Social Security Numbers (fails SSA validation rules)",
      requiredPolicy: "admin",
      category: "Workers",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [
        buildGenericInputsStep(
          "This report analyzes all workers in the system. Continue to run it."
        ),
        buildReportRunStep(report3, () => ({})),
        buildReportResultsStep()
      ]
    };
    registerWizardPlugin(reportWorkersInvalidSsnPlugin);
  }
});

// server/plugins/wizards/engine/types/report_workers_duplicate_ssn.ts
import { eq as eq4, and as and3, isNotNull as isNotNull2, ne as ne2, sql as sql2 } from "drizzle-orm";
var ReportWorkersDuplicateSSN;
var init_report_workers_duplicate_ssn = __esm({
  "server/plugins/wizards/engine/types/report_workers_duplicate_ssn.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_schema3();
    ReportWorkersDuplicateSSN = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_workers_duplicate_ssn";
        this.displayName = "Workers with Duplicate SSN";
        this.description = "Generate a report of Social Security Numbers that are associated with more than one worker";
        this.category = "Workers";
      }
      getPrimaryKeyField() {
        return "ssn";
      }
      getColumns() {
        return [
          {
            id: "ssn",
            header: "SSN",
            type: "string",
            width: 130
          },
          {
            id: "workerCount",
            header: "Worker Count",
            type: "number",
            width: 120
          },
          {
            id: "workers",
            header: "Workers",
            type: "string",
            width: 400
          }
        ];
      }
      async fetchRecords(config, batchSize = 100, onProgress) {
        return storage.readOnly.query(async (db2) => {
          const duplicateSSNs = await db2.select({
            ssn: workers.ssn,
            count: sql2`count(*)::int`
          }).from(workers).where(
            and3(
              isNotNull2(workers.ssn),
              ne2(workers.ssn, "")
            )
          ).groupBy(workers.ssn).having(sql2`count(*) > 1`);
          if (duplicateSSNs.length === 0) {
            return [];
          }
          const records = [];
          const total = duplicateSSNs.length;
          for (let i = 0; i < total; i++) {
            const { ssn, count } = duplicateSSNs[i];
            const workersWithSSN = await db2.select({
              workerId: workers.id,
              siriusId: workers.siriusId,
              displayName: contacts.displayName
            }).from(workers).innerJoin(contacts, eq4(workers.contactId, contacts.id)).where(eq4(workers.ssn, ssn));
            records.push({
              ssn,
              workerCount: count,
              workers: workersWithSSN.map((w) => `${w.displayName} (ID: ${w.siriusId})`).join(", "),
              workerIds: workersWithSSN.map((w) => w.workerId),
              workerDetails: workersWithSSN
            });
            if (onProgress) {
              onProgress({
                processed: i + 1,
                total
              });
            }
          }
          return records;
        });
      }
    };
  }
});

// server/plugins/wizards/plugins/report-workers-duplicate-ssn.ts
var report4, reportWorkersDuplicateSsnPlugin;
var init_report_workers_duplicate_ssn2 = __esm({
  "server/plugins/wizards/plugins/report-workers-duplicate-ssn.ts"() {
    "use strict";
    init_registry();
    init_report_workers_duplicate_ssn();
    init_report_steps();
    report4 = new ReportWorkersDuplicateSSN();
    reportWorkersDuplicateSsnPlugin = {
      id: "report_workers_duplicate_ssn",
      name: "Workers with Duplicate SSN",
      description: "Generate a report of Social Security Numbers shared by more than one worker",
      requiredPolicy: "admin",
      category: "Workers",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [
        buildGenericInputsStep(
          "This report analyzes all workers in the system. Continue to run it."
        ),
        buildReportRunStep(report4, () => ({})),
        buildReportResultsStep()
      ]
    };
    registerWizardPlugin(reportWorkersDuplicateSsnPlugin);
  }
});

// server/plugins/wizards/engine/types/report_employer_users.ts
import { eq as eq5, sql as sql3 } from "drizzle-orm";
var ReportEmployerUsers;
var init_report_employer_users = __esm({
  "server/plugins/wizards/engine/types/report_employer_users.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_schema3();
    ReportEmployerUsers = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_employer_users";
        this.displayName = "Employer Users";
        this.description = "Lists all users associated with employer contacts, showing employer, user details, roles, and activity status";
        this.category = "Employers";
      }
      getPrimaryKeyField() {
        return "employerContactId";
      }
      getColumns() {
        return [
          {
            id: "employerName",
            header: "Employer",
            type: "string",
            width: 250
          },
          {
            id: "userName",
            header: "User Name",
            type: "string",
            width: 200
          },
          {
            id: "userEmail",
            header: "User Email",
            type: "string",
            width: 250
          },
          {
            id: "roles",
            header: "Roles",
            type: "string",
            width: 250
          },
          {
            id: "isActive",
            header: "Active",
            type: "boolean",
            width: 100
          },
          {
            id: "lastLogin",
            header: "Last Login",
            type: "date",
            width: 180
          },
          {
            id: "viewLink",
            header: "View",
            type: "string",
            width: 80
          }
        ];
      }
      async fetchRecords(config, batchSize = 100, onProgress) {
        const results = await storage.readOnly.query(async (db2) => {
          return db2.select({
            employerContactId: employerContacts.id,
            employerId: employers.id,
            employerName: employers.name,
            userId: users.id,
            userName: sql3`CONCAT(${users.firstName}, ' ', ${users.lastName})`.as("userName"),
            userEmail: users.email,
            isActive: users.isActive,
            lastLogin: users.lastLogin,
            roleNames: sql3`STRING_AGG(${roles.name}, ', ' ORDER BY ${roles.name})`.as("roleNames")
          }).from(users).innerJoin(contacts, eq5(users.email, contacts.email)).innerJoin(employerContacts, eq5(contacts.id, employerContacts.contactId)).innerJoin(employers, eq5(employerContacts.employerId, employers.id)).leftJoin(userRoles, eq5(users.id, userRoles.userId)).leftJoin(roles, eq5(userRoles.roleId, roles.id)).groupBy(
            employerContacts.id,
            employers.id,
            employers.name,
            users.id,
            users.firstName,
            users.lastName,
            users.email,
            users.isActive,
            users.lastLogin
          );
        });
        const records = results.map((result) => ({
          employerContactId: result.employerContactId,
          viewLink: result.employerContactId,
          employerId: result.employerId,
          employerName: result.employerName || "",
          userId: result.userId,
          userName: result.userName || "",
          userEmail: result.userEmail || "",
          roles: result.roleNames || "None",
          isActive: result.isActive ?? false,
          lastLogin: result.lastLogin || null
        }));
        if (onProgress) {
          onProgress({
            processed: records.length,
            total: records.length
          });
        }
        return records;
      }
    };
  }
});

// server/plugins/wizards/plugins/report-employer-users.ts
var report5, reportEmployerUsersPlugin;
var init_report_employer_users2 = __esm({
  "server/plugins/wizards/plugins/report-employer-users.ts"() {
    "use strict";
    init_registry();
    init_report_employer_users();
    init_report_steps();
    report5 = new ReportEmployerUsers();
    reportEmployerUsersPlugin = {
      id: "report_employer_users",
      name: "Employer Users",
      description: "Generate a report of employer contacts and their portal user access",
      requiredPolicy: "admin",
      category: "Employers",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [
        buildGenericInputsStep(
          "This report analyzes all employer contacts in the system. Continue to run it."
        ),
        buildReportRunStep(report5, () => ({})),
        buildReportResultsStep()
      ]
    };
    registerWizardPlugin(reportEmployerUsersPlugin);
  }
});

// server/plugins/wizards/engine/types/report_ledger_integrity.ts
var ReportLedgerIntegrity;
var init_report_ledger_integrity = __esm({
  "server/plugins/wizards/engine/types/report_ledger_integrity.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_registry2();
    init_charge_config_resolution();
    ReportLedgerIntegrity = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_ledger_integrity";
        this.displayName = "Ledger Integrity Check";
        this.description = "Verifies that ledger entries match what charge plugins would compute based on the source data";
        this.category = "Ledger";
      }
      getColumns() {
        return [
          {
            id: "entryId",
            header: "Entry ID",
            type: "string",
            width: 100
          },
          {
            id: "chargePlugin",
            header: "Charge Plugin",
            type: "string",
            width: 180
          },
          {
            id: "transactionDate",
            header: "Transaction Date",
            type: "date",
            width: 120
          },
          {
            id: "actualAmount",
            header: "Actual Amount",
            type: "string",
            width: 120
          },
          {
            id: "expectedAmount",
            header: "Expected Amount",
            type: "string",
            width: 120
          },
          {
            id: "discrepancy",
            header: "Discrepancy",
            type: "string",
            width: 300
          },
          {
            id: "referenceLink",
            header: "Reference",
            type: "link",
            width: 120
          }
        ];
      }
      buildReferenceLink(referenceType, referenceId) {
        if (!referenceType || !referenceId) return null;
        switch (referenceType) {
          case "hour": {
            const parts = referenceId.split(":");
            if (parts.length >= 2) {
              const workerId = parts[0];
              return {
                url: `/workers/${workerId}/employment/monthly`,
                label: "View Hours"
              };
            }
            break;
          }
          case "payment": {
            return {
              url: `/ledger/payments/${referenceId}`,
              label: "View Payment"
            };
          }
        }
        return null;
      }
      getPrimaryKeyField() {
        return "entryId";
      }
      async fetchRecords(config, batchSize = 100, onProgress) {
        const records = [];
        const filter = {};
        if (config.chargePlugins && config.chargePlugins.length > 0) {
          filter.chargePlugins = config.chargePlugins;
        }
        if (config.dateFrom) {
          filter.dateFrom = new Date(config.dateFrom);
        }
        if (config.dateTo) {
          filter.dateTo = new Date(config.dateTo);
          filter.dateTo.setHours(23, 59, 59, 999);
        }
        const entries = await storage.ledger.entries.getByFilter(filter);
        const total = entries.length;
        const pluginConfigs = (await storage.pluginConfigs.search("charge", {})).map(toChargeConfig).sort((a, b) => a.pluginId.localeCompare(b.pluginId));
        const configsByPlugin = /* @__PURE__ */ new Map();
        for (const cfg of pluginConfigs) {
          if (!cfg.enabled) continue;
          const list = configsByPlugin.get(cfg.pluginId) || [];
          list.push(cfg);
          configsByPlugin.set(cfg.pluginId, list);
        }
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const referenceLink = this.buildReferenceLink(entry.referenceType, entry.referenceId);
          const plugin = getChargePlugin(entry.chargePlugin);
          if (!plugin) {
            records.push({
              entryId: entry.id,
              chargePlugin: entry.chargePlugin,
              transactionDate: entry.date,
              actualAmount: entry.amount,
              expectedAmount: null,
              discrepancy: `Unknown charge plugin: ${entry.chargePlugin}`,
              referenceLink
            });
            continue;
          }
          const configs = configsByPlugin.get(entry.chargePlugin) || [];
          let matchingConfig;
          for (const cfg of configs) {
            if (entry.chargePluginKey.startsWith(`${cfg.id}:`)) {
              matchingConfig = cfg;
              break;
            }
          }
          if (!matchingConfig) {
            records.push({
              entryId: entry.id,
              chargePlugin: entry.chargePlugin,
              transactionDate: entry.date,
              actualAmount: entry.amount,
              expectedAmount: null,
              discrepancy: `No matching plugin configuration found for entry`,
              referenceLink
            });
            continue;
          }
          try {
            const verification = await plugin.verifyEntry(entry, matchingConfig);
            if (!verification.isValid) {
              records.push({
                entryId: entry.id,
                chargePlugin: entry.chargePlugin,
                transactionDate: entry.date,
                actualAmount: verification.actualAmount,
                expectedAmount: verification.expectedAmount,
                discrepancy: verification.discrepancies.join("; "),
                referenceLink
              });
            }
          } catch (error) {
            records.push({
              entryId: entry.id,
              chargePlugin: entry.chargePlugin,
              transactionDate: entry.date,
              actualAmount: entry.amount,
              expectedAmount: null,
              discrepancy: `Verification error: ${error instanceof Error ? error.message : String(error)}`,
              referenceLink
            });
          }
          if (onProgress && (i + 1) % batchSize === 0) {
            onProgress({
              processed: i + 1,
              total
            });
          }
        }
        if (onProgress) {
          onProgress({
            processed: total,
            total
          });
        }
        return records;
      }
    };
  }
});

// server/plugins/wizards/plugins/report-ledger-integrity.ts
var report6, reportLedgerIntegrityPlugin;
var init_report_ledger_integrity2 = __esm({
  "server/plugins/wizards/plugins/report-ledger-integrity.ts"() {
    "use strict";
    init_registry();
    init_report_ledger_integrity();
    init_report_steps();
    report6 = new ReportLedgerIntegrity();
    reportLedgerIntegrityPlugin = {
      id: "report_ledger_integrity",
      name: "Ledger Integrity",
      description: "Verify posted ledger entries against what each charge plugin expects, and flag mismatches",
      requiredPolicy: "admin",
      category: "Ledger",
      isReport: true,
      steps: [
        {
          id: "inputs",
          name: "Inputs",
          description: "Choose which charge plugins and date range to verify. Leave empty to check all.",
          // Custom UI (charge-plugin multiselect + date range). No `schema` so
          // StepBody renders the InputsForm escape hatch instead of SchemaForm.
          kind: "custom",
          component: "InputsForm",
          getState: () => "completed",
          submit: (ctx) => {
            const input = ctx.input || {};
            return {
              data: {
                config: {
                  chargePlugins: Array.isArray(input.chargePlugins) ? input.chargePlugins : [],
                  dateFrom: input.dateFrom || void 0,
                  dateTo: input.dateTo || void 0
                }
              }
            };
          }
        },
        buildReportRunStep(report6, (wizard) => {
          const config = wizard.data?.config || {};
          return {
            chargePlugins: config.chargePlugins || [],
            dateFrom: config.dateFrom || void 0,
            dateTo: config.dateTo || void 0
          };
        }),
        buildReportResultsStep()
      ]
    };
    registerWizardPlugin(reportLedgerIntegrityPlugin);
  }
});

// server/plugins/wizards/engine/types/report_btu_workers_invalid_cardcheck.ts
import { eq as eq6, and as and4, inArray as inArray2 } from "drizzle-orm";
var ReportBTUWorkersInvalidCardcheck;
var init_report_btu_workers_invalid_cardcheck = __esm({
  "server/plugins/wizards/engine/types/report_btu_workers_invalid_cardcheck.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_schema3();
    ReportBTUWorkersInvalidCardcheck = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_btu_workers_invalid_cardcheck";
        this.displayName = "BTU Workers Without Valid Cardchecks";
        this.description = "Find workers who either have no signed cardcheck of the specified type, or have a signed cardcheck with a bargaining unit that differs from their current bargaining unit";
        this.category = "BTU";
        this.requiredComponent = "sitespecific.btu";
      }
      getColumns() {
        return [
          {
            id: "siriusId",
            header: "Sirius ID",
            type: "number",
            width: 100
          },
          {
            id: "displayName",
            header: "Worker Name",
            type: "string",
            width: 200
          },
          {
            id: "employerName",
            header: "Home Employer",
            type: "string",
            width: 200
          },
          {
            id: "workerBargainingUnit",
            header: "Worker Bargaining Unit",
            type: "string",
            width: 180
          },
          {
            id: "cardcheckBargainingUnit",
            header: "Cardcheck Bargaining Unit",
            type: "string",
            width: 180
          },
          {
            id: "issueType",
            header: "Issue",
            type: "string",
            width: 150
          }
        ];
      }
      async fetchRecords(config, batchSize = 100, onProgress) {
        const cardcheckDefinitionId = config.filters?.cardcheckDefinitionId;
        const employerId = config.filters?.employerId;
        if (!cardcheckDefinitionId) {
          return [];
        }
        return storage.readOnly.query(async (db2) => {
          const records = [];
          const baseQuery = db2.select({
            workerId: workers.id,
            siriusId: workers.siriusId,
            displayName: contacts.displayName,
            workerBargainingUnitId: workers.bargainingUnitId,
            homeEmployerId: workerEmploymentDenorm.employerId,
            employerName: employers.name,
            cardcheckId: cardchecks.id,
            cardcheckBargainingUnitId: cardchecks.bargainingUnitId,
            cardcheckStatus: cardchecks.status
          }).from(workers).innerJoin(contacts, eq6(workers.contactId, contacts.id)).leftJoin(
            workerEmploymentDenorm,
            and4(
              eq6(workerEmploymentDenorm.workerId, workers.id),
              eq6(workerEmploymentDenorm.home, true)
            )
          ).leftJoin(employers, eq6(workerEmploymentDenorm.employerId, employers.id)).leftJoin(
            cardchecks,
            and4(
              eq6(cardchecks.workerId, workers.id),
              eq6(cardchecks.cardcheckDefinitionId, cardcheckDefinitionId),
              eq6(cardchecks.status, "signed")
            )
          );
          let results;
          if (employerId) {
            results = await baseQuery.where(eq6(workerEmploymentDenorm.employerId, employerId));
          } else {
            results = await baseQuery;
          }
          const bargainingUnitIds = /* @__PURE__ */ new Set();
          for (const row of results) {
            if (row.workerBargainingUnitId) bargainingUnitIds.add(row.workerBargainingUnitId);
            if (row.cardcheckBargainingUnitId) bargainingUnitIds.add(row.cardcheckBargainingUnitId);
          }
          const buMap = /* @__PURE__ */ new Map();
          if (bargainingUnitIds.size > 0) {
            const buList = await db2.select({ id: bargainingUnits.id, name: bargainingUnits.name }).from(bargainingUnits).where(inArray2(bargainingUnits.id, Array.from(bargainingUnitIds)));
            for (const bu of buList) {
              buMap.set(bu.id, bu.name);
            }
          }
          for (const row of results) {
            const hasSignedCardcheck = row.cardcheckId !== null;
            const workerBU = row.workerBargainingUnitId;
            const cardcheckBU = row.cardcheckBargainingUnitId;
            let issueType = null;
            if (!hasSignedCardcheck) {
              issueType = "No Signed Cardcheck";
            } else if (workerBU !== cardcheckBU) {
              issueType = "Bargaining Unit Mismatch";
            }
            if (issueType) {
              records.push({
                workerId: row.workerId,
                siriusId: row.siriusId,
                displayName: row.displayName || "",
                employerName: row.employerName || "No Home Employer",
                workerBargainingUnit: workerBU ? buMap.get(workerBU) || "Unknown" : "None",
                cardcheckBargainingUnit: hasSignedCardcheck ? cardcheckBU ? buMap.get(cardcheckBU) || "Unknown" : "None" : "N/A",
                issueType
              });
            }
          }
          if (onProgress) {
            onProgress({
              processed: records.length,
              total: records.length
            });
          }
          return records;
        });
      }
    };
  }
});

// server/plugins/wizards/plugins/report-btu-workers-invalid-cardcheck.ts
var report7, reportBtuWorkersInvalidCardcheckPlugin;
var init_report_btu_workers_invalid_cardcheck2 = __esm({
  "server/plugins/wizards/plugins/report-btu-workers-invalid-cardcheck.ts"() {
    "use strict";
    init_registry();
    init_report_btu_workers_invalid_cardcheck();
    init_report_steps();
    report7 = new ReportBTUWorkersInvalidCardcheck();
    reportBtuWorkersInvalidCardcheckPlugin = {
      id: "report_btu_workers_invalid_cardcheck",
      name: "BTU Workers with Invalid Cardcheck",
      description: "List workers whose cardcheck answers no longer satisfy the selected cardcheck definition",
      requiredPolicy: "admin",
      requiredComponent: "sitespecific.btu",
      category: "Workers",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [
        {
          id: "inputs",
          name: "Inputs",
          description: "Pick a cardcheck definition (and optionally an employer) to check workers against.",
          // Custom UI (cardcheck-definition + employer pickers). No `schema` so
          // StepBody renders the InputsForm escape hatch instead of SchemaForm.
          kind: "custom",
          component: "InputsForm",
          getState: (wizard) => {
            const config = wizard.data?.config || {};
            return config.filters?.cardcheckDefinitionId ? "completed" : "pending";
          },
          submit: (ctx) => {
            const input = ctx.input || {};
            return {
              data: {
                config: {
                  filters: {
                    cardcheckDefinitionId: input.filters?.cardcheckDefinitionId || void 0,
                    employerId: input.filters?.employerId || void 0
                  }
                }
              }
            };
          }
        },
        buildReportRunStep(report7, (wizard) => {
          const config = wizard.data?.config || {};
          return {
            filters: {
              cardcheckDefinitionId: config.filters?.cardcheckDefinitionId,
              employerId: config.filters?.employerId
            }
          };
        }),
        buildReportResultsStep()
      ]
    };
    registerWizardPlugin(reportBtuWorkersInvalidCardcheckPlugin);
  }
});

// server/plugins/wizards/engine/types/report_edls_soop.ts
var ReportEdlsSoop;
var init_report_edls_soop = __esm({
  "server/plugins/wizards/engine/types/report_edls_soop.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_date();
    ReportEdlsSoop = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_edls_soop";
        this.displayName = "EDLS Scheduled Out of Population";
        this.description = "Future sheet assignments whose worker is no longer in the EDLS scheduling population";
        this.category = "EDLS";
        this.requiredComponent = "edls";
      }
      getPrimaryKeyField() {
        return "assignmentId";
      }
      /**
       * Columns computed at run time: the static columns plus one column per
       * worker-ID type flagged "show on lists" (same set the workers list
       * shows), inserted where the old Sirius ID column used to be (before
       * the Worker column), in the types' configured sequence order.
       */
      async getRuntimeColumns() {
        const base = this.getColumns();
        const idTypes = await storage.workerIds.getShowOnListsIdTypes();
        const idColumns = idTypes.map((t) => ({
          id: `workerIdType_${t.id}`,
          header: t.name,
          type: "string",
          width: 120
        }));
        const workerIdx = base.findIndex((c) => c.id === "workerLink");
        const insertAt = workerIdx === -1 ? base.length : workerIdx;
        return [...base.slice(0, insertAt), ...idColumns, ...base.slice(insertAt)];
      }
      getColumns() {
        return [
          {
            id: "sheetLink",
            header: "Sheet",
            type: "link",
            width: 200
          },
          {
            id: "sheetYmd",
            header: "Sheet Date",
            type: "date",
            width: 120
          },
          {
            id: "workerLink",
            header: "Worker",
            type: "link",
            width: 200
          },
          {
            id: "startTime",
            header: "Start Time",
            type: "string",
            width: 100
          },
          {
            id: "taskName",
            header: "Task",
            type: "string",
            width: 160
          },
          {
            id: "departmentName",
            header: "Department",
            type: "string",
            width: 160
          },
          {
            id: "supervisorName",
            header: "Supervisor",
            type: "string",
            width: 160
          }
        ];
      }
      async fetchRecords(_config, _batchSize = 100, onProgress) {
        const rows = await storage.edlsAssignments.getFutureOutOfPopulationAssignments(getTodayYmd());
        const uniqueWorkerIds = Array.from(new Set(rows.map((r) => r.workerId)));
        const idValues = await storage.workerIds.getWorkerIdsForListByWorkerIds(uniqueWorkerIds);
        const idValueMap = /* @__PURE__ */ new Map();
        idValues.sort((a, b) => a.value.localeCompare(b.value));
        for (const item of idValues) {
          const colId = `workerIdType_${item.typeId}`;
          let perWorker = idValueMap.get(item.workerId);
          if (!perWorker) {
            perWorker = {};
            idValueMap.set(item.workerId, perWorker);
          }
          perWorker[colId] = perWorker[colId] ? `${perWorker[colId]}, ${item.value}` : item.value;
        }
        const records = rows.map((row) => ({
          assignmentId: row.assignmentId,
          sheetId: row.sheetId,
          sheetLink: {
            url: `/edls/sheet/${row.sheetId}`,
            label: row.sheetTitle || "View Sheet"
          },
          sheetYmd: row.sheetYmd,
          workerId: row.workerId,
          ...idValueMap.get(row.workerId) ?? {},
          workerLink: {
            url: `/workers/${row.workerId}`,
            label: row.displayName || "View Worker"
          },
          startTime: row.startTime,
          taskName: row.taskName,
          departmentName: row.departmentName,
          supervisorName: row.supervisorName
        }));
        if (onProgress) {
          onProgress({ processed: records.length, total: records.length });
        }
        return records;
      }
    };
  }
});

// server/plugins/wizards/plugins/report-edls-soop.ts
var report8, reportEdlsSoopPlugin;
var init_report_edls_soop2 = __esm({
  "server/plugins/wizards/plugins/report-edls-soop.ts"() {
    "use strict";
    init_registry();
    init_report_edls_soop();
    report8 = new ReportEdlsSoop();
    reportEdlsSoopPlugin = {
      id: "report_edls_soop",
      name: "EDLS Scheduled Out of Population",
      description: "Lists future (today and later) sheet assignments whose worker is no longer in the EDLS scheduling population",
      requiredComponent: "edls",
      requiredPolicy: "edls.reader",
      category: "EDLS",
      isReport: true,
      steps: [
        {
          id: "run",
          name: "Run",
          description: "Execute the report and generate results",
          kind: "run",
          component: "RunView",
          getState: (wizard) => {
            const data = wizard.data || {};
            const status = data.progress?.run?.status;
            if (status === "completed") return "completed";
            if (status === "failed") return "failed";
            if (status === "in_progress") return "in_progress";
            return "pending";
          },
          run: async (ctx) => {
            const columns = await report8.getRuntimeColumns();
            const pkField = report8.getPrimaryKeyField();
            const records = await report8.fetchRecords({}, 100, (p) => {
              const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
              void ctx.reportProgress(pct);
            });
            await ctx.storage.wizards.deleteReportData(ctx.wizardId);
            for (const record of records) {
              const pk = String(record[pkField]);
              await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, record);
            }
            return {
              status: "completed",
              data: {
                reportMeta: {
                  generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
                  recordCount: records.length,
                  columns,
                  primaryKeyField: pkField
                },
                recordCount: records.length
              }
            };
          }
        },
        {
          id: "results",
          name: "Results",
          description: "View and download report results",
          kind: "results",
          component: "ResultsTable",
          getState: (wizard) => {
            const data = wizard.data || {};
            return data.reportMeta ? "completed" : "pending";
          }
        }
      ]
    };
    registerWizardPlugin(reportEdlsSoopPlugin);
  }
});

// server/plugins/wizards/engine/types/report_edls_scheduled_too_soon.ts
import { sql as sql4 } from "drizzle-orm";
var ReportEdlsScheduledTooSoon;
var init_report_edls_scheduled_too_soon = __esm({
  "server/plugins/wizards/engine/types/report_edls_scheduled_too_soon.ts"() {
    "use strict";
    init_report();
    init_storage();
    init_date();
    ReportEdlsScheduledTooSoon = class extends WizardReport {
      constructor() {
        super(...arguments);
        this.name = "report_edls_scheduled_too_soon";
        this.displayName = "EDLS Scheduled Too Soon";
        this.description = "Workers whose consecutive EDLS shift start times are closer together than a minimum gap";
        this.category = "EDLS";
        this.requiredComponent = "edls";
      }
      getPrimaryKeyField() {
        return "pairKey";
      }
      /**
       * Columns computed at run time: the static columns plus one column per
       * worker-ID type flagged "show on lists", inserted before the Worker
       * column (same convention as the SOOP report).
       */
      async getRuntimeColumns() {
        const base = this.getColumns();
        const idTypes = await storage.workerIds.getShowOnListsIdTypes();
        const idColumns = idTypes.map((t) => ({
          id: `workerIdType_${t.id}`,
          header: t.name,
          type: "string",
          width: 120
        }));
        const workerIdx = base.findIndex((c) => c.id === "workerLink");
        const insertAt = workerIdx === -1 ? base.length : workerIdx;
        return [...base.slice(0, insertAt), ...idColumns, ...base.slice(insertAt)];
      }
      getColumns() {
        return [
          {
            id: "workerLink",
            header: "Worker",
            type: "link",
            width: 200
          },
          {
            id: "firstSheetLink",
            header: "First Sheet",
            type: "link",
            width: 200
          },
          {
            id: "firstSheetYmd",
            header: "First Sheet Date",
            type: "date",
            width: 120
          },
          {
            id: "firstStartTime",
            header: "First Start Time",
            type: "string",
            width: 100
          },
          {
            id: "nextSheetLink",
            header: "Next Sheet",
            type: "link",
            width: 200
          },
          {
            id: "nextSheetYmd",
            header: "Next Sheet Date",
            type: "date",
            width: 120
          },
          {
            id: "nextStartTime",
            header: "Next Start Time",
            type: "string",
            width: 100
          },
          {
            id: "hoursBetween",
            header: "Hours Between Starts",
            type: "number",
            width: 140
          },
          {
            id: "firstTaskName",
            header: "First Task",
            type: "string",
            width: 160
          },
          {
            id: "nextTaskName",
            header: "Next Task",
            type: "string",
            width: 160
          },
          {
            id: "departmentName",
            header: "Department",
            type: "string",
            width: 160
          }
        ];
      }
      async fetchRecords(config, _batchSize = 100, onProgress) {
        const minHours = typeof config.minHours === "number" && !isNaN(config.minHours) ? config.minHours : 24;
        const startDate = config.startDate || getTodayYmd();
        const endDate = config.endDate || addDaysYmd(startDate, 10);
        const marginDays = Math.max(14, Math.ceil(minHours / 24) + 1);
        const fetchFrom = addDaysYmd(startDate, -marginDays);
        const fetchTo = addDaysYmd(endDate, marginDays);
        const rows = await storage.readOnly.query(async (db2) => {
          const result = await db2.execute(sql4`
        SELECT
          ea.id as "assignmentId",
          es.id as "sheetId",
          es.title as "sheetTitle",
          es.ymd::text as "sheetYmd",
          w.id as "workerId",
          c.display_name as "displayName",
          COALESCE(NULLIF(ea.data->>'startTime', ''), ec.start_time::text) as "startTime",
          t.name as "taskName",
          d.name as "departmentName"
        FROM edls_assignments ea
        INNER JOIN edls_crews ec ON ea.crew_id = ec.id
        INNER JOIN edls_sheets es ON ec.sheet_id = es.id
        INNER JOIN workers w ON ea.worker_id = w.id
        INNER JOIN contacts c ON w.contact_id = c.id
        LEFT JOIN options_edls_tasks t ON ec.task_id = t.id
        LEFT JOIN options_department d ON es.department_id = d.id
        WHERE es.status != 'trash'
          AND es.ymd >= ${fetchFrom}
          AND es.ymd <= ${fetchTo}
        ORDER BY w.id ASC, es.ymd ASC, COALESCE(NULLIF(ea.data->>'startTime', ''), ec.start_time::text) ASC
      `);
          return result.rows;
        });
        const byWorker = /* @__PURE__ */ new Map();
        for (const row of rows) {
          if (!row.startTime || isNaN(this.toEpochMs(row.sheetYmd, row.startTime))) {
            continue;
          }
          let list = byWorker.get(row.workerId);
          if (!list) {
            list = [];
            byWorker.set(row.workerId, list);
          }
          list.push(row);
        }
        const inRange = (ymd) => ymd >= startDate && ymd <= endDate;
        const pairs = [];
        byWorker.forEach((list) => {
          list.sort((a, b) => {
            const ta = this.toEpochMs(a.sheetYmd, a.startTime);
            const tb = this.toEpochMs(b.sheetYmd, b.startTime);
            return ta - tb;
          });
          for (let i = 0; i < list.length - 1; i++) {
            const first = list[i];
            const next = list[i + 1];
            if (!inRange(first.sheetYmd) && !inRange(next.sheetYmd)) continue;
            const gapMs = this.toEpochMs(next.sheetYmd, next.startTime) - this.toEpochMs(first.sheetYmd, first.startTime);
            const gapHours = gapMs / (1e3 * 60 * 60);
            if (gapHours < minHours) {
              pairs.push({ first, next, gapHours: Math.round(gapHours * 100) / 100 });
            }
          }
        });
        pairs.sort((a, b) => {
          if (a.first.sheetYmd !== b.first.sheetYmd) {
            return a.first.sheetYmd.localeCompare(b.first.sheetYmd);
          }
          return (a.first.displayName || "").localeCompare(b.first.displayName || "");
        });
        const uniqueWorkerIds = Array.from(new Set(pairs.map((p) => p.first.workerId)));
        const idValues = await storage.workerIds.getWorkerIdsForListByWorkerIds(uniqueWorkerIds);
        const idValueMap = /* @__PURE__ */ new Map();
        idValues.sort((a, b) => a.value.localeCompare(b.value));
        for (const item of idValues) {
          const colId = `workerIdType_${item.typeId}`;
          let perWorker = idValueMap.get(item.workerId);
          if (!perWorker) {
            perWorker = {};
            idValueMap.set(item.workerId, perWorker);
          }
          perWorker[colId] = perWorker[colId] ? `${perWorker[colId]}, ${item.value}` : item.value;
        }
        const records = pairs.map(({ first, next, gapHours }) => ({
          pairKey: `${first.assignmentId}-${next.assignmentId}`,
          workerId: first.workerId,
          ...idValueMap.get(first.workerId) ?? {},
          workerLink: {
            url: `/workers/${first.workerId}`,
            label: first.displayName || "View Worker"
          },
          firstSheetLink: {
            url: `/edls/sheet/${first.sheetId}`,
            label: first.sheetTitle || "View Sheet"
          },
          firstSheetYmd: first.sheetYmd,
          firstStartTime: first.startTime,
          nextSheetLink: {
            url: `/edls/sheet/${next.sheetId}`,
            label: next.sheetTitle || "View Sheet"
          },
          nextSheetYmd: next.sheetYmd,
          nextStartTime: next.startTime,
          hoursBetween: gapHours,
          firstTaskName: first.taskName,
          nextTaskName: next.taskName,
          departmentName: first.departmentName
        }));
        if (onProgress) {
          onProgress({ processed: records.length, total: records.length });
        }
        return records;
      }
      /** Combine a YYYY-MM-DD date and HH:MM[:SS] time into epoch ms (local). */
      toEpochMs(ymd, time) {
        const normalized = /^\d{1,2}:\d{2}(:\d{2})?$/.test(time.trim()) ? time.trim() : "";
        if (!normalized) return NaN;
        return (/* @__PURE__ */ new Date(`${ymd}T${normalized.length === 5 ? normalized + ":00" : normalized}`)).getTime();
      }
    };
  }
});

// server/plugins/wizards/plugins/report-edls-scheduled-too-soon.ts
function readConfig2(wizard) {
  const data = wizard.data || {};
  const config = data.config || {};
  return {
    minHours: typeof config.minHours === "number" ? config.minHours : void 0,
    startDate: config.startDate || void 0,
    endDate: config.endDate || void 0
  };
}
var report9, reportEdlsScheduledTooSoonPlugin;
var init_report_edls_scheduled_too_soon2 = __esm({
  "server/plugins/wizards/plugins/report-edls-scheduled-too-soon.ts"() {
    "use strict";
    init_registry();
    init_report_edls_scheduled_too_soon();
    report9 = new ReportEdlsScheduledTooSoon();
    reportEdlsScheduledTooSoonPlugin = {
      id: "report_edls_scheduled_too_soon",
      name: "EDLS Scheduled Too Soon",
      description: "Finds workers whose consecutive EDLS shift start times are closer together than a minimum gap (default 24 hours)",
      requiredComponent: "edls",
      requiredPolicy: "edls.reader",
      category: "EDLS",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [
        {
          id: "inputs",
          name: "Settings",
          description: "Configure the minimum gap and date range",
          kind: "form",
          // Bespoke client form (registry key "InputsForm"): same as the
          // generic SchemaFormStep but re-defaults endDate to startDate + 10
          // days whenever the start date changes.
          component: "InputsForm",
          schema: {
            type: "object",
            properties: {
              minHours: {
                type: "number",
                title: "Minimum hours between shift starts",
                description: "Pairs of consecutive shifts starting closer together than this are reported.",
                default: 24
              },
              startDate: {
                type: "string",
                format: "date",
                title: "Start date",
                description: "Earliest shift date to include. Leave blank for today."
              },
              endDate: {
                type: "string",
                format: "date",
                title: "End date",
                description: "Latest shift date to include. Leave blank for 10 days after the start date."
              }
            }
          },
          // All fields have server-side defaults, so this step is always satisfiable.
          getState: () => "completed",
          submit: (ctx) => {
            const { minHours, startDate, endDate } = ctx.input;
            return {
              data: {
                config: {
                  minHours: typeof minHours === "number" && !isNaN(minHours) ? minHours : void 0,
                  startDate: startDate || void 0,
                  endDate: endDate || void 0
                }
              }
            };
          }
        },
        {
          id: "run",
          name: "Run",
          description: "Execute the report and generate results",
          kind: "run",
          component: "RunView",
          getState: (wizard) => {
            const data = wizard.data || {};
            const status = data.progress?.run?.status;
            if (status === "completed") return "completed";
            if (status === "failed") return "failed";
            if (status === "in_progress") return "in_progress";
            return "pending";
          },
          run: async (ctx) => {
            const config = readConfig2(ctx.wizard);
            const columns = await report9.getRuntimeColumns();
            const pkField = report9.getPrimaryKeyField();
            const records = await report9.fetchRecords(config, 100, (p) => {
              const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
              void ctx.reportProgress(pct);
            });
            await ctx.storage.wizards.deleteReportData(ctx.wizardId);
            for (const record of records) {
              const pk = String(record[pkField]);
              await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, record);
            }
            return {
              status: "completed",
              data: {
                reportMeta: {
                  generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
                  recordCount: records.length,
                  columns,
                  primaryKeyField: pkField
                },
                recordCount: records.length
              }
            };
          }
        },
        {
          id: "results",
          name: "Results",
          description: "View and download report results",
          kind: "results",
          component: "ResultsTable",
          getState: (wizard) => {
            const data = wizard.data || {};
            return data.reportMeta ? "completed" : "pending";
          }
        }
      ]
    };
    registerWizardPlugin(reportEdlsScheduledTooSoonPlugin);
  }
});

// server/plugins/wizards/engine/feed.ts
import { parse as parseCSV } from "csv-parse/sync";
import { stringify as stringifyCSV } from "csv-stringify/sync";
import * as XLSX from "xlsx";
function filterEmptyColumns(rows) {
  if (rows.length === 0) return rows;
  const maxCols = Math.max(...rows.map((row) => row.length));
  const nonEmptyColIndices = [];
  for (let colIdx = 0; colIdx < maxCols; colIdx++) {
    const hasData = rows.some((row) => {
      const cell = row[colIdx];
      return cell !== null && cell !== void 0 && cell !== "";
    });
    if (hasData) {
      nonEmptyColIndices.push(colIdx);
    }
  }
  return rows.map((row) => nonEmptyColIndices.map((colIdx) => row[colIdx] ?? ""));
}
function isOldMappingFormat(mapping) {
  const keys = Object.keys(mapping);
  return keys.length > 0 && keys.every((k) => k.startsWith("col_"));
}
function normalizeColumnMapping(mapping) {
  if (isOldMappingFormat(mapping)) {
    return mapping;
  }
  const converted = {};
  Object.entries(mapping).forEach(([fieldId, colKey]) => {
    if (colKey && colKey !== "_unmapped") {
      converted[colKey] = fieldId;
    }
  });
  return converted;
}
function validateMappingDuplicates(rawMapping) {
  if (isOldMappingFormat(rawMapping)) {
    const fieldIds = Object.values(rawMapping).filter((id) => id && id !== "_unmapped");
    const duplicates = fieldIds.filter((id, index) => fieldIds.indexOf(id) !== index);
    if (duplicates.length > 0) {
      const uniqueDuplicates = Array.from(new Set(duplicates));
      throw new Error(`Column mapping contains duplicate field assignments: ${uniqueDuplicates.join(", ")}. Please return to the Map step and ensure each field is mapped only once.`);
    }
  } else {
    const colKeys = Object.values(rawMapping).filter((v) => v && v !== "_unmapped");
    const duplicates = colKeys.filter((col, index) => colKeys.indexOf(col) !== index);
    if (duplicates.length > 0) {
      throw new Error(`Column mapping contains duplicate column assignments. The same file column has been mapped to multiple fields. Please return to the Map step and fix the duplicates.`);
    }
  }
}
function createMonthlyDateRange(year, month) {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0, 23, 59, 59, 999);
  return { start, end };
}
function getCurrentMonth() {
  const now = /* @__PURE__ */ new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1
  };
}
var FeedWizard;
var init_feed = __esm({
  "server/plugins/wizards/engine/feed.ts"() {
    "use strict";
    init_base();
    init_storage();
    init_files();
    FeedWizard = class extends BaseWizard {
      constructor() {
        super(...arguments);
        this.isFeed = true;
      }
      /**
       * Validate a single row of data
       * Override in subclasses to implement specific validation logic
       * @param row The data row as a key-value object (after column mapping)
       * @param rowIndex The row number (0-based, excluding headers if present)
       * @param mode The feed mode ('create' or 'update')
       * @returns Array of validation errors for this row
       */
      async validateRow(row, rowIndex, mode) {
        const errors = [];
        const fields = this.getFields?.() || [];
        for (const field of fields) {
          const value = row[field.id];
          const isEmpty = value === null || value === void 0 || value === "";
          const isRequired = field.required || mode === "create" && field.requiredForCreate || mode === "update" && field.requiredForUpdate;
          if (isRequired && isEmpty) {
            errors.push({
              rowIndex,
              field: field.id,
              message: `${field.name} is required`,
              value
            });
            continue;
          }
          if (isEmpty) continue;
          if (field.type === "number" && isNaN(Number(value))) {
            errors.push({
              rowIndex,
              field: field.id,
              message: `${field.name} must be a number`,
              value
            });
            continue;
          }
          if (field.format === "ssn") {
            const { parseSSN, validateSSN: validateSSN2 } = await import("./ssn-HICVBTY2.js");
            try {
              const parsed = parseSSN(String(value));
              const validation = validateSSN2(parsed);
              if (!validation.valid) {
                errors.push({
                  rowIndex,
                  field: field.id,
                  message: validation.error || "Invalid SSN",
                  value
                });
              } else {
                row[field.id] = parsed;
              }
            } catch (error) {
              errors.push({
                rowIndex,
                field: field.id,
                message: error instanceof Error ? error.message : "Invalid SSN format",
                value
              });
            }
          }
          if (field.maxLength && String(value).length > field.maxLength) {
            errors.push({
              rowIndex,
              field: field.id,
              message: `${field.name} exceeds maximum length of ${field.maxLength}`,
              value: String(value).substring(0, 20) + "..."
            });
          }
          if (field.pattern && !field.format) {
            const regex = new RegExp(field.pattern);
            if (!regex.test(String(value))) {
              errors.push({
                rowIndex,
                field: field.id,
                message: `${field.name} does not match required pattern`,
                value
              });
            }
          }
        }
        return errors;
      }
      /**
       * Process validation in batches with progress tracking
       * @param wizardId The wizard instance ID
       * @param batchSize Number of rows to process per batch (default: 100)
       * @param onProgress Callback for progress updates
       * @returns Validation results
       */
      async validateFeedData(wizardId, batchSize = 100, onProgress) {
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          throw new Error("Wizard not found");
        }
        const wizardData = wizard.data;
        const fileId = wizardData?.uploadedFileId;
        const rawColumnMapping = wizardData?.columnMapping || {};
        validateMappingDuplicates(rawColumnMapping);
        const columnMapping = normalizeColumnMapping(rawColumnMapping);
        const hasHeaders = wizardData?.hasHeaders ?? true;
        const mode = wizardData?.mode || "create";
        if (!fileId) {
          throw new Error("No uploaded file found");
        }
        const file = await storage.files.getById(fileId);
        if (!file) {
          throw new Error("File not found");
        }
        const buffer = await fileSystemService.download(file.fileSystemId, file.storagePath);
        let rawRows = [];
        if (file.mimeType === "text/csv") {
          rawRows = parseCSV(buffer, {
            columns: false,
            skip_empty_lines: true,
            relax_column_count: true
          });
        } else if (file.mimeType?.includes("spreadsheet") || file.mimeType?.includes("excel")) {
          const workbook = XLSX.read(buffer, { type: "buffer" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
        } else {
          throw new Error("Unsupported file type");
        }
        rawRows = filterEmptyColumns(rawRows);
        const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;
        const mappedRows = dataRows.map((row) => {
          const mapped = {};
          Object.entries(columnMapping).forEach(([sourceCol, fieldId]) => {
            if (fieldId && fieldId !== "_unmapped") {
              const colIndex = parseInt(sourceCol.replace("col_", ""));
              mapped[fieldId] = row[colIndex];
            }
          });
          return mapped;
        });
        const totalRows = mappedRows.length;
        let validRows = 0;
        let invalidRows = 0;
        const allErrors = [];
        const errorCounts = {};
        const errorLimitPerType = 12;
        for (let i = 0; i < totalRows; i += batchSize) {
          const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
          for (let j = 0; j < batch.length; j++) {
            const rowIndex = i + j;
            const row = batch[j];
            const rowErrors = await this.validateRow(row, rowIndex, mode);
            if (rowErrors.length === 0) {
              validRows++;
            } else {
              invalidRows++;
              for (const error of rowErrors) {
                const errorKey = `${error.field}:${error.message}`;
                errorCounts[errorKey] = (errorCounts[errorKey] || 0) + 1;
                if (errorCounts[errorKey] <= errorLimitPerType) {
                  allErrors.push(error);
                }
              }
            }
          }
          if (onProgress) {
            onProgress({
              processed: Math.min(i + batchSize, totalRows),
              total: totalRows,
              validRows,
              invalidRows
            });
          }
        }
        const errorSummary = {};
        for (const error of allErrors) {
          const key = `${error.field}: ${error.message}`;
          errorSummary[key] = (errorSummary[key] || 0) + 1;
        }
        const results = {
          totalRows,
          validRows,
          invalidRows,
          errors: allErrors,
          errorSummary,
          completedAt: /* @__PURE__ */ new Date()
        };
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            validationResults: results
          }
        });
        return results;
      }
      /**
       * Parse various date formats and convert to YYYY-MM-DD
       * Handles: string dates (M/D/YYYY, MM/DD/YYYY, YYYY-MM-DD, etc.), 
       * Excel serial numbers (days since 1900-01-01), and Date objects
       */
      parseDate(dateValue) {
        if (dateValue === null || dateValue === void 0) {
          return null;
        }
        if (dateValue instanceof Date) {
          if (isNaN(dateValue.getTime())) {
            throw new Error(`Invalid date value`);
          }
          const year2 = dateValue.getFullYear();
          const month2 = String(dateValue.getMonth() + 1).padStart(2, "0");
          const day2 = String(dateValue.getDate()).padStart(2, "0");
          return `${year2}-${month2}-${day2}`;
        }
        if (typeof dateValue === "number" || typeof dateValue === "string" && /^\d+(\.\d+)?$/.test(dateValue.trim())) {
          const serial = typeof dateValue === "number" ? dateValue : parseFloat(dateValue);
          if (serial >= 1 && serial <= 73050) {
            const excelEpoch = new Date(Date.UTC(1899, 11, 30));
            const adjustedSerial = serial > 60 ? serial - 1 : serial;
            const parsed2 = new Date(excelEpoch.getTime() + adjustedSerial * 24 * 60 * 60 * 1e3);
            if (!isNaN(parsed2.getTime())) {
              const year2 = parsed2.getUTCFullYear();
              const month2 = String(parsed2.getUTCMonth() + 1).padStart(2, "0");
              const day2 = String(parsed2.getUTCDate()).padStart(2, "0");
              return `${year2}-${month2}-${day2}`;
            }
          }
        }
        if (typeof dateValue !== "string") {
          throw new Error(`Invalid date format: ${dateValue}. Expected string, number, or Date.`);
        }
        const trimmed = dateValue.trim();
        if (trimmed === "") {
          return null;
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
          return trimmed;
        }
        let parsed = null;
        const mdyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (mdyMatch) {
          const [, month2, day2, year2] = mdyMatch;
          parsed = new Date(parseInt(year2), parseInt(month2) - 1, parseInt(day2));
        }
        const mdyDashMatch = trimmed.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
        if (mdyDashMatch) {
          const [, month2, day2, year2] = mdyDashMatch;
          parsed = new Date(parseInt(year2), parseInt(month2) - 1, parseInt(day2));
        }
        const ymdMatch = trimmed.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
        if (ymdMatch) {
          const [, year2, month2, day2] = ymdMatch;
          parsed = new Date(parseInt(year2), parseInt(month2) - 1, parseInt(day2));
        }
        if (!parsed || isNaN(parsed.getTime())) {
          throw new Error(`Invalid date format: ${dateValue}. Supported formats: M/D/YYYY, MM/DD/YYYY, YYYY-MM-DD, or Excel serial number`);
        }
        const year = parsed.getFullYear();
        const month = String(parsed.getMonth() + 1).padStart(2, "0");
        const day = String(parsed.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
      }
      /**
       * Process validated feed data to create/update workers
       * @param wizardId The wizard instance ID
       * @param batchSize Number of rows to process per batch (default: 100)
       * @param onProgress Callback for progress updates
       * @returns Processing results
       */
      async processFeedData(wizardId, batchSize = 100, onProgress) {
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          throw new Error("Wizard not found");
        }
        const wizardData = wizard.data;
        const fileId = wizardData?.uploadedFileId;
        const rawColumnMapping = wizardData?.columnMapping || {};
        validateMappingDuplicates(rawColumnMapping);
        const columnMapping = normalizeColumnMapping(rawColumnMapping);
        const hasHeaders = wizardData?.hasHeaders ?? true;
        const mode = wizardData?.mode || "create";
        const validationResults = wizardData?.validationResults;
        if (!validationResults) {
          throw new Error("No validation results found. Please validate the data first.");
        }
        if (!fileId) {
          throw new Error("No uploaded file found");
        }
        const file = await storage.files.getById(fileId);
        if (!file) {
          throw new Error("File not found");
        }
        const buffer = await fileSystemService.download(file.fileSystemId, file.storagePath);
        let rawRows = [];
        if (file.mimeType === "text/csv") {
          rawRows = parseCSV(buffer, {
            columns: false,
            skip_empty_lines: true,
            relax_column_count: true
          });
        } else if (file.mimeType?.includes("spreadsheet") || file.mimeType?.includes("excel")) {
          const workbook = XLSX.read(buffer, { type: "buffer" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
        } else {
          throw new Error("Unsupported file type");
        }
        rawRows = filterEmptyColumns(rawRows);
        const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;
        const mappedRows = dataRows.map((row) => {
          const mapped = {};
          Object.entries(columnMapping).forEach(([sourceCol, fieldId]) => {
            if (fieldId && fieldId !== "_unmapped") {
              const colIndex = parseInt(sourceCol.replace("col_", ""));
              mapped[fieldId] = row[colIndex];
            }
          });
          return mapped;
        });
        const totalRows = mappedRows.length;
        let createdCount = 0;
        let updatedCount = 0;
        let failureCount = 0;
        const allErrors = [];
        const rowResults = [];
        const allCreatedBenefits = [];
        for (let i = 0; i < totalRows; i += batchSize) {
          const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
          for (let j = 0; j < batch.length; j++) {
            const rowIndex = i + j;
            const row = batch[j];
            try {
              const rawSSN = row.ssn?.toString().trim();
              const firstName = row.firstName?.toString().trim();
              const lastName = row.lastName?.toString().trim();
              const rawBirthDate = row.dateOfBirth?.toString().trim();
              const { parseSSN } = await import("./ssn-HICVBTY2.js");
              let ssn;
              if (rawSSN) {
                try {
                  ssn = parseSSN(rawSSN);
                } catch (error) {
                  throw new Error(`Invalid SSN format: ${error instanceof Error ? error.message : "Unknown error"}`);
                }
              }
              const birthDate = rawBirthDate ? this.parseDate(rawBirthDate) : null;
              if (mode === "update") {
                if (!ssn) {
                  throw new Error("SSN is required for update mode");
                }
                const existingWorker = await storage.workers.getWorkerBySSN(ssn);
                if (!existingWorker) {
                  throw new Error(`No worker found with SSN ${ssn}`);
                }
                if (firstName || lastName) {
                  await storage.workers.updateWorkerContactNameComponents(existingWorker.id, {
                    given: firstName || void 0,
                    family: lastName || void 0
                  });
                }
                if (birthDate) {
                  await storage.workers.updateWorkerContactBirthDate(existingWorker.id, birthDate);
                }
                let hoursProcessed = true;
                let hoursError;
                let contactInfoProcessed = true;
                let contactInfoError;
                let benefitsCreated = 0;
                let benefitsSkipped = 0;
                let benefitsErrors = [];
                if (typeof this.processWorkerHours === "function") {
                  try {
                    await this.processWorkerHours(existingWorker.id, row, wizard);
                  } catch (err) {
                    hoursProcessed = false;
                    hoursError = err.message || "Hours processing failed";
                  }
                }
                if (typeof this.processWorkerContactInfo === "function") {
                  try {
                    await this.processWorkerContactInfo(existingWorker.id, row);
                  } catch (err) {
                    contactInfoProcessed = false;
                    contactInfoError = err.message || "Contact info processing failed";
                  }
                }
                if (typeof this.processWorkerBenefits === "function") {
                  try {
                    const benefitResult = await this.processWorkerBenefits(existingWorker.id, row, wizard);
                    benefitsCreated = benefitResult.created || 0;
                    benefitsSkipped = benefitResult.skipped || 0;
                    benefitsErrors = benefitResult.errors || [];
                    if (benefitResult.createdBenefits) {
                      allCreatedBenefits.push(...benefitResult.createdBenefits);
                    }
                  } catch (err) {
                    benefitsErrors.push(err.message || "Benefits processing failed");
                  }
                }
                updatedCount++;
                const processingIssues = [];
                if (!hoursProcessed) processingIssues.push(`hours: ${hoursError}`);
                if (!contactInfoProcessed) processingIssues.push(`contact info: ${contactInfoError}`);
                if (benefitsErrors.length > 0) processingIssues.push(`benefits: ${benefitsErrors.join(", ")}`);
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: processingIssues.length === 0 ? "Worker updated" : `Worker updated (issues: ${processingIssues.join("; ")})`
                });
                if (onProgress) {
                  onProgress({
                    processed: rowIndex + 1,
                    total: totalRows,
                    createdCount,
                    updatedCount,
                    successCount: createdCount + updatedCount,
                    failureCount,
                    currentRow: { index: rowIndex, status: "success" }
                  });
                }
              } else {
                if (!ssn) {
                  throw new Error("SSN is required for all workers in the feed");
                }
                if (!firstName && !lastName) {
                  throw new Error("First name or last name is required");
                }
                let workerId;
                let isNewWorker = false;
                const existingWorker = await storage.workers.getWorkerBySSN(ssn);
                if (existingWorker) {
                  workerId = existingWorker.id;
                } else {
                  const fullName = [firstName, lastName].filter(Boolean).join(" ");
                  const newWorker = await storage.workers.createWorker(fullName);
                  workerId = newWorker.id;
                  await storage.workers.updateWorkerSSN(workerId, ssn);
                  isNewWorker = true;
                }
                if (firstName || lastName) {
                  await storage.workers.updateWorkerContactNameComponents(workerId, {
                    given: firstName || void 0,
                    family: lastName || void 0
                  });
                }
                if (birthDate) {
                  await storage.workers.updateWorkerContactBirthDate(workerId, birthDate);
                }
                let hoursProcessed = true;
                let hoursError;
                let contactInfoProcessed = true;
                let contactInfoError;
                let benefitsCreated = 0;
                let benefitsSkipped = 0;
                let benefitsErrors = [];
                if (typeof this.processWorkerHours === "function") {
                  try {
                    await this.processWorkerHours(workerId, row, wizard);
                  } catch (err) {
                    hoursProcessed = false;
                    hoursError = err.message || "Hours processing failed";
                  }
                }
                if (typeof this.processWorkerContactInfo === "function") {
                  try {
                    await this.processWorkerContactInfo(workerId, row);
                  } catch (err) {
                    contactInfoProcessed = false;
                    contactInfoError = err.message || "Contact info processing failed";
                  }
                }
                if (typeof this.processWorkerBenefits === "function") {
                  try {
                    const benefitResult = await this.processWorkerBenefits(workerId, row, wizard);
                    benefitsCreated = benefitResult.created || 0;
                    benefitsSkipped = benefitResult.skipped || 0;
                    benefitsErrors = benefitResult.errors || [];
                    if (benefitResult.createdBenefits) {
                      allCreatedBenefits.push(...benefitResult.createdBenefits);
                    }
                  } catch (err) {
                    benefitsErrors.push(err.message || "Benefits processing failed");
                  }
                }
                if (isNewWorker) {
                  createdCount++;
                } else {
                  updatedCount++;
                }
                const workerAction = isNewWorker ? "created" : "updated";
                const processingIssues = [];
                if (!hoursProcessed) processingIssues.push(`hours: ${hoursError}`);
                if (!contactInfoProcessed) processingIssues.push(`contact info: ${contactInfoError}`);
                if (benefitsErrors.length > 0) processingIssues.push(`benefits: ${benefitsErrors.join(", ")}`);
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: processingIssues.length === 0 ? `Worker ${workerAction}` : `Worker ${workerAction} (issues: ${processingIssues.join("; ")})`
                });
                if (onProgress) {
                  onProgress({
                    processed: rowIndex + 1,
                    total: totalRows,
                    createdCount,
                    updatedCount,
                    successCount: createdCount + updatedCount,
                    failureCount,
                    currentRow: { index: rowIndex, status: "success" }
                  });
                }
              }
            } catch (error) {
              failureCount++;
              const errorMessage = error.message || "Unknown error";
              allErrors.push({
                rowIndex,
                message: errorMessage,
                data: row
              });
              rowResults.push({
                rowIndex,
                status: "error",
                message: errorMessage
              });
              if (onProgress) {
                onProgress({
                  processed: rowIndex + 1,
                  total: totalRows,
                  createdCount,
                  updatedCount,
                  successCount: createdCount + updatedCount,
                  failureCount,
                  currentRow: {
                    index: rowIndex,
                    status: "error",
                    error: errorMessage
                  }
                });
              }
            }
          }
        }
        let resultsFileId;
        try {
          resultsFileId = await this.generateResultsCsv(wizardId, file, rawRows, hasHeaders, rowResults);
        } catch (csvError) {
          console.error("Failed to generate results CSV:", csvError);
        }
        const benefitsSummary = [];
        const benefitCounts = /* @__PURE__ */ new Map();
        for (const benefit of allCreatedBenefits) {
          const existing = benefitCounts.get(benefit.benefitId);
          if (existing) {
            existing.count++;
          } else {
            benefitCounts.set(benefit.benefitId, {
              benefitId: benefit.benefitId,
              benefitName: benefit.benefitName,
              count: 1
            });
          }
        }
        benefitsSummary.push(...Array.from(benefitCounts.values()));
        let chargesSummary;
        if (allCreatedBenefits.length > 0) {
          try {
            const wmbIds = allCreatedBenefits.map((b) => b.wmbId);
            const allLedgerEntries = [];
            for (const wmbId of wmbIds) {
              const entries = await storage.ledger.entries.getByReference("wmb", wmbId);
              allLedgerEntries.push(...entries);
            }
            const totalAmount = allLedgerEntries.reduce((sum, entry) => {
              return sum + parseFloat(entry.amount || "0");
            }, 0);
            chargesSummary = {
              count: allLedgerEntries.length,
              totalAmount: totalAmount.toFixed(2)
            };
          } catch (err) {
            console.error("Failed to query ledger entries for charges summary:", err);
            chargesSummary = { count: 0, totalAmount: "0.00" };
          }
        }
        const results = {
          totalRows,
          createdCount,
          updatedCount,
          successCount: createdCount + updatedCount,
          failureCount,
          errors: allErrors,
          rowResults,
          resultsFileId,
          completedAt: /* @__PURE__ */ new Date(),
          benefitsSummary: benefitsSummary.length > 0 ? benefitsSummary : void 0,
          chargesSummary
        };
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            processResults: results
          }
        });
        return results;
      }
      /**
       * Generate a results CSV file with Status and Message columns
       * @param wizardId The wizard instance ID
       * @param originalFile The original uploaded file
       * @param rawRows The raw rows from the original file
       * @param hasHeaders Whether the file has headers
       * @param rowResults The processing results for each row
       * @returns The file ID of the generated results CSV
       */
      async generateResultsCsv(wizardId, originalFile, rawRows, hasHeaders, rowResults) {
        const resultsMap = /* @__PURE__ */ new Map();
        rowResults.forEach((result) => {
          resultsMap.set(result.rowIndex, result);
        });
        const outputRows = [];
        if (hasHeaders && rawRows.length > 0) {
          const headerRow = rawRows[0];
          outputRows.push([...headerRow, "Status", "Message"]);
        } else {
          if (rawRows.length > 0) {
            const firstRow = rawRows[0];
            const headers = firstRow.map((_, i) => `Column ${i + 1}`);
            outputRows.push([...headers, "Status", "Message"]);
          }
        }
        const dataStartIndex = hasHeaders ? 1 : 0;
        for (let i = dataStartIndex; i < rawRows.length; i++) {
          const dataRowIndex = i - dataStartIndex;
          const originalRow = rawRows[i];
          const result = resultsMap.get(dataRowIndex);
          if (result) {
            outputRows.push([
              ...originalRow,
              result.status === "success" ? "success" : "error",
              result.message
            ]);
          } else {
            outputRows.push([
              ...originalRow,
              "unknown",
              "Not processed"
            ]);
          }
        }
        const csvContent = stringifyCSV(outputRows);
        const csvBuffer = Buffer.from(csvContent, "utf-8");
        const baseName = originalFile.fileName.replace(/\.[^.]+$/, "");
        const timestamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-").split("T")[0];
        const resultsFileName = `${baseName}-results-${timestamp}.csv`;
        const customPath = `wizards/${wizardId}/${Date.now()}_${resultsFileName}`;
        const uploadResult = await fileSystemService.upload({
          fileName: resultsFileName,
          fileContent: csvBuffer,
          mimeType: "text/csv",
          fileSystemId: "private",
          customPath
        });
        const uploadedBy = originalFile.uploadedBy;
        const resultsFile = await storage.files.create({
          fileName: resultsFileName,
          mimeType: "text/csv",
          size: uploadResult.size,
          storagePath: uploadResult.storagePath,
          uploadedBy,
          entityType: "wizard",
          entityId: wizardId,
          fileSystemId: "private"
        });
        return resultsFile.id;
      }
      getSteps() {
        return [
          { id: "upload", name: "Upload", description: "Upload data file" },
          { id: "map", name: "Map", description: "Map columns to fields" },
          { id: "configure", name: "Configure Feed", description: "Set feed parameters and filters" },
          { id: "generate", name: "Generate Data", description: "Generate the feed data" },
          { id: "review", name: "Review Output", description: "Review generated feed" },
          { id: "complete", name: "Complete", description: "Feed generation complete" }
        ];
      }
      getStatuses() {
        return [
          ...createStandardStatuses(),
          { id: "generating", name: "Generating", description: "Feed data is being generated" },
          { id: "ready", name: "Ready", description: "Feed is ready for download" }
        ];
      }
      async generateFeed(config, data) {
        throw new Error("generateFeed must be implemented by subclass");
      }
      async validateConfig(config) {
        const errors = [];
        if (config.dateRange) {
          if (config.dateRange.start > config.dateRange.end) {
            errors.push("Start date must be before end date");
          }
        }
        return {
          valid: errors.length === 0,
          errors: errors.length > 0 ? errors : void 0
        };
      }
      formatOutputFilename(baseName, format = "csv") {
        const timestamp = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
        return `${baseName}_${timestamp}.${format}`;
      }
      async getRecordCount(filters) {
        return 0;
      }
      serializeToCSV(records, headers) {
        if (records.length === 0) return "";
        const allHeaders = headers || Object.keys(records[0]);
        const csvHeaders = allHeaders.join(",");
        const csvRows = records.map((record) => {
          return allHeaders.map((header) => {
            const value = record[header];
            if (value === null || value === void 0) return "";
            if (typeof value === "string" && (value.includes(",") || value.includes('"') || value.includes("\n"))) {
              return `"${value.replace(/"/g, '""')}"`;
            }
            return value;
          }).join(",");
        });
        return [csvHeaders, ...csvRows].join("\n");
      }
      serializeToJSON(records) {
        return JSON.stringify(records, null, 2);
      }
      /**
       * Associate an uploaded file with this wizard instance
       * @param wizardId The wizard instance ID
       * @param fileData File metadata to create
       * @returns The created file record
       */
      async associateFile(wizardId, fileData) {
        const allowedMimeTypes = [
          "text/csv",
          "application/vnd.ms-excel",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ];
        if (fileData.mimeType && !allowedMimeTypes.includes(fileData.mimeType)) {
          throw new Error("Invalid file type. Only CSV and XLSX files are supported.");
        }
        const existingMetadata = typeof fileData.metadata === "object" && fileData.metadata !== null ? fileData.metadata : {};
        const file = await storage.files.create({
          fileName: fileData.fileName,
          storagePath: fileData.storagePath,
          mimeType: fileData.mimeType,
          size: fileData.size,
          uploadedBy: fileData.uploadedBy,
          entityType: fileData.entityType,
          entityId: fileData.entityId,
          fileSystemId: fileData.fileSystemId,
          metadata: {
            ...existingMetadata,
            wizardId
          }
        });
        const wizard = await storage.wizards.getById(wizardId);
        if (wizard) {
          const wizardData = typeof wizard.data === "object" && wizard.data !== null ? wizard.data : {};
          const updatedData = {
            ...wizardData,
            uploadedFileId: file.id
          };
          delete updatedData.columnMapping;
          delete updatedData.hasHeaders;
          delete updatedData.validationResults;
          if (updatedData.progress) {
            delete updatedData.progress.map;
            delete updatedData.progress.validate;
            delete updatedData.progress.process;
            delete updatedData.progress.review;
          }
          await storage.wizards.update(wizardId, {
            data: updatedData
          });
        }
        return file;
      }
      /**
       * Get all files associated with a wizard instance
       * @param wizardId The wizard instance ID
       * @returns Array of file records
       */
      async getAssociatedFiles(wizardId) {
        const allFiles = await storage.files.list();
        return allFiles.filter((file) => {
          const metadata = file.metadata;
          return metadata?.wizardId === wizardId;
        });
      }
      /**
       * Delete a file associated with a wizard instance
       * @param fileId The file ID to delete
       * @param wizardId The wizard instance ID for verification
       */
      async deleteAssociatedFile(fileId, wizardId) {
        const file = await storage.files.getById(fileId);
        if (!file) {
          return false;
        }
        const metadata = file.metadata;
        if (metadata?.wizardId !== wizardId) {
          throw new Error("File is not associated with this wizard");
        }
        const deleted = await storage.files.delete(fileId);
        if (deleted) {
          const wizard = await storage.wizards.getById(wizardId);
          if (wizard) {
            const wizardData = typeof wizard.data === "object" && wizard.data !== null ? wizard.data : {};
            if (wizardData.uploadedFileId === fileId) {
              await storage.wizards.update(wizardId, {
                data: {
                  ...wizardData,
                  uploadedFileId: void 0
                }
              });
            }
          }
        }
        return deleted;
      }
    };
  }
});

// server/storage/sitespecific/btu/worker-import.ts
import { eq as eq7, and as and5, sql as sql5, inArray as inArray3, not } from "drizzle-orm";
function createBtuWorkerImportStorage() {
  const unifiedOptionsStorage3 = createUnifiedOptionsStorage();
  return {
    async ensureBpsEmployeeIdType() {
      const existingTypes = await unifiedOptionsStorage3.list("worker-id-type");
      const existingType = existingTypes.find((t) => t.name === BPS_EMPLOYEE_ID_TYPE_NAME);
      if (existingType) {
        return { id: existingType.id, name: existingType.name };
      }
      const newType = await unifiedOptionsStorage3.create("worker-id-type", {
        name: BPS_EMPLOYEE_ID_TYPE_NAME,
        sequence: 0
      });
      return { id: newType.id, name: newType.name };
    },
    async findWorkerByBpsEmployeeId(bpsEmployeeId) {
      const bpsIdType = await this.ensureBpsEmployeeIdType();
      const [result] = await db.select({
        worker: workers,
        denormEmployerIds: sql5`(SELECT array_agg(wed.employer_id) FROM worker_employment_denorm wed WHERE wed.worker_id = ${workers.id})`
      }).from(workerIds).innerJoin(workers, eq7(workerIds.workerId, workers.id)).where(
        and5(
          eq7(workerIds.typeId, bpsIdType.id),
          eq7(workerIds.value, bpsEmployeeId.trim())
        )
      );
      if (!result) return void 0;
      return { ...result.worker, denormEmployerIds: result.denormEmployerIds };
    },
    async findEmployerMapping(deptId, locationId, jobCode) {
      const trimmedDept = deptId.trim();
      const trimmedLoc = locationId.trim();
      const trimmedJob = jobCode.trim();
      const rawResults = await db.execute(sql5`
        SELECT * FROM sitespecific_btu_employer_map 
        WHERE department_id = ${trimmedDept} 
          AND location_id = ${trimmedLoc} 
          AND job_code = ${trimmedJob}
        LIMIT 1
      `);
      const rawRow = rawResults.rows?.[0];
      if (!rawRow) return null;
      const mapping = {
        id: rawRow.id,
        departmentId: rawRow.department_id,
        departmentTitle: rawRow.department_title,
        locationId: rawRow.location_id,
        locationTitle: rawRow.location_title,
        jobCode: rawRow.job_code,
        jobTitle: rawRow.job_title,
        employerName: rawRow.employer_name,
        bargainingUnitId: rawRow.bargaining_unit_id,
        secondaryEmployerName: rawRow.secondary_employer_name,
        employmentStatusId: rawRow.employment_status_id
      };
      if (!mapping) return null;
      const [primaryEmployer] = await db.select().from(employers).where(eq7(employers.name, mapping.employerName || ""));
      if (!primaryEmployer) {
        console.warn(`Primary employer not found for name: ${mapping.employerName}`);
        return null;
      }
      let secondaryEmployer = null;
      if (mapping.secondaryEmployerName) {
        const [secEmp] = await db.select().from(employers).where(eq7(employers.name, mapping.secondaryEmployerName));
        if (secEmp) {
          secondaryEmployer = {
            employerId: secEmp.id,
            employerName: secEmp.name
          };
        } else {
          console.warn(`Secondary employer not found for name: ${mapping.secondaryEmployerName}`);
        }
      }
      return {
        primaryEmployer: {
          employerId: primaryEmployer.id,
          employerName: primaryEmployer.name
        },
        secondaryEmployer,
        bargainingUnitId: mapping.bargainingUnitId || null,
        employmentStatusId: mapping.employmentStatusId || null
      };
    },
    async createWorkerWithContact(data) {
      const bpsIdType = await this.ensureBpsEmployeeIdType();
      const contact = await storage.contacts.createContact({
        displayName: data.middleName ? `${data.lastName}, ${data.firstName} ${data.middleName}` : `${data.lastName}, ${data.firstName}`,
        given: data.firstName,
        family: data.lastName,
        middle: data.middleName || null,
        email: data.email || null
      });
      const [worker] = await db.insert(workers).values({
        contactId: contact.id,
        bargainingUnitId: data.bargainingUnitId || null
      }).returning();
      await db.insert(workerIds).values({
        workerId: worker.id,
        typeId: bpsIdType.id,
        value: data.bpsEmployeeId.trim()
      });
      if (data.phone) {
        const created = await storage.contacts.phoneNumbers.createPhoneNumber({
          contactId: contact.id,
          phoneNumber: data.phone,
          isPrimary: true
        });
        schedulePhoneRevalidation(created.phoneNumber);
      }
      if (data.address1 && data.city && data.state && data.zip) {
        await storage.contacts.addresses.createContactPostal({
          contactId: contact.id,
          street: data.address2 ? `${data.address1}, ${data.address2}` : data.address1,
          city: data.city,
          state: data.state,
          postalCode: data.zip,
          country: "US",
          isPrimary: true
        });
      }
      return worker;
    },
    async updateWorkerContact(workerId, data) {
      const [worker] = await db.select().from(workers).where(eq7(workers.id, workerId));
      if (!worker) return;
      const updateData = {};
      if (data.firstName) updateData.given = data.firstName;
      if (data.lastName) updateData.family = data.lastName;
      if (data.middleName !== void 0) updateData.additional = data.middleName || null;
      if (data.email) updateData.email = data.email;
      if (Object.keys(updateData).length > 0) {
        if (data.firstName || data.lastName) {
          const firstName = data.firstName || "";
          const lastName = data.lastName || "";
          const middleName = data.middleName || "";
          updateData.displayName = middleName ? `${lastName}, ${firstName} ${middleName}` : `${lastName}, ${firstName}`;
        }
        await db.update(contacts).set(updateData).where(eq7(contacts.id, worker.contactId));
      }
      if (data.phone) {
        const existingPhones = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(worker.contactId);
        const primaryPhone = existingPhones.find((p) => p.isPrimary);
        if (primaryPhone) {
          if (primaryPhone.phoneNumber !== data.phone) {
            const updated = await storage.contacts.phoneNumbers.updatePhoneNumber(primaryPhone.id, {
              phoneNumber: data.phone
            });
            if (updated) schedulePhoneRevalidation(updated.phoneNumber);
          }
        } else {
          const created = await storage.contacts.phoneNumbers.createPhoneNumber({
            contactId: worker.contactId,
            phoneNumber: data.phone,
            isPrimary: true
          });
          schedulePhoneRevalidation(created.phoneNumber);
        }
      }
      if (data.address1 && data.city && data.state && data.zip) {
        const street = data.address2 ? `${data.address1}, ${data.address2}` : data.address1;
        const existingAddresses = await storage.contacts.addresses.getContactPostalByContact(worker.contactId);
        const primaryAddress = existingAddresses.find((a) => a.isPrimary);
        if (primaryAddress) {
          await storage.contacts.addresses.updateContactPostal(primaryAddress.id, {
            street,
            city: data.city,
            state: data.state,
            postalCode: data.zip,
            country: "US"
          });
        } else {
          await storage.contacts.addresses.createContactPostal({
            contactId: worker.contactId,
            street,
            city: data.city,
            state: data.state,
            postalCode: data.zip,
            country: "US",
            isPrimary: true
          });
        }
      }
    },
    async getEmploymentStatusByCode(code) {
      const [status] = await db.select().from(optionsEmploymentStatus).where(eq7(optionsEmploymentStatus.code, code));
      return status ? { id: status.id, name: status.name, code: status.code } : void 0;
    },
    async getEmployerByName(name) {
      const normalizedName = name.trim().toLowerCase();
      const allEmployers = await db.select().from(employers);
      const matched = allEmployers.find((e) => e.name.trim().toLowerCase() === normalizedName);
      return matched ? { id: matched.id, name: matched.name } : void 0;
    },
    async upsertEmploymentRecord(workerId, data) {
      let statusId = data.employmentStatusId;
      if (!statusId) {
        const statusCode = data.isPrimary ? "A" : "A2";
        const status = await this.getEmploymentStatusByCode(statusCode);
        if (!status) {
          throw new Error(`Employment status not found for code: ${statusCode}`);
        }
        statusId = status.id;
      }
      const asOfDate = new Date(data.asOfDate);
      const year = asOfDate.getFullYear();
      const month = asOfDate.getMonth() + 1;
      if (data.bargainingUnitId) {
        await db.update(workers).set({ bargainingUnitId: data.bargainingUnitId }).where(eq7(workers.id, workerId));
      }
      const result = await storage.workerHours.upsertWorkerHours({
        workerId,
        employerId: data.employerId,
        employmentStatusId: statusId,
        year,
        month,
        hours: null,
        home: data.isPrimary,
        jobTitle: data.jobTitle || null
      });
      return result.data;
    },
    async terminateEmployment(data) {
      const terminatedStatus = await this.getEmploymentStatusByCode("t");
      if (!terminatedStatus) {
        throw new Error("Terminated employment status not found");
      }
      const year = data.asOfDate.getFullYear();
      const month = data.asOfDate.getMonth() + 1;
      const result = await storage.workerHours.upsertWorkerHours({
        workerId: data.workerId,
        employerId: data.employerId,
        employmentStatusId: terminatedStatus.id,
        year,
        month,
        hours: null,
        home: false
      });
      return result.data;
    },
    async terminateWorkersNotInList(bpsEmployeeIds, asOfDate, employerIds) {
      if (bpsEmployeeIds.length === 0 || employerIds.length === 0) {
        return { count: 0, terminatedWorkers: [] };
      }
      const bpsIdType = await this.ensureBpsEmployeeIdType();
      const date = new Date(asOfDate);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const activeStatus = await this.getEmploymentStatusByCode("A");
      const activeSecondaryStatus = await this.getEmploymentStatusByCode("A2");
      if (!activeStatus && !activeSecondaryStatus) {
        return { count: 0, terminatedWorkers: [] };
      }
      const statusIds = [activeStatus?.id, activeSecondaryStatus?.id].filter(Boolean);
      const activeEmployments = await db.select({
        workerId: workerHours.workerId,
        employerId: workerHours.employerId,
        bpsId: workerIds.value,
        workerContactId: workers.contactId,
        employerName: employers.name
      }).from(workerHours).innerJoin(workerIds, and5(
        eq7(workerHours.workerId, workerIds.workerId),
        eq7(workerIds.typeId, bpsIdType.id)
      )).innerJoin(workers, eq7(workerHours.workerId, workers.id)).innerJoin(employers, eq7(workerHours.employerId, employers.id)).where(
        and5(
          eq7(workerHours.year, year),
          eq7(workerHours.month, month),
          inArray3(workerHours.employmentStatusId, statusIds),
          inArray3(workerHours.employerId, employerIds),
          not(inArray3(workerIds.value, bpsEmployeeIds))
        )
      );
      const terminatedWorkers = [];
      for (const emp of activeEmployments) {
        try {
          await this.terminateEmployment({
            workerId: emp.workerId,
            employerId: emp.employerId,
            asOfDate: date
          });
          let workerName = "Unknown";
          if (emp.workerContactId) {
            const [contact] = await db.select({ displayName: contacts.displayName }).from(contacts).where(eq7(contacts.id, emp.workerContactId));
            if (contact) {
              workerName = contact.displayName || "Unknown";
            }
          }
          terminatedWorkers.push({
            workerId: emp.workerId,
            bpsEmployeeId: emp.bpsId,
            workerName,
            employerId: emp.employerId,
            employerName: emp.employerName
          });
        } catch (err) {
          console.error(`Failed to terminate employment for worker ${emp.workerId}:`, err);
        }
      }
      return { count: terminatedWorkers.length, terminatedWorkers };
    },
    async createMissingEmployerMappings(combos) {
      if (combos.length === 0) return { createdCount: 0, skippedCount: 0 };
      let createdCount = 0;
      let skippedCount = 0;
      for (const combo of combos) {
        const existing = await db.execute(sql5`
          SELECT id FROM sitespecific_btu_employer_map
          WHERE department_id = ${combo.departmentId}
            AND location_id = ${combo.locationId}
            AND job_code = ${combo.jobCode}
          LIMIT 1
        `);
        if (existing.rows && existing.rows.length > 0) {
          skippedCount++;
          continue;
        }
        await db.insert(sitespecificBtuEmployerMap).values({
          departmentId: combo.departmentId,
          departmentTitle: combo.departmentTitle || null,
          locationId: combo.locationId,
          locationTitle: combo.locationTitle || null,
          jobCode: combo.jobCode,
          jobTitle: combo.jobTitle || null
        });
        createdCount++;
      }
      return { createdCount, skippedCount };
    }
  };
}
var BPS_EMPLOYEE_ID_TYPE_NAME;
var init_worker_import = __esm({
  "server/storage/sitespecific/btu/worker-import.ts"() {
    "use strict";
    init_db();
    init_schema3();
    init_schema2();
    init_storage();
    init_unified_options();
    init_phone();
    BPS_EMPLOYEE_ID_TYPE_NAME = "BPS Employee ID";
  }
});

// server/plugins/wizards/engine/types/btu_worker_import.ts
import { parse as parseCSV2 } from "csv-parse/sync";
import * as XLSX2 from "xlsx";
function filterEmptyColumns2(rows) {
  if (rows.length === 0) return rows;
  const maxCols = Math.max(...rows.map((row) => row.length));
  const nonEmptyColIndices = [];
  for (let colIdx = 0; colIdx < maxCols; colIdx++) {
    const hasData = rows.some((row) => {
      const cell = row[colIdx];
      return cell !== null && cell !== void 0 && cell !== "";
    });
    if (hasData) {
      nonEmptyColIndices.push(colIdx);
    }
  }
  return rows.map((row) => nonEmptyColIndices.map((colIdx) => row[colIdx] ?? ""));
}
var BtuWorkerImportWizard, btuWorkerImport;
var init_btu_worker_import = __esm({
  "server/plugins/wizards/engine/types/btu_worker_import.ts"() {
    "use strict";
    init_feed();
    init_base();
    init_storage();
    init_worker_import();
    init_files();
    BtuWorkerImportWizard = class extends FeedWizard {
      constructor() {
        super(...arguments);
        this.name = "btu_worker_import";
        this.displayName = "BTU Worker Import";
        this.description = "Import workers from BTU roster files, creating employment records based on employer mappings";
        this.isFeed = true;
        this.entityType = void 0;
        this.requiredComponent = "sitespecific.btu";
      }
      getSteps() {
        return [
          { id: "upload", name: "Upload", description: "Upload the worker roster file" },
          { id: "map", name: "Map Columns", description: "Map file columns to worker fields" },
          { id: "configure", name: "Configure", description: "Set import options including as-of date" },
          { id: "validate", name: "Validate", description: "Validate data before processing" },
          { id: "process", name: "Process", description: "Create/update workers and employment records" },
          { id: "results", name: "Results", description: "Review import results" }
        ];
      }
      getStatuses() {
        return createStandardStatuses();
      }
      getLaunchArguments() {
        return [];
      }
      getFields() {
        return [
          {
            id: "bpsEmployeeId",
            name: "BPS Employee ID",
            type: "string",
            required: true,
            description: "Unique employee identifier from BPS",
            displayOrder: 1
          },
          {
            id: "lastName",
            name: "Last Name",
            type: "string",
            required: false,
            requiredForCreate: true,
            description: "Worker last name",
            maxLength: 100,
            displayOrder: 2
          },
          {
            id: "firstName",
            name: "First Name",
            type: "string",
            required: false,
            requiredForCreate: true,
            description: "Worker first name",
            maxLength: 100,
            displayOrder: 3
          },
          {
            id: "middleName",
            name: "Middle Name",
            type: "string",
            required: false,
            description: "Worker middle name (optional)",
            maxLength: 100,
            displayOrder: 4
          },
          {
            id: "deptId",
            name: "Department ID",
            type: "string",
            required: true,
            description: "Department ID for employer mapping lookup",
            displayOrder: 5
          },
          {
            id: "deptTitle",
            name: "Department Title",
            type: "string",
            required: false,
            description: "Department title/name",
            displayOrder: 6
          },
          {
            id: "locationId",
            name: "Location ID",
            type: "string",
            required: false,
            description: "Location ID for employer mapping lookup",
            displayOrder: 7
          },
          {
            id: "locationTitle",
            name: "Location Title",
            type: "string",
            required: false,
            description: "Location title/name",
            displayOrder: 8
          },
          {
            id: "jobCode",
            name: "Job Code",
            type: "string",
            required: false,
            description: "Job code for employer mapping lookup",
            displayOrder: 9
          },
          {
            id: "jobTitle",
            name: "Job Title",
            type: "string",
            required: false,
            description: "Job title/name",
            displayOrder: 10
          },
          {
            id: "phone",
            name: "Phone",
            type: "string",
            required: false,
            description: "Worker phone number",
            format: "phone",
            displayOrder: 11
          },
          {
            id: "email",
            name: "Email",
            type: "string",
            required: false,
            description: "Worker email address",
            format: "email",
            displayOrder: 12
          },
          {
            id: "address1",
            name: "Address Line 1",
            type: "string",
            required: false,
            description: "Street address",
            displayOrder: 13
          },
          {
            id: "address2",
            name: "Address Line 2",
            type: "string",
            required: false,
            description: "Apartment, suite, etc.",
            displayOrder: 14
          },
          {
            id: "city",
            name: "City",
            type: "string",
            required: false,
            description: "City",
            displayOrder: 15
          },
          {
            id: "state",
            name: "State",
            type: "string",
            required: false,
            description: "State abbreviation",
            displayOrder: 16
          },
          {
            id: "zip",
            name: "ZIP Code",
            type: "string",
            required: false,
            description: "ZIP or postal code",
            displayOrder: 17
          }
        ];
      }
      async validateRow(row, rowIndex, mode) {
        const errors = await super.validateRow(row, rowIndex, mode);
        const bpsEmployeeId = row.bpsEmployeeId;
        if (!bpsEmployeeId || String(bpsEmployeeId).trim() === "") {
          errors.push({
            rowIndex,
            field: "bpsEmployeeId",
            message: "BPS Employee ID is required",
            value: bpsEmployeeId
          });
        }
        const deptId = row.deptId;
        if (!deptId || String(deptId).trim() === "") {
          errors.push({
            rowIndex,
            field: "deptId",
            message: "Department ID is required for employer mapping",
            value: deptId
          });
        }
        return errors;
      }
      async generateFeed(config, data) {
        return {
          recordCount: 0,
          generatedAt: /* @__PURE__ */ new Date()
        };
      }
      async processFeedData(wizardId, batchSize = 100, onProgress) {
        const btuStorage = createBtuWorkerImportStorage();
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          throw new Error("Wizard not found");
        }
        const wizardData = wizard.data;
        const fileId = wizardData?.uploadedFileId;
        const columnMapping = wizardData?.columnMapping || {};
        const hasHeaders = wizardData?.hasHeaders ?? true;
        const asOfDate = wizardData?.asOfDate || (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
        const terminateByAbsence = wizardData?.terminateByAbsence ?? true;
        if (!fileId) {
          throw new Error("No uploaded file found");
        }
        const file = await storage.files.getById(fileId);
        if (!file) {
          throw new Error("File not found");
        }
        const buffer = await fileSystemService.download(file.fileSystemId, file.storagePath);
        let rawRows = [];
        if (file.mimeType === "text/csv") {
          rawRows = parseCSV2(buffer, {
            columns: false,
            skip_empty_lines: true,
            relax_column_count: true
          });
        } else if (file.mimeType?.includes("spreadsheet") || file.mimeType?.includes("excel")) {
          const workbook = XLSX2.read(buffer, { type: "buffer" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          rawRows = XLSX2.utils.sheet_to_json(firstSheet, { header: 1 });
        } else {
          throw new Error("Unsupported file type");
        }
        rawRows = filterEmptyColumns2(rawRows);
        const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;
        const mappedRows = dataRows.map((row) => {
          const mapped = {};
          Object.entries(columnMapping).forEach(([sourceCol, fieldId]) => {
            if (fieldId && fieldId !== "_unmapped") {
              const colIndex = parseInt(sourceCol.replace("col_", ""));
              mapped[fieldId] = row[colIndex];
            }
          });
          return mapped;
        });
        const totalRows = mappedRows.length;
        let createdCount = 0;
        let updatedCount = 0;
        let failureCount = 0;
        const allErrors = [];
        const rowResults = [];
        const processedBpsIds = /* @__PURE__ */ new Set();
        const processedEmployerIds = /* @__PURE__ */ new Set();
        const withEmployerMatch = {
          created: [],
          updated: []
        };
        const withoutEmployerMatch = {
          created: [],
          updated: []
        };
        const unmappedCombos = /* @__PURE__ */ new Map();
        for (let i = 0; i < totalRows; i += batchSize) {
          const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
          for (let j = 0; j < batch.length; j++) {
            const rowIndex = i + j;
            const row = batch[j];
            try {
              const bpsEmployeeId = row.bpsEmployeeId?.toString().trim();
              if (!bpsEmployeeId) {
                throw new Error("BPS Employee ID is missing");
              }
              processedBpsIds.add(bpsEmployeeId);
              const deptId = row.deptId?.toString().trim() || "";
              const locationId = row.locationId?.toString().trim() || "";
              const jobCode = row.jobCode?.toString().trim() || "";
              const mappingResult = await btuStorage.findEmployerMapping(deptId, locationId, jobCode);
              const hasEmployerMatch = mappingResult !== null;
              if (mappingResult) {
                processedEmployerIds.add(mappingResult.primaryEmployer.employerId);
                if (mappingResult.secondaryEmployer) {
                  processedEmployerIds.add(mappingResult.secondaryEmployer.employerId);
                }
              } else if (deptId || locationId || jobCode) {
                const comboKey = `${deptId}||${locationId}||${jobCode}`;
                if (!unmappedCombos.has(comboKey)) {
                  unmappedCombos.set(comboKey, {
                    departmentId: deptId,
                    departmentTitle: row.deptTitle?.toString().trim() || void 0,
                    locationId,
                    locationTitle: row.locationTitle?.toString().trim() || void 0,
                    jobCode,
                    jobTitle: row.jobTitle?.toString().trim() || void 0
                  });
                }
              }
              const existingWorker = await btuStorage.findWorkerByBpsEmployeeId(bpsEmployeeId);
              const firstName = row.firstName?.toString().trim() || "";
              const lastName = row.lastName?.toString().trim() || "";
              const middleName = row.middleName?.toString().trim();
              const workerName = middleName ? `${lastName}, ${firstName} ${middleName}` : `${lastName}, ${firstName}`;
              if (existingWorker) {
                await btuStorage.updateWorkerContact(existingWorker.id, {
                  firstName,
                  lastName,
                  middleName,
                  email: row.email?.toString().trim(),
                  phone: row.phone?.toString().trim(),
                  address1: row.address1?.toString().trim(),
                  address2: row.address2?.toString().trim(),
                  city: row.city?.toString().trim(),
                  state: row.state?.toString().trim(),
                  zip: row.zip?.toString().trim()
                });
                if (mappingResult) {
                  const jobTitle = row.jobTitle?.toString().trim() || void 0;
                  await btuStorage.upsertEmploymentRecord(existingWorker.id, {
                    employerId: mappingResult.primaryEmployer.employerId,
                    isPrimary: true,
                    asOfDate,
                    bargainingUnitId: mappingResult.bargainingUnitId || void 0,
                    employmentStatusId: mappingResult.employmentStatusId || void 0,
                    jobTitle
                  });
                  if (mappingResult.secondaryEmployer) {
                    await btuStorage.upsertEmploymentRecord(existingWorker.id, {
                      employerId: mappingResult.secondaryEmployer.employerId,
                      isPrimary: false,
                      asOfDate,
                      bargainingUnitId: mappingResult.bargainingUnitId || void 0,
                      employmentStatusId: mappingResult.employmentStatusId || void 0,
                      jobTitle
                    });
                  }
                }
                updatedCount++;
                const workerInfo = {
                  workerId: existingWorker.id,
                  bpsEmployeeId,
                  workerName,
                  isNew: false,
                  deptTitle: row.deptTitle?.toString().trim() || void 0,
                  locationTitle: row.locationTitle?.toString().trim() || void 0,
                  jobTitle: row.jobTitle?.toString().trim() || void 0
                };
                if (hasEmployerMatch) {
                  withEmployerMatch.updated.push(workerInfo);
                } else {
                  withoutEmployerMatch.updated.push(workerInfo);
                }
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: hasEmployerMatch ? `Updated worker ${bpsEmployeeId}` : `Updated worker ${bpsEmployeeId} (no employer mapping)`
                });
              } else {
                const newWorker = await btuStorage.createWorkerWithContact({
                  bpsEmployeeId,
                  firstName,
                  lastName,
                  middleName,
                  email: row.email?.toString().trim(),
                  phone: row.phone?.toString().trim(),
                  address1: row.address1?.toString().trim(),
                  address2: row.address2?.toString().trim(),
                  city: row.city?.toString().trim(),
                  state: row.state?.toString().trim(),
                  zip: row.zip?.toString().trim(),
                  bargainingUnitId: mappingResult?.bargainingUnitId || void 0
                });
                if (mappingResult) {
                  const jobTitle = row.jobTitle?.toString().trim() || void 0;
                  await btuStorage.upsertEmploymentRecord(newWorker.id, {
                    employerId: mappingResult.primaryEmployer.employerId,
                    isPrimary: true,
                    asOfDate,
                    bargainingUnitId: mappingResult.bargainingUnitId || void 0,
                    employmentStatusId: mappingResult.employmentStatusId || void 0,
                    jobTitle
                  });
                  if (mappingResult.secondaryEmployer) {
                    await btuStorage.upsertEmploymentRecord(newWorker.id, {
                      employerId: mappingResult.secondaryEmployer.employerId,
                      isPrimary: false,
                      asOfDate,
                      bargainingUnitId: mappingResult.bargainingUnitId || void 0,
                      employmentStatusId: mappingResult.employmentStatusId || void 0,
                      jobTitle
                    });
                  }
                }
                createdCount++;
                const workerInfo = {
                  workerId: newWorker.id,
                  bpsEmployeeId,
                  workerName,
                  isNew: true,
                  deptTitle: row.deptTitle?.toString().trim() || void 0,
                  locationTitle: row.locationTitle?.toString().trim() || void 0,
                  jobTitle: row.jobTitle?.toString().trim() || void 0
                };
                if (hasEmployerMatch) {
                  withEmployerMatch.created.push(workerInfo);
                } else {
                  withoutEmployerMatch.created.push(workerInfo);
                }
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: hasEmployerMatch ? `Created worker ${bpsEmployeeId}` : `Created worker ${bpsEmployeeId} (no employer mapping)`
                });
              }
            } catch (err) {
              failureCount++;
              const errorMessage = err instanceof Error ? err.message : "Unknown error";
              allErrors.push({
                rowIndex,
                message: errorMessage,
                data: row
              });
              rowResults.push({
                rowIndex,
                status: "error",
                message: errorMessage
              });
            }
          }
          if (onProgress) {
            onProgress({
              processed: Math.min(i + batchSize, totalRows),
              total: totalRows,
              createdCount,
              updatedCount,
              successCount: createdCount + updatedCount,
              failureCount
            });
          }
        }
        let mappingsResult = { createdCount: 0, skippedCount: 0 };
        const unmappedCombosList = Array.from(unmappedCombos.values());
        if (unmappedCombosList.length > 0) {
          try {
            mappingsResult = await btuStorage.createMissingEmployerMappings(unmappedCombosList);
          } catch (err) {
            console.error("Error creating missing employer mappings:", err);
          }
        }
        let terminationResult = { count: 0, terminatedWorkers: [] };
        if (terminateByAbsence && processedEmployerIds.size > 0) {
          try {
            terminationResult = await btuStorage.terminateWorkersNotInList(
              Array.from(processedBpsIds),
              asOfDate,
              Array.from(processedEmployerIds)
            );
          } catch (err) {
            console.error("Error during termination by absence:", err);
          }
        }
        const results = {
          totalRows,
          createdCount,
          updatedCount,
          successCount: createdCount + updatedCount,
          failureCount,
          errors: allErrors,
          rowResults,
          completedAt: /* @__PURE__ */ new Date(),
          withEmployerMatch,
          withoutEmployerMatch,
          terminatedByAbsence: terminationResult.terminatedWorkers,
          createdMappingsCount: mappingsResult.createdCount,
          createdMappings: unmappedCombosList
        };
        if (terminationResult.count > 0) {
          results.terminatedCount = terminationResult.count;
        }
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            processResults: results
          },
          status: failureCount === 0 ? "completed" : "completed_with_errors"
        });
        return results;
      }
      async reprocessUnmatched(wizardId, onProgress) {
        const btuStorage = createBtuWorkerImportStorage();
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) throw new Error("Wizard not found");
        const wizardData = wizard.data;
        const previousResults = wizardData?.processResults;
        if (!previousResults) throw new Error("No previous processing results found");
        const unmatchedBpsIds = /* @__PURE__ */ new Set();
        const allUnmatched = [
          ...previousResults.withoutEmployerMatch?.created || [],
          ...previousResults.withoutEmployerMatch?.updated || []
        ];
        for (const w of allUnmatched) {
          unmatchedBpsIds.add(w.bpsEmployeeId);
        }
        if (unmatchedBpsIds.size === 0) {
          throw new Error("No unmatched workers to reprocess");
        }
        const asOfDate = wizardData.asOfDate;
        if (!asOfDate) throw new Error("As-of date not found in wizard data");
        await btuStorage.ensureBpsEmployeeIdType();
        const fileId = wizardData.uploadedFileId;
        if (!fileId) throw new Error("No uploaded file found in wizard data");
        const fileRecord = await storage.files.getById(fileId);
        if (!fileRecord) throw new Error("File record not found");
        let fileBuffer;
        try {
          fileBuffer = await fileSystemService.download(fileRecord.fileSystemId, fileRecord.storagePath);
        } catch {
          throw new Error("Could not download the uploaded file");
        }
        let rawRows = [];
        const ext = (fileRecord.fileName || "").toLowerCase();
        if (ext.endsWith(".csv") || ext.endsWith(".txt")) {
          const text = fileBuffer.toString("utf-8");
          rawRows = parseCSV2(text, { relax_column_count: true });
        } else {
          const workbook = XLSX2.read(fileBuffer, { type: "buffer" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          rawRows = XLSX2.utils.sheet_to_json(firstSheet, { header: 1 });
        }
        rawRows = filterEmptyColumns2(rawRows);
        const hasHeaders = wizardData.hasHeaders ?? true;
        const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;
        const columnMapping = wizardData.columnMapping || {};
        const mappedRows = dataRows.map((row) => {
          const mapped = {};
          Object.entries(columnMapping).forEach(([sourceCol, fieldId]) => {
            if (fieldId && fieldId !== "_unmapped") {
              const colIndex = parseInt(sourceCol.replace("col_", ""));
              mapped[fieldId] = row[colIndex];
            }
          });
          return mapped;
        });
        const totalRows = mappedRows.length;
        let createdCount = 0;
        let updatedCount = 0;
        let failureCount = 0;
        const allErrors = [];
        const rowResults = [];
        const processedEmployerIds = /* @__PURE__ */ new Set();
        const withEmployerMatch = {
          created: [...previousResults.withEmployerMatch?.created || []],
          updated: [...previousResults.withEmployerMatch?.updated || []]
        };
        const withoutEmployerMatch = {
          created: [],
          updated: []
        };
        const unmappedCombos = /* @__PURE__ */ new Map();
        let processedCount = 0;
        const unmatchedTotal = unmatchedBpsIds.size;
        const batchSize = 100;
        for (let i = 0; i < totalRows; i += batchSize) {
          const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
          for (let j = 0; j < batch.length; j++) {
            const row = batch[j];
            const bpsEmployeeId = row.bpsEmployeeId?.toString().trim();
            if (!bpsEmployeeId || !unmatchedBpsIds.has(bpsEmployeeId)) continue;
            processedCount++;
            try {
              const deptId = row.deptId?.toString().trim() || "";
              const locationId = row.locationId?.toString().trim() || "";
              const jobCode = row.jobCode?.toString().trim() || "";
              const mappingResult = await btuStorage.findEmployerMapping(deptId, locationId, jobCode);
              const hasEmployerMatch = mappingResult !== null;
              if (mappingResult) {
                processedEmployerIds.add(mappingResult.primaryEmployer.employerId);
                if (mappingResult.secondaryEmployer) {
                  processedEmployerIds.add(mappingResult.secondaryEmployer.employerId);
                }
              } else if (deptId || locationId || jobCode) {
                const comboKey = `${deptId}||${locationId}||${jobCode}`;
                if (!unmappedCombos.has(comboKey)) {
                  unmappedCombos.set(comboKey, {
                    departmentId: deptId,
                    departmentTitle: row.deptTitle?.toString().trim() || void 0,
                    locationId,
                    locationTitle: row.locationTitle?.toString().trim() || void 0,
                    jobCode,
                    jobTitle: row.jobTitle?.toString().trim() || void 0
                  });
                }
              }
              const existingWorker = await btuStorage.findWorkerByBpsEmployeeId(bpsEmployeeId);
              const firstName = row.firstName?.toString().trim() || "";
              const lastName = row.lastName?.toString().trim() || "";
              const middleName = row.middleName?.toString().trim();
              const workerName = middleName ? `${lastName}, ${firstName} ${middleName}` : `${lastName}, ${firstName}`;
              if (existingWorker) {
                await btuStorage.updateWorkerContact(existingWorker.id, {
                  firstName,
                  lastName,
                  middleName,
                  email: row.email?.toString().trim(),
                  phone: row.phone?.toString().trim(),
                  address1: row.address1?.toString().trim(),
                  address2: row.address2?.toString().trim(),
                  city: row.city?.toString().trim(),
                  state: row.state?.toString().trim(),
                  zip: row.zip?.toString().trim()
                });
                if (mappingResult) {
                  const jobTitle = row.jobTitle?.toString().trim() || void 0;
                  await btuStorage.upsertEmploymentRecord(existingWorker.id, {
                    employerId: mappingResult.primaryEmployer.employerId,
                    isPrimary: true,
                    asOfDate,
                    bargainingUnitId: mappingResult.bargainingUnitId || void 0,
                    employmentStatusId: mappingResult.employmentStatusId || void 0,
                    jobTitle
                  });
                  if (mappingResult.secondaryEmployer) {
                    await btuStorage.upsertEmploymentRecord(existingWorker.id, {
                      employerId: mappingResult.secondaryEmployer.employerId,
                      isPrimary: false,
                      asOfDate,
                      bargainingUnitId: mappingResult.bargainingUnitId || void 0,
                      employmentStatusId: mappingResult.employmentStatusId || void 0,
                      jobTitle
                    });
                  }
                }
                updatedCount++;
                const workerInfo = {
                  workerId: existingWorker.id,
                  bpsEmployeeId,
                  workerName,
                  isNew: false,
                  deptTitle: row.deptTitle?.toString().trim() || void 0,
                  locationTitle: row.locationTitle?.toString().trim() || void 0,
                  jobTitle: row.jobTitle?.toString().trim() || void 0
                };
                if (hasEmployerMatch) {
                  withEmployerMatch.updated.push(workerInfo);
                } else {
                  withoutEmployerMatch.updated.push(workerInfo);
                }
              }
              rowResults.push({ rowIndex: i + j, status: "success", message: `Reprocessed ${bpsEmployeeId}` });
            } catch (err) {
              failureCount++;
              allErrors.push({ rowIndex: i + j, message: err instanceof Error ? err.message : "Unknown error", data: row });
              rowResults.push({ rowIndex: i + j, status: "error", message: err instanceof Error ? err.message : "Unknown error" });
            }
          }
          if (onProgress) {
            onProgress({
              processed: processedCount,
              total: unmatchedTotal,
              createdCount,
              updatedCount,
              successCount: createdCount + updatedCount,
              failureCount
            });
          }
        }
        const unmappedCombosList = Array.from(unmappedCombos.values());
        let mappingsCreatedCount = 0;
        if (unmappedCombosList.length > 0) {
          try {
            const result = await btuStorage.createMissingEmployerMappings(unmappedCombosList);
            mappingsCreatedCount = result.createdCount;
          } catch (err) {
            console.error("Error creating missing employer mappings during reprocess:", err);
          }
        }
        const results = {
          totalRows: unmatchedTotal,
          createdCount,
          updatedCount,
          successCount: createdCount + updatedCount,
          failureCount,
          errors: allErrors,
          rowResults,
          completedAt: /* @__PURE__ */ new Date(),
          withEmployerMatch,
          withoutEmployerMatch,
          terminatedByAbsence: previousResults.terminatedByAbsence || [],
          createdMappingsCount: mappingsCreatedCount,
          createdMappings: unmappedCombosList.length > 0 ? unmappedCombosList : void 0
        };
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            processResults: results
          },
          status: failureCount === 0 ? "completed" : "completed_with_errors"
        });
        return results;
      }
    };
    btuWorkerImport = new BtuWorkerImportWizard();
  }
});

// server/plugins/wizards/plugins/feed-steps.ts
import { parse as parseCSV3 } from "csv-parse/sync";
import * as XLSX3 from "xlsx";
function filterEmptyColumns3(rows) {
  if (rows.length === 0) return rows;
  const maxCols = Math.max(...rows.map((row) => row.length));
  const keep = [];
  for (let c = 0; c < maxCols; c++) {
    const hasData = rows.some((row) => {
      const cell = row[c];
      return cell !== null && cell !== void 0 && cell !== "";
    });
    if (hasData) keep.push(c);
  }
  return rows.map((row) => keep.map((c) => row[c] ?? ""));
}
function parseFileToRows(buffer, mimeType) {
  let rows = [];
  if (mimeType === "text/csv") {
    rows = parseCSV3(buffer, {
      relax_column_count: true,
      skip_empty_lines: true
    });
  } else if (mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || mimeType === "application/vnd.ms-excel") {
    const workbook = XLSX3.read(buffer, { type: "buffer" });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    rows = XLSX3.utils.sheet_to_json(firstSheet, {
      header: 1,
      defval: "",
      blankrows: false
    });
  } else {
    throw new Error("Unsupported file type");
  }
  return filterEmptyColumns3(rows);
}
function isOldMappingFormat2(mapping) {
  const keys = Object.keys(mapping);
  return keys.length > 0 && keys.every((k) => k.startsWith("col_"));
}
function mappedFieldIds(mapping) {
  const ids = /* @__PURE__ */ new Set();
  if (isOldMappingFormat2(mapping)) {
    for (const v of Object.values(mapping)) {
      if (v && v !== "_unmapped") ids.add(v);
    }
  } else {
    for (const [fieldId, col] of Object.entries(mapping)) {
      if (col && col !== "_unmapped") ids.add(fieldId);
    }
  }
  return ids;
}
function requiredFieldIds(fields, mode) {
  return fields.filter(
    (f) => f.required || mode === "create" && f.requiredForCreate || mode === "update" && f.requiredForUpdate
  ).map((f) => f.id);
}
function buildUploadStep(feed6, description = "Upload the data file") {
  return {
    id: "upload",
    name: "Upload",
    description,
    kind: "upload",
    component: "FeedUpload",
    getState: (wizard) => {
      const data = wizard.data || {};
      return data.uploadedFileId ? "completed" : "pending";
    },
    submit: async (ctx) => {
      const file = ctx.file;
      if (!file) throw new Error("No file uploaded");
      if (file.mimetype && !ALLOWED_MIME_TYPES.includes(file.mimetype)) {
        throw new Error(
          "Invalid file type. Only CSV and XLSX files are supported."
        );
      }
      const session = ctx.req.session;
      const user = ctx.req.user;
      const { dbUser } = await getEffectiveUser(session, user);
      if (!dbUser) throw new Error("User not found");
      const customPath = `wizards/${ctx.wizardId}/${Date.now()}_${file.originalname}`;
      const uploadResult = await fileSystemService.upload({
        fileName: file.originalname,
        fileContent: file.buffer,
        mimeType: file.mimetype,
        fileSystemId: "private",
        customPath
      });
      await feed6.associateFile(ctx.wizardId, {
        fileName: file.originalname,
        storagePath: uploadResult.storagePath,
        mimeType: file.mimetype,
        size: file.size,
        uploadedBy: dbUser.id,
        entityType: "wizard",
        entityId: ctx.wizardId,
        fileSystemId: "private"
      });
      const rows = parseFileToRows(file.buffer, file.mimetype);
      return {
        data: {
          fileName: file.originalname,
          columnCount: rows[0]?.length ?? 0,
          previewRows: rows.slice(0, 6),
          totalRows: rows.length
        }
      };
    }
  };
}
function buildMapStep(feed6, name = "Map Columns", description = "Map file columns to fields") {
  return {
    id: "map",
    name,
    description,
    kind: "custom",
    component: "FeedMap",
    getState: (wizard) => {
      const data = wizard.data || {};
      const mapping = data.columnMapping || {};
      if (Object.keys(mapping).length === 0) {
        return wizard.currentStep === "map" ? "in_progress" : "pending";
      }
      const mode = data.mode || "create";
      const mapped = mappedFieldIds(mapping);
      const required = requiredFieldIds(feed6.getFields?.() ?? [], mode);
      const complete = required.every((id) => mapped.has(id));
      if (complete) return "completed";
      return wizard.currentStep === "map" ? "in_progress" : "pending";
    },
    getData: (ctx) => {
      const data = ctx.wizard.data || {};
      return {
        fields: feed6.getFields?.() ?? [],
        previewRows: data.previewRows ?? [],
        columnCount: data.columnCount ?? 0,
        fileName: data.fileName ?? null,
        columnMapping: data.columnMapping ?? {},
        mode: data.mode ?? "create",
        hasHeaders: data.hasHeaders ?? true
      };
    },
    submit: (ctx) => {
      const input = ctx.input;
      const columnMapping = input.columnMapping ?? {};
      const values = Object.values(columnMapping).filter(
        (v) => v && v !== "_unmapped"
      );
      const dups = values.filter((v, i) => values.indexOf(v) !== i);
      if (dups.length > 0) {
        throw new Error(
          `Column mapping contains duplicate assignments: ${Array.from(
            new Set(dups)
          ).join(", ")}. Each field and column may be used only once.`
        );
      }
      const mode = input.mode ?? "create";
      const required = requiredFieldIds(feed6.getFields?.() ?? [], mode);
      const mapped = mappedFieldIds(columnMapping);
      const missing = required.filter((id) => !mapped.has(id));
      if (missing.length > 0) {
        throw new Error(
          `Required fields are not mapped: ${missing.join(", ")}.`
        );
      }
      return {
        data: {
          columnMapping,
          mode,
          hasHeaders: input.hasHeaders ?? true
        }
      };
    }
  };
}
function runStepState(stepId) {
  return (wizard) => {
    const data = wizard.data || {};
    const status = data.progress?.[stepId]?.status;
    if (status === "completed") return "completed";
    if (status === "failed") return "failed";
    if (status === "in_progress") return "in_progress";
    return "pending";
  };
}
function buildValidateStep(feed6, opts) {
  const component = opts?.component ?? "RunView";
  const description = opts?.description ?? "Validate the data before processing";
  const isComplete = opts?.isComplete ?? defaultValidateComplete;
  return {
    id: "validate",
    name: "Validate",
    description,
    kind: "run",
    component,
    getState: (wizard) => {
      const data = wizard.data || {};
      const status = data.progress?.validate?.status;
      if (status === "failed") return "failed";
      if (status === "in_progress") return "in_progress";
      const vr = data.validationResults;
      if (!vr) {
        return wizard.currentStep === "validate" ? "in_progress" : "pending";
      }
      if (isComplete(vr)) return "completed";
      return wizard.currentStep === "validate" ? "in_progress" : "pending";
    },
    run: async (ctx) => {
      await feed6.validateFeedData(ctx.wizardId, 100, (p) => {
        const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
        void ctx.reportProgress(pct);
      });
    },
    getData: (ctx) => {
      const data = ctx.wizard.data || {};
      return { validationResults: data.validationResults ?? null };
    }
  };
}
function buildProcessStep(feed6, component = "RunView", description = "Process the validated records") {
  return {
    id: "process",
    name: "Process",
    description,
    kind: "run",
    component,
    getState: runStepState("process"),
    run: async (ctx) => {
      await feed6.processFeedData(ctx.wizardId, 100, (p) => {
        const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
        void ctx.reportProgress(pct);
      });
    },
    getData: (ctx) => {
      const data = ctx.wizard.data || {};
      return {
        processResults: data.processResults ?? null,
        validationResults: data.validationResults ?? null
      };
    }
  };
}
function buildFeedResultsStep(opts) {
  const id = opts?.id ?? "results";
  const handler = {
    id,
    name: opts?.name ?? "Results",
    description: opts?.description ?? "Review import results",
    kind: "custom",
    component: opts?.component ?? "FeedResults",
    getState: (wizard) => {
      const data = wizard.data || {};
      return data.processResults ? "completed" : "pending";
    },
    getData: (ctx) => {
      const data = ctx.wizard.data || {};
      return {
        processResults: data.processResults ?? null,
        validationResults: data.validationResults ?? null,
        progress: data.progress?.[id] ?? null
      };
    }
  };
  if (opts?.run) handler.run = opts.run;
  return handler;
}
function prepareFeedDataUpdate(ctx) {
  const existingData = ctx.existing.data || {};
  const incomingData = ctx.incoming;
  const mergedData = { ...ctx.merged };
  if (incomingData.columnMapping) {
    const cmKeys = Object.keys(incomingData.columnMapping);
    const isOldFormat = cmKeys.length > 0 && cmKeys.every((k) => k.startsWith("col_"));
    if (isOldFormat) {
      const fieldIds = Object.values(incomingData.columnMapping).filter(
        (id) => id && id !== "_unmapped"
      );
      const duplicates = fieldIds.filter(
        (id, index) => fieldIds.indexOf(id) !== index
      );
      if (duplicates.length > 0) {
        const uniqueDuplicates = Array.from(new Set(duplicates));
        return {
          error: `Duplicate field mappings detected: ${uniqueDuplicates.join(
            ", "
          )}. Each field can only be mapped once.`,
          status: 400
        };
      }
    } else {
      const colValues = Object.values(incomingData.columnMapping).filter(
        (v) => v && v !== "_unmapped"
      );
      const duplicates = colValues.filter(
        (v, index) => colValues.indexOf(v) !== index
      );
      if (duplicates.length > 0) {
        const uniqueDuplicates = Array.from(new Set(duplicates));
        return {
          error: `Duplicate column mappings detected: ${uniqueDuplicates.join(
            ", "
          )}. Each column can only be mapped once.`,
          status: 400
        };
      }
    }
  }
  if (incomingData.uploadedFileId && incomingData.uploadedFileId !== existingData.uploadedFileId) {
    delete mergedData.columnMapping;
    delete mergedData.hasHeaders;
    delete mergedData.validationResults;
    if (mergedData.progress) {
      delete mergedData.progress.map;
      delete mergedData.progress.validate;
      delete mergedData.progress.process;
      delete mergedData.progress.review;
    }
  } else if (incomingData.columnMapping && JSON.stringify(incomingData.columnMapping) !== JSON.stringify(existingData.columnMapping) || incomingData.hasHeaders !== void 0 && incomingData.hasHeaders !== existingData.hasHeaders || incomingData.mode && incomingData.mode !== existingData.mode) {
    delete mergedData.validationResults;
    if (mergedData.progress) {
      delete mergedData.progress.validate;
      delete mergedData.progress.process;
      delete mergedData.progress.review;
    }
  }
  return { data: mergedData };
}
var ALLOWED_MIME_TYPES, defaultValidateComplete;
var init_feed_steps = __esm({
  "server/plugins/wizards/plugins/feed-steps.ts"() {
    "use strict";
    init_files();
    init_masquerade();
    ALLOWED_MIME_TYPES = [
      "text/csv",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ];
    defaultValidateComplete = (vr) => (vr.invalidRows ?? 0) === 0 && !(vr.unmappedStatuses && vr.unmappedStatuses.length > 0);
  }
});

// server/plugins/wizards/plugins/btu-worker-import.ts
var feed, btuWorkerImportPlugin;
var init_btu_worker_import2 = __esm({
  "server/plugins/wizards/plugins/btu-worker-import.ts"() {
    "use strict";
    init_registry();
    init_btu_worker_import();
    init_feed_steps();
    feed = new BtuWorkerImportWizard();
    btuWorkerImportPlugin = {
      id: "btu_worker_import",
      name: "BTU Worker Import",
      description: "Import workers from BTU roster files, creating employment records based on employer mappings",
      requiredComponent: "sitespecific.btu",
      category: "Import",
      prepareUpdate: prepareFeedDataUpdate,
      steps: [
        buildUploadStep(feed, "Upload the worker roster file"),
        buildMapStep(feed, "Map Columns", "Map file columns to worker fields"),
        {
          id: "configure",
          name: "Configure",
          description: "Set import options including as-of date",
          kind: "form",
          schema: {
            type: "object",
            properties: {
              asOfDate: {
                type: "string",
                format: "date",
                title: "As-of Date",
                description: "Effective date for employment records and termination-by-absence."
              },
              terminateByAbsence: {
                type: "boolean",
                title: "Terminate workers not present in this file",
                description: "When on, active workers for the matched employers who are absent from this file are terminated as of the as-of date.",
                default: true
              }
            },
            required: ["asOfDate"]
          },
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.asOfDate) return "completed";
            return wizard.currentStep === "configure" ? "in_progress" : "pending";
          },
          submit: (ctx) => {
            const input = ctx.input;
            if (!input.asOfDate) {
              throw new Error("As-of date is required.");
            }
            return {
              data: {
                asOfDate: input.asOfDate,
                terminateByAbsence: input.terminateByAbsence ?? true
              }
            };
          }
        },
        buildValidateStep(feed),
        buildProcessStep(feed),
        buildFeedResultsStep({
          run: async (ctx) => {
            await feed.reprocessUnmatched(ctx.wizardId, (p) => {
              const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
              void ctx.reportProgress(pct);
            });
          }
        })
      ]
    };
    registerWizardPlugin(btuWorkerImportPlugin);
  }
});

// server/services/member-status-scan.ts
import { sql as sql6, eq as eq8, and as and6 } from "drizzle-orm";
async function getMemberStatusMap() {
  const client = getClient();
  const statuses = await client.execute(sql6`
    SELECT id, code FROM options_worker_ms
    WHERE code IN ('paid', 'pend', 'delinquent', 'non')
  `);
  const map = /* @__PURE__ */ new Map();
  for (const row of statuses.rows) {
    map.set(row.code, { id: row.id, code: row.code });
  }
  return map;
}
async function getIndustryId() {
  const client = getClient();
  const result = await client.execute(sql6`
    SELECT DISTINCT industry_id FROM options_worker_ms WHERE code IN ('paid', 'pend', 'delinquent', 'non') LIMIT 1
  `);
  return result.rows[0]?.industry_id || null;
}
async function getDuesAccountId() {
  const configs = (await storage.pluginConfigs.search("charge", {
    pluginId: "btu-dues-allocation",
    enabled: true
  })).map(toChargeConfig);
  if (configs.length === 0) return null;
  const settings = configs[0].settings;
  return settings?.accountIds?.[0] || null;
}
async function getDelinquentDaysForBu(bargainingUnitId) {
  if (!bargainingUnitId) return DEFAULT_DELINQUENT_DAYS;
  const client = getClient();
  const [bu] = await client.select({ data: bargainingUnits.data }).from(bargainingUnits).where(eq8(bargainingUnits.id, bargainingUnitId));
  if (!bu) return DEFAULT_DELINQUENT_DAYS;
  const buData = bu.data;
  return buData?.memberStatusDelinquentDays || DEFAULT_DELINQUENT_DAYS;
}
async function getCurrentMemberStatusCode(workerId, industryId, statusMap) {
  const client = getClient();
  const result = await client.execute(sql6`
    SELECT ms_id FROM worker_msh
    WHERE worker_id = ${workerId} AND industry_id = ${industryId}
    ORDER BY date DESC, id DESC
    LIMIT 1
  `);
  if (result.rows.length === 0) return null;
  const msId = result.rows[0].ms_id;
  for (const [code, status] of statusMap) {
    if (status.id === msId) return code;
  }
  return null;
}
async function scanWorkerMemberStatus(workerId) {
  const statusMap = await getMemberStatusMap();
  const industryId = await getIndustryId();
  const duesAccountId = await getDuesAccountId();
  if (!industryId || statusMap.size < 4) {
    throw new Error("Member status configuration incomplete: missing industry or status definitions");
  }
  const client = getClient();
  const [worker] = await client.select({ id: workers.id, bargainingUnitId: workers.bargainingUnitId }).from(workers).where(eq8(workers.id, workerId));
  if (!worker) throw new Error(`Worker ${workerId} not found`);
  const previousCode = await getCurrentMemberStatusCode(workerId, industryId, statusMap);
  const signedCards = await client.select({ id: cardchecks.id }).from(cardchecks).where(and6(eq8(cardchecks.workerId, workerId), eq8(cardchecks.status, "signed"))).limit(1);
  const hasSignedCardCheck = signedCards.length > 0;
  let newCode;
  if (!hasSignedCardCheck) {
    newCode = "non";
  } else if (!duesAccountId) {
    newCode = "pend";
  } else {
    const ea = await storage.ledger.ea.getByEntityAndAccount("worker", workerId, duesAccountId);
    if (!ea) {
      newCode = "pend";
    } else {
      const latestPayment = await client.execute(sql6`
        SELECT date FROM ledger WHERE ea_id = ${ea.id} ORDER BY date DESC LIMIT 1
      `);
      if (latestPayment.rows.length === 0) {
        newCode = "pend";
      } else {
        const lastPaymentDateStr = String(latestPayment.rows[0].date).split("T")[0];
        const delinquentDays = await getDelinquentDaysForBu(worker.bargainingUnitId);
        const today = /* @__PURE__ */ new Date();
        const cutoffDate = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - delinquentDays));
        const cutoffStr = cutoffDate.toISOString().split("T")[0];
        newCode = lastPaymentDateStr >= cutoffStr ? "paid" : "delinquent";
      }
    }
  }
  const changed = previousCode !== newCode;
  if (changed) {
    const newStatus = statusMap.get(newCode);
    if (newStatus) {
      const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
      const existingToday = await client.execute(sql6`
        SELECT id FROM worker_msh
        WHERE worker_id = ${workerId} AND industry_id = ${industryId} AND date = ${today}
        LIMIT 1
      `);
      if (existingToday.rows.length > 0) {
        const existingId = existingToday.rows[0].id;
        await storage.workerMsh.updateWorkerMsh(existingId, {
          msId: newStatus.id,
          data: { source: "auto-scan" }
        });
      } else {
        await storage.workerMsh.createWorkerMsh({
          workerId,
          date: today,
          msId: newStatus.id,
          industryId,
          data: { source: "auto-scan" }
        });
      }
      logger.info("Member status updated by scan", {
        service: "member-status-scan",
        workerId,
        previousCode,
        newCode
      });
    }
  }
  return { workerId, previousStatusCode: previousCode, newStatusCode: newCode, changed };
}
async function scanAllWorkers(mode) {
  const statusMap = await getMemberStatusMap();
  const industryId = await getIndustryId();
  const duesAccountId = await getDuesAccountId();
  if (!industryId || statusMap.size < 4) {
    throw new Error("Member status configuration incomplete: missing industry or status definitions");
  }
  const client = getClient();
  const activeWorkers = await client.execute(sql6`
    SELECT DISTINCT ON (w.id) w.id, w.bargaining_unit_id
    FROM workers w
    INNER JOIN (
      SELECT DISTINCT ON (wh.worker_id) wh.worker_id, wh.employment_status_id
      FROM worker_hours wh
      ORDER BY wh.worker_id, wh.year DESC, wh.month DESC, wh.day DESC
    ) latest ON latest.worker_id = w.id
    INNER JOIN options_employment_status es ON es.id = latest.employment_status_id
    WHERE es.employed = true
  `);
  const workerRows = activeWorkers.rows;
  logger.info(`Member status scan: found ${workerRows.length} active workers`, {
    service: "member-status-scan",
    mode
  });
  const buDelinquentDaysCache = /* @__PURE__ */ new Map();
  const signedCardWorkers = /* @__PURE__ */ new Set();
  const signedResult = await client.execute(sql6`
    SELECT DISTINCT worker_id FROM cardchecks WHERE status = 'signed'
  `);
  for (const row of signedResult.rows) {
    signedCardWorkers.add(row.worker_id);
  }
  let eaMap = /* @__PURE__ */ new Map();
  if (duesAccountId) {
    const eaResult = await client.execute(sql6`
      SELECT id, entity_id FROM ledger_ea
      WHERE entity_type = 'worker' AND account_id = ${duesAccountId}
    `);
    for (const row of eaResult.rows) {
      eaMap.set(row.entity_id, row.id);
    }
  }
  let latestPaymentMap = /* @__PURE__ */ new Map();
  if (duesAccountId && eaMap.size > 0) {
    const paymentResult = await client.execute(sql6`
      SELECT DISTINCT ON (ea_id) ea_id, date
      FROM ledger
      WHERE ea_id = ANY(${sql6`ARRAY[${sql6.join(Array.from(eaMap.values()).map((id) => sql6`${id}`), sql6`, `)}]`}::varchar[])
      ORDER BY ea_id, date DESC
    `);
    for (const row of paymentResult.rows) {
      const workerId = [...eaMap.entries()].find(([, eaId]) => eaId === row.ea_id)?.[0];
      if (workerId) {
        latestPaymentMap.set(workerId, new Date(row.date));
      }
    }
  }
  const currentStatusMap = /* @__PURE__ */ new Map();
  const mshResult = await client.execute(sql6`
    SELECT DISTINCT ON (worker_id) worker_id, ms_id
    FROM worker_msh
    WHERE industry_id = ${industryId}
    ORDER BY worker_id, date DESC, id DESC
  `);
  for (const row of mshResult.rows) {
    const code = [...statusMap.entries()].find(([, s]) => s.id === row.ms_id)?.[0] || null;
    currentStatusMap.set(row.worker_id, code);
  }
  const result = {
    totalScanned: workerRows.length,
    changed: 0,
    unchanged: 0,
    errors: 0,
    details: { toMember: 0, toPending: 0, toDelinquent: 0, toNonMember: 0 }
  };
  const cutoffDate = /* @__PURE__ */ new Date();
  const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
  for (const workerRow of workerRows) {
    try {
      const wId = workerRow.id;
      const buId = workerRow.bargaining_unit_id;
      const hasSignedCard = signedCardWorkers.has(wId);
      const previousCode = currentStatusMap.get(wId) || null;
      let newCode;
      if (!hasSignedCard) {
        newCode = "non";
      } else if (!duesAccountId) {
        newCode = "pend";
      } else {
        const lastPayment = latestPaymentMap.get(wId);
        if (!lastPayment) {
          newCode = "pend";
        } else {
          let delinquentDays;
          if (buId && buDelinquentDaysCache.has(buId)) {
            delinquentDays = buDelinquentDaysCache.get(buId);
          } else if (buId) {
            delinquentDays = await getDelinquentDaysForBu(buId);
            buDelinquentDaysCache.set(buId, delinquentDays);
          } else {
            delinquentDays = DEFAULT_DELINQUENT_DAYS;
          }
          const buCutoff = /* @__PURE__ */ new Date();
          buCutoff.setDate(buCutoff.getDate() - delinquentDays);
          newCode = lastPayment >= buCutoff ? "paid" : "delinquent";
        }
      }
      if (previousCode !== newCode) {
        if (mode === "live") {
          const newStatus = statusMap.get(newCode);
          if (newStatus) {
            await storage.workerMsh.createWorkerMsh({
              workerId: wId,
              date: today,
              msId: newStatus.id,
              industryId,
              data: { source: "auto-scan" }
            });
          }
        }
        result.changed++;
        if (newCode === "paid") result.details.toMember++;
        else if (newCode === "pend") result.details.toPending++;
        else if (newCode === "delinquent") result.details.toDelinquent++;
        else if (newCode === "non") result.details.toNonMember++;
      } else {
        result.unchanged++;
      }
    } catch (error) {
      result.errors++;
      logger.error("Error scanning worker member status", {
        service: "member-status-scan",
        workerId: workerRow.id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  logger.info("Member status scan completed", {
    service: "member-status-scan",
    mode,
    ...result
  });
  return result;
}
var DEFAULT_DELINQUENT_DAYS;
var init_member_status_scan = __esm({
  "server/services/member-status-scan.ts"() {
    "use strict";
    init_storage();
    init_charge_config_resolution();
    init_logger();
    init_transaction_context();
    init_schema();
    init_schema3();
    DEFAULT_DELINQUENT_DAYS = 60;
  }
});

// server/plugins/wizards/engine/types/btu_dues_allocation.ts
import { parse as parseCSV4 } from "csv-parse/sync";
import * as XLSX4 from "xlsx";
import { eq as eq9, sql as sql7 } from "drizzle-orm";
function filterEmptyColumns4(rows) {
  if (rows.length === 0) return rows;
  const maxCols = Math.max(...rows.map((row) => row.length));
  const nonEmptyColIndices = [];
  for (let colIdx = 0; colIdx < maxCols; colIdx++) {
    const hasData = rows.some((row) => {
      const cell = row[colIdx];
      return cell !== null && cell !== void 0 && cell !== "";
    });
    if (hasData) {
      nonEmptyColIndices.push(colIdx);
    }
  }
  return rows.map((row) => nonEmptyColIndices.map((colIdx) => row[colIdx] ?? ""));
}
function parseDate(value) {
  if (!value) return null;
  if (typeof value === "number" || typeof value === "string" && /^\d+$/.test(value.trim())) {
    const serialNumber = typeof value === "number" ? value : parseInt(value.trim(), 10);
    if (serialNumber > 0 && serialNumber < 1e5) {
      const excelEpoch = new Date(1899, 11, 30);
      const date = new Date(excelEpoch.getTime() + serialNumber * 24 * 60 * 60 * 1e3);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }
  }
  const str = String(value).trim();
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(str)) {
    const parts = str.split("/");
    const month = parseInt(parts[0], 10) - 1;
    const day = parseInt(parts[1], 10);
    let year = parseInt(parts[2], 10);
    if (year < 100) {
      year += year < 50 ? 2e3 : 1900;
    }
    return new Date(year, month, day);
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}
var BtuDuesAllocationWizard, btuDuesAllocation;
var init_btu_dues_allocation = __esm({
  "server/plugins/wizards/engine/types/btu_dues_allocation.ts"() {
    "use strict";
    init_feed();
    init_base();
    init_storage();
    init_worker_import();
    init_bargaining_units();
    init_charge_config_resolution();
    init_charge();
    init_member_status_scan();
    init_files();
    init_logger();
    init_schema3();
    BtuDuesAllocationWizard = class _BtuDuesAllocationWizard extends FeedWizard {
      constructor() {
        super(...arguments);
        this.name = "btu_dues_allocation";
        this.displayName = "BTU Dues Allocation Import";
        this.description = "Import dues allocations from payroll deduction files, creating payment records for workers";
        this.isFeed = true;
        this.entityType = void 0;
        this.requiredComponent = "sitespecific.btu";
      }
      getSteps() {
        return [
          { id: "upload", name: "Upload", description: "Upload the dues allocation file" },
          { id: "map", name: "Map Columns", description: "Map file columns to dues fields" },
          { id: "validate", name: "Validate", description: "Validate data before processing" },
          { id: "process", name: "Process", description: "Create payment and ledger records" },
          { id: "results", name: "Results", description: "Review import results" }
        ];
      }
      getStatuses() {
        return createStandardStatuses();
      }
      getLaunchArguments() {
        return [];
      }
      getFields() {
        return [
          {
            id: "bpsEmployeeId",
            name: "Employee ID",
            type: "string",
            required: true,
            description: "BPS Employee ID to match with workers",
            displayOrder: 1
          },
          {
            id: "amount",
            name: "Amount Deducted",
            type: "number",
            required: true,
            description: "Dues amount deducted",
            displayOrder: 2
          },
          {
            id: "date",
            name: "Date",
            type: "date",
            required: true,
            description: "Date of the deduction",
            displayOrder: 3
          },
          {
            id: "deductionCode",
            name: "Deduction Code",
            type: "string",
            required: false,
            description: "Payroll deduction code (optional)",
            displayOrder: 4
          },
          {
            id: "workerName",
            name: "Worker Name",
            type: "string",
            required: false,
            description: "Worker name for reference (optional)",
            displayOrder: 5
          }
        ];
      }
      async validateRow(row, rowIndex, mode) {
        const errors = await super.validateRow(row, rowIndex, mode);
        const btuStorage = createBtuWorkerImportStorage();
        const bpsEmployeeId = row.bpsEmployeeId;
        if (!bpsEmployeeId || String(bpsEmployeeId).trim() === "") {
          errors.push({
            rowIndex,
            field: "bpsEmployeeId",
            message: "Employee ID is required",
            value: bpsEmployeeId
          });
        }
        const amount = row.amount;
        if (amount === void 0 || amount === null || amount === "") {
          errors.push({
            rowIndex,
            field: "amount",
            message: "Amount is required",
            value: amount
          });
        } else {
          const numAmount = parseFloat(String(amount).replace(/[,$]/g, ""));
          if (isNaN(numAmount) || numAmount <= 0) {
            errors.push({
              rowIndex,
              field: "amount",
              message: "Amount must be a positive number",
              value: amount
            });
          }
        }
        const date = row.date;
        if (!date) {
          errors.push({
            rowIndex,
            field: "date",
            message: "Date is required",
            value: date
          });
        } else {
          const parsedDate = parseDate(date);
          if (!parsedDate) {
            errors.push({
              rowIndex,
              field: "date",
              message: "Invalid date format",
              value: date
            });
          }
        }
        return errors;
      }
      async generateFeed(config, data) {
        return {
          recordCount: 0,
          generatedAt: /* @__PURE__ */ new Date()
        };
      }
      async processFeedData(wizardId, batchSize = 100, onProgress) {
        const btuStorage = createBtuWorkerImportStorage();
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          throw new Error("Wizard not found");
        }
        const wizardData = wizard.data;
        const fileId = wizardData?.uploadedFileId;
        const columnMapping = wizardData?.columnMapping || {};
        const hasHeaders = wizardData?.hasHeaders ?? true;
        if (!fileId) {
          throw new Error("No uploaded file found");
        }
        const pluginConfigs = (await storage.pluginConfigs.search("charge", {
          pluginId: "btu-dues-allocation",
          enabled: true,
          scope: "global"
        })).map(toChargeConfig);
        if (pluginConfigs.length === 0) {
          throw new Error("BTU Dues Allocation plugin is not configured. Please configure it in Ledger > Charge Plugins.");
        }
        const settings = pluginConfigs[0].settings;
        const configuredAccountIds = settings?.accountIds || [];
        if (configuredAccountIds.length === 0) {
          throw new Error("No ledger accounts configured for BTU Dues Allocation plugin.");
        }
        const accountId = configuredAccountIds[0];
        const file = await storage.files.getById(fileId);
        if (!file) {
          throw new Error("File not found");
        }
        const buffer = await fileSystemService.download(file.fileSystemId, file.storagePath);
        let rawRows = [];
        if (file.mimeType === "text/csv") {
          rawRows = parseCSV4(buffer, {
            columns: false,
            skip_empty_lines: true,
            relax_column_count: true
          });
        } else if (file.mimeType?.includes("spreadsheet") || file.mimeType?.includes("excel")) {
          const workbook = XLSX4.read(buffer, { type: "buffer" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          rawRows = XLSX4.utils.sheet_to_json(firstSheet, { header: 1 });
        } else {
          throw new Error("Unsupported file type");
        }
        rawRows = filterEmptyColumns4(rawRows);
        const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;
        const mappedRows = dataRows.map((row) => {
          const mapped = {};
          Object.entries(columnMapping).forEach(([sourceCol, fieldId]) => {
            if (fieldId && fieldId !== "_unmapped") {
              const colIndex = parseInt(sourceCol.replace("col_", ""));
              mapped[fieldId] = row[colIndex];
            }
          });
          return mapped;
        });
        const totalRows = mappedRows.length;
        let createdCount = 0;
        let updatedCount = 0;
        let failureCount = 0;
        let skippedDuplicateCount = 0;
        let workerNotFoundCount = 0;
        const allErrors = [];
        const rowResults = [];
        const allocatedWorkers = /* @__PURE__ */ new Map();
        const workersNotFound = [];
        const transactionDateSet = /* @__PURE__ */ new Set();
        for (let i = 0; i < totalRows; i += batchSize) {
          const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
          for (let j = 0; j < batch.length; j++) {
            const rowIndex = i + j;
            const row = batch[j];
            try {
              const bpsEmployeeId = row.bpsEmployeeId?.toString().trim();
              if (!bpsEmployeeId) {
                throw new Error("Employee ID is missing");
              }
              const worker = await btuStorage.findWorkerByBpsEmployeeId(bpsEmployeeId);
              if (!worker) {
                const amountStr2 = String(row.amount || "0").replace(/[,$]/g, "");
                const amount2 = parseFloat(amountStr2);
                const transactionDate2 = parseDate(row.date);
                workersNotFound.push({
                  rowIndex,
                  bpsEmployeeId,
                  workerNameFromFile: row.workerName?.toString().trim() || null,
                  amount: isNaN(amount2) ? 0 : amount2,
                  date: transactionDate2 ? transactionDate2.toISOString().split("T")[0] : row.date?.toString() || "",
                  deductionCode: row.deductionCode?.toString().trim() || null
                });
                workerNotFoundCount++;
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: `Worker not found with Employee ID: ${bpsEmployeeId} - tracked for review`
                });
                logger.warn("Worker not found during dues allocation", {
                  service: "btu-dues-allocation-wizard",
                  wizardId,
                  rowIndex,
                  bpsEmployeeId
                });
                continue;
              }
              const contact = await storage.contacts.getContact(worker.contactId);
              let workerName = `Worker ${bpsEmployeeId}`;
              if (contact) {
                const nameParts = [contact.family, contact.given].filter(Boolean);
                workerName = nameParts.length > 0 ? nameParts.join(", ") : workerName;
              }
              const amountStr = String(row.amount).replace(/[,$]/g, "");
              const amount = parseFloat(amountStr);
              if (isNaN(amount) || amount <= 0) {
                throw new Error("Invalid amount");
              }
              const transactionDate = parseDate(row.date);
              if (!transactionDate) {
                throw new Error("Invalid date");
              }
              const deductionCode = row.deductionCode?.toString().trim() || null;
              const duesContext = {
                trigger: "dues_import_saved" /* DUES_IMPORT_SAVED */,
                wizardId,
                rowIndex,
                workerId: worker.id,
                workerName,
                bpsEmployeeId,
                amount: amount.toFixed(2),
                transactionDate,
                accountId,
                deductionCode,
                memo: `Dues deduction ${deductionCode ? `(${deductionCode})` : ""} - ${bpsEmployeeId}`
              };
              const result = await executeChargePlugins(duesContext);
              const skippedDuplicate = result.executed.find((e) => e.success && e.skippedDuplicate);
              if (result.totalTransactions.length > 0) {
                createdCount++;
                transactionDateSet.add(transactionDate.toISOString().split("T")[0]);
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: `Created dues entry for ${workerName}: $${amount.toFixed(2)}`
                });
                if (!allocatedWorkers.has(worker.id)) {
                  let bargainingUnitName = null;
                  if (worker.bargainingUnitId) {
                    const bu = await storage.bargainingUnits.getBargainingUnitById(worker.bargainingUnitId);
                    bargainingUnitName = bu?.name || null;
                  }
                  const employerNames = [];
                  if (worker.denormEmployerIds && worker.denormEmployerIds.length > 0) {
                    for (const empId of worker.denormEmployerIds) {
                      const emp = await storage.employers.getEmployer(empId);
                      if (emp) employerNames.push(emp.name);
                    }
                  }
                  allocatedWorkers.set(worker.id, {
                    workerId: worker.id,
                    workerSiriusId: worker.siriusId,
                    workerName,
                    bpsEmployeeId,
                    bargainingUnitId: worker.bargainingUnitId,
                    bargainingUnitName,
                    employerNames,
                    amount
                  });
                } else {
                  const existing = allocatedWorkers.get(worker.id);
                  existing.amount += amount;
                }
              } else if (skippedDuplicate) {
                skippedDuplicateCount++;
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: skippedDuplicate.message || `Skipped: duplicate entry for ${workerName} on this date`
                });
              } else {
                const pluginError = result.executed.find((e) => !e.success)?.error;
                if (pluginError) {
                  throw new Error(pluginError);
                }
                failureCount++;
                rowResults.push({
                  rowIndex,
                  status: "error",
                  message: "No ledger entries created - check plugin configuration"
                });
                allErrors.push({
                  rowIndex,
                  message: "No ledger entries created",
                  data: row
                });
              }
            } catch (err) {
              failureCount++;
              const errorMessage = err instanceof Error ? err.message : "Unknown error";
              allErrors.push({
                rowIndex,
                message: errorMessage,
                data: row
              });
              rowResults.push({
                rowIndex,
                status: "error",
                message: errorMessage
              });
              logger.error("Dues allocation processing error", {
                service: "btu-dues-allocation-wizard",
                wizardId,
                rowIndex,
                error: errorMessage
              });
            }
          }
          if (onProgress) {
            onProgress({
              processed: Math.min(i + batchSize, totalRows),
              total: totalRows,
              createdCount,
              updatedCount,
              successCount: createdCount + updatedCount,
              failureCount
            });
          }
        }
        const allocatedWorkersList = Array.from(allocatedWorkers.values());
        const comparisonReport = await _BtuDuesAllocationWizard.generateComparisonReport(
          allocatedWorkersList,
          workersNotFound,
          accountId,
          wizardId
        );
        const results = {
          totalRows,
          createdCount,
          updatedCount,
          successCount: createdCount,
          failureCount,
          errors: allErrors,
          rowResults,
          completedAt: /* @__PURE__ */ new Date()
        };
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            processResults: results,
            skippedDuplicateCount,
            cardCheckComparisonReport: comparisonReport,
            allocatedWorkers: allocatedWorkersList,
            transactionDates: Array.from(transactionDateSet).sort(),
            accountId
          },
          status: failureCount === 0 ? "completed" : "completed_with_errors"
        });
        const uniqueWorkerIds = new Set(allocatedWorkersList.map((w) => w.workerId));
        let msUpdated = 0;
        for (const wId of uniqueWorkerIds) {
          try {
            const scanResult = await scanWorkerMemberStatus(wId);
            if (scanResult.changed) msUpdated++;
          } catch (err) {
            logger.error("Failed to rescan member status after dues import", {
              service: "btu-dues-allocation",
              workerId: wId,
              error: err instanceof Error ? err.message : String(err)
            });
          }
        }
        if (msUpdated > 0) {
          logger.info(`Updated member status for ${msUpdated} workers after dues import`, {
            service: "btu-dues-allocation",
            wizardId,
            totalWorkers: uniqueWorkerIds.size,
            statusUpdated: msUpdated
          });
        }
        return results;
      }
      static async generateComparisonReport(allocatedWorkersList, workersNotFound, accountId, wizardId) {
        const signedCardchecks = await storage.readOnly.query(async (db2) => {
          const signedCards = await db2.select().from(cardchecks).where(eq9(cardchecks.status, "signed"));
          if (signedCards.length === 0) return [];
          const workersData = await db2.select({
            id: workers.id,
            siriusId: workers.siriusId,
            contactId: workers.contactId,
            bargainingUnitId: workers.bargainingUnitId,
            denormEmployerIds: sql7`(SELECT array_agg(wed.employer_id) FROM worker_employment_denorm wed WHERE wed.worker_id = ${workers.id})`
          }).from(workers);
          const workerMap = new Map(workersData.map((w) => [w.id, w]));
          const contactsData = await db2.select({
            id: contacts.id,
            given: contacts.given,
            family: contacts.family,
            displayName: contacts.displayName
          }).from(contacts);
          const contactMap = new Map(contactsData.map((c) => [c.id, c]));
          const buData = await db2.select({ id: bargainingUnits.id, name: bargainingUnits.name }).from(bargainingUnits);
          const buMap = new Map(buData.map((b) => [b.id, b.name]));
          const employerData = await db2.select({ id: employers.id, name: employers.name }).from(employers);
          const employerMap = new Map(employerData.map((e) => [e.id, e.name]));
          const rows = [];
          for (const card of signedCards) {
            const worker = workerMap.get(card.workerId);
            if (!worker) continue;
            const contact = contactMap.get(worker.contactId);
            const workerName = contact ? `${contact.family || ""}, ${contact.given || ""}`.trim().replace(/^,\s*|,\s*$/g, "") || contact.displayName || `Worker #${worker.siriusId}` : `Worker #${worker.siriusId}`;
            const employerNames = [];
            if (worker.denormEmployerIds) {
              for (const empId of worker.denormEmployerIds) {
                const name = employerMap.get(empId);
                if (name) employerNames.push(name);
              }
            }
            rows.push({
              cardcheckId: card.id,
              workerId: card.workerId,
              workerSiriusId: worker.siriusId,
              workerName,
              bargainingUnitId: worker.bargainingUnitId,
              bargainingUnitName: worker.bargainingUnitId ? buMap.get(worker.bargainingUnitId) || null : null,
              employerNames,
              rate: card.rate,
              signedDate: card.signedDate
            });
          }
          return rows;
        });
        const cardCheckByWorkerId = /* @__PURE__ */ new Map();
        for (const cc of signedCardchecks) {
          cardCheckByWorkerId.set(cc.workerId, cc);
        }
        const bargainingUnitStorage = createBargainingUnitStorage();
        const allBargainingUnits = await bargainingUnitStorage.getAllBargainingUnits();
        const buRateMap = /* @__PURE__ */ new Map();
        for (const bu of allBargainingUnits) {
          const data = bu.data;
          const rawRates = data?.accountRates?.[accountId];
          if (rawRates !== void 0) {
            if (typeof rawRates === "number") {
              buRateMap.set(bu.id, [rawRates]);
            } else if (Array.isArray(rawRates)) {
              const rates = rawRates.map((r) => r.rate);
              if (rates.length > 0) {
                buRateMap.set(bu.id, rates);
              }
            }
          }
        }
        const btuStorage = createBtuWorkerImportStorage();
        const bpsIdType = await btuStorage.ensureBpsEmployeeIdType();
        const workerIdRows = await storage.readOnly.query(
          async (db2) => db2.select({ workerId: workerIds.workerId, value: workerIds.value }).from(workerIds).where(eq9(workerIds.typeId, bpsIdType.id))
        );
        const bpsIdByWorkerId = /* @__PURE__ */ new Map();
        for (const row of workerIdRows) {
          bpsIdByWorkerId.set(row.workerId, row.value);
        }
        const allocatedWorkerIds = /* @__PURE__ */ new Set();
        const comparisonReport = {
          matchingRate: [],
          mismatchingRate: [],
          noCardCheck: [],
          cardCheckMissingRate: [],
          cardCheckNoAllocation: [],
          workerNotFound: workersNotFound
        };
        for (const allocated of allocatedWorkersList) {
          allocatedWorkerIds.add(allocated.workerId);
          const cardCheck = cardCheckByWorkerId.get(allocated.workerId);
          let effectiveRates = null;
          if (cardCheck) {
            if (cardCheck.rate !== null) {
              effectiveRates = [cardCheck.rate];
            } else if (cardCheck.bargainingUnitId) {
              effectiveRates = buRateMap.get(cardCheck.bargainingUnitId) ?? null;
            }
          }
          const displayRate = effectiveRates && effectiveRates.length > 0 ? effectiveRates[0] : null;
          const entry = {
            workerId: allocated.workerId,
            workerSiriusId: allocated.workerSiriusId,
            workerName: allocated.workerName,
            bpsEmployeeId: allocated.bpsEmployeeId || bpsIdByWorkerId.get(allocated.workerId) || null,
            bargainingUnitName: allocated.bargainingUnitName,
            employerNames: allocated.employerNames,
            allocatedAmount: allocated.amount,
            cardCheckRate: displayRate
          };
          if (!cardCheck) {
            comparisonReport.noCardCheck.push(entry);
          } else if (!effectiveRates || effectiveRates.length === 0) {
            comparisonReport.cardCheckMissingRate.push(entry);
          } else if (effectiveRates.some((r) => Math.abs(r - allocated.amount) < 0.01)) {
            comparisonReport.matchingRate.push(entry);
          } else {
            comparisonReport.mismatchingRate.push(entry);
          }
        }
        const employedWorkerIds = await storage.readOnly.query(async (db2) => {
          const result = await db2.execute(sql7`
        SELECT latest.worker_id
        FROM (
          SELECT DISTINCT ON (wh.worker_id) wh.worker_id, wh.employment_status_id
          FROM worker_hours wh
          ORDER BY wh.worker_id, wh.year DESC, wh.month DESC, wh.day DESC
        ) latest
        JOIN options_employment_status es ON es.id = latest.employment_status_id
        WHERE es.employed = true
      `);
          return new Set(
            result.rows.map((r) => r.worker_id)
          );
        });
        for (const cardCheck of signedCardchecks) {
          if (!allocatedWorkerIds.has(cardCheck.workerId) && employedWorkerIds.has(cardCheck.workerId)) {
            let effectiveCardRate = cardCheck.rate;
            if (effectiveCardRate === null && cardCheck.bargainingUnitId) {
              const buRates = buRateMap.get(cardCheck.bargainingUnitId);
              effectiveCardRate = buRates && buRates.length > 0 ? buRates[0] : null;
            }
            comparisonReport.cardCheckNoAllocation.push({
              workerId: cardCheck.workerId,
              workerSiriusId: cardCheck.workerSiriusId,
              workerName: cardCheck.workerName,
              bpsEmployeeId: bpsIdByWorkerId.get(cardCheck.workerId) || null,
              bargainingUnitName: cardCheck.bargainingUnitName,
              employerNames: cardCheck.employerNames,
              cardCheckRate: effectiveCardRate
            });
          }
        }
        logger.info("Card check comparison report generated", {
          service: "btu-dues-allocation-wizard",
          wizardId,
          matchingRate: comparisonReport.matchingRate.length,
          mismatchingRate: comparisonReport.mismatchingRate.length,
          noCardCheck: comparisonReport.noCardCheck.length,
          cardCheckMissingRate: comparisonReport.cardCheckMissingRate.length,
          cardCheckNoAllocation: comparisonReport.cardCheckNoAllocation.length,
          workerNotFound: comparisonReport.workerNotFound.length
        });
        return comparisonReport;
      }
      async rescanComparison(wizardId) {
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) throw new Error("Wizard not found");
        const wizardData = wizard.data;
        const allocatedWorkersList = wizardData?.allocatedWorkers;
        if (!allocatedWorkersList || allocatedWorkersList.length === 0) {
          throw new Error("No allocated worker data available for rescan. This wizard may have been processed before this feature was available.");
        }
        let accountId = wizardData?.accountId;
        if (!accountId) {
          const pluginConfigs = (await storage.pluginConfigs.search("charge", {
            pluginId: "btu-dues-allocation",
            enabled: true,
            scope: "global"
          })).map(toChargeConfig);
          const settings = pluginConfigs[0]?.settings;
          accountId = settings?.accountIds?.[0];
          if (!accountId) throw new Error("No account ID found in wizard data or plugin configuration");
        }
        const workersNotFound = wizardData?.cardCheckComparisonReport?.workerNotFound || [];
        const comparisonReport = await _BtuDuesAllocationWizard.generateComparisonReport(
          allocatedWorkersList,
          workersNotFound,
          accountId,
          wizardId
        );
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            cardCheckComparisonReport: comparisonReport,
            lastRescanAt: (/* @__PURE__ */ new Date()).toISOString()
          }
        });
        return comparisonReport;
      }
    };
    btuDuesAllocation = new BtuDuesAllocationWizard();
  }
});

// server/plugins/wizards/plugins/btu-dues-allocation.ts
var feed2, btuDuesAllocationPlugin;
var init_btu_dues_allocation2 = __esm({
  "server/plugins/wizards/plugins/btu-dues-allocation.ts"() {
    "use strict";
    init_registry();
    init_btu_dues_allocation();
    init_feed_steps();
    feed2 = new BtuDuesAllocationWizard();
    btuDuesAllocationPlugin = {
      id: "btu_dues_allocation",
      name: "BTU Dues Allocation Import",
      description: "Import dues deductions from BTU files, creating payment and ledger records matched to workers",
      requiredComponent: "sitespecific.btu",
      category: "Import",
      needsReadOnlyDb: true,
      prepareUpdate: prepareFeedDataUpdate,
      steps: [
        buildUploadStep(feed2, "Upload the dues allocation file"),
        buildMapStep(feed2, "Map Columns", "Map file columns to dues fields"),
        buildValidateStep(feed2),
        buildProcessStep(feed2),
        buildFeedResultsStep({
          run: async (ctx) => {
            await feed2.rescanComparison(ctx.wizardId);
          }
        })
      ]
    };
    registerWizardPlugin(btuDuesAllocationPlugin);
  }
});

// server/plugins/wizards/engine/types/btu_cardcheck_import.ts
import { parse as parseCSV5 } from "csv-parse/sync";
import * as XLSX5 from "xlsx";
import { eq as eq10 } from "drizzle-orm";
function filterEmptyColumns5(rows) {
  if (rows.length === 0) return rows;
  const maxCols = Math.max(...rows.map((row) => row.length));
  const nonEmptyColIndices = [];
  for (let colIdx = 0; colIdx < maxCols; colIdx++) {
    const hasData = rows.some((row) => {
      const cell = row[colIdx];
      return cell !== null && cell !== void 0 && cell !== "";
    });
    if (hasData) {
      nonEmptyColIndices.push(colIdx);
    }
  }
  return rows.map((row) => nonEmptyColIndices.map((colIdx) => row[colIdx] ?? ""));
}
function parseDate2(value) {
  if (!value) return null;
  let str = String(value).trim();
  if (!str) return null;
  if (/^\d{5}$/.test(str)) {
    const excelEpoch = new Date(1899, 11, 30);
    const days = parseInt(str, 10);
    const result = new Date(excelEpoch.getTime() + days * 864e5);
    if (!isNaN(result.getTime())) return result;
  }
  str = str.replace(/\s*[-–]\s*\d{1,2}:\d{2}(:\d{2})?\s*$/, "").trim();
  str = str.replace(/\s+\d{1,2}:\d{2}(:\d{2})?\s*(AM|PM)?\s*$/i, "").trim();
  const mmddyyyy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (mmddyyyy) {
    let year = parseInt(mmddyyyy[3]);
    if (year < 100) year += 2e3;
    const result = new Date(year, parseInt(mmddyyyy[1]) - 1, parseInt(mmddyyyy[2]));
    if (!isNaN(result.getTime())) return result;
  }
  const yyyymmdd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (yyyymmdd) {
    const result = new Date(parseInt(yyyymmdd[1]), parseInt(yyyymmdd[2]) - 1, parseInt(yyyymmdd[3]));
    if (!isNaN(result.getTime())) return result;
  }
  const fallback = new Date(str);
  if (!isNaN(fallback.getTime())) return fallback;
  return null;
}
function normalizeCardcheckStatus(value) {
  if (!value) return null;
  const str = String(value).toLowerCase().trim();
  if (str === "signed" || str === "sign" || str === "s") return "signed";
  if (str === "revoked" || str === "revoke" || str === "r" || str === "rev") return "revoked";
  return null;
}
var BtuCardcheckImportWizard, btuCardcheckImport;
var init_btu_cardcheck_import = __esm({
  "server/plugins/wizards/engine/types/btu_cardcheck_import.ts"() {
    "use strict";
    init_feed();
    init_base();
    init_storage();
    init_worker_import();
    init_files();
    init_schema();
    BtuCardcheckImportWizard = class extends FeedWizard {
      constructor() {
        super(...arguments);
        this.name = "btu_cardcheck_import";
        this.displayName = "BTU Card Check Import";
        this.description = "Import card check records from a file, matching workers by BPS Employee ID";
        this.isFeed = true;
        this.entityType = void 0;
        this.requiredComponent = "sitespecific.btu";
      }
      getSteps() {
        return [
          { id: "upload", name: "Upload", description: "Upload the card check file" },
          { id: "map", name: "Map Columns", description: "Map file columns to card check fields" },
          { id: "configure", name: "Configure", description: "Select the card check definition" },
          { id: "validate", name: "Validate", description: "Validate data before processing" },
          { id: "process", name: "Process", description: "Create card check records" },
          { id: "results", name: "Results", description: "Review import results" }
        ];
      }
      getStatuses() {
        return createStandardStatuses();
      }
      getLaunchArguments() {
        return [];
      }
      getFields() {
        return [
          {
            id: "bpsEmployeeId",
            name: "BPS Employee ID",
            type: "string",
            required: true,
            description: "BPS Employee ID to match workers",
            displayOrder: 1
          },
          {
            id: "signatureDate",
            name: "Signature Date",
            type: "date",
            required: true,
            description: "Date the card check was signed or revoked",
            format: "date",
            displayOrder: 2
          },
          {
            id: "status",
            name: "Status",
            type: "string",
            required: false,
            description: "Card check status: signed or revoked (defaults to signed if not mapped)",
            displayOrder: 3
          },
          {
            id: "nid",
            name: "S1 NID",
            type: "string",
            required: false,
            description: "External system node ID (S1 NID) for linking with the scraper",
            displayOrder: 4
          },
          {
            id: "bargainingUnit",
            name: "Bargaining Unit",
            type: "string",
            required: false,
            description: "Bargaining unit name (optional, overrides worker default)",
            displayOrder: 5
          }
        ];
      }
      async validateRow(row, rowIndex, mode) {
        const errors = await super.validateRow(row, rowIndex, mode);
        const bpsEmployeeId = row.bpsEmployeeId;
        if (!bpsEmployeeId || String(bpsEmployeeId).trim() === "") {
          errors.push({
            rowIndex,
            field: "bpsEmployeeId",
            message: "BPS Employee ID is required",
            value: bpsEmployeeId
          });
        }
        const signatureDate = row.signatureDate;
        if (signatureDate) {
          const parsed = parseDate2(signatureDate);
          if (!parsed) {
            errors.push({
              rowIndex,
              field: "signatureDate",
              message: "Invalid date format for Signature Date",
              value: signatureDate
            });
          }
        }
        if (row.status) {
          const normalized = normalizeCardcheckStatus(row.status);
          if (!normalized) {
            errors.push({
              rowIndex,
              field: "status",
              message: 'Status must be "signed" or "revoked"',
              value: row.status
            });
          }
        }
        return errors;
      }
      async generateFeed(config, data) {
        return {
          recordCount: 0,
          generatedAt: /* @__PURE__ */ new Date()
        };
      }
      async processFeedData(wizardId, batchSize = 100, onProgress) {
        const btuStorage = createBtuWorkerImportStorage();
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          throw new Error("Wizard not found");
        }
        const wizardData = wizard.data;
        const fileId = wizardData?.uploadedFileId;
        const columnMapping = wizardData?.columnMapping || {};
        const hasHeaders = wizardData?.hasHeaders ?? true;
        const cardcheckDefinitionId = wizardData?.cardcheckDefinitionId;
        if (!fileId) {
          throw new Error("No uploaded file found");
        }
        if (!cardcheckDefinitionId) {
          throw new Error("No card check definition selected");
        }
        const file = await storage.files.getById(fileId);
        if (!file) {
          throw new Error("File not found");
        }
        const buffer = await fileSystemService.download(file.fileSystemId, file.storagePath);
        let rawRows = [];
        if (file.mimeType === "text/csv") {
          rawRows = parseCSV5(buffer, {
            columns: false,
            skip_empty_lines: true,
            relax_column_count: true
          });
        } else if (file.mimeType?.includes("spreadsheet") || file.mimeType?.includes("excel")) {
          const workbook = XLSX5.read(buffer, { type: "buffer" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          rawRows = XLSX5.utils.sheet_to_json(firstSheet, { header: 1 });
        } else {
          throw new Error("Unsupported file type");
        }
        rawRows = filterEmptyColumns5(rawRows);
        const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;
        const mappedRows = dataRows.map((row) => {
          const mapped = {};
          Object.entries(columnMapping).forEach(([sourceCol, fieldId]) => {
            if (fieldId && fieldId !== "_unmapped") {
              const colIndex = parseInt(sourceCol.replace("col_", ""));
              mapped[fieldId] = row[colIndex];
            }
          });
          return mapped;
        });
        const bargainingUnitsResult = await storage.bargainingUnits.getAllBargainingUnits();
        const buNameMap = /* @__PURE__ */ new Map();
        for (const bu of bargainingUnitsResult) {
          buNameMap.set(bu.name.toLowerCase().trim(), bu.id);
          const shortName = bu.name.toLowerCase().replace(/\s*unit\s*/gi, "").trim();
          buNameMap.set(shortName, bu.id);
        }
        const totalRows = mappedRows.length;
        let createdCount = 0;
        let updatedCount = 0;
        let failureCount = 0;
        const allErrors = [];
        const rowResults = [];
        const cardchecksCreated = [];
        const skippedDuplicate = [];
        const notFoundBpsIds = [];
        for (let i = 0; i < totalRows; i += batchSize) {
          const batch = mappedRows.slice(i, Math.min(i + batchSize, totalRows));
          for (let j = 0; j < batch.length; j++) {
            const rowIndex = i + j;
            const row = batch[j];
            try {
              const bpsEmployeeId = row.bpsEmployeeId?.toString().trim();
              if (!bpsEmployeeId) {
                throw new Error("BPS Employee ID is missing");
              }
              const worker = await btuStorage.findWorkerByBpsEmployeeId(bpsEmployeeId);
              if (!worker) {
                notFoundBpsIds.push({ bpsEmployeeId, rowIndex });
                failureCount++;
                rowResults.push({
                  rowIndex,
                  status: "error",
                  message: `Worker not found for BPS Employee ID: ${bpsEmployeeId}`
                });
                continue;
              }
              const signedDate = parseDate2(row.signatureDate);
              if (!signedDate) {
                throw new Error(`Invalid signature date: ${row.signatureDate}`);
              }
              const cardcheckStatus = normalizeCardcheckStatus(row.status) || "signed";
              const externalId = row.nid ? String(row.nid).trim() : void 0;
              let bargainingUnitId = worker.bargainingUnitId;
              if (row.bargainingUnit) {
                const buName = String(row.bargainingUnit).toLowerCase().trim();
                const matchedBuId = buNameMap.get(buName);
                if (matchedBuId) {
                  bargainingUnitId = matchedBuId;
                }
              }
              const workerContact = await storage.contacts.getContact(worker.contactId);
              const workerName = workerContact ? `${workerContact.family || ""}, ${workerContact.given || ""}`.trim().replace(/^,\s*|,\s*$/g, "") || workerContact.displayName || `Worker #${worker.siriusId}` : `Worker #${worker.siriusId}`;
              const buMatch = bargainingUnitId ? bargainingUnitsResult.find((b) => b.id === bargainingUnitId) : null;
              const workerInfo = {
                workerId: worker.id,
                bpsEmployeeId,
                workerName,
                signedDate: signedDate.toISOString().split("T")[0],
                bargainingUnitName: buMatch?.name,
                status: cardcheckStatus,
                externalId
              };
              if (externalId) {
                const [existingByExternalId] = await storage.readOnly.query(
                  async (db2) => db2.select().from(cardchecks).where(eq10(cardchecks.externalId, externalId))
                );
                if (existingByExternalId) {
                  skippedDuplicate.push(workerInfo);
                  updatedCount++;
                  rowResults.push({
                    rowIndex,
                    status: "success",
                    message: `Skipped duplicate card check (external ID ${externalId} already exists) for ${workerName} (BPS ID: ${bpsEmployeeId})`
                  });
                  continue;
                }
              }
              try {
                await storage.cardchecks.createCardcheck({
                  workerId: worker.id,
                  cardcheckDefinitionId,
                  status: cardcheckStatus,
                  signedDate,
                  bargainingUnitId,
                  externalId: externalId || void 0
                });
                createdCount++;
                cardchecksCreated.push(workerInfo);
                rowResults.push({
                  rowIndex,
                  status: "success",
                  message: `Created ${cardcheckStatus} card check for ${workerName} (BPS ID: ${bpsEmployeeId})`
                });
              } catch (createErr) {
                if (createErr?.message?.includes("DUPLICATE_SIGNED")) {
                  skippedDuplicate.push(workerInfo);
                  updatedCount++;
                  rowResults.push({
                    rowIndex,
                    status: "success",
                    message: `Skipped duplicate signed card check for ${workerName} (BPS ID: ${bpsEmployeeId})`
                  });
                } else {
                  throw createErr;
                }
              }
            } catch (err) {
              failureCount++;
              const errorMessage = err instanceof Error ? err.message : "Unknown error";
              allErrors.push({
                rowIndex,
                message: errorMessage,
                data: row
              });
              rowResults.push({
                rowIndex,
                status: "error",
                message: errorMessage
              });
            }
          }
          if (onProgress) {
            onProgress({
              processed: Math.min(i + batchSize, totalRows),
              total: totalRows,
              createdCount,
              updatedCount,
              successCount: createdCount + updatedCount,
              failureCount
            });
          }
        }
        const results = {
          totalRows,
          createdCount,
          updatedCount,
          successCount: createdCount + updatedCount,
          failureCount,
          errors: allErrors,
          rowResults,
          completedAt: /* @__PURE__ */ new Date(),
          cardchecksCreated,
          skippedDuplicate,
          notFoundBpsIds
        };
        await storage.wizards.update(wizardId, {
          data: {
            ...wizardData,
            processResults: results
          },
          status: failureCount === 0 ? "completed" : "completed_with_errors"
        });
        return results;
      }
    };
    btuCardcheckImport = new BtuCardcheckImportWizard();
  }
});

// server/plugins/wizards/plugins/btu-cardcheck-import.ts
var feed3, btuCardcheckImportPlugin;
var init_btu_cardcheck_import2 = __esm({
  "server/plugins/wizards/plugins/btu-cardcheck-import.ts"() {
    "use strict";
    init_registry();
    init_btu_cardcheck_import();
    init_feed_steps();
    feed3 = new BtuCardcheckImportWizard();
    btuCardcheckImportPlugin = {
      id: "btu_cardcheck_import",
      name: "BTU Card Check Import",
      description: "Import card check records from BTU files, matched to workers by BPS employee id",
      requiredComponent: "sitespecific.btu",
      category: "Import",
      needsReadOnlyDb: true,
      prepareUpdate: prepareFeedDataUpdate,
      steps: [
        buildUploadStep(feed3, "Upload the card check file"),
        buildMapStep(feed3, "Map Columns", "Map file columns to card check fields"),
        {
          id: "configure",
          name: "Configure",
          description: "Select the card check definition",
          kind: "custom",
          component: "CardcheckConfigure",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.cardcheckDefinitionId) return "completed";
            return wizard.currentStep === "configure" ? "in_progress" : "pending";
          },
          getData: (ctx) => {
            const data = ctx.wizard.data || {};
            return { cardcheckDefinitionId: data.cardcheckDefinitionId ?? null };
          },
          submit: (ctx) => {
            const input = ctx.input;
            if (!input.cardcheckDefinitionId) {
              throw new Error("Select a card check definition to continue.");
            }
            return { data: { cardcheckDefinitionId: input.cardcheckDefinitionId } };
          }
        },
        // Cardcheck uses the legacy "skip invalid" rule: the step completes as
        // long as at least one valid row exists (invalid rows are skipped, not
        // blocking). Mirrors legacy `evaluateValidateCompleteSkipInvalid`.
        buildValidateStep(feed3, { isComplete: (vr) => (vr.validRows ?? 0) > 0 }),
        buildProcessStep(feed3),
        buildFeedResultsStep()
      ]
    };
    registerWizardPlugin(btuCardcheckImportPlugin);
  }
});

// server/plugins/wizards/plugins/btu-building-rep-import.ts
function parseCsvLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}
function parseCsvContent(content) {
  const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) return [];
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.length < 2) continue;
    rows.push({
      name: (values[0] || "").trim(),
      badgeId: (values[1] || "").trim(),
      phone: (values[2] || "").trim(),
      email: (values[3] || "").trim(),
      rowIndex: i
    });
  }
  return rows;
}
var btuBuildingRepImportPlugin;
var init_btu_building_rep_import = __esm({
  "server/plugins/wizards/plugins/btu-building-rep-import.ts"() {
    "use strict";
    init_registry();
    init_worker_import();
    btuBuildingRepImportPlugin = {
      id: "btu_building_rep_import",
      name: "BTU Building Rep Import",
      description: "Import building representatives from a CSV file (Name, ID/Badge #, Phone, Email) and create shop steward assignments",
      requiredComponent: "sitespecific.btu",
      requiredPolicy: "admin",
      category: "Import",
      steps: [
        {
          id: "upload",
          name: "Upload",
          description: "Upload a CSV file with building rep data",
          kind: "upload",
          component: "BuildingRepUpload",
          getState: (wizard) => {
            const data = wizard.data || {};
            return data.previewData ? "completed" : "pending";
          },
          submit: async (ctx) => {
            const file = ctx.file;
            if (!file) throw new Error("No file uploaded");
            const content = file.buffer.toString("utf-8");
            const csvRows = parseCsvContent(content);
            if (csvRows.length === 0) {
              throw new Error("CSV file is empty or has no data rows");
            }
            const btuStorage = createBtuWorkerImportStorage();
            const previewRows = [];
            for (const row of csvRows) {
              const preview = {
                rowIndex: row.rowIndex,
                name: row.name,
                badgeId: row.badgeId,
                phone: row.phone,
                email: row.email,
                matched: false
              };
              if (!row.badgeId) {
                preview.error = "No Badge/ID number";
                previewRows.push(preview);
                continue;
              }
              const worker = await btuStorage.findWorkerByBpsEmployeeId(row.badgeId);
              if (!worker) {
                preview.error = "No worker found with this BPS Employee ID";
                previewRows.push(preview);
                continue;
              }
              preview.matched = true;
              preview.workerId = worker.id;
              const contact = await ctx.storage.contacts.getContact(
                worker.contactId
              );
              preview.workerName = contact?.displayName || row.name;
              const currentEmployment = await ctx.storage.workerHours.getWorkerHoursCurrent(worker.id);
              const activeEmployment = currentEmployment.find(
                (e) => e.employmentStatus?.employed
              );
              if (!activeEmployment) {
                preview.error = "No active employment found";
                previewRows.push(preview);
                continue;
              }
              preview.employerId = activeEmployment.employerId;
              preview.employerName = activeEmployment.employer?.name || "Unknown";
              if (!worker.bargainingUnitId) {
                preview.error = "Worker has no bargaining unit assigned";
                previewRows.push(preview);
                continue;
              }
              preview.bargainingUnitId = worker.bargainingUnitId;
              const bu = await ctx.storage.bargainingUnits.getBargainingUnitById(
                worker.bargainingUnitId
              );
              preview.bargainingUnitName = bu?.name || "Unknown";
              const existing = await ctx.storage.workerStewardAssignments.findExistingAssignment(
                worker.id,
                activeEmployment.employerId,
                worker.bargainingUnitId
              );
              if (existing) {
                preview.alreadyAssigned = true;
              }
              previewRows.push(preview);
            }
            const matched = previewRows.filter((r) => r.matched && !r.error);
            const unmatched = previewRows.filter((r) => !r.matched || !!r.error);
            const alreadyAssigned = matched.filter((r) => r.alreadyAssigned);
            const toCreate = matched.filter((r) => !r.alreadyAssigned);
            const previewData = {
              rows: previewRows,
              totalRows: csvRows.length,
              matchedCount: matched.length,
              unmatchedCount: unmatched.length,
              alreadyAssignedCount: alreadyAssigned.length,
              toCreateCount: toCreate.length
            };
            return {
              data: {
                previewData,
                csvFileName: file.originalname,
                processResults: null
              },
              status: "in_progress"
            };
          }
        },
        {
          id: "preview",
          name: "Preview",
          description: "Review matched and unmatched workers",
          kind: "custom",
          component: "BuildingRepPreview",
          getState: (wizard) => {
            const data = wizard.data || {};
            const preview = data.previewData;
            if (preview && ((preview.toCreateCount ?? 0) > 0 || (preview.alreadyAssignedCount ?? 0) > 0)) {
              return "completed";
            }
            return wizard.currentStep === "preview" ? "in_progress" : "pending";
          },
          getData: (ctx) => {
            const data = ctx.wizard.data || {};
            return { previewData: data.previewData ?? null };
          }
        },
        {
          id: "process",
          name: "Process",
          description: "Create steward assignments for matched workers",
          kind: "run",
          component: "RunView",
          getState: (wizard) => {
            const data = wizard.data || {};
            const status = data.progress?.process?.status;
            if (status === "completed" || data.processResults) return "completed";
            if (status === "failed") return "failed";
            if (status === "in_progress") return "in_progress";
            return "pending";
          },
          run: async (ctx) => {
            const previewData = ctx.wizard.data?.previewData;
            if (!previewData?.rows) {
              throw new Error(
                "No preview data found. Please upload and preview first."
              );
            }
            const rows = previewData.rows;
            const toProcess = rows.filter(
              (r) => r.matched && !r.error && !r.alreadyAssigned && r.workerId && r.employerId && r.bargainingUnitId
            );
            const results = {
              total: rows.length,
              processed: 0,
              created: 0,
              skipped: 0,
              alreadyAssigned: previewData.alreadyAssignedCount || 0,
              errors: [],
              createdAssignments: [],
              alreadyAssignedRows: [],
              skippedDuringProcess: []
            };
            let done = 0;
            for (const row of toProcess) {
              try {
                const existingCheck = await ctx.storage.workerStewardAssignments.findExistingAssignment(
                  row.workerId,
                  row.employerId,
                  row.bargainingUnitId
                );
                if (existingCheck) {
                  results.skipped++;
                  results.skippedDuringProcess.push({
                    name: row.workerName || row.name,
                    badgeId: row.badgeId,
                    workerId: row.workerId,
                    employerName: row.employerName || "Unknown",
                    reason: "Already assigned (duplicate found during processing)"
                  });
                  results.processed++;
                } else {
                  const assignment = await ctx.storage.workerStewardAssignments.createAssignment({
                    workerId: row.workerId,
                    employerId: row.employerId,
                    bargainingUnitId: row.bargainingUnitId
                  });
                  results.created++;
                  results.createdAssignments.push({
                    name: row.workerName || row.name,
                    badgeId: row.badgeId,
                    workerId: row.workerId,
                    employerName: row.employerName || "Unknown",
                    bargainingUnitName: row.bargainingUnitName || "Unknown",
                    assignmentId: assignment.id
                  });
                  results.processed++;
                }
              } catch (error) {
                results.errors.push({
                  name: row.name,
                  badgeId: row.badgeId,
                  error: error?.message || "Unknown error"
                });
                results.processed++;
              }
              done++;
              const pct = toProcess.length > 0 ? Math.min(99, Math.round(done / toProcess.length * 100)) : 99;
              void ctx.reportProgress(pct);
            }
            const alreadyAssignedRows = rows.filter(
              (r) => r.matched && !r.error && r.alreadyAssigned
            );
            for (const row of alreadyAssignedRows) {
              results.alreadyAssignedRows.push({
                name: row.workerName || row.name,
                badgeId: row.badgeId,
                workerId: row.workerId,
                employerName: row.employerName || "Unknown",
                bargainingUnitName: row.bargainingUnitName || "Unknown"
              });
            }
            results.alreadyAssigned = alreadyAssignedRows.length;
            const unmatchedRows = rows.filter((r) => !r.matched || !!r.error);
            for (const row of unmatchedRows) {
              results.errors.push({
                name: row.name,
                badgeId: row.badgeId,
                error: row.error || "Not matched"
              });
            }
            return {
              data: { processResults: results },
              status: "completed"
            };
          },
          getData: (ctx) => {
            const data = ctx.wizard.data || {};
            return {
              processResults: data.processResults ?? null,
              previewData: data.previewData ?? null
            };
          }
        },
        {
          id: "results",
          name: "Results",
          description: "Review import results",
          kind: "custom",
          component: "BuildingRepResults",
          getState: (wizard) => {
            const data = wizard.data || {};
            return data.processResults ? "completed" : "pending";
          },
          getData: (ctx) => {
            const data = ctx.wizard.data || {};
            return { processResults: data.processResults ?? null };
          }
        }
      ]
    };
    registerWizardPlugin(btuBuildingRepImportPlugin);
  }
});

// server/plugins/wizards/plugins/btu-cardcheck-sig-import.ts
import AdmZip from "adm-zip";
function extractFileInfo(filename) {
  const baseName = filename.replace(/\.pdf$/i, "");
  const parts = baseName.split("_");
  return {
    lastName: parts[0] || "",
    firstName: parts[1] || "",
    bpsId: parts.length >= 3 && /^\d+$/.test(parts[2]) ? parts[2] : null
  };
}
function resolveUserId(ctx) {
  const userId = ctx.req.user?.dbUser?.id;
  if (!userId) throw new Error("User not resolved");
  return userId;
}
var btuCardcheckSigImportPlugin;
var init_btu_cardcheck_sig_import = __esm({
  "server/plugins/wizards/plugins/btu-cardcheck-sig-import.ts"() {
    "use strict";
    init_registry();
    init_files();
    init_worker_import();
    init_schema3();
    btuCardcheckSigImportPlugin = {
      id: "btu_cardcheck_sig_import",
      name: "BTU Card Check Signature Import",
      description: "Import signed card check signature images from a ZIP file, matching workers by BPS Employee ID",
      requiredComponent: "sitespecific.btu",
      requiredPolicy: "admin",
      category: "Import",
      steps: [
        {
          id: "upload",
          name: "Upload",
          description: "Upload a ZIP file containing signature PDFs",
          kind: "upload",
          component: "SigUpload",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.uploadedFileId) return "completed";
            return wizard.currentStep === "upload" ? "in_progress" : "pending";
          },
          submit: async (ctx) => {
            const file = ctx.file;
            if (!file) throw new Error("No file provided");
            if (!file.originalname.toLowerCase().endsWith(".zip")) {
              throw new Error("Please upload a ZIP file");
            }
            const userId = resolveUserId(ctx);
            const uploadResult = await fileSystemService.upload({
              fileName: file.originalname,
              fileContent: file.buffer,
              mimeType: "application/zip",
              fileSystemId: "private"
            });
            const validatedData = insertFileSchema.parse({
              fileName: file.originalname,
              storagePath: uploadResult.storagePath,
              mimeType: "application/zip",
              size: uploadResult.size,
              uploadedBy: userId,
              entityType: "wizard",
              entityId: ctx.wizardId,
              fileSystemId: "private",
              metadata: { wizardType: "btu_cardcheck_sig_import" }
            });
            const fileRecord = await ctx.storage.files.create(validatedData);
            const zip = new AdmZip(file.buffer);
            const pdfFiles = [];
            for (const entry of zip.getEntries()) {
              if (entry.isDirectory) continue;
              const name = entry.entryName.split("/").pop() || entry.entryName;
              if (!name.toLowerCase().endsWith(".pdf")) continue;
              if (name.startsWith(".") || name.startsWith("__MACOSX")) continue;
              const info = extractFileInfo(name);
              pdfFiles.push({
                filename: name,
                bpsId: info.bpsId,
                lastName: info.lastName,
                firstName: info.firstName
              });
            }
            return {
              data: {
                uploadedFileId: fileRecord.id,
                zipStoragePath: uploadResult.storagePath,
                pdfFiles,
                totalFiles: pdfFiles.length,
                filesWithBpsId: pdfFiles.filter((f) => f.bpsId !== null).length,
                // Re-uploading invalidates any prior preview / processing.
                previewData: null,
                processResults: null
              }
            };
          }
        },
        {
          id: "configure",
          name: "Configure",
          description: "Select the card check definition",
          kind: "custom",
          component: "SigConfigure",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.cardcheckDefinitionId) return "completed";
            return wizard.currentStep === "configure" ? "in_progress" : "pending";
          },
          getData: (ctx) => {
            const data = ctx.wizard.data || {};
            return { cardcheckDefinitionId: data.cardcheckDefinitionId ?? null };
          },
          submit: (ctx) => {
            const input = ctx.input;
            if (!input.cardcheckDefinitionId) {
              throw new Error("Select a card check definition to continue.");
            }
            return {
              data: { cardcheckDefinitionId: input.cardcheckDefinitionId }
            };
          }
        },
        {
          id: "preview",
          name: "Preview",
          description: "Review matched and unmatched files",
          kind: "custom",
          component: "SigPreview",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.previewData) return "completed";
            return wizard.currentStep === "preview" ? "in_progress" : "pending";
          },
          submit: async (ctx) => {
            const data = ctx.wizard.data || {};
            const pdfFiles = data.pdfFiles || [];
            const cardcheckDefinitionId = data.cardcheckDefinitionId;
            if (!cardcheckDefinitionId) {
              throw new Error("Card check definition not selected");
            }
            const btuStorage = createBtuWorkerImportStorage();
            const matched = [];
            const unmatched = [];
            for (const file of pdfFiles) {
              if (!file.bpsId) {
                unmatched.push({
                  filename: file.filename,
                  bpsId: null,
                  reason: "Could not extract BPS ID from filename"
                });
                continue;
              }
              const worker = await btuStorage.findWorkerByBpsEmployeeId(file.bpsId);
              if (!worker) {
                unmatched.push({
                  filename: file.filename,
                  bpsId: file.bpsId,
                  reason: "No worker found with this BPS Employee ID"
                });
                continue;
              }
              const workerContact = await ctx.storage.contacts.getContact(
                worker.contactId
              );
              const workerName = workerContact ? `${workerContact.family || ""}, ${workerContact.given || ""}`.trim().replace(/^,\s*|,\s*$/g, "") || workerContact.displayName || `Worker #${worker.siriusId}` : `Worker #${worker.siriusId}`;
              const existingCardchecks = await ctx.storage.cardchecks.getCardchecksByWorkerId(worker.id);
              const matchingCardcheck = existingCardchecks.find(
                (cc) => cc.cardcheckDefinitionId === cardcheckDefinitionId
              );
              matched.push({
                filename: file.filename,
                bpsId: file.bpsId,
                workerId: worker.id,
                workerName,
                hasExistingCardcheck: !!matchingCardcheck,
                existingCardcheckHasEsig: !!matchingCardcheck?.esigId
              });
            }
            const previewData = {
              matched,
              unmatched,
              totalFiles: pdfFiles.length,
              matchedCount: matched.length,
              unmatchedCount: unmatched.length
            };
            return { data: { previewData } };
          }
        },
        {
          id: "process",
          name: "Process",
          description: "Import signatures and create records",
          kind: "run",
          component: "RunView",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.processResults) return "completed";
            return wizard.currentStep === "process" ? "in_progress" : "pending";
          },
          run: async (ctx) => {
            const data = ctx.wizard.data || {};
            const zipStoragePath = data.zipStoragePath;
            const cardcheckDefinitionId = data.cardcheckDefinitionId;
            const previewData = data.previewData;
            if (!zipStoragePath || !cardcheckDefinitionId || !previewData) {
              throw new Error(
                "Missing required data. Complete upload, configure, and preview steps first."
              );
            }
            const matchedFiles = previewData.matched || [];
            if (matchedFiles.length === 0) {
              throw new Error("No matched files to process");
            }
            const userId = resolveUserId(ctx);
            const zipBuffer = await fileSystemService.download("private", zipStoragePath);
            const zip = new AdmZip(zipBuffer);
            const btuStorage = createBtuWorkerImportStorage();
            const results = {
              processed: 0,
              total: matchedFiles.length,
              created: 0,
              linked: 0,
              skipped: 0,
              errors: [],
              processedFiles: []
            };
            for (const matchedFile of matchedFiles) {
              try {
                let pdfEntry;
                for (const entry of zip.getEntries()) {
                  const entryName = entry.entryName.split("/").pop() || entry.entryName;
                  if (entryName === matchedFile.filename) {
                    pdfEntry = entry;
                    break;
                  }
                }
                if (!pdfEntry) {
                  results.errors.push({
                    filename: matchedFile.filename,
                    bpsId: matchedFile.bpsId,
                    error: "PDF file not found in ZIP archive"
                  });
                  results.processed++;
                  continue;
                }
                const pdfBuffer = pdfEntry.getData();
                const pdfUploadResult = await fileSystemService.upload({
                  fileName: matchedFile.filename,
                  fileContent: pdfBuffer,
                  mimeType: "application/pdf",
                  fileSystemId: "private"
                });
                const pdfFileRecord = await ctx.storage.files.create(
                  insertFileSchema.parse({
                    fileName: matchedFile.filename,
                    storagePath: pdfUploadResult.storagePath,
                    mimeType: "application/pdf",
                    size: pdfUploadResult.size,
                    uploadedBy: userId,
                    entityType: "esig",
                    entityId: null,
                    fileSystemId: "private",
                    metadata: {
                      bpsId: matchedFile.bpsId,
                      wizardId: ctx.wizardId,
                      importType: "btu_cardcheck_sig_import"
                    }
                  })
                );
                const esig = await ctx.storage.esigs.createEsig({
                  userId,
                  status: "signed",
                  signedDate: /* @__PURE__ */ new Date(),
                  type: "upload",
                  docRender: "",
                  docHash: "",
                  esig: {
                    type: "upload",
                    value: pdfFileRecord.id,
                    fileName: matchedFile.filename,
                    bpsId: matchedFile.bpsId
                  },
                  docType: "cardcheck",
                  docFileId: pdfFileRecord.id
                });
                if (pdfFileRecord.id) {
                  await ctx.storage.files.update(pdfFileRecord.id, {
                    entityId: esig.id
                  });
                }
                const worker = await btuStorage.findWorkerByBpsEmployeeId(
                  matchedFile.bpsId
                );
                if (!worker) {
                  results.errors.push({
                    filename: matchedFile.filename,
                    bpsId: matchedFile.bpsId,
                    error: "Worker no longer found during processing"
                  });
                  results.processed++;
                  continue;
                }
                const existingCardchecks = await ctx.storage.cardchecks.getCardchecksByWorkerId(worker.id);
                const matchingCardcheck = existingCardchecks.find(
                  (cc) => cc.cardcheckDefinitionId === cardcheckDefinitionId
                );
                let cardcheckId;
                let action;
                if (matchingCardcheck && !matchingCardcheck.esigId) {
                  await ctx.storage.cardchecks.updateCardcheck(
                    matchingCardcheck.id,
                    {
                      esigId: esig.id,
                      status: "signed",
                      signedDate: /* @__PURE__ */ new Date()
                    }
                  );
                  cardcheckId = matchingCardcheck.id;
                  action = "linked";
                  results.linked++;
                } else if (matchingCardcheck && matchingCardcheck.esigId) {
                  action = "skipped_has_esig";
                  cardcheckId = matchingCardcheck.id;
                  results.skipped++;
                } else {
                  const newCardcheck = await ctx.storage.cardchecks.createCardcheck({
                    workerId: worker.id,
                    cardcheckDefinitionId,
                    status: "signed",
                    signedDate: /* @__PURE__ */ new Date(),
                    esigId: esig.id
                  });
                  cardcheckId = newCardcheck.id;
                  action = "created";
                  results.created++;
                }
                results.processedFiles.push({
                  filename: matchedFile.filename,
                  bpsId: matchedFile.bpsId,
                  workerId: matchedFile.workerId,
                  workerName: matchedFile.workerName,
                  action,
                  esigId: esig.id,
                  cardcheckId
                });
              } catch (err) {
                results.errors.push({
                  filename: matchedFile.filename,
                  bpsId: matchedFile.bpsId,
                  error: err instanceof Error ? err.message : "Unknown error"
                });
              }
              results.processed++;
              await ctx.reportProgress(
                Math.round(results.processed / results.total * 100)
              );
            }
            return {
              data: { processResults: results },
              status: results.errors.length > 0 ? "completed_with_errors" : "completed"
            };
          }
        },
        {
          id: "results",
          name: "Results",
          description: "Review import results",
          kind: "custom",
          component: "SigResults",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.processResults) return "completed";
            return wizard.currentStep === "results" ? "in_progress" : "pending";
          }
        }
      ]
    };
    registerWizardPlugin(btuCardcheckSigImportPlugin);
  }
});

// server/services/btu-cardcheck-scrape.ts
function requireValue(result, action) {
  if (result.value !== void 0) return result.value;
  if (result.cause instanceof Error) throw result.cause;
  throw new Error(result.error || `BTU could not ${action}.`);
}
async function startBtuCardcheckScrape() {
  const result = await wcRequest({
    vendor: { pluginId: BTU_CARDCHECK_PLUGIN_ID },
    operation: "sitespecific.btu.cardcheck.login",
    args: void 0
  });
  return requireValue(result, "start the scrape").sessionId;
}
async function fetchBtuCardcheckPdf(sessionId, nid) {
  const result = await wcRequest({
    vendor: { pluginId: BTU_CARDCHECK_PLUGIN_ID },
    operation: "sitespecific.btu.cardcheck.fetch",
    args: { sessionId, nid }
  });
  const value = requireValue(
    result,
    `fetch the card check page for NID ${nid}`
  );
  return Buffer.from(value.pdfBase64, "base64");
}
async function closeBtuCardcheckScrape(sessionId) {
  await closeBtuCardcheckSession(sessionId);
}
var init_btu_cardcheck_scrape = __esm({
  "server/services/btu-cardcheck-scrape.ts"() {
    "use strict";
    init_webclient();
    init_btu_cardcheck();
  }
});

// server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function resolveUserId2(ctx) {
  const userId = ctx.req.user?.dbUser?.id;
  if (!userId) throw new Error("User not resolved");
  return userId;
}
async function writeProgress(ctx, progress) {
  const fresh = await ctx.storage.wizards.getById(ctx.wizardId);
  if (!fresh) return;
  const data = fresh.data || {};
  await ctx.storage.wizards.update(ctx.wizardId, {
    data: { ...data, processProgress: progress }
  });
}
var SERVICE2, btuCardcheckScrapeImportPlugin;
var init_btu_cardcheck_scrape_import = __esm({
  "server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts"() {
    "use strict";
    init_registry();
    init_files();
    init_schema3();
    init_logger();
    init_inapp();
    init_email();
    init_maintenance_flag();
    init_btu_cardcheck_scrape();
    SERVICE2 = "btu-cardcheck-scrape-import-plugin";
    btuCardcheckScrapeImportPlugin = {
      id: "btu_cardcheck_scrape_import",
      name: "BTU Card Check Scraper Import",
      description: "Fetch PDF signatures from the external BTU site for card checks that have a NID but are missing a signature",
      requiredComponent: "sitespecific.btu",
      requiredPolicy: "admin",
      category: "Import",
      steps: [
        {
          id: "configure",
          name: "Configure",
          description: "Select the card check definition",
          kind: "custom",
          component: "ScrapeConfigure",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.cardcheckDefinitionId) return "completed";
            return wizard.currentStep === "configure" ? "in_progress" : "pending";
          },
          getData: (ctx) => {
            const data = ctx.wizard.data || {};
            return { cardcheckDefinitionId: data.cardcheckDefinitionId ?? null };
          },
          submit: (ctx) => {
            const input = ctx.input;
            if (!input.cardcheckDefinitionId) {
              throw new Error("Select a card check definition to continue.");
            }
            return {
              data: { cardcheckDefinitionId: input.cardcheckDefinitionId }
            };
          }
        },
        {
          id: "process",
          name: "Process",
          description: "Fetch PDFs and create e-signatures",
          kind: "run",
          component: "ScrapeProcess",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.processResults) return "completed";
            return wizard.currentStep === "process" ? "in_progress" : "pending";
          },
          getData: async (ctx) => {
            const defId = ctx.wizard.data?.cardcheckDefinitionId;
            if (!defId) return { pendingCount: 0, cardcheckDefinitionId: null };
            const pending = await ctx.storage.cardchecks.getCardchecksWithExternalIdMissingEsig(
              defId
            );
            return { pendingCount: pending.length, cardcheckDefinitionId: defId };
          },
          run: async (ctx) => {
            const data = ctx.wizard.data || {};
            const cardcheckDefinitionId = data.cardcheckDefinitionId;
            if (!cardcheckDefinitionId) {
              throw new Error(
                "No card check definition selected. Complete the configure step first."
              );
            }
            const userId = resolveUserId2(ctx);
            const pendingCardchecks = await ctx.storage.cardchecks.getCardchecksWithExternalIdMissingEsig(
              cardcheckDefinitionId
            );
            if (pendingCardchecks.length === 0) {
              return {
                data: {
                  processResults: {
                    processed: 0,
                    total: 0,
                    created: 0,
                    skipped: 0,
                    errors: [],
                    processedRows: []
                  },
                  processProgress: null
                },
                status: "completed"
              };
            }
            await writeProgress(ctx, {
              status: "processing",
              current: 0,
              total: pendingCardchecks.length,
              created: 0,
              skipped: 0,
              errors: 0,
              currentActivity: "Starting..."
            });
            const results = {
              processed: 0,
              total: pendingCardchecks.length,
              created: 0,
              skipped: 0,
              errors: [],
              processedRows: []
            };
            let sessionId = null;
            try {
              sessionId = await startBtuCardcheckScrape();
              for (let i = 0; i < pendingCardchecks.length; i++) {
                const cardcheck = pendingCardchecks[i];
                const nid = cardcheck.externalId;
                if (i % 3 === 0) {
                  await writeProgress(ctx, {
                    status: "processing",
                    current: i + 1,
                    total: pendingCardchecks.length,
                    created: results.created,
                    skipped: results.skipped,
                    errors: results.errors.length,
                    currentActivity: `Fetching PDF for NID ${nid} (${i + 1} of ${pendingCardchecks.length})...`
                  }).catch(() => {
                  });
                }
                await ctx.reportProgress(
                  Math.round(i / pendingCardchecks.length * 100)
                ).catch(() => {
                });
                try {
                  const freshCardcheck = await ctx.storage.cardchecks.getCardcheckById(cardcheck.id);
                  if (!freshCardcheck || freshCardcheck.esigId) {
                    results.skipped++;
                    results.processed++;
                    results.processedRows.push({
                      cardcheckId: cardcheck.id,
                      externalId: nid,
                      workerId: cardcheck.workerId,
                      action: "skipped"
                    });
                    continue;
                  }
                  const combinedPdfBytes = await fetchBtuCardcheckPdf(
                    sessionId,
                    nid
                  );
                  const fileName = `cardcheck_scrape_${nid}.pdf`;
                  const uploadResult = await fileSystemService.upload({
                    fileName,
                    fileContent: Buffer.from(combinedPdfBytes),
                    mimeType: "application/pdf",
                    fileSystemId: "private"
                  });
                  const pdfFileRecord = await ctx.storage.files.create(
                    insertFileSchema.parse({
                      fileName,
                      storagePath: uploadResult.storagePath,
                      mimeType: "application/pdf",
                      size: uploadResult.size,
                      uploadedBy: userId,
                      entityType: "esig",
                      entityId: null,
                      fileSystemId: "private",
                      metadata: {
                        nid,
                        cardcheckId: cardcheck.id,
                        wizardId: ctx.wizardId,
                        importType: "btu_cardcheck_scrape_import"
                      }
                    })
                  );
                  const signedDate = cardcheck.signedDate || /* @__PURE__ */ new Date();
                  const esig = await ctx.storage.esigs.createEsig({
                    userId,
                    status: "signed",
                    signedDate,
                    type: "upload",
                    docRender: "",
                    docHash: "",
                    esig: {
                      type: "upload",
                      value: pdfFileRecord.id,
                      fileName,
                      nid,
                      source: "scraper"
                    },
                    docType: "cardcheck",
                    docFileId: pdfFileRecord.id
                  });
                  if (pdfFileRecord.id) {
                    await ctx.storage.files.update(pdfFileRecord.id, {
                      entityId: esig.id
                    });
                  }
                  await ctx.storage.cardchecks.updateCardcheck(cardcheck.id, {
                    esigId: esig.id
                  });
                  results.created++;
                  results.processedRows.push({
                    cardcheckId: cardcheck.id,
                    externalId: nid,
                    workerId: cardcheck.workerId,
                    action: "linked",
                    esigId: esig.id
                  });
                } catch (err) {
                  if (isMaintenanceModeError(err)) throw err;
                  const errorMessage = err instanceof Error ? err.message : "Unknown error";
                  logger.error(`Scraper error for NID ${nid}`, {
                    service: SERVICE2,
                    error: err,
                    cardcheckId: cardcheck.id
                  });
                  results.errors.push({
                    cardcheckId: cardcheck.id,
                    externalId: nid,
                    error: errorMessage
                  });
                }
                results.processed++;
                await delay(500);
              }
            } finally {
              if (sessionId) {
                await closeBtuCardcheckScrape(sessionId).catch(() => {
                });
              }
            }
            const hasErrors = results.errors.length > 0;
            try {
              const user = await ctx.storage.users.getUser(userId);
              if (user?.email) {
                const contact = await ctx.storage.contacts.getContactByEmail(
                  user.email
                );
                if (contact) {
                  const title = `Card Check Scraper Import ${hasErrors ? "Completed with Errors" : "Complete"}`;
                  const body = `Processed ${results.total} card checks: ${results.created} PDFs fetched, ${results.skipped} skipped, ${results.errors.length} errors.`;
                  const linkUrl = `/wizards/${ctx.wizardId}`;
                  await sendInapp({
                    contactId: contact.id,
                    userId: user.id,
                    title,
                    body,
                    linkUrl,
                    linkLabel: "View Results",
                    initiatedBy: "system"
                  });
                  await sendEmail({
                    contactId: contact.id,
                    toEmail: user.email,
                    toName: `${user.firstName || ""} ${user.lastName || ""}`.trim() || void 0,
                    subject: title,
                    bodyText: body
                  });
                }
              }
            } catch (notifErr) {
              logger.warn("Failed to send scraper completion notification", {
                service: SERVICE2,
                error: notifErr
              });
            }
            return {
              data: { processResults: results, processProgress: null },
              status: hasErrors ? "completed_with_errors" : "completed"
            };
          }
        },
        {
          id: "results",
          name: "Results",
          description: "Review import results",
          kind: "custom",
          component: "ScrapeResults",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.processResults) return "completed";
            return wizard.currentStep === "results" ? "in_progress" : "pending";
          }
        }
      ]
    };
    registerWizardPlugin(btuCardcheckScrapeImportPlugin);
  }
});

// server/plugins/wizards/engine/types/hta_union_import.ts
function preprocessSSN(value) {
  if (value === null || value === void 0 || value === "") {
    return null;
  }
  const digitsOnly = String(value).replace(/\D/g, "");
  if (digitsOnly.length === 0) {
    return null;
  }
  if (digitsOnly.length > 9) {
    return null;
  }
  const paddedSSN = digitsOnly.padStart(9, "0");
  return `${paddedSSN.substring(0, 3)}-${paddedSSN.substring(3, 5)}-${paddedSSN.substring(5, 9)}`;
}
function normalizeForComparison(value) {
  return String(value).toLowerCase().replace(/\s+/g, "");
}
function findMatchingWorkStatus(statusValue, options) {
  const normalized = normalizeForComparison(statusValue);
  let match = options.find((ws) => normalizeForComparison(ws.name) === normalized);
  if (match) return match;
  const lower = statusValue.toLowerCase().trim();
  match = options.find((ws) => lower.startsWith(ws.name.toLowerCase()));
  if (match) return match;
  match = options.find((ws) => lower.includes(ws.name.toLowerCase()));
  return match;
}
var unifiedOptionsStorage, HtaUnionImportWizard, htaUnionImport;
var init_hta_union_import = __esm({
  "server/plugins/wizards/engine/types/hta_union_import.ts"() {
    "use strict";
    init_feed();
    init_storage();
    init_unified_options();
    unifiedOptionsStorage = createUnifiedOptionsStorage();
    HtaUnionImportWizard = class extends FeedWizard {
      constructor() {
        super(...arguments);
        this.name = "hta_union_import";
        this.displayName = "HTA Union/Apprentice Import";
        this.description = "Import worker data from a spreadsheet for HTA union or apprentice members";
        this.isFeed = true;
        this.requiredComponent = "sitespecific.hta";
        this.workStatusCache = null;
        this.employmentStatusCache = null;
        this.employerCache = null;
        this.memberStatusCache = null;
        this.currentMemberStatusType = null;
        this.processedWorkStatusWorkers = /* @__PURE__ */ new Set();
        this.processedMemberStatusWorkers = /* @__PURE__ */ new Set();
      }
      getFields() {
        return [
          {
            id: "ssn",
            name: "SSN",
            type: "string",
            required: true,
            description: "Social Security Number",
            format: "ssn",
            pattern: "^\\d{3}-\\d{2}-\\d{4}$",
            displayOrder: 1
          },
          {
            id: "firstName",
            name: "First Name",
            type: "string",
            required: false,
            requiredForCreate: true,
            description: "Worker first name",
            maxLength: 100,
            displayOrder: 2
          },
          {
            id: "lastName",
            name: "Last Name",
            type: "string",
            required: false,
            requiredForCreate: true,
            description: "Worker last name",
            maxLength: 100,
            displayOrder: 3
          },
          {
            id: "preferredFirstName",
            name: "Preferred First Name",
            type: "string",
            required: false,
            description: "Worker preferred first name (optional)",
            maxLength: 100,
            displayOrder: 4
          },
          {
            id: "dateOfBirth",
            name: "Date of Birth",
            type: "date",
            required: false,
            description: "Worker date of birth (optional)",
            format: "date",
            displayOrder: 5
          },
          {
            id: "gender",
            name: "Gender",
            type: "string",
            required: false,
            description: "Worker gender (optional)",
            displayOrder: 6
          },
          {
            id: "statusReason",
            name: "Work Status",
            type: "string",
            required: false,
            description: "Work status (required for Union imports, ignored for Apprentice)",
            displayOrder: 7
          },
          {
            id: "employerName",
            name: "Employer",
            type: "string",
            required: true,
            description: "Employer name (must match an existing employer)",
            displayOrder: 8
          },
          {
            id: "primarySecondary",
            name: "Primary/Secondary",
            type: "string",
            required: false,
            description: "Employment type: Primary or Secondary (maps to home boolean)",
            displayOrder: 9
          },
          {
            id: "hireDate",
            name: "Hire Date",
            type: "date",
            required: false,
            description: "Hire date (optional)",
            format: "date",
            displayOrder: 10
          },
          {
            id: "phoneNumber",
            name: "Phone",
            type: "string",
            required: false,
            description: "Worker phone number (optional)",
            displayOrder: 11
          },
          {
            id: "email",
            name: "Email",
            type: "string",
            required: false,
            description: "Worker email address (optional)",
            format: "email",
            displayOrder: 12
          },
          {
            id: "addressLine1",
            name: "Home Address",
            type: "string",
            required: false,
            description: "Street address (optional)",
            displayOrder: 13
          },
          {
            id: "city",
            name: "City",
            type: "string",
            required: false,
            description: "City (optional)",
            displayOrder: 14
          },
          {
            id: "state",
            name: "State",
            type: "string",
            required: false,
            description: "State (optional)",
            displayOrder: 15
          },
          {
            id: "postalCode",
            name: "ZIP",
            type: "string",
            required: false,
            description: "ZIP code (optional)",
            displayOrder: 16
          }
        ];
      }
      getSteps() {
        return [
          { id: "upload", name: "Upload", description: "Upload data file" },
          { id: "map", name: "Map", description: "Map fields to schema" },
          { id: "validate", name: "Validate", description: "Validate data integrity" },
          { id: "process", name: "Process", description: "Process and transform data" },
          { id: "review", name: "Review", description: "Review results" }
        ];
      }
      getStatuses() {
        return [
          { id: "draft", name: "Draft", description: "Initial draft state" },
          { id: "complete", name: "Complete", description: "Import complete" }
        ];
      }
      getLaunchArguments() {
        return [
          {
            id: "memberStatusType",
            name: "Member Status Type",
            type: "select",
            required: true,
            description: "Select whether this import is for Union or Apprentice members",
            options: [
              { value: "Union", label: "Union" },
              { value: "Apprentice", label: "Apprentice" }
            ]
          }
        ];
      }
      async getRecordCount(filters) {
        return 0;
      }
      async getWorkStatusOptions() {
        if (!this.workStatusCache) {
          const statuses = await unifiedOptionsStorage.list("worker-ws");
          this.workStatusCache = statuses.map((s) => ({ id: s.id, name: s.name }));
        }
        return this.workStatusCache;
      }
      async getEmploymentStatusOptions() {
        if (!this.employmentStatusCache) {
          const statuses = await unifiedOptionsStorage.list("employment-status");
          this.employmentStatusCache = statuses.map((s) => ({ id: s.id, name: s.name, code: s.code, employed: s.employed }));
        }
        return this.employmentStatusCache;
      }
      async getEmployerMap() {
        if (!this.employerCache) {
          const allEmployers = await storage.employers.getAllEmployers();
          this.employerCache = /* @__PURE__ */ new Map();
          for (const emp of allEmployers) {
            this.employerCache.set(normalizeForComparison(emp.name), emp.id);
          }
        }
        return this.employerCache;
      }
      async getMemberStatusOptions() {
        if (!this.memberStatusCache) {
          const statuses = await unifiedOptionsStorage.list("worker-ms");
          this.memberStatusCache = statuses.map((s) => ({ id: s.id, name: s.name, industryId: s.industryId }));
        }
        return this.memberStatusCache;
      }
      getMemberStatusType(wizard) {
        const wizardData = wizard.data || {};
        const launchArguments = wizardData.launchArguments || {};
        return launchArguments.memberStatusType || "Union";
      }
      async validateFeedData(wizardId, batchSize, onProgress) {
        this.workStatusCache = null;
        this.employmentStatusCache = null;
        this.employerCache = null;
        this.memberStatusCache = null;
        const wizard = await storage.wizards.getById(wizardId);
        if (wizard) {
          this.currentMemberStatusType = this.getMemberStatusType(wizard);
        }
        return super.validateFeedData(wizardId, batchSize, onProgress);
      }
      async validateRow(row, rowIndex, mode) {
        if (row.ssn !== void 0 && row.ssn !== null) {
          const preprocessed = preprocessSSN(row.ssn);
          if (preprocessed !== null) {
            row.ssn = preprocessed;
          }
        }
        const errors = await super.validateRow(row, rowIndex, mode);
        if (row.employerName !== void 0 && row.employerName !== null && row.employerName !== "") {
          const employerMap = await this.getEmployerMap();
          const normalizedName = normalizeForComparison(String(row.employerName));
          if (!employerMap.has(normalizedName)) {
            errors.push({
              rowIndex,
              field: "employerName",
              message: "Employer name does not match any existing employer",
              value: row.employerName
            });
          }
        }
        if (this.currentMemberStatusType === "Union") {
          const statusReason = row.statusReason?.toString().trim();
          if (!statusReason) {
            errors.push({
              rowIndex,
              field: "statusReason",
              message: "Work Status is required for Union imports",
              value: row.statusReason
            });
          } else {
            const workStatusOptions = await this.getWorkStatusOptions();
            const matchingOption = findMatchingWorkStatus(statusReason, workStatusOptions);
            if (!matchingOption) {
              errors.push({
                rowIndex,
                field: "statusReason",
                message: `Work Status "${statusReason}" does not match any configured work status option`,
                value: row.statusReason
              });
            }
          }
        }
        if (mode === "update") {
          const ssn = row.ssn;
          if (ssn && !errors.some((e) => e.field === "ssn")) {
            const existingWorker = await storage.workers.getWorkerBySSN(ssn);
            if (!existingWorker) {
              errors.push({
                rowIndex,
                field: "ssn",
                message: "Worker with this SSN does not exist",
                value: ssn
              });
            }
          }
        }
        return errors;
      }
      async processWorkerWorkStatus(workerId, row, wizard) {
        if (this.processedWorkStatusWorkers.has(workerId)) {
          return;
        }
        const memberStatusType = this.getMemberStatusType(wizard);
        const workStatusOptions = await this.getWorkStatusOptions();
        let targetStatusName;
        if (memberStatusType === "Apprentice") {
          targetStatusName = "Active";
        } else {
          const statusReason = row.statusReason?.toString().trim();
          if (!statusReason) {
            return;
          }
          targetStatusName = statusReason;
        }
        const matchingWsOption = findMatchingWorkStatus(targetStatusName, workStatusOptions);
        if (!matchingWsOption) {
          return;
        }
        const today = /* @__PURE__ */ new Date();
        const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
        await storage.workerWsh.createWorkerWsh({
          workerId,
          date: dateStr,
          wsId: matchingWsOption.id,
          data: { source: "hta_union_import" }
        });
        this.processedWorkStatusWorkers.add(workerId);
      }
      async processWorkerHours(workerId, row, wizard) {
        const errors = [];
        try {
          const employerMap = await this.getEmployerMap();
          const employerNameRaw = row.employerName?.toString().trim();
          if (!employerNameRaw) {
            throw new Error("Employer name is required");
          }
          const normalizedName = normalizeForComparison(employerNameRaw);
          const employerId = employerMap.get(normalizedName);
          if (!employerId) {
            throw new Error(`Employer "${employerNameRaw}" not found`);
          }
          const memberStatusType = this.getMemberStatusType(wizard);
          let statusReason;
          if (memberStatusType === "Apprentice") {
            statusReason = "Active";
          } else {
            statusReason = row.statusReason?.toString().trim() || "";
            if (!statusReason) {
              throw new Error("Work Status is required for Union imports");
            }
          }
          const employmentStatusOptions = await this.getEmploymentStatusOptions();
          let matchingEsOption = employmentStatusOptions.find(
            (option) => normalizeForComparison(option.name) === normalizeForComparison(statusReason)
          );
          if (!matchingEsOption) {
            matchingEsOption = employmentStatusOptions.find(
              (option) => option.code && normalizeForComparison(option.code) === normalizeForComparison(statusReason)
            );
          }
          if (!matchingEsOption) {
            const lower = statusReason.toLowerCase().trim();
            matchingEsOption = employmentStatusOptions.find(
              (option) => lower.includes(option.name.toLowerCase()) || option.name.toLowerCase().includes(lower)
            );
          }
          if (!matchingEsOption) {
            matchingEsOption = employmentStatusOptions.find((option) => option.employed === true);
          }
          if (!matchingEsOption && employmentStatusOptions.length > 0) {
            matchingEsOption = employmentStatusOptions[0];
          }
          if (!matchingEsOption) {
            errors.push(`No employment status options configured`);
          } else {
            const today = /* @__PURE__ */ new Date();
            const year = today.getFullYear();
            const month = today.getMonth() + 1;
            const primarySecondary = row.primarySecondary?.toString().trim().toLowerCase();
            const isHome = primarySecondary === "primary" ? true : primarySecondary === "secondary" ? false : void 0;
            await storage.workerHours.upsertWorkerHours({
              workerId,
              employerId,
              employmentStatusId: matchingEsOption.id,
              year,
              month,
              hours: 0,
              home: isHome
            });
          }
        } catch (err) {
          errors.push(err.message || "Employment record creation failed");
        }
        try {
          await this.processWorkerWorkStatus(workerId, row, wizard);
        } catch (err) {
          errors.push(`Work status: ${err.message}`);
        }
        try {
          await this.processWorkerMemberStatus(workerId, wizard);
        } catch (err) {
          errors.push(`Member status: ${err.message}`);
        }
        if (errors.length > 0) {
          throw new Error(errors.join("; "));
        }
      }
      async processWorkerContactInfo(workerId, row) {
        const worker = await storage.workers.getWorker(workerId);
        if (!worker) {
          throw new Error(`Worker not found: ${workerId}`);
        }
        const contactId = worker.contactId;
        const genderValue = row.gender?.toString().trim();
        if (genderValue) {
          const genderOptions = await unifiedOptionsStorage.list("gender");
          const normalizedInput = normalizeForComparison(genderValue);
          const matchingGender = genderOptions.find((option) => {
            if (normalizeForComparison(option.name) === normalizedInput) return true;
            if (option.code && normalizeForComparison(option.code) === normalizedInput) return true;
            return false;
          });
          if (matchingGender) {
            await storage.workers.updateWorkerContactGender(workerId, matchingGender.id, null);
          }
        }
        const email = row.email?.toString().trim();
        if (email) {
          await storage.workers.updateWorkerContactEmail(workerId, email);
        }
        const phoneNumber = row.phoneNumber?.toString().trim();
        if (phoneNumber) {
          const existingPhones = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(contactId);
          if (existingPhones.length > 0) {
            const primaryPhone = existingPhones.find((p) => p.isPrimary) || existingPhones[0];
            await storage.contacts.phoneNumbers.updatePhoneNumber(primaryPhone.id, {
              phoneNumber
            });
          } else {
            await storage.contacts.phoneNumbers.createPhoneNumber({
              contactId,
              phoneNumber,
              isPrimary: true
            });
          }
        }
        const addressLine1 = row.addressLine1?.toString().trim();
        const city = row.city?.toString().trim();
        const state = row.state?.toString().trim();
        const postalCode = row.postalCode?.toString().trim();
        if (addressLine1 || city || state || postalCode) {
          const existingAddresses = await storage.contacts.addresses.getContactPostalByContact(contactId);
          if (existingAddresses.length > 0) {
            const primaryAddress = existingAddresses.find((a) => a.isPrimary) || existingAddresses[0];
            await storage.contacts.addresses.updateContactPostal(primaryAddress.id, {
              street: addressLine1,
              city,
              state,
              postalCode,
              country: "US"
            });
          } else {
            await storage.contacts.addresses.createContactPostal({
              contactId,
              street: addressLine1,
              city,
              state,
              postalCode,
              country: "US",
              isPrimary: true
            });
          }
        }
      }
      async processWorkerMemberStatus(workerId, wizard) {
        if (this.processedMemberStatusWorkers.has(workerId)) {
          return;
        }
        const memberStatusType = this.getMemberStatusType(wizard);
        const memberStatusOptions = await this.getMemberStatusOptions();
        const normalizedType = normalizeForComparison(memberStatusType);
        const matchingMsOption = memberStatusOptions.find(
          (ms) => normalizeForComparison(ms.name) === normalizedType
        );
        if (!matchingMsOption) {
          return;
        }
        const today = /* @__PURE__ */ new Date();
        const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
        try {
          await storage.workerMsh.createWorkerMsh({
            workerId,
            date: dateStr,
            msId: matchingMsOption.id,
            industryId: matchingMsOption.industryId,
            data: { source: "hta_union_import" }
          });
        } catch (err) {
          if (err?.message?.includes("duplicate") || err?.code === "23505") {
          } else {
            throw err;
          }
        }
        this.processedMemberStatusWorkers.add(workerId);
      }
      async processFeedData(wizardId, batchSize = 100, onProgress) {
        this.workStatusCache = null;
        this.employmentStatusCache = null;
        this.employerCache = null;
        this.memberStatusCache = null;
        this.processedWorkStatusWorkers.clear();
        this.processedMemberStatusWorkers.clear();
        const results = await super.processFeedData(wizardId, batchSize, onProgress);
        const wizard = await storage.wizards.getById(wizardId);
        if (wizard) {
          const memberStatusType = this.getMemberStatusType(wizard);
          if (memberStatusType === "Union") {
            try {
              if (onProgress) {
                onProgress({
                  processed: results.totalRows,
                  total: results.totalRows,
                  createdCount: results.createdCount,
                  updatedCount: results.updatedCount,
                  successCount: results.successCount,
                  failureCount: results.failureCount,
                  phase: "inactivity_scan",
                  phaseMessage: "Running inactivity scan..."
                });
              }
              const { runInactivityScan } = await import("./inactivity-scan-N4ZJZGYW.js");
              const scanResult = await runInactivityScan({ mode: "live" });
              results.inactivityScan = {
                ran: true,
                scanned: scanResult.scanned,
                deactivated: scanResult.deactivated,
                alreadyInactive: scanResult.alreadyInactive,
                stillActive: scanResult.stillActive,
                errors: scanResult.errors,
                details: scanResult.details
              };
            } catch (err) {
              console.error("Failed to run inactivity scan after union import:", err);
              results.inactivityScan = {
                ran: false,
                scanned: 0,
                deactivated: 0,
                alreadyInactive: 0,
                stillActive: 0,
                errors: [err instanceof Error ? err.message : "Unknown error"],
                details: []
              };
            }
          }
        }
        return results;
      }
    };
    htaUnionImport = new HtaUnionImportWizard();
  }
});

// server/plugins/wizards/plugins/hta-union-import.ts
var feed4, htaUnionImportPlugin;
var init_hta_union_import2 = __esm({
  "server/plugins/wizards/plugins/hta-union-import.ts"() {
    "use strict";
    init_registry();
    init_hta_union_import();
    init_feed_steps();
    feed4 = new HtaUnionImportWizard();
    htaUnionImportPlugin = {
      id: "hta_union_import",
      name: "HTA Union/Apprentice Import",
      description: "Import union or apprentice members from HTA files, updating worker, employment, and contact records",
      requiredComponent: "sitespecific.hta",
      category: "Import",
      prepareUpdate: prepareFeedDataUpdate,
      steps: [
        buildUploadStep(feed4, "Upload the member data file"),
        {
          id: "configure",
          name: "Configure",
          description: "Choose whether this import is for Union or Apprentice members",
          kind: "form",
          schema: {
            type: "object",
            properties: {
              memberStatusType: {
                type: "string",
                title: "Member Status Type",
                description: "Union or Apprentice \u2014 controls hours handling and the inactivity scan.",
                enum: ["Union", "Apprentice"],
                default: "Union"
              }
            },
            required: ["memberStatusType"]
          },
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.launchArguments?.memberStatusType) return "completed";
            return wizard.currentStep === "configure" ? "in_progress" : "pending";
          },
          submit: (ctx) => {
            const input = ctx.input;
            const memberStatusType = input.memberStatusType || "Union";
            const existing = ctx.wizard.data?.launchArguments || {};
            return {
              data: { launchArguments: { ...existing, memberStatusType } }
            };
          }
        },
        buildMapStep(feed4, "Map", "Map file columns to member fields"),
        buildValidateStep(feed4),
        buildProcessStep(feed4),
        buildFeedResultsStep({
          id: "review",
          name: "Review",
          description: "Review import results"
        })
      ]
    };
    registerWizardPlugin(htaUnionImportPlugin);
  }
});

// server/plugins/wizards/engine/types/gbhet_legal_workers.ts
import { AsyncLocalStorage } from "async_hooks";
function preprocessSSN2(value) {
  if (value === null || value === void 0 || value === "") {
    return null;
  }
  const digitsOnly = String(value).replace(/\D/g, "");
  if (digitsOnly.length === 0) {
    return null;
  }
  if (digitsOnly.length > 9) {
    return null;
  }
  const paddedSSN = digitsOnly.padStart(9, "0");
  return `${paddedSSN.substring(0, 3)}-${paddedSSN.substring(3, 5)}-${paddedSSN.substring(5, 9)}`;
}
function normalizeForComparison2(value) {
  return String(value).toLowerCase().replace(/\s+/g, "");
}
var unifiedOptionsStorage2, runContextStorage, GbhetLegalWorkersWizard;
var init_gbhet_legal_workers = __esm({
  "server/plugins/wizards/engine/types/gbhet_legal_workers.ts"() {
    "use strict";
    init_feed();
    init_storage();
    init_unified_options();
    unifiedOptionsStorage2 = createUnifiedOptionsStorage();
    runContextStorage = new AsyncLocalStorage();
    GbhetLegalWorkersWizard = class extends FeedWizard {
      constructor() {
        super(...arguments);
        this.entityType = "employer";
      }
      /**
       * Get the field definitions for the GBHET Legal Workers feed
       */
      getFields() {
        return [
          {
            id: "ssn",
            name: "SSN",
            type: "string",
            required: true,
            // Always required
            description: "Social Security Number",
            format: "ssn",
            pattern: "^\\d{3}-\\d{2}-\\d{4}$",
            displayOrder: 1
          },
          {
            id: "firstName",
            name: "First Name",
            type: "string",
            required: false,
            // Not always required
            requiredForCreate: true,
            // Required only when creating new records
            description: "Worker first name",
            maxLength: 100,
            displayOrder: 2
          },
          {
            id: "middleName",
            name: "Middle Name",
            type: "string",
            required: false,
            description: "Worker middle name (optional)",
            maxLength: 100,
            displayOrder: 3
          },
          {
            id: "lastName",
            name: "Last Name",
            type: "string",
            required: false,
            // Not always required
            requiredForCreate: true,
            // Required only when creating new records
            description: "Worker last name",
            maxLength: 100,
            displayOrder: 4
          },
          {
            id: "dateOfBirth",
            name: "Date of Birth",
            type: "date",
            required: false,
            requiredForCreate: false,
            description: "Worker date of birth (optional)",
            format: "date",
            displayOrder: 5
          },
          {
            id: "employmentStatus",
            name: "Employment Status",
            type: "string",
            required: true,
            // Always required
            description: "Current employment status",
            displayOrder: 6
          },
          {
            id: "numberOfHours",
            name: "Number of Hours",
            type: "number",
            required: true,
            // Always required
            description: "Number of hours worked",
            displayOrder: 7
          },
          {
            id: "jobTitle",
            name: "Job Title",
            type: "string",
            required: false,
            description: "Worker job title at this employer (optional)",
            maxLength: 255,
            displayOrder: 7.5
          },
          // Optional contact information fields
          {
            id: "email",
            name: "Email",
            type: "string",
            required: false,
            description: "Worker email address (optional)",
            format: "email",
            displayOrder: 8
          },
          {
            id: "phoneNumber",
            name: "Phone Number",
            type: "string",
            required: false,
            description: "Worker phone number (optional)",
            displayOrder: 9
          },
          {
            id: "gender",
            name: "Gender",
            type: "string",
            required: false,
            description: "Worker gender (optional)",
            displayOrder: 10
          },
          // Optional address fields
          {
            id: "addressLine1",
            name: "Address 1",
            type: "string",
            required: false,
            description: "Street address line 1 (optional)",
            displayOrder: 11
          },
          {
            id: "addressLine2",
            name: "Address 2",
            type: "string",
            required: false,
            description: "Street address line 2 (optional)",
            displayOrder: 12
          },
          {
            id: "city",
            name: "City",
            type: "string",
            required: false,
            description: "City (optional)",
            displayOrder: 13
          },
          {
            id: "state",
            name: "State",
            type: "string",
            required: false,
            description: "State (optional)",
            displayOrder: 14
          },
          {
            id: "postalCode",
            name: "Postal Code",
            type: "string",
            required: false,
            description: "Postal/ZIP code (optional)",
            displayOrder: 15
          },
          // Benefit eligibility fields - can be mapped to file columns to create WMB records
          {
            id: "benefit_1",
            name: "Benefit Eligibility 1",
            type: "benefit",
            required: false,
            description: "Benefit eligibility indicator (Yes/Y/1/X = eligible)",
            displayOrder: 100,
            isBenefitEligibility: true
          },
          {
            id: "benefit_2",
            name: "Benefit Eligibility 2",
            type: "benefit",
            required: false,
            description: "Benefit eligibility indicator (Yes/Y/1/X = eligible)",
            displayOrder: 101,
            isBenefitEligibility: true
          },
          {
            id: "benefit_3",
            name: "Benefit Eligibility 3",
            type: "benefit",
            required: false,
            description: "Benefit eligibility indicator (Yes/Y/1/X = eligible)",
            displayOrder: 102,
            isBenefitEligibility: true
          },
          {
            id: "benefit_4",
            name: "Benefit Eligibility 4",
            type: "benefit",
            required: false,
            description: "Benefit eligibility indicator (Yes/Y/1/X = eligible)",
            displayOrder: 103,
            isBenefitEligibility: true
          },
          {
            id: "benefit_5",
            name: "Benefit Eligibility 5",
            type: "benefit",
            required: false,
            description: "Benefit eligibility indicator (Yes/Y/1/X = eligible)",
            displayOrder: 104,
            isBenefitEligibility: true
          }
        ];
      }
      getSteps() {
        return [
          { id: "upload", name: "Upload", description: "Upload data file" },
          { id: "map", name: "Map", description: "Map fields to schema" },
          { id: "benefits", name: "Benefits", description: "Configure benefit eligibility fields" },
          { id: "validate", name: "Validate", description: "Validate data integrity" },
          { id: "process", name: "Process", description: "Process and transform data" },
          { id: "review", name: "Review", description: "Review results" }
        ];
      }
      getStatuses() {
        return [
          { id: "draft", name: "Draft", description: "Initial draft state" },
          { id: "complete", name: "Complete", description: "Feed generation complete" }
        ];
      }
      getLaunchArguments() {
        const currentDate = /* @__PURE__ */ new Date();
        const currentYear = currentDate.getFullYear();
        const currentMonth = currentDate.getMonth() + 1;
        return [
          {
            id: "year",
            name: "Year",
            type: "year",
            required: true,
            description: "Select the year for this monthly feed",
            defaultValue: currentYear
          },
          {
            id: "month",
            name: "Month",
            type: "month",
            required: true,
            description: "Select the month for this monthly feed",
            defaultValue: currentMonth
          }
        ];
      }
      async getRecordCount(filters) {
        return 0;
      }
      async fetchWorkerData(filters) {
        return [];
      }
      validatePeriod(year, month) {
        const errors = [];
        if (year < 2e3 || year > 2100) {
          errors.push("Year must be between 2000 and 2100");
        }
        if (month < 1 || month > 12) {
          errors.push("Month must be between 1 and 12");
        }
        return {
          valid: errors.length === 0,
          errors: errors.length > 0 ? errors : void 0
        };
      }
      /**
       * Get employment status options from the database
       */
      async getEmploymentStatusOptions() {
        const statuses = await unifiedOptionsStorage2.list("employment-status");
        return statuses.map((s) => ({ id: s.id, name: s.name, code: s.code, employed: s.employed }));
      }
      async getEmployerStatusMappings() {
        const ctx = runContextStorage.getStore();
        if (!ctx) return [];
        if (ctx.mappings) return ctx.mappings;
        const mappings = await storage.wizardEmploymentStatusMappings.getByEmployer(ctx.employerId);
        ctx.mappings = mappings.map((m) => ({ sourceStatus: m.sourceStatus, targetStatusId: m.targetStatusId }));
        return ctx.mappings;
      }
      /**
       * Get work status options from the database
       */
      async getWorkStatusOptions() {
        const statuses = await unifiedOptionsStorage2.list("worker-ws");
        return statuses.map((s) => ({ id: s.id, name: s.name }));
      }
      /**
       * Check if a status name indicates "Deceased" (handles variations like "Deceased - Worker")
       */
      isDeceasedStatus(name) {
        const normalized = normalizeForComparison2(name);
        return normalized.includes("deceased");
      }
      /**
       * Sync work status from employment status
       * Rules:
       * - If current work status is "Deceased", never change it
       * - If employment status is "Deceased", set work status to "Deceased"
       * - If employment status is active (employed=true), set work status to match
       * - If employment status is not active (e.g., Terminated), only set if worker has no other active employment records
       */
      async syncWorkStatusFromEmployment(workerId, employmentStatusOption, year, month) {
        const worker = await storage.workers.getWorker(workerId);
        if (!worker) {
          return;
        }
        let currentWorkStatusName = null;
        if (worker.denormWsId) {
          const currentWs = await unifiedOptionsStorage2.get("worker-ws", worker.denormWsId);
          currentWorkStatusName = currentWs?.name || null;
        }
        if (currentWorkStatusName && this.isDeceasedStatus(currentWorkStatusName)) {
          return;
        }
        const workStatusOptions = await this.getWorkStatusOptions();
        const normalizedEsName = normalizeForComparison2(employmentStatusOption.name);
        const matchingWsOption = workStatusOptions.find(
          (ws) => normalizeForComparison2(ws.name) === normalizedEsName
        );
        if (!matchingWsOption) {
          return;
        }
        const isDeceased = this.isDeceasedStatus(employmentStatusOption.name);
        const isEmployed = employmentStatusOption.employed;
        if (isDeceased) {
          await this.createWorkStatusHistoryEntry(workerId, matchingWsOption.id, year, month);
          return;
        }
        if (isEmployed) {
          await this.createWorkStatusHistoryEntry(workerId, matchingWsOption.id, year, month);
          return;
        }
        const currentEmploymentRecords = await storage.workerHours.getWorkerHoursCurrent(workerId);
        const hasActiveEmployment = currentEmploymentRecords.some(
          (record) => record.employmentStatus?.employed === true
        );
        if (!hasActiveEmployment) {
          await this.createWorkStatusHistoryEntry(workerId, matchingWsOption.id, year, month);
        }
      }
      /**
       * Create a work status history entry for a worker
       */
      async createWorkStatusHistoryEntry(workerId, wsId, year, month) {
        const lastDayOfMonth = new Date(year, month, 0).getDate();
        const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(lastDayOfMonth).padStart(2, "0")}`;
        await storage.workerWsh.createWorkerWsh({
          workerId,
          date: dateStr,
          wsId,
          data: { source: "hours_upload" }
        });
      }
      async validateFeedData(wizardId, batchSize = 100, onProgress) {
        const wizard = await storage.wizards.getById(wizardId);
        const ctx = { employerId: wizard?.entityId || "", mappings: null, unmappedValues: /* @__PURE__ */ new Set(), unmappedOnlyRows: /* @__PURE__ */ new Set(), ssnWarnings: [] };
        return runContextStorage.run(ctx, async () => {
          const results = await super.validateFeedData(wizardId, batchSize, onProgress);
          let needsResave = false;
          if (ctx.unmappedValues.size > 0) {
            results.unmappedStatuses = Array.from(ctx.unmappedValues);
            results.errors = results.errors.filter(
              (e) => !(e.field === "employmentStatus" && e.message === "unmapped_employment_status")
            );
            const reclassifiedCount = ctx.unmappedOnlyRows.size;
            results.invalidRows -= reclassifiedCount;
            results.validRows += reclassifiedCount;
            for (const key of Object.keys(results.errorSummary)) {
              if (key.includes("unmapped_employment_status")) {
                delete results.errorSummary[key];
              }
            }
            needsResave = true;
          }
          if (ctx.ssnWarnings.length > 0) {
            results.ssnWarnings = ctx.ssnWarnings;
            needsResave = true;
          }
          if (needsResave) {
            const wizardObj = await storage.wizards.getById(wizardId);
            if (wizardObj) {
              const wizardData = wizardObj.data;
              await storage.wizards.update(wizardId, {
                data: { ...wizardData, validationResults: results }
              });
            }
          }
          return results;
        });
      }
      async processFeedData(wizardId, batchSize = 100, onProgress) {
        const wizard = await storage.wizards.getById(wizardId);
        const ctx = { employerId: wizard?.entityId || "", mappings: null, unmappedValues: /* @__PURE__ */ new Set(), unmappedOnlyRows: /* @__PURE__ */ new Set(), ssnWarnings: [] };
        return runContextStorage.run(ctx, () => super.processFeedData(wizardId, batchSize, onProgress));
      }
      async validateRow(row, rowIndex, mode) {
        if (row.ssn !== void 0 && row.ssn !== null) {
          const preprocessed = preprocessSSN2(row.ssn);
          if (preprocessed !== null) {
            row.ssn = preprocessed;
          }
        }
        if (row.numberOfHours === void 0 || row.numberOfHours === null || row.numberOfHours === "") {
          row.numberOfHours = 0;
        }
        const errors = await super.validateRow(row, rowIndex, mode);
        const ssnCtx = runContextStorage.getStore();
        let hasSsnWarning = false;
        for (let i = errors.length - 1; i >= 0; i--) {
          const e = errors[i];
          if (e.field === "ssn" && e.message !== "SSN is required") {
            hasSsnWarning = true;
            if (ssnCtx) {
              ssnCtx.ssnWarnings.push({ rowIndex, value: e.value, message: e.message });
            }
            errors.splice(i, 1);
          }
        }
        if (row.employmentStatus !== void 0 && row.employmentStatus !== null && row.employmentStatus !== "") {
          const employmentStatusOptions = await this.getEmploymentStatusOptions();
          const normalizedInput = normalizeForComparison2(String(row.employmentStatus));
          const matchingOption = employmentStatusOptions.find((option) => {
            if (normalizeForComparison2(option.name) === normalizedInput) return true;
            if (option.code && normalizeForComparison2(option.code) === normalizedInput) return true;
            return false;
          });
          if (matchingOption) {
            row.employmentStatus = matchingOption.name;
          } else {
            const mappings = await this.getEmployerStatusMappings();
            const mappedEntry = mappings.find((m) => normalizeForComparison2(m.sourceStatus) === normalizedInput);
            if (mappedEntry) {
              const targetOption = employmentStatusOptions.find((o) => o.id === mappedEntry.targetStatusId);
              if (targetOption) {
                row.employmentStatus = targetOption.name;
              } else {
                errors.push({
                  rowIndex,
                  field: "employmentStatus",
                  message: "Mapped employment status target no longer exists",
                  value: row.employmentStatus
                });
              }
            } else {
              const ctx2 = runContextStorage.getStore();
              if (ctx2) {
                ctx2.unmappedValues.add(String(row.employmentStatus));
              }
              errors.push({
                rowIndex,
                field: "employmentStatus",
                message: "unmapped_employment_status",
                value: row.employmentStatus
              });
            }
          }
        }
        if (mode === "update") {
          const ssn = row.ssn;
          if (ssn && !hasSsnWarning && !errors.some((e) => e.field === "ssn")) {
            const existingWorker = await storage.workers.getWorkerBySSN(ssn);
            if (!existingWorker) {
              errors.push({
                rowIndex,
                field: "ssn",
                message: "Worker with this SSN does not exist",
                value: ssn
              });
            }
          }
        }
        const ctx = runContextStorage.getStore();
        if (ctx && errors.length > 0) {
          const hasUnmapped = errors.some((e) => e.message === "unmapped_employment_status");
          const hasOtherErrors = errors.some((e) => e.message !== "unmapped_employment_status");
          if (hasUnmapped && !hasOtherErrors) {
            ctx.unmappedOnlyRows.add(rowIndex);
          }
        }
        return errors;
      }
      /**
       * Process worker hours for a row during feed processing
       * This method is called by the processFeedData method when processing each worker
       */
      async processWorkerHours(workerId, row, wizard) {
        const rawHours = row.numberOfHours;
        const employmentStatusValue = row.employmentStatus;
        const isBlankHours = rawHours === void 0 || rawHours === null || rawHours === "";
        const hours = isBlankHours ? 0 : typeof rawHours === "number" ? rawHours : parseFloat(String(rawHours));
        if (!isBlankHours && !isFinite(hours)) {
          throw new Error(`Invalid hours value: ${rawHours}`);
        }
        if (!employmentStatusValue || employmentStatusValue === "") {
          throw new Error("Employment status is required when hours are provided");
        }
        const employerId = wizard.entityId;
        if (!employerId) {
          throw new Error("Wizard is not linked to an employer");
        }
        const wizardData = wizard.data || {};
        const launchArguments = wizardData.launchArguments || {};
        const yearValue = launchArguments.year;
        const monthValue = launchArguments.month;
        if (yearValue === void 0 || yearValue === null || monthValue === void 0 || monthValue === null) {
          throw new Error("Year and month are required in wizard launch arguments");
        }
        const year = typeof yearValue === "number" ? yearValue : parseInt(String(yearValue), 10);
        const month = typeof monthValue === "number" ? monthValue : parseInt(String(monthValue), 10);
        if (!isFinite(year) || !isFinite(month) || year < 2e3 || year > 2100 || month < 1 || month > 12) {
          throw new Error(`Invalid year/month in wizard launch arguments: ${yearValue}/${monthValue}`);
        }
        const employmentStatusOptions = await this.getEmploymentStatusOptions();
        let matchingOption = employmentStatusOptions.find((option) => option.id === employmentStatusValue);
        if (!matchingOption) {
          const normalizedInput = normalizeForComparison2(String(employmentStatusValue));
          matchingOption = employmentStatusOptions.find((option) => {
            if (normalizeForComparison2(option.name) === normalizedInput) {
              return true;
            }
            if (option.code && normalizeForComparison2(option.code) === normalizedInput) {
              return true;
            }
            return false;
          });
        }
        if (!matchingOption) {
          const mappings = await this.getEmployerStatusMappings();
          const normalizedInput2 = normalizeForComparison2(String(employmentStatusValue));
          const mappedEntry = mappings.find((m) => normalizeForComparison2(m.sourceStatus) === normalizedInput2);
          if (mappedEntry) {
            matchingOption = employmentStatusOptions.find((o) => o.id === mappedEntry.targetStatusId);
          }
        }
        if (!matchingOption) {
          throw new Error(`Employment status "${employmentStatusValue}" not found; verify name, code, or ID`);
        }
        const jobTitle = row.jobTitle?.toString().trim() || null;
        await storage.workerHours.upsertWorkerHours({
          workerId,
          employerId,
          employmentStatusId: matchingOption.id,
          year,
          month,
          hours,
          jobTitle
        });
        await this.syncWorkStatusFromEmployment(workerId, matchingOption, year, month);
      }
      /**
       * Process optional contact information fields for a worker
       * Handles email, phone number, gender, and address fields
       */
      async processWorkerContactInfo(workerId, row) {
        const worker = await storage.workers.getWorker(workerId);
        if (!worker) {
          throw new Error(`Worker not found: ${workerId}`);
        }
        const contactId = worker.contactId;
        const email = row.email?.toString().trim();
        if (email) {
          await storage.workers.updateWorkerContactEmail(workerId, email);
        }
        const genderValue = row.gender?.toString().trim();
        if (genderValue) {
          const genderOptions = await unifiedOptionsStorage2.list("gender");
          const normalizedInput = normalizeForComparison2(genderValue);
          const matchingGender = genderOptions.find((option) => {
            if (normalizeForComparison2(option.name) === normalizedInput) {
              return true;
            }
            if (option.code && normalizeForComparison2(option.code) === normalizedInput) {
              return true;
            }
            return false;
          });
          if (matchingGender) {
            await storage.workers.updateWorkerContactGender(workerId, matchingGender.id, null);
          }
        }
        const phoneNumber = row.phoneNumber?.toString().trim();
        if (phoneNumber) {
          const existingPhones = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(contactId);
          if (existingPhones.length > 0) {
            const primaryPhone = existingPhones.find((p) => p.isPrimary) || existingPhones[0];
            await storage.contacts.phoneNumbers.updatePhoneNumber(primaryPhone.id, {
              phoneNumber
            });
          } else {
            await storage.contacts.phoneNumbers.createPhoneNumber({
              contactId,
              phoneNumber,
              isPrimary: true
            });
          }
        }
        const addressLine1 = row.addressLine1?.toString().trim();
        const addressLine2 = row.addressLine2?.toString().trim() || null;
        const city = row.city?.toString().trim();
        const state = row.state?.toString().trim();
        const postalCode = row.postalCode?.toString().trim();
        if (addressLine1 && city && state && postalCode) {
          const existingAddresses = await storage.contacts.addresses.getContactPostalByContact(contactId);
          if (existingAddresses.length > 0) {
            const primaryAddress = existingAddresses.find((a) => a.isPrimary) || existingAddresses[0];
            await storage.contacts.addresses.updateContactPostal(primaryAddress.id, {
              street: addressLine1,
              city,
              state,
              postalCode,
              country: "US"
              // Default to US
            });
          } else {
            await storage.contacts.addresses.createContactPostal({
              contactId,
              street: addressLine1,
              city,
              state,
              postalCode,
              country: "US",
              // Default to US
              isPrimary: true
            });
          }
        }
      }
      /**
       * Check if a value indicates benefit eligibility (truthy values)
       * Truthy: Yes, Y, 1, X, True, or any non-empty non-zero value
       * Falsy: No, N, 0, False, empty, null, undefined
       */
      isBenefitEligible(value) {
        if (value === null || value === void 0) {
          return false;
        }
        const strValue = String(value).toLowerCase().trim();
        if (strValue === "" || strValue === "0" || strValue === "no" || strValue === "n" || strValue === "false") {
          return false;
        }
        if (strValue === "1" || strValue === "yes" || strValue === "y" || strValue === "x" || strValue === "true") {
          return true;
        }
        return strValue.length > 0;
      }
      /**
       * Calculate the target month for WMB records (3 months after upload month)
       * e.g., January 2025 upload -> April 2025 WMB
       */
      calculateBenefitMonth(uploadYear, uploadMonth) {
        let targetMonth = uploadMonth + 3;
        let targetYear = uploadYear;
        if (targetMonth > 12) {
          targetMonth -= 12;
          targetYear += 1;
        }
        return { year: targetYear, month: targetMonth };
      }
      /**
       * Process benefit eligibility fields for a worker
       * Creates WMB records for the target month (3 months after upload) if eligibility is truthy
       */
      async processWorkerBenefits(workerId, row, wizard) {
        const result = {
          created: 0,
          skipped: 0,
          errors: [],
          createdBenefits: []
        };
        const wizardData = wizard.data || {};
        const benefitConfig = wizardData.benefitConfig || [];
        if (benefitConfig.length === 0) {
          return result;
        }
        const launchArguments = wizardData.launchArguments || {};
        const uploadYear = typeof launchArguments.year === "number" ? launchArguments.year : parseInt(String(launchArguments.year), 10);
        const uploadMonth = typeof launchArguments.month === "number" ? launchArguments.month : parseInt(String(launchArguments.month), 10);
        if (!isFinite(uploadYear) || !isFinite(uploadMonth)) {
          result.errors.push("Year and month are required in wizard launch arguments for benefit processing");
          return result;
        }
        const { year: targetYear, month: targetMonth } = this.calculateBenefitMonth(uploadYear, uploadMonth);
        const employerId = wizard.entityId;
        if (!employerId) {
          result.errors.push("Wizard is not linked to an employer");
          return result;
        }
        for (const config of benefitConfig) {
          const { fieldId, benefitId, benefitName } = config;
          const eligibilityValue = row[fieldId];
          if (this.isBenefitEligible(eligibilityValue)) {
            try {
              const exists = await storage.trust.wmb.workerBenefitExists(workerId, benefitId, targetMonth, targetYear);
              if (exists) {
                result.skipped++;
              } else {
                const wmb = await storage.trust.wmb.createWorkerBenefit({
                  workerId,
                  month: targetMonth,
                  year: targetYear,
                  employerId,
                  benefitId
                });
                result.created++;
                result.createdBenefits.push({
                  benefitId,
                  benefitName: benefitName || benefitId,
                  wmbId: wmb.id
                });
              }
            } catch (error) {
              result.errors.push(`Failed to create WMB for benefit ${benefitId}: ${error instanceof Error ? error.message : String(error)}`);
            }
          }
        }
        return result;
      }
    };
  }
});

// server/plugins/wizards/engine/types/gbhet_legal_workers_monthly.ts
var GbhetLegalWorkersMonthlyWizard, gbhetLegalWorkersMonthly;
var init_gbhet_legal_workers_monthly = __esm({
  "server/plugins/wizards/engine/types/gbhet_legal_workers_monthly.ts"() {
    "use strict";
    init_feed();
    init_gbhet_legal_workers();
    GbhetLegalWorkersMonthlyWizard = class extends GbhetLegalWorkersWizard {
      constructor() {
        super(...arguments);
        this.name = "gbhet_legal_workers_monthly";
        this.displayName = "GBHET Legal Workers - Monthly Feed";
        this.description = "Generate monthly feed of legal workers for GBHET";
        this.isMonthly = true;
      }
      async generateFeed(config, data) {
        const launchArgs = data.launchArguments || {};
        const { year, month } = launchArgs.year && launchArgs.month ? { year: launchArgs.year, month: launchArgs.month } : data.period || getCurrentMonth();
        const dateRange = createMonthlyDateRange(year, month);
        const recordCount = await this.getRecordCount({ dateRange });
        return {
          recordCount,
          generatedAt: /* @__PURE__ */ new Date(),
          filters: { year, month },
          outputPath: this.formatOutputFilename(`gbhet_legal_workers_${year}_${month}`, config.outputFormat || "csv")
        };
      }
      async generateRecords(year, month) {
        return [];
      }
    };
    gbhetLegalWorkersMonthly = new GbhetLegalWorkersMonthlyWizard();
  }
});

// server/plugins/wizards/engine/types/gbhet_legal_workers_corrections.ts
var GbhetLegalWorkersCorrectionsWizard, gbhetLegalWorkersCorrections;
var init_gbhet_legal_workers_corrections = __esm({
  "server/plugins/wizards/engine/types/gbhet_legal_workers_corrections.ts"() {
    "use strict";
    init_gbhet_legal_workers();
    GbhetLegalWorkersCorrectionsWizard = class extends GbhetLegalWorkersWizard {
      constructor() {
        super(...arguments);
        this.name = "gbhet_legal_workers_corrections";
        this.displayName = "GBHET Legal Workers - Corrections Feed";
        this.description = "Generate corrections feed for legal workers in GBHET";
        this.isMonthly = true;
      }
      async generateFeed(config, data) {
        const { originalPeriod, corrections } = data;
        const recordCount = corrections?.length || 0;
        return {
          recordCount,
          generatedAt: /* @__PURE__ */ new Date(),
          filters: { originalPeriod, correctionCount: recordCount },
          outputPath: this.formatOutputFilename(
            `gbhet_legal_workers_corrections_${originalPeriod}`,
            config.outputFormat || "csv"
          )
        };
      }
      async identifyCorrections(period) {
        return [];
      }
      async applyCorrections(corrections) {
      }
    };
    gbhetLegalWorkersCorrections = new GbhetLegalWorkersCorrectionsWizard();
  }
});

// server/plugins/wizards/plugins/gbhet-legal-workers.ts
function mappedBenefitFieldIds(feed6, data) {
  const mapping = data.columnMapping || {};
  const keys = Object.keys(mapping);
  const isOldFormat = keys.length > 0 && keys.every((k) => k.startsWith("col_"));
  const mappedIds = new Set(
    isOldFormat ? Object.values(mapping).filter(
      (v) => v && v !== "_unmapped"
    ) : keys.filter((k) => mapping[k] && mapping[k] !== "_unmapped")
  );
  return (feed6.getFields?.() ?? []).filter(
    (f) => f.type === "benefit" && f.isBenefitEligibility && mappedIds.has(f.id)
  ).map((f) => f.id);
}
function buildBenefitsStep(feed6) {
  return {
    id: "benefits",
    name: "Benefits",
    description: "Associate benefit eligibility columns with trust benefits",
    kind: "custom",
    component: "GbhetBenefits",
    getState: (wizard) => {
      const data = wizard.data || {};
      if (mappedBenefitFieldIds(feed6, data).length === 0) return "completed";
      if (Array.isArray(data.benefitConfig)) return "completed";
      return wizard.currentStep === "benefits" ? "in_progress" : "pending";
    },
    submit: (ctx) => {
      const input = ctx.input;
      const benefitConfig = Array.isArray(input.benefitConfig) ? input.benefitConfig : [];
      return { data: { benefitConfig } };
    }
  };
}
function buildGbhetValidateStep(feed6) {
  return {
    id: "validate",
    name: "Validate",
    description: "Validate rows and map any unrecognized employment statuses",
    kind: "run",
    component: "GbhetValidate",
    getState: (wizard) => {
      const data = wizard.data || {};
      const vr = data.validationResults;
      if (!vr) return wizard.currentStep === "validate" ? "in_progress" : "pending";
      const clean = (vr.invalidRows ?? 0) === 0 && !(vr.unmappedStatuses && vr.unmappedStatuses.length > 0);
      if (clean) return "completed";
      return wizard.currentStep === "validate" ? "in_progress" : "pending";
    },
    run: async (ctx) => {
      await feed6.validateFeedData(ctx.wizardId, 100, (p) => {
        const pct = p.total > 0 ? Math.min(99, Math.round(p.processed / p.total * 100)) : 0;
        void ctx.reportProgress(pct);
      });
    },
    getData: async (ctx) => {
      const data = ctx.wizard.data || {};
      const employerId = ctx.wizard.entityId;
      const existingMappings = employerId ? await ctx.storage.wizardEmploymentStatusMappings.getByEmployer(
        employerId
      ) : [];
      return {
        validationResults: data.validationResults ?? null,
        existingMappings
      };
    },
    submit: async (ctx) => {
      const employerId = ctx.wizard.entityId;
      if (!employerId) {
        throw new Error("This wizard is not linked to an employer");
      }
      const input = ctx.input;
      const mappings = input.mappings;
      if (!Array.isArray(mappings) || mappings.length === 0) {
        throw new Error("A non-empty mappings array is required");
      }
      for (const m of mappings) {
        if (!m || !m.sourceStatus || !m.targetStatusId) {
          throw new Error(
            "Each mapping must have a sourceStatus and a targetStatusId"
          );
        }
      }
      const validStatuses = await optionsStorage.list("employment-status");
      const validStatusIds = new Set(validStatuses.map((s) => s.id));
      for (const m of mappings) {
        if (!validStatusIds.has(m.targetStatusId)) {
          throw new Error(`Invalid target status ID: ${m.targetStatusId}`);
        }
      }
      for (const m of mappings) {
        await ctx.storage.wizardEmploymentStatusMappings.upsert(
          employerId,
          m.sourceStatus,
          m.targetStatusId
        );
      }
      return {};
    }
  };
}
function buildGbhetSteps(feed6) {
  return [
    buildUploadStep(feed6, "Upload the legal workers file"),
    buildMapStep(feed6, "Map Columns", "Map file columns to legal worker fields"),
    buildBenefitsStep(feed6),
    buildGbhetValidateStep(feed6),
    buildProcessStep(feed6),
    buildFeedResultsStep({ id: "review", name: "Review" })
  ];
}
function parseYearMonth(input) {
  const la = input.data?.launchArguments || {};
  const year = Number(la.year);
  const month = Number(la.month);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    return {
      error: "Year must be a valid integer between 1900 and 2100",
      status: 400
    };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { error: "Month must be an integer between 1 and 12", status: 400 };
  }
  return { year, month };
}
async function createMonthly(ctx) {
  const entityId = ctx.input.entityId;
  if (!entityId) {
    return {
      error: "An employer is required for legal workers monthly wizards",
      status: 400
    };
  }
  const parsed = parseYearMonth(ctx.input);
  if ("error" in parsed) return parsed;
  const existing = await ctx.storage.wizards.findMonthlyWizardsForPeriod(
    entityId,
    parsed.year,
    parsed.month,
    "gbhet_legal_workers_monthly"
  );
  if (existing.length > 0) {
    return {
      error: `A legal workers monthly wizard already exists for this employer in ${parsed.month}/${parsed.year}`,
      status: 400
    };
  }
  const wizard = await ctx.storage.wizards.createMonthlyWizard({
    wizard: ctx.input,
    employerId: entityId,
    year: parsed.year,
    month: parsed.month
  });
  return { wizard };
}
async function createCorrections(ctx) {
  const entityId = ctx.input.entityId;
  if (!entityId) {
    return {
      error: "An employer is required for legal workers corrections wizards",
      status: 400
    };
  }
  const parsed = parseYearMonth(ctx.input);
  if ("error" in parsed) return parsed;
  const completedMonthly = await ctx.storage.wizards.findCompletedMonthlyWizardForPeriod(
    entityId,
    parsed.year,
    parsed.month,
    "gbhet_legal_workers_monthly"
  );
  if (!completedMonthly) {
    return {
      error: `Cannot create legal workers corrections wizard: no completed legal workers monthly wizard found for ${parsed.month}/${parsed.year}`,
      status: 400
    };
  }
  const wizard = await ctx.storage.wizards.createMonthlyWizard({
    wizard: ctx.input,
    employerId: entityId,
    year: parsed.year,
    month: parsed.month
  });
  return { wizard };
}
var optionsStorage, LAUNCH_SCHEMA, gbhetLegalWorkersMonthlyPlugin, gbhetLegalWorkersCorrectionsPlugin;
var init_gbhet_legal_workers2 = __esm({
  "server/plugins/wizards/plugins/gbhet-legal-workers.ts"() {
    "use strict";
    init_registry();
    init_gbhet_legal_workers_monthly();
    init_gbhet_legal_workers_corrections();
    init_unified_options();
    init_feed_steps();
    optionsStorage = createUnifiedOptionsStorage();
    LAUNCH_SCHEMA = {
      type: "object",
      required: ["year", "month"],
      properties: {
        year: {
          type: "integer",
          title: "Year",
          minimum: 1900,
          maximum: 2100
        },
        month: {
          type: "integer",
          title: "Month",
          enum: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          enumNames: [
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
          ]
        }
      }
    };
    gbhetLegalWorkersMonthlyPlugin = {
      id: "gbhet_legal_workers_monthly",
      name: "GBHET Legal Workers Monthly",
      description: "Monthly legal workers feed for an employer",
      requiredComponent: "sitespecific.gbhet.legal",
      entityType: "employer",
      category: "Feed",
      isMonthly: true,
      launchSchema: LAUNCH_SCHEMA,
      create: createMonthly,
      prepareUpdate: prepareFeedDataUpdate,
      getFields: () => gbhetLegalWorkersMonthly.getFields?.() ?? [],
      steps: buildGbhetSteps(gbhetLegalWorkersMonthly)
    };
    gbhetLegalWorkersCorrectionsPlugin = {
      id: "gbhet_legal_workers_corrections",
      name: "GBHET Legal Workers Corrections",
      description: "Corrections feed for a completed monthly legal workers wizard",
      requiredComponent: "sitespecific.gbhet.legal",
      entityType: "employer",
      category: "Feed",
      isMonthly: true,
      launchSchema: LAUNCH_SCHEMA,
      create: createCorrections,
      prepareUpdate: prepareFeedDataUpdate,
      getFields: () => gbhetLegalWorkersCorrections.getFields?.() ?? [],
      steps: buildGbhetSteps(gbhetLegalWorkersCorrections)
    };
    registerWizardPlugin(gbhetLegalWorkersMonthlyPlugin);
    registerWizardPlugin(gbhetLegalWorkersCorrectionsPlugin);
  }
});

// server/services/clerk-provisioning.ts
import { createClerkClient } from "@clerk/express";
function getClerkClient() {
  const isProd = getEnvironmentVariable("NODE_ENV") === "production";
  const clerkSecretKey = isProd ? getEnvironmentVariable("CLERK_SECRET_KEY_PROD") || getEnvironmentVariable("CLERK_SECRET_KEY") : getEnvironmentVariable("CLERK_SECRET_KEY");
  const clerkPublishableKey = isProd ? getEnvironmentVariable("CLERK_PUBLISHABLE_KEY_PROD") || getEnvironmentVariable("CLERK_PUBLISHABLE_KEY") || getEnvironmentVariable("VITE_CLERK_PUBLISHABLE_KEY") : getEnvironmentVariable("CLERK_PUBLISHABLE_KEY") || getEnvironmentVariable("VITE_CLERK_PUBLISHABLE_KEY");
  if (!clerkSecretKey || !clerkPublishableKey) return null;
  return createClerkClient({ secretKey: clerkSecretKey, publishableKey: clerkPublishableKey });
}
async function checkClerkConflict(email) {
  const clerk = getClerkClient();
  if (!clerk) return { configured: false, conflict: false };
  try {
    const existingClerkUsers = await clerk.users.getUserList({
      emailAddress: [email]
    });
    if (existingClerkUsers.data.length > 0) {
      const existingClerkUser = existingClerkUsers.data[0];
      const existingIdentity = await storage.authIdentities.getByProviderAndExternalId("clerk", existingClerkUser.id);
      if (existingIdentity) {
        logger.warn("Clerk account already linked to another user", {
          email,
          clerkUserId: existingClerkUser.id,
          existingUserId: existingIdentity.userId
        });
        return {
          configured: true,
          conflict: true,
          conflictUserId: existingIdentity.userId
        };
      }
      return {
        configured: true,
        conflict: false,
        existingClerkUserId: existingClerkUser.id
      };
    }
  } catch (lookupErr) {
    logger.warn("Failed to look up existing Clerk user, proceeding with creation", {
      email,
      error: lookupErr
    });
  }
  return { configured: true, conflict: false };
}
async function provisionClerkAccount(params) {
  const { userId, email, firstName, lastName, existingClerkUserId } = params;
  const clerk = getClerkClient();
  if (!clerk) {
    return {
      success: false,
      warning: "Clerk is not configured. User will need to sign up manually."
    };
  }
  let clerkUserId = existingClerkUserId;
  try {
    if (!clerkUserId) {
      const baseUsername = email.split("@")[0].replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
      const username = `${baseUsername}_${Date.now().toString(36)}`;
      const newClerkUser = await clerk.users.createUser({
        emailAddress: [email],
        username,
        firstName: firstName || void 0,
        lastName: lastName || void 0,
        skipPasswordChecks: true,
        skipPasswordRequirement: true
      });
      clerkUserId = newClerkUser.id;
      logger.info("Created Clerk account for provisioned user", {
        userId,
        clerkUserId: newClerkUser.id,
        email
      });
    }
    await storage.authIdentities.create({
      userId,
      providerType: "clerk",
      externalId: clerkUserId,
      email,
      displayName: `${firstName || ""} ${lastName || ""}`.trim() || void 0
    });
    await storage.users.updateUser(userId, {
      accountStatus: "linked"
    });
    logger.info("Auth identity linked for provisioned user", {
      userId,
      clerkUserId
    });
    return { success: true, clerkUserId };
  } catch (clerkErr) {
    const err = clerkErr;
    const errorDetails = {
      message: err?.message,
      status: err?.status,
      clerkError: err?.errors || err?.clerkError,
      code: err?.code,
      raw: JSON.stringify(err, Object.getOwnPropertyNames(err || {}))
    };
    logger.error("Failed to create/link Clerk account for provisioned user", {
      userId,
      email,
      ...errorDetails
    });
    return {
      success: false,
      warning: `Clerk account could not be created automatically: ${err?.message || "Unknown error"}. User will need to sign up manually.`
    };
  }
}
var init_clerk_provisioning = __esm({
  "server/services/clerk-provisioning.ts"() {
    "use strict";
    init_storage();
    init_logger();
    init_env_registry();
  }
});

// server/plugins/wizards/plugins/employer-onboarding.ts
import { z } from "zod";
async function createEmployerFromWizard(ctx) {
  const storage2 = ctx.storage;
  const wizardData = ctx.wizard.data || {};
  const parsed = processSchema.safeParse({
    employerName: wizardData.employerName,
    typeId: wizardData.typeId,
    industryId: wizardData.industryId,
    isActive: wizardData.isActive ?? true,
    benefitIds: wizardData.benefitIds || [],
    ledgerAccountIds: wizardData.ledgerAccountIds || [],
    contacts: wizardData.contacts || []
  });
  if (!parsed.success) {
    throw new Error("Invalid wizard data for processing");
  }
  const data = parsed.data;
  const results = {
    employer: null,
    contacts: [],
    users: [],
    ledgerLinks: [],
    errors: []
  };
  const employer = await storage2.employers.createEmployer({
    name: data.employerName,
    typeId: data.typeId || null,
    industryId: data.industryId || null,
    isActive: data.isActive
  });
  results.employer = {
    id: employer.id,
    name: employer.name,
    siriusId: employer.siriusId
  };
  for (const contactData of data.contacts) {
    try {
      const contact = await storage2.contacts.createContact({
        displayName: [contactData.firstName, contactData.lastName].filter(Boolean).join(" ") || contactData.email,
        given: contactData.firstName || null,
        family: contactData.lastName || null,
        email: contactData.email
      });
      const employerContact = await storage2.employerContacts.create({
        contactId: contact.id,
        employerId: employer.id,
        contactTypeId: contactData.contactTypeId || null
      });
      if (contactData.phone) {
        try {
          await storage2.contacts.phoneNumbers.createPhoneNumber({
            contactId: contact.id,
            phoneNumber: contactData.phone,
            isPrimary: true,
            isActive: true
          });
        } catch (phoneErr) {
          results.errors.push({
            type: "phone_creation",
            email: contactData.email,
            message: phoneErr.message || "Failed to save phone number"
          });
        }
      }
      const contactInfo = {
        employerContactId: employerContact.id,
        contactId: contact.id,
        email: contactData.email,
        phone: contactData.phone || null,
        name: `${contactData.firstName || ""} ${contactData.lastName || ""}`.trim(),
        promoted: false,
        userId: null
      };
      if (contactData.promoteToUser) {
        try {
          const clerkCheck = await checkClerkConflict(contactData.email);
          let user = await storage2.users.getUserByEmail(contactData.email);
          if (!user) {
            if (clerkCheck.conflict) {
              results.errors.push({
                type: "user_promotion",
                email: contactData.email,
                message: "Email already associated with another Clerk account"
              });
            } else {
              user = await storage2.users.createUser({
                email: contactData.email,
                firstName: contactData.firstName || null,
                lastName: contactData.lastName || null,
                isActive: true,
                accountStatus: "active"
              });
              await provisionClerkAccount({
                userId: user.id,
                email: contactData.email,
                firstName: contactData.firstName || null,
                lastName: contactData.lastName || null,
                existingClerkUserId: clerkCheck.existingClerkUserId
              });
            }
          }
          if (user) {
            const employerRole = await storage2.users.getRoleByName("employer");
            if (employerRole) {
              const currentRoles2 = await storage2.users.getUserRoles(user.id);
              if (!currentRoles2.some((r) => r.id === employerRole.id)) {
                await storage2.users.assignRoleToUser({
                  userId: user.id,
                  roleId: employerRole.id
                });
              }
            }
            const requiredVariable = await storage2.variables.getByName(
              "employer_user_roles_required"
            );
            const requiredRoleIds = Array.isArray(requiredVariable?.value) ? requiredVariable.value : [];
            const currentRoles = await storage2.users.getUserRoles(user.id);
            const currentRoleIds = currentRoles.map((r) => r.id);
            for (const roleId of requiredRoleIds) {
              if (!currentRoleIds.includes(roleId)) {
                await storage2.users.assignRoleToUser({ userId: user.id, roleId });
              }
            }
            contactInfo.promoted = true;
            contactInfo.userId = user.id;
            results.users.push({
              id: user.id,
              email: user.email,
              firstName: user.firstName,
              lastName: user.lastName
            });
          }
        } catch (err) {
          results.errors.push({
            type: "user_promotion",
            email: contactData.email,
            message: err.message || "Failed to promote contact to user"
          });
        }
      }
      results.contacts.push(contactInfo);
    } catch (err) {
      results.errors.push({
        type: "contact_creation",
        email: contactData.email,
        message: err.message || "Failed to create contact"
      });
    }
  }
  for (const accountId of data.ledgerAccountIds) {
    try {
      const ea = await storage2.ledger.ea.getOrCreate(
        "employer",
        employer.id,
        accountId
      );
      results.ledgerLinks.push({ eaId: ea.id, accountId });
    } catch (err) {
      results.errors.push({
        type: "ledger_link",
        accountId,
        message: err.message || "Failed to create ledger link"
      });
    }
  }
  return results;
}
var SERVICE3, processSchema, employerOnboardingPlugin;
var init_employer_onboarding = __esm({
  "server/plugins/wizards/plugins/employer-onboarding.ts"() {
    "use strict";
    init_registry();
    init_clerk_provisioning();
    init_logger();
    SERVICE3 = "employer-onboarding-plugin";
    processSchema = z.object({
      employerName: z.string().min(1),
      typeId: z.string().uuid().nullable().optional(),
      industryId: z.string().uuid().nullable().optional(),
      isActive: z.boolean().optional().default(true),
      benefitIds: z.array(z.string().uuid()).optional().default([]),
      ledgerAccountIds: z.array(z.string().uuid()).optional().default([]),
      contacts: z.array(
        z.object({
          firstName: z.string().optional().nullable(),
          lastName: z.string().optional().nullable(),
          email: z.string().email(),
          phone: z.string().optional().nullable(),
          contactTypeId: z.string().uuid().optional().nullable(),
          promoteToUser: z.boolean().optional().default(false)
        })
      ).optional().default([])
    });
    employerOnboardingPlugin = {
      id: "employer_onboarding",
      name: "Employer Onboarding",
      description: "Create and configure a new employer with contacts, benefits, and initial worker load",
      requiredPolicy: "staff",
      category: "onboarding",
      steps: [
        {
          id: "employer_name",
          name: "Employer Name",
          description: "Enter the employer name",
          kind: "custom",
          component: "EmployerNameStep",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.employerName?.trim()) return "completed";
            return wizard.currentStep === "employer_name" ? "in_progress" : "pending";
          },
          submit: (ctx) => {
            const input = ctx.input;
            const name = (input.employerName ?? "").trim();
            return { data: { employerName: name } };
          }
        },
        {
          id: "attributes",
          name: "Attributes",
          description: "Set employer type, industry, and benefit funds",
          kind: "custom",
          component: "AttributesStep",
          getState: () => "completed",
          submit: (ctx) => {
            const input = ctx.input;
            return {
              data: {
                typeId: input.typeId ?? null,
                industryId: input.industryId ?? null,
                benefitIds: input.benefitIds ?? [],
                ledgerAccountIds: input.ledgerAccountIds ?? []
              }
            };
          }
        },
        {
          id: "contacts",
          name: "Contacts",
          description: "Add employer contacts and optionally promote to users",
          kind: "custom",
          component: "ContactsStep",
          getState: (wizard) => {
            const data = wizard.data || {};
            const contacts2 = data.contacts || [];
            if (contacts2.length === 0) return "completed";
            return contacts2.every((c) => c.email?.trim()) ? "completed" : "in_progress";
          },
          submit: (ctx) => {
            const input = ctx.input;
            return { data: { contacts: input.contacts ?? [] } };
          }
        },
        {
          id: "worker_load",
          name: "Worker Load",
          description: "Create the employer and load initial workers via GBHET Legal wizard",
          kind: "run",
          component: "WorkerLoadStep",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (data.employerId) return "completed";
            return wizard.currentStep === "worker_load" ? "in_progress" : "pending";
          },
          // Record the spawned child worker-import wizard id without a
          // wizard-specific route. The child wizard itself is created through
          // the generic create route.
          submit: (ctx) => {
            const input = ctx.input;
            if (!input.childWizardId) {
              throw new Error("childWizardId is required");
            }
            return { data: { childWizardId: input.childWizardId } };
          },
          run: async (ctx) => {
            const wizardData = ctx.wizard.data || {};
            if (wizardData.employerId) {
              return { data: {} };
            }
            const results = await createEmployerFromWizard(ctx);
            logger.info("Employer onboarding processed", {
              service: SERVICE3,
              wizardId: ctx.wizardId,
              employerId: results.employer?.id,
              errors: results.errors.length
            });
            return {
              data: {
                employerId: results.employer?.id,
                processingResults: results
              }
            };
          }
        },
        {
          id: "review",
          name: "Review",
          description: "Review everything created during onboarding",
          kind: "custom",
          component: "OnboardingReviewStep",
          getState: () => "completed"
        }
      ]
    };
    registerWizardPlugin(employerOnboardingPlugin);
  }
});

// server/plugins/wizards/engine/types/worker_ratings_import.ts
import { parse as parseCSV6 } from "csv-parse/sync";
import * as XLSX6 from "xlsx";
function parseWorkerIdentifierKind(raw) {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (value === "ssn" || value === "uuid" || value === "sirius") {
    return { kind: value };
  }
  if (value.startsWith(WORKER_ID_TYPE_PREFIX)) {
    const typeId = value.slice(WORKER_ID_TYPE_PREFIX.length).trim();
    return typeId ? { kind: "idType", typeId } : null;
  }
  return null;
}
function cellToString(value) {
  if (value === null || value === void 0) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}
function parseRatingValue(raw) {
  const invalid = {
    ok: false,
    message: `Value must be blank or a whole number 0-${MAX_RATING_VALUE}`
  };
  if (raw === null || raw === void 0) return { ok: true, value: null };
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw < 0 || raw > MAX_RATING_VALUE) {
      return invalid;
    }
    return { ok: true, value: raw };
  }
  const str = cellToString(raw);
  if (str === "") return { ok: true, value: null };
  if (!/^\d+(\.0+)?$/.test(str)) return invalid;
  const parsed = Number(str);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_RATING_VALUE) {
    return invalid;
  }
  return { ok: true, value: parsed };
}
async function buildRatingTypeIndex() {
  const options = createUnifiedOptionsStorage();
  const types = await options.list("worker-rating");
  const index = {
    bySiriusId: /* @__PURE__ */ new Map(),
    byName: /* @__PURE__ */ new Map(),
    labels: /* @__PURE__ */ new Map()
  };
  for (const type of types) {
    const id = String(type.id);
    const name = cellToString(type.name);
    const siriusId = cellToString(type.siriusId);
    index.labels.set(id, name || siriusId || id);
    if (siriusId) {
      const key = siriusId.toLowerCase();
      index.bySiriusId.set(key, [...index.bySiriusId.get(key) ?? [], id]);
    }
    if (name) {
      const key = name.toLowerCase();
      index.byName.set(key, [...index.byName.get(key) ?? [], id]);
    }
  }
  return index;
}
function resolveRatingType(index, raw) {
  const cell = cellToString(raw);
  if (cell === "") {
    return { ok: false, message: "Rating type is required" };
  }
  const key = cell.toLowerCase();
  const bySirius = index.bySiriusId.get(key);
  if (bySirius && bySirius.length === 1) {
    return { ok: true, value: bySirius[0] };
  }
  if (bySirius && bySirius.length > 1) {
    return {
      ok: false,
      message: `Rating type Sirius ID "${cell}" matches ${bySirius.length} rating types`
    };
  }
  const byName = index.byName.get(key);
  if (byName && byName.length === 1) {
    return { ok: true, value: byName[0] };
  }
  if (byName && byName.length > 1) {
    return {
      ok: false,
      message: `Rating type name "${cell}" matches ${byName.length} rating types; use its Sirius ID instead`
    };
  }
  return {
    ok: false,
    message: `Rating type "${cell}" was not found (matched on Sirius ID, then name)`
  };
}
async function resolveWorker(identifier, raw) {
  const cell = cellToString(raw);
  if (cell === "") {
    return { ok: false, message: "Worker identifier is required" };
  }
  switch (identifier.kind) {
    case "uuid": {
      if (!UUID_RE.test(cell)) {
        return { ok: false, message: `"${cell}" is not a valid worker UUID` };
      }
      const worker = await storage.workers.getWorker(cell);
      if (!worker) {
        return { ok: false, message: `No worker has UUID "${cell}"` };
      }
      return { ok: true, value: worker.id };
    }
    case "ssn": {
      const worker = await storage.workers.getWorkerBySSN(cell);
      if (!worker) {
        return { ok: false, message: `No worker has SSN "${cell}"` };
      }
      return { ok: true, value: worker.id };
    }
    case "sirius": {
      if (!/^\d+$/.test(cell)) {
        return { ok: false, message: `Sirius ID "${cell}" is not a number` };
      }
      const found = await storage.workers.searchWorkers(cell, 2);
      const matches = found.workers ?? [];
      if (matches.length === 0) {
        return { ok: false, message: `No worker has Sirius ID "${cell}"` };
      }
      if (matches.length > 1) {
        return {
          ok: false,
          message: `Sirius ID "${cell}" matches ${matches.length} workers`
        };
      }
      return { ok: true, value: matches[0].id };
    }
    case "idType": {
      const rows = await storage.workerIds.getWorkerIdsByTypeAndValueWithOptionalPrefix(
        identifier.typeId,
        cell
      );
      const exact = rows.filter(
        (row) => cellToString(row.value).toLowerCase() === cell.toLowerCase()
      );
      const workerIds2 = Array.from(new Set(exact.map((row) => row.workerId)));
      if (workerIds2.length === 0) {
        return { ok: false, message: `No worker has ID "${cell}"` };
      }
      if (workerIds2.length > 1) {
        return {
          ok: false,
          message: `ID "${cell}" matches ${workerIds2.length} workers`
        };
      }
      return { ok: true, value: workerIds2[0] };
    }
  }
}
var MAX_RATING_VALUE, MAX_STORED_ERRORS, UUID_RE, WORKER_ID_TYPE_PREFIX, WorkerRatingsImportWizard, workerRatingsImport;
var init_worker_ratings_import = __esm({
  "server/plugins/wizards/engine/types/worker_ratings_import.ts"() {
    "use strict";
    init_feed();
    init_base();
    init_storage();
    init_unified_options();
    init_files();
    MAX_RATING_VALUE = 4;
    MAX_STORED_ERRORS = 2e3;
    UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    WORKER_ID_TYPE_PREFIX = "id-type:";
    WorkerRatingsImportWizard = class extends FeedWizard {
      constructor() {
        super(...arguments);
        this.name = "worker_ratings_import";
        this.displayName = "Worker Ratings Import";
        this.description = "Import worker ratings from a file, one row per worker, rating type and value";
        this.isFeed = true;
        this.entityType = void 0;
        this.requiredComponent = "worker.ratings";
      }
      getSteps() {
        return [
          { id: "upload", name: "Upload", description: "Upload the ratings file" },
          {
            id: "map",
            name: "Map Columns",
            description: "Map file columns to rating fields"
          },
          {
            id: "configure",
            name: "Configure",
            description: "Choose how workers are identified"
          },
          {
            id: "validate",
            name: "Validate",
            description: "Check every row before processing"
          },
          { id: "process", name: "Process", description: "Apply the ratings" },
          { id: "results", name: "Results", description: "Review import results" }
        ];
      }
      getStatuses() {
        return createStandardStatuses();
      }
      getLaunchArguments() {
        return [];
      }
      getFields() {
        return [
          {
            id: "workerIdentifier",
            name: "Worker Identifier",
            type: "string",
            required: true,
            description: "The column naming the worker. Which kind of identifier it holds is chosen in the Configure step.",
            displayOrder: 1
          },
          {
            id: "ratingType",
            name: "Rating Type",
            type: "string",
            required: true,
            description: "Rating type, matched on its Sirius ID first and then on its name",
            displayOrder: 2
          },
          {
            id: "value",
            name: "Rating Value",
            type: "string",
            required: true,
            description: `Whole number 0-${MAX_RATING_VALUE}; a blank cell clears the worker's rating for that type`,
            displayOrder: 3
          }
        ];
      }
      async generateFeed(_config, _data) {
        return { recordCount: 0, generatedAt: /* @__PURE__ */ new Date() };
      }
      /**
       * Read the uploaded file, apply the column mapping, then resolve every row
       * to a worker, a rating type and a value. Used unchanged by BOTH the
       * validate pass (read-only) and the process pass, so the two agree on what
       * is wrong with the file.
       *
       * Rows whose mapped cells are all blank are dropped rather than reported —
       * a spreadsheet's trailing empty rows are not the user's mistake.
       *
       * A file naming the same worker and rating type more than once is applied
       * ONCE: the last such row in the file wins and the earlier ones are skipped
       * with a reason naming the winner. That keeps a re-run of the same file
       * deterministic no matter what order the rows are processed in.
       */
      async resolveRows(wizardId) {
        const wizard = await storage.wizards.getById(wizardId);
        if (!wizard) {
          throw new Error("Wizard not found");
        }
        const wizardData = wizard.data ?? {};
        const fileId = wizardData.uploadedFileId;
        const rawColumnMapping = wizardData.columnMapping ?? {};
        const hasHeaders = wizardData.hasHeaders ?? true;
        if (!fileId) {
          throw new Error("No uploaded file found");
        }
        validateMappingDuplicates(rawColumnMapping);
        const columnMapping = normalizeColumnMapping(rawColumnMapping);
        const identifier = parseWorkerIdentifierKind(
          wizardData.workerIdentifierKind
        );
        if (!identifier) {
          throw new Error(
            "No worker identifier kind selected. Complete the Configure step first."
          );
        }
        const file = await storage.files.getById(fileId);
        if (!file) {
          throw new Error("File not found");
        }
        const buffer = await fileSystemService.download(
          file.fileSystemId,
          file.storagePath
        );
        let rawRows = [];
        if (file.mimeType === "text/csv") {
          rawRows = parseCSV6(buffer, {
            columns: false,
            skip_empty_lines: true,
            relax_column_count: true
          });
        } else if (file.mimeType?.includes("spreadsheet") || file.mimeType?.includes("excel")) {
          const workbook = XLSX6.read(buffer, { type: "buffer" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          rawRows = XLSX6.utils.sheet_to_json(firstSheet, {
            header: 1,
            defval: "",
            blankrows: false
          });
        } else {
          throw new Error("Unsupported file type");
        }
        rawRows = filterEmptyColumns(rawRows);
        const dataRows = hasHeaders ? rawRows.slice(1) : rawRows;
        const ratingTypes = await buildRatingTypeIndex();
        const workerCache = /* @__PURE__ */ new Map();
        const rows = [];
        for (const dataRow of dataRows) {
          const mapped = {};
          for (const [sourceCol, fieldId] of Object.entries(columnMapping)) {
            if (!fieldId || fieldId === "_unmapped") continue;
            const colIndex = parseInt(sourceCol.replace("col_", ""), 10);
            mapped[fieldId] = Array.isArray(dataRow) ? dataRow[colIndex] : void 0;
          }
          const allBlank = Object.values(mapped).every(
            (cell) => cellToString(cell) === ""
          );
          if (allBlank) continue;
          const resolved = {
            rowIndex: rows.length,
            raw: mapped,
            issues: []
          };
          const identifierCell = cellToString(mapped.workerIdentifier);
          const cacheKey = identifierCell.toLowerCase();
          let worker = workerCache.get(cacheKey);
          if (!worker) {
            worker = await resolveWorker(identifier, mapped.workerIdentifier);
            workerCache.set(cacheKey, worker);
          }
          if (worker.ok) {
            resolved.workerId = worker.value;
          } else {
            resolved.issues.push({
              field: "workerIdentifier",
              message: worker.message,
              value: mapped.workerIdentifier
            });
          }
          const ratingType = resolveRatingType(ratingTypes, mapped.ratingType);
          if (ratingType.ok) {
            resolved.ratingId = ratingType.value;
            resolved.ratingLabel = ratingTypes.labels.get(ratingType.value);
          } else {
            resolved.issues.push({
              field: "ratingType",
              message: ratingType.message,
              value: mapped.ratingType
            });
          }
          const value = parseRatingValue(mapped.value);
          if (value.ok) {
            resolved.value = value.value;
          } else {
            resolved.issues.push({
              field: "value",
              message: value.message,
              value: mapped.value
            });
          }
          rows.push(resolved);
        }
        const lastByPair = /* @__PURE__ */ new Map();
        for (const row of rows) {
          if (row.issues.length > 0 || !row.workerId || !row.ratingId) continue;
          lastByPair.set(`${row.workerId}|${row.ratingId}`, row);
        }
        for (const row of rows) {
          if (row.issues.length > 0 || !row.workerId || !row.ratingId) continue;
          const winner = lastByPair.get(`${row.workerId}|${row.ratingId}`);
          if (winner && winner !== row) {
            row.issues.push({
              field: "workerIdentifier",
              message: `Duplicate of row ${winner.rowIndex + 1}, which names the same worker and rating type; the last row in the file is the one applied`,
              value: row.raw.workerIdentifier
            });
          }
        }
        return { wizardData, rows };
      }
      /**
       * Read-only pass: resolve every row and report each problem by row number.
       * It never blocks processing — the plugin's validate step completes as long
       * as at least one row is applicable, and the invalid rows are simply skipped.
       */
      async validateFeedData(wizardId, batchSize = 100, onProgress) {
        const { wizardData, rows } = await this.resolveRows(wizardId);
        const errors = [];
        const errorSummary = {};
        let validRows = 0;
        let invalidRows = 0;
        for (const row of rows) {
          if (row.issues.length === 0) {
            validRows++;
          } else {
            invalidRows++;
            for (const issue of row.issues) {
              const key = `${issue.field}: ${issue.message}`;
              errorSummary[key] = (errorSummary[key] || 0) + 1;
              if (errors.length < MAX_STORED_ERRORS) {
                errors.push({
                  rowIndex: row.rowIndex,
                  field: issue.field,
                  message: issue.message,
                  value: issue.value
                });
              }
            }
          }
          if (onProgress && (row.rowIndex + 1) % batchSize === 0) {
            onProgress({
              processed: row.rowIndex + 1,
              total: rows.length,
              validRows,
              invalidRows
            });
          }
        }
        if (onProgress) {
          onProgress({
            processed: rows.length,
            total: rows.length,
            validRows,
            invalidRows
          });
        }
        const results = {
          totalRows: rows.length,
          validRows,
          invalidRows,
          errors,
          errorSummary,
          completedAt: /* @__PURE__ */ new Date()
        };
        await storage.wizards.update(wizardId, {
          data: { ...wizardData, validationResults: results }
        });
        return results;
      }
      /**
       * Apply each valid row as its own write through
       * `storage.workerRatings.upsert` — the single-record path behind the
       * worker's Ratings tab — so each change carries its own audit-log entry.
       * A row that already holds the value it names is left alone (re-running the
       * same file is a no-op), and one failing row never aborts the run.
       */
      async processFeedData(wizardId, batchSize = 100, onProgress) {
        const { wizardData, rows } = await this.resolveRows(wizardId);
        let ratingsSet = 0;
        let ratingsCleared = 0;
        let ratingsUnchanged = 0;
        let ratingsSkipped = 0;
        const errors = [];
        const rowResults = [];
        const report10 = (processed, currentRow) => {
          if (!onProgress) return;
          onProgress({
            processed,
            total: rows.length,
            createdCount: ratingsSet,
            updatedCount: ratingsCleared,
            successCount: ratingsSet + ratingsCleared + ratingsUnchanged,
            failureCount: ratingsSkipped,
            currentRow
          });
        };
        for (const row of rows) {
          const skip = (message) => {
            ratingsSkipped++;
            errors.push({
              rowIndex: row.rowIndex,
              message,
              data: row.raw
            });
            rowResults.push({
              rowIndex: row.rowIndex,
              status: "error",
              message
            });
          };
          if (row.issues.length > 0) {
            skip(row.issues.map((issue) => issue.message).join("; "));
          } else if (!row.workerId || !row.ratingId) {
            skip("Row could not be resolved to a worker and rating type");
          } else {
            const ratingLabel = row.ratingLabel ?? row.ratingId;
            const value = row.value ?? null;
            try {
              const existing = await storage.workerRatings.getByWorkerAndRating(
                row.workerId,
                row.ratingId
              );
              const current = existing?.value ?? null;
              if (current === value) {
                ratingsUnchanged++;
                rowResults.push({
                  rowIndex: row.rowIndex,
                  status: "success",
                  message: value === null ? `No "${ratingLabel}" rating to clear` : `"${ratingLabel}" already set to ${value}`
                });
              } else {
                await storage.workerRatings.upsert(
                  row.workerId,
                  row.ratingId,
                  value
                );
                if (value === null) {
                  ratingsCleared++;
                  rowResults.push({
                    rowIndex: row.rowIndex,
                    status: "success",
                    message: `Cleared "${ratingLabel}"`
                  });
                } else {
                  ratingsSet++;
                  rowResults.push({
                    rowIndex: row.rowIndex,
                    status: "success",
                    message: `Set "${ratingLabel}" to ${value}`
                  });
                }
              }
            } catch (error) {
              skip(
                error instanceof Error ? error.message : "Failed to save the rating"
              );
            }
          }
          const last = rowResults[rowResults.length - 1];
          if ((row.rowIndex + 1) % batchSize === 0) {
            report10(row.rowIndex + 1, {
              index: row.rowIndex,
              status: last?.status ?? "success",
              error: last?.status === "error" ? last.message : void 0
            });
          }
        }
        report10(rows.length);
        const results = {
          totalRows: rows.length,
          // The shared feed results view labels these "Created" / "Updated"; for
          // this wizard they are the ratings set and the ratings cleared, spelled
          // out under their own labels in the ratings summary below.
          createdCount: ratingsSet,
          updatedCount: ratingsCleared,
          successCount: ratingsSet + ratingsCleared + ratingsUnchanged,
          failureCount: ratingsSkipped,
          errors,
          rowResults,
          completedAt: /* @__PURE__ */ new Date(),
          ratingsSet,
          ratingsCleared,
          ratingsUnchanged,
          ratingsSkipped
        };
        await storage.wizards.update(wizardId, {
          data: { ...wizardData, processResults: results },
          status: ratingsSkipped === 0 ? "completed" : "completed_with_errors"
        });
        return results;
      }
    };
    workerRatingsImport = new WorkerRatingsImportWizard();
  }
});

// server/plugins/wizards/plugins/worker-ratings-import.ts
var feed5, workerRatingsImportPlugin;
var init_worker_ratings_import2 = __esm({
  "server/plugins/wizards/plugins/worker-ratings-import.ts"() {
    "use strict";
    init_registry();
    init_worker_ratings_import();
    init_feed_steps();
    feed5 = new WorkerRatingsImportWizard();
    workerRatingsImportPlugin = {
      id: "worker_ratings_import",
      name: "Worker Ratings Import",
      description: "Import worker ratings from a spreadsheet or CSV: one row per worker, rating type and value",
      requiredComponent: "worker.ratings",
      requiredPolicy: "staff",
      category: "Import",
      prepareUpdate: prepareFeedDataUpdate,
      steps: [
        buildUploadStep(feed5, "Upload the ratings file"),
        buildMapStep(feed5, "Map Columns", "Map file columns to rating fields"),
        {
          id: "configure",
          name: "Configure",
          description: "Choose how the file identifies workers",
          kind: "custom",
          component: "RatingsConfigure",
          getState: (wizard) => {
            const data = wizard.data || {};
            if (parseWorkerIdentifierKind(data.workerIdentifierKind)) {
              return "completed";
            }
            return wizard.currentStep === "configure" ? "in_progress" : "pending";
          },
          getData: (ctx) => {
            const data = ctx.wizard.data || {};
            return {
              workerIdentifierKind: data.workerIdentifierKind ?? null
            };
          },
          submit: (ctx) => {
            const input = ctx.input;
            const parsed = parseWorkerIdentifierKind(input.workerIdentifierKind);
            if (!parsed) {
              throw new Error("Choose how the file identifies workers to continue.");
            }
            return {
              data: { workerIdentifierKind: input.workerIdentifierKind }
            };
          }
        },
        // Validation reports problems but does not block: rows that fail are
        // skipped during processing and listed with their reason in the results,
        // so the step completes as long as there is at least one row to apply.
        buildValidateStep(feed5, {
          description: "Check every row and list the ones that will be skipped",
          isComplete: (vr) => (vr.validRows ?? 0) > 0
        }),
        buildProcessStep(feed5, "RunView", "Apply the ratings, one row at a time"),
        buildFeedResultsStep()
      ]
    };
    registerWizardPlugin(workerRatingsImportPlugin);
  }
});

// server/plugins/wizards/plugins/trust-provider-edi.ts
function readSelectedConfig(wizard) {
  const data = wizard.data || {};
  return data.config?.configId ? data.config : null;
}
function resolvePlugin(pluginId) {
  const plugin = trustProviderEdiPluginRegistry.get(pluginId);
  if (!plugin) {
    throw new Error(`EDI plugin '${pluginId}' is not registered`);
  }
  return plugin;
}
function buildEdiContext(ctx, selected) {
  const data = ctx.wizard.data || {};
  return {
    configId: selected.configId,
    configData: selected.data ?? {},
    providerId: selected.providerId,
    sftpClientId: selected.sftpClientId,
    input: data.input ?? {},
    storage: ctx.storage
  };
}
async function encodeAllRows(ctx, plugin, ediCtx) {
  const rows = await ctx.storage.wizards.getReportData(ctx.wizardId);
  const lines = rows.map(
    (r) => plugin.encodeRow(r.data ?? {}, ediCtx)
  );
  return { content: lines.join("\r\n") + (lines.length ? "\r\n" : ""), rowCount: lines.length };
}
var WIZARD_ID, COMPONENT, configStep, paramsStep, runStep, resultsStep, deliverStep, trustProviderEdiWizardPlugin;
var init_trust_provider_edi = __esm({
  "server/plugins/wizards/plugins/trust-provider-edi.ts"() {
    "use strict";
    init_registry();
    init_registry3();
    WIZARD_ID = "trust_provider_edi";
    COMPONENT = "trust.providers.edi";
    configStep = {
      id: "config",
      name: "Configuration",
      description: "Pick which EDI file configuration to generate",
      kind: "custom",
      component: "ConfigPicker",
      getState: (wizard) => readSelectedConfig(wizard) ? "completed" : "pending",
      getData: async (ctx) => {
        const envelopes = await ctx.storage.pluginConfigs.search("trust-provider-edi", {
          enabled: true
        });
        const configs = envelopes.map((e) => {
          const plugin = trustProviderEdiPluginRegistry.get(e.config.pluginId);
          return {
            configId: e.config.id,
            pluginId: e.config.pluginId,
            pluginName: plugin?.name ?? e.config.pluginId,
            name: e.config.name,
            providerId: e.subsidiary?.providerId ?? null,
            sftpClientId: e.subsidiary?.sftpClientId ?? null
          };
        }).filter((c) => trustProviderEdiPluginRegistry.get(c.pluginId));
        return { configs, selected: readSelectedConfig(ctx.wizard) };
      },
      submit: async (ctx) => {
        const configId = String(ctx.input.configId ?? "");
        if (!configId) throw new Error("configId is required");
        const envelope = await ctx.storage.pluginConfigs.getWithSubsidiary(configId);
        if (!envelope || envelope.config.pluginKind !== "trust-provider-edi" || !envelope.config.enabled) {
          throw new Error("Selected EDI configuration was not found or is disabled");
        }
        resolvePlugin(envelope.config.pluginId);
        const selected = {
          configId: envelope.config.id,
          pluginId: envelope.config.pluginId,
          name: envelope.config.name,
          providerId: envelope.subsidiary?.providerId ?? null,
          sftpClientId: envelope.subsidiary?.sftpClientId ?? null,
          data: envelope.config.data ?? {}
        };
        return {
          data: {
            config: selected,
            input: null,
            reportMeta: null,
            recordCount: null,
            delivery: null
          }
        };
      }
    };
    paramsStep = {
      id: "params",
      name: "Parameters",
      description: "Run parameters for the selected EDI file type",
      kind: "form",
      getSchema: (wizard) => {
        const selected = readSelectedConfig(wizard);
        if (!selected) return { type: "object", properties: {} };
        const plugin = trustProviderEdiPluginRegistry.get(selected.pluginId);
        return plugin?.inputSchema ?? { type: "object", properties: {} };
      },
      getState: (wizard) => {
        const data = wizard.data || {};
        return data.input ? "completed" : "pending";
      },
      submit: (ctx) => ({ data: { input: ctx.input ?? {} } })
    };
    runStep = {
      id: "run",
      name: "Generate",
      description: "Generate the EDI file rows",
      kind: "run",
      component: "RunView",
      getState: (wizard) => {
        const data = wizard.data || {};
        const status = data.progress?.run?.status;
        if (status === "completed") return "completed";
        if (status === "failed") return "failed";
        if (status === "in_progress") return "in_progress";
        return "pending";
      },
      run: async (ctx) => {
        const selected = readSelectedConfig(ctx.wizard);
        if (!selected) throw new Error("Pick an EDI configuration first");
        const plugin = resolvePlugin(selected.pluginId);
        const ediCtx = buildEdiContext(ctx, selected);
        const keys = await plugin.getPrimaryKeys(ediCtx);
        const columns = plugin.getColumns();
        await ctx.storage.wizards.deleteReportData(ctx.wizardId);
        const BATCH = 100;
        let processed = 0;
        let saved = 0;
        for (let i = 0; i < keys.length; i += BATCH) {
          const batch = keys.slice(i, i + BATCH);
          const rows = await plugin.processBatch(batch, ediCtx);
          for (const row of rows) {
            const pk = String(row.pk ?? "");
            if (!pk) continue;
            await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, row);
            saved++;
          }
          processed += batch.length;
          if (keys.length > 0) {
            await ctx.reportProgress(
              Math.min(99, Math.round(processed / keys.length * 100))
            );
          }
        }
        return {
          status: "completed",
          data: {
            reportMeta: {
              generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
              recordCount: saved,
              columns,
              primaryKeyField: "pk"
            },
            recordCount: saved,
            delivery: null
          }
        };
      }
    };
    resultsStep = {
      id: "results",
      name: "Results",
      description: "Preview the generated records",
      kind: "results",
      component: "ResultsTable",
      getState: (wizard) => {
        const data = wizard.data || {};
        return data.reportMeta ? "completed" : "pending";
      }
    };
    deliverStep = {
      id: "deliver",
      name: "Deliver",
      description: "Send the encoded file to the configured SFTP destination",
      kind: "custom",
      component: "DeliverStep",
      getState: (wizard) => {
        const data = wizard.data || {};
        if (data.delivery?.deliveredAt) return "completed";
        return data.reportMeta ? "in_progress" : "pending";
      },
      getData: async (ctx) => {
        const data = ctx.wizard.data || {};
        const selected = readSelectedConfig(ctx.wizard);
        if (!selected || !data.reportMeta) {
          return { ready: false, delivery: data.delivery ?? null };
        }
        const plugin = resolvePlugin(selected.pluginId);
        const ediCtx = buildEdiContext(ctx, selected);
        const { content, rowCount } = await encodeAllRows(ctx, plugin, ediCtx);
        let destinationName = null;
        if (selected.sftpClientId) {
          const dest = await ctx.storage.sftpClientDestinations.getById(selected.sftpClientId);
          destinationName = dest?.name ?? null;
        }
        return {
          ready: true,
          filename: plugin.buildFilename(ediCtx),
          rowCount,
          content,
          destinationId: selected.sftpClientId,
          destinationName,
          delivery: data.delivery ?? null
        };
      },
      submit: async (ctx) => {
        const data = ctx.wizard.data || {};
        const selected = readSelectedConfig(ctx.wizard);
        if (!selected || !data.reportMeta) {
          throw new Error("Generate the file before delivering it");
        }
        if (!selected.sftpClientId) {
          throw new Error(
            "The selected EDI configuration has no SFTP destination \u2014 set one on the configuration to deliver."
          );
        }
        const plugin = resolvePlugin(selected.pluginId);
        const ediCtx = buildEdiContext(ctx, selected);
        const { content, rowCount } = await encodeAllRows(ctx, plugin, ediCtx);
        if (!rowCount) throw new Error("There are no records to deliver");
        const destination = await ctx.storage.sftpClientDestinations.getById(
          selected.sftpClientId
        );
        if (!destination) throw new Error("SFTP destination not found");
        const { connectionDataSchema } = await import("./sftp-client-schema-CAGBEPE3.js");
        const parsed = connectionDataSchema.safeParse(destination.data ?? {});
        if (!parsed.success) {
          throw new Error("SFTP destination connection settings are incomplete");
        }
        const conn = parsed.data;
        const filename = plugin.buildFilename(ediCtx);
        const { testUpload } = await import("./file-transfer-client-IDXTEOKK.js");
        const result = await testUpload(
          conn,
          conn.homeDir || "/",
          filename,
          Buffer.from(content, "utf-8"),
          destination.id
        );
        if (!result.success) {
          throw new Error(result.error || "SFTP upload failed");
        }
        const { getEffectiveUser: getEffectiveUser2 } = await import("./masquerade-24S7W2T5.js");
        const { dbUser } = await getEffectiveUser2(
          ctx.req.session,
          ctx.req.user
        );
        return {
          status: "completed",
          data: {
            delivery: {
              deliveredAt: (/* @__PURE__ */ new Date()).toISOString(),
              deliveredBy: dbUser?.id ?? null,
              filename,
              rowCount,
              destinationId: destination.id,
              destinationName: destination.name
            }
          }
        };
      }
    };
    trustProviderEdiWizardPlugin = {
      id: WIZARD_ID,
      name: "Trust Provider EDI File",
      description: "Generate a provider EDI file from a configured EDI file type, preview the records, and deliver the encoded file via SFTP.",
      requiredComponent: COMPONENT,
      requiredPolicy: "admin",
      category: "Trust",
      isReport: true,
      needsReadOnlyDb: true,
      steps: [configStep, paramsStep, runStep, resultsStep, deliverStep]
    };
    registerWizardPlugin(trustProviderEdiWizardPlugin);
  }
});

// server/plugins/wizards/index.ts
function registerWizardPluginKind() {
  if (kindRegistered) return;
  kindRegistered = true;
  registerPluginKind({
    kind: "wizard",
    registry: wizardPluginRegistry,
    label: "Wizards",
    description: "Multi-step wizards run in a box on the shared plugin framework.",
    requiredPolicy: "admin"
  });
}
function initializeWizardPluginSystem() {
  registerWizardPluginKind();
}
var kindRegistered;
var init_wizards = __esm({
  "server/plugins/wizards/index.ts"() {
    init_kinds();
    init_registry();
    init_registry();
    init_types();
    init_dispatcher();
    init_report_gbhet_legal_compliance2();
    init_report_workers_missing_ssn2();
    init_report_workers_invalid_ssn2();
    init_report_workers_duplicate_ssn2();
    init_report_employer_users2();
    init_report_ledger_integrity2();
    init_report_btu_workers_invalid_cardcheck2();
    init_report_edls_soop2();
    init_report_edls_scheduled_too_soon2();
    init_btu_worker_import2();
    init_btu_dues_allocation2();
    init_btu_cardcheck_import2();
    init_btu_building_rep_import();
    init_btu_cardcheck_sig_import();
    init_btu_cardcheck_scrape_import();
    init_hta_union_import2();
    init_gbhet_legal_workers2();
    init_employer_onboarding();
    init_worker_ratings_import2();
    init_trust_provider_edi();
    kindRegistered = false;
  }
});

export {
  enforceWizardEntityAccess,
  init_entity_access,
  registerWizardDispatcherRoutes,
  scanWorkerMemberStatus,
  scanAllWorkers,
  init_member_status_scan,
  checkClerkConflict,
  provisionClerkAccount,
  init_clerk_provisioning,
  registerWizardPluginKind,
  initializeWizardPluginSystem,
  init_wizards
};
