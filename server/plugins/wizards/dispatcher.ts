import type { Express, Request, Response, NextFunction } from "express";
import { createBoundedUpload } from "../../middleware/bounded-upload";
import { createLargeJsonBodyParser } from "../../middleware/bounded-body";
import { storage } from "../../storage";
import { logger } from "../../logger";
import { validateAgainstSchema } from "../../utils/json-schema-validator";
import { enforcePluginGating } from "../_core";
import { wizardPluginRegistry } from "./registry";
import { buildContentDisposition } from "../../utils/content-disposition";
import { enforceWizardEntityAccess, enforceWizardRecordAccess } from "./entity-access";
import { InputValidationError } from "../../utils/input-validation-error";
import type {
  WizardPlugin,
  WizardStepHandler,
  WizardStepContext,
  WizardStepResult,
} from "./types";
import type { Wizard } from "@shared/schema";
import { onAfterCommit, runOutsideTransaction } from "../../storage/transaction-context";
import { randomUUID } from "node:crypto";
import { startValidationRun, validationProgressWriter } from "./validation-run";
import { withWizardValidationWrite } from "../../storage/wizard-validation-lock";
import { startProcessRun } from "./process-run";
import { getWizardMutationRefusal } from "../../storage/wizard-mutation-policy";
import {
  AsyncTaskCanceledError,
  registerAsyncTaskAccessChecker,
  startAsyncTask,
} from "../../services/async-tasks";

type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => void | Promise<any>;

const SERVICE = "wizard-dispatcher";

// This is the single upload path for EVERY wizard plugin, so the limit
// must accommodate the largest legacy wizard upload. The BTU signature
// import ships a ZIP of PDF signature images, which the legacy route
// allowed up to 500MB — keep parity here so consolidating onto the
// dispatcher does not silently shrink that ceiling.
const upload = createBoundedUpload(500 * 1024 * 1024);

/**
 * Load the wizard, confirm it is driven by a registered wizard plugin,
 * and enforce PLUGIN-LEVEL gating (component → access policy). This is
 * the single choke point every dispatch route funnels through, so the
 * plugin-level answer to "who can reach this wizard?" lives here.
 */
async function loadRegisteredWizard(
  req: Request,
  res: Response,
): Promise<{ wizard: Wizard; plugin: WizardPlugin } | null> {
  const wizard = await storage.wizards.getById(req.params.id);
  if (!wizard) {
    res.status(404).json({ message: "Wizard not found" });
    return null;
  }
  const plugin = wizardPluginRegistry.get(wizard.type);
  if (!plugin) {
    res
      .status(404)
      .json({ message: "This wizard is not a framework wizard" });
    return null;
  }
  const gate = await enforcePluginGating(
    wizardPluginRegistry.getMetadata(plugin),
    req,
  );
  if (!gate.ok) {
    res.status(gate.status).json({ message: gate.message });
    return null;
  }
  // Entity-scoped wizards (e.g. employer feeds) must additionally be scoped
  // to the owning entity's users — the plugin-level gate above does not do
  // this. Non-entity wizards skip it and keep their plugin-level gating.
  if (plugin.entityType) {
    const entityGate = plugin.strictRecordAccess
      ? await enforceWizardRecordAccess(wizard.id, req)
      : await enforceWizardEntityAccess(
      plugin,
      wizard.entityId,
      req,
    );
    if (!entityGate.ok) {
      res.status(entityGate.status).json({ message: entityGate.message });
      return null;
    }
  }
  const refusal = await getWizardMutationRefusal(wizard, "dispatch", req);
  if (refusal) {
    res.status(409).json({ message: refusal });
    return null;
  }
  return { wizard, plugin };
}

/**
 * Resolve the step and enforce STEP-LEVEL gating. Together with
 * `loadRegisteredWizard`, this is the full picture a reviewer reads to
 * answer "who can invoke this step?" — the plugin gate, the step gate,
 * and the step's own `requiredComponent` / `requiredPolicy` declaration.
 */
async function resolveStep(
  plugin: WizardPlugin,
  stepId: string,
  req: Request,
  res: Response,
): Promise<WizardStepHandler | null> {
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
        requiredPolicy: step.requiredPolicy,
      },
      req,
    );
    if (!gate.ok) {
      res.status(gate.status).json({ message: gate.message });
      return null;
    }
  }
  return step;
}

function buildStepContext(
  wizard: Wizard,
  stepId: string,
  input: Record<string, unknown>,
  req: Request,
  file?: WizardStepContext["file"],
  runId?: string,
): WizardStepContext {
  return {
    wizardId: wizard.id,
    wizard,
    runId,
    input,
    file,
    req,
    storage,
    reportProgress: async (percentComplete, details) => {
      if (runId) {
        const written = await storage.wizards.writeStepProgress(wizard.id, stepId, runId, { percentComplete, ...details });
        if (!written) throw new Error("This operation no longer owns the wizard.");
      }
    },
  };
}

/**
 * Persist the result of a synchronous step: shallow-merge `result.data`
 * into the top level of `wizard.data`, mark the step completed, and
 * optionally bump the wizard status.
 */
async function persistStepResult(
  wizardId: string,
  expectedType: string,
  stepId: string,
  result: WizardStepResult | void,
  expectedData?: unknown,
): Promise<Wizard | undefined> {
  const fresh = await storage.wizards.getById(wizardId);
  const data: any = fresh?.data || {};
  if (result && result.data) Object.assign(data, result.data);
  data.progress = data.progress || {};
  data.progress[stepId] = {
    ...data.progress[stepId],
    status: "completed",
    completedAt: new Date().toISOString(),
  };
  const updates: Record<string, unknown> = { data };
  if (result && result.status) updates.status = result.status;
  return storage.wizards.update(wizardId, updates, expectedType, expectedData);
}

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

/**
 * Register the FIXED wizard dispatcher route set. Adding a wizard plugin
 * adds ZERO routes — every wizard is driven through these endpoints.
 */
export function registerWizardDispatcherRoutes(
  app: Express,
  requireAuth: AuthMiddleware,
): void {
  // Allow users authorized to view/run a wizard to poll and cancel its async task
  // via /api/async-tasks/:id without requiring full admin permissions.
  registerAsyncTaskAccessChecker("wizard", async (task, req) => {
    if (!task.entityId) return false;
    const wizard = await storage.wizards.getById(task.entityId);
    if (!wizard) return false;
    const plugin = wizardPluginRegistry.get(wizard.type);
    if (!plugin) return false;
    const gate = await enforcePluginGating(wizardPluginRegistry.getMetadata(plugin), req);
    if (!gate.ok) return false;
    if (plugin.entityType) {
      const entityGate = plugin.strictRecordAccess
        ? await enforceWizardRecordAccess(wizard.id, req)
        : await enforceWizardEntityAccess(plugin, wizard.entityId, req);
      if (!entityGate.ok) return false;
    }
    return true;
  });

  const largeJson = createLargeJsonBodyParser();
  const admitJson = (action: "submit" | "run") => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const loaded = await loadRegisteredWizard(req, res);
      if (!loaded) return;
      const step = await resolveStep(loaded.plugin, req.params.stepId, req, res);
      if (!step) return;
      if (!step[action]) {
        return res.status(400).json({ message: `Step '${step.id}' does not support ${action}` });
      }
      res.locals.wizardBodyAdmission = { loaded, step };
      largeJson(req, res, next);
    } catch (error) {
      next(error);
    }
  };
  const admitted = (res: Response) => res.locals.wizardBodyAdmission as {
    loaded: { wizard: Wizard; plugin: WizardPlugin }; step: WizardStepHandler;
  };
  // form / review steps
  app.post(
    "/api/wizards/:id/dispatch/:stepId/submit",
    requireAuth,
    admitJson("submit"),
    async (req, res) => {
      try {
        const { loaded, step } = admitted(res);
        if (!step.submit) {
          return res
            .status(400)
            .json({ message: `Step '${step.id}' does not support submit` });
        }
        const input = (req.body?.input ?? {}) as Record<string, unknown>;
        const schema = step.getSchema
          ? step.getSchema(loaded.wizard)
          : step.schema;
        if (schema) {
          const result = validateAgainstSchema(schema, input);
          if (!result.valid) {
            return res
              .status(400)
              .json({ message: "Invalid input", errors: result.errors });
          }
        }
        const expectedData = loaded.plugin.optimisticDataWrites
          ? loaded.wizard.data : undefined;
        const submit = async (wizard: Wizard) => {
          const ctx = buildStepContext(wizard, step.id, input, req);
          const out = await step.submit!(ctx);
          return persistStepResult(wizard.id, loaded.plugin.id, step.id, out, expectedData);
        };
        const updated = step.serializeSubmit
          ? await storage.wizards.withLocked(loaded.wizard.id, submit)
          : await submit(loaded.wizard);
        if (!updated) return res.status(409).json({ message: "The wizard changed or generation is active. Reload before saving." });
        res.json(updated);
      } catch (error) {
        // Domain input failures are user-correctable, not dispatch failures.
        if (error instanceof InputValidationError) {
          return res.status(400).json({ message: error.message });
        }
        logger.error("Wizard dispatch submit failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
        res.status(500).json({
          message:
            error instanceof Error ? error.message : "Failed to submit step",
        });
      }
    },
  );

  // upload steps
  app.post(
    "/api/wizards/:id/dispatch/:stepId/upload",
    requireAuth,
    async (req, res, next) => {
      try {
        const loaded = await loadRegisteredWizard(req, res);
        if (!loaded) return;
        res.locals.uploadWizard = loaded;
        next();
      } catch {
        res.status(500).json({ message: "Failed to check wizard access" });
      }
    },
    upload.single("file"),
    async (req, res) => {
      try {
        const loaded = res.locals.uploadWizard as { wizard: Wizard; plugin: WizardPlugin };
        const step = await resolveStep(
          loaded.plugin,
          req.params.stepId,
          req,
          res,
        );
        if (!step) return;
        if (!step.submit) {
          return res
            .status(400)
            .json({ message: `Step '${step.id}' does not support upload` });
        }
        const file = req.file
          ? {
              originalname: req.file.originalname,
              mimetype: req.file.mimetype,
              size: req.file.size,
              buffer: req.file.buffer,
            }
          : undefined;
        if (!file) {
          return res.status(400).json({ message: "No file uploaded" });
        }
        const ctx = buildStepContext(loaded.wizard, step.id, {}, req, file);
        const out = await step.submit(ctx);
        const updated = await persistStepResult(loaded.wizard.id, loaded.plugin.id, step.id, out,
          loaded.plugin.optimisticDataWrites ? loaded.wizard.data : undefined);
        if (!updated) return res.status(409).json({ message: "The wizard changed. Reload before uploading again." });
        res.json(updated);
      } catch (error) {
        logger.error("Wizard dispatch upload failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
        res.status(500).json({
          message:
            error instanceof Error ? error.message : "Failed to upload",
        });
      }
    },
  );

  // run steps — async; progress polled off the load route, no bespoke poll route
  app.post(
    "/api/wizards/:id/dispatch/:stepId/run",
    requireAuth,
    admitJson("run"),
    async (req, res) => {
      const { loaded, step } = admitted(res);
      if (!step.run) {
        return res
          .status(400)
          .json({ message: `Step '${step.id}' does not support run` });
      }
      if (step.beforeRun) {
        try {
          await step.beforeRun(buildStepContext(loaded.wizard, step.id, (req.body?.input ?? {}) as Record<string, unknown>, req));
        } catch (error) {
          return res.status(400).json({ message: error instanceof Error ? error.message : "Run prerequisites are not ready" });
        }
      }
      if (step.id === "validate" && step.component === "GbhetValidate") {
        try {
          const started = await startValidationRun(loaded.wizard, step, (wizard, runId) =>
            buildStepContext(wizard, step.id, (req.body?.input ?? {}) as Record<string, unknown>, req, undefined, runId));
          return started
            ? res.status(202).json({ started: true, protocol: "validation-v2" })
            : res.status(409).json({ message: "Validation is already running, or its previous heartbeat is still recent. Refresh its status before retrying." });
        } catch {
          return res.status(503).json({ message: "Validation could not be started or saved. Check the server's database connection and retry." });
        }
      }

      if (loaded.plugin.managedProcess?.stepId === step.id) {
        try {
          const started = await startProcessRun(loaded.wizard, step, (wizard, runId) =>
            buildStepContext(wizard, step.id, (req.body?.input ?? {}) as Record<string, unknown>, req, undefined, runId),
            loaded.plugin.managedProcess.protocol);
          return started
            ? res.status(202).json({ started: true, protocol: loaded.plugin.managedProcess.protocol })
            : res.status(409).json({ message: "Process is running or has already been attempted. A stale heartbeat does not authorize retry. Do not resubmit; ask an administrator to reconcile this run." });
        } catch {
          return res.status(503).json({ message: "Process admission could not be confirmed. Refresh status before taking any action; do not automatically resubmit." });
        }
      }
      const previousProgress = (loaded.wizard.data as any)?.progress?.[step.id];
      const previousStatus = previousProgress?.status;
      if (previousStatus === "in_progress") {
        return res.status(409).json({
          message: "This run is still marked in progress. A stale or unreadable heartbeat does not confirm that it stopped; refresh status and ask an administrator to investigate before retrying.",
        });
      }
      const retryingTerminal = previousStatus === "failed" || previousStatus === "completed";
      if (retryingTerminal && !step.retrySafe) {
        return res.status(409).json({
          message: "This run is not marked safe to repeat. Preserve its failure evidence and ask an administrator to reconcile any partial effects before taking further action.",
        });
      }
      if (previousStatus && !retryingTerminal) {
        return res.status(409).json({ message: "The run status is not recognized as a safe starting point. Refresh status before taking action." });
      }
      const runId = randomUUID();
      const blocker = step.getRunBlocker?.(loaded.wizard);
      if (blocker) return res.status(400).json({ message: blocker });
      let input = (req.body?.input ?? {}) as Record<string, unknown>;
      try {
        if (step.prepareRun) input = await step.prepareRun(buildStepContext(loaded.wizard, step.id, input, req));
      } catch (error) {
        return res.status(400).json({ message: error instanceof Error ? error.message : "Invalid run request." });
      }
      const boundedWrite = <T,>(write: () => Promise<T>) =>
        loaded.plugin.scopedRunProgressWrites ? withWizardValidationWrite(write) : write();
      let started;
      try {
        started = await boundedWrite(() => storage.wizards.writeStepProgress(loaded.wizard.id, step.id, runId, {
        status: "in_progress",
        percentComplete: null,
        phase: "Starting",
        processed: 0,
        total: 0,
        error: null,
        asyncTaskId: null,
        completedAt: null,
        failedAt: null,
        startedAt: new Date().toISOString(),
        heartbeatAt: new Date().toISOString(),
      }, true, step.startData ?? {},
      undefined, undefined, loaded.plugin.id, step.retrySafe ? "safe-retry" : "initial",
      loaded.plugin.optimisticDataWrites ? loaded.wizard.data : undefined));
      } catch {
        return res.status(503).json({ message: "Run admission could not be confirmed. Refresh status before retrying." });
      }
      if (!started) {
        return res.status(409).json({ message: "This run changed before it could start. Refresh status; only explicitly safe steps can be retried after a confirmed terminal result." });
      }
      // Kick off the work via the shared async-task harness and respond immediately.
      const notifyPersisted = (wizard: Wizard | undefined, outcome: "completed" | "failed") => {
        if (!wizard || !step.afterRunPersisted) return;
        onAfterCommit(() => runOutsideTransaction(() => {
          void step.afterRunPersisted!(wizard, outcome).catch(error => {
            logger.error("Wizard post-persistence hook failed", {
              service: SERVICE, wizardId: wizard.id, step: step.id,
              error: error instanceof Error ? error.message : String(error),
            });
          });
        }));
      };

      let asyncTaskId: string | undefined;
      try {
        const startedTask = await startAsyncTask(
          {
            kind: `wizard.${loaded.plugin.id}.${step.id}`,
            title: `${loaded.plugin.name}: ${step.name}`,
            entityType: "wizard",
            entityId: loaded.wizard.id,
            createdByUserId: (req as any).user?.dbUser?.id ?? null,
            statusNote: "Starting",
          },
          async (taskCtx) => {
            let ownershipLost = false;
            const writer = validationProgressWriter(async patch => {
              const start = performance.now();
              logger.info("Wizard progress write started", { service: SERVICE, step: step.id, runId });
              try {
                const saved = await boundedWrite(() => storage.wizards.writeStepProgress(loaded.wizard.id, step.id, runId, patch));
                if (!saved) ownershipLost = true;
              } finally {
                logger.info("Wizard progress write finished", { service: SERVICE, step: step.id, runId,
                  milliseconds: Math.round(performance.now() - start) });
              }
            }, () => logger.warn("Wizard progress write unavailable; ownership is not released", { service: SERVICE, step: step.id, runId }), 250);
            const heartbeat = setInterval(() => writer.report({}), 30_000);
            try {
              const fresh = await storage.wizards.getById(loaded.wizard.id);
              if (!fresh) return;
              const ctx = buildStepContext(fresh, step.id, input, req, undefined, runId);
              ctx.signal = taskCtx.signal;
              ctx.asyncTaskId = taskCtx.taskId;
              const forwardProgress = (percentComplete: number | null, details?: { phase?: string; processed?: number; total?: number }) => {
                if (details?.total && details.total > 0) {
                  taskCtx.progress({
                    totalCount: details.total,
                    completeCount: details.processed ?? 0,
                    statusNote: details.phase ?? "Running",
                  });
                } else if (typeof percentComplete === "number") {
                  taskCtx.progress({
                    totalCount: 100,
                    completeCount: Math.round(percentComplete),
                    statusNote: details?.phase ?? "Running",
                  });
                } else if (details?.phase) {
                  taskCtx.progress({ statusNote: details.phase });
                }
              };
              if (loaded.plugin.bufferedRunProgress) {
                ctx.reportProgress = async (percentComplete, details) => {
                  if (ownershipLost) throw new Error("This operation no longer owns the wizard.");
                  taskCtx.checkCanceled();
                  writer.report({ percentComplete, ...details });
                  forwardProgress(percentComplete, details);
                };
              } else {
                const baseReport = ctx.reportProgress;
                ctx.reportProgress = async (percentComplete, details) => {
                  taskCtx.checkCanceled();
                  forwardProgress(percentComplete, details);
                  await baseReport(percentComplete, details);
                };
              }
              const out = await step.run!(ctx);
              writer.stop();
              if (ownershipLost) throw new Error("This operation no longer owns the wizard.");
              const saved = await boundedWrite(() => storage.wizards.writeStepProgress(loaded.wizard.id, step.id, runId, {
                status: "completed",
                completedAt: new Date().toISOString(),
                percentComplete: 100,
              }, false, out?.data ?? {}, out?.status));
              if (!saved) {
                logger.warn("Wizard run finished after losing ownership; result not recorded", { service: SERVICE, wizardId: loaded.wizard.id, runId, step: step.id });
                return;
              }
              let persisted: Wizard | undefined = saved;
              if (out?.nextStep) {
                if (!loaded.plugin.steps.some(candidate => candidate.id === out.nextStep)) throw new Error("Run returned an unknown next step");
                persisted = await storage.wizards.update(loaded.wizard.id, { currentStep: out.nextStep });
              }
              taskCtx.progress({ totalCount: 100, completeCount: 100, statusNote: "Completed" });
              notifyPersisted(persisted, "completed");
            } catch (error) {
              writer.stop();
              const canceled = error instanceof AsyncTaskCanceledError || taskCtx.isCanceled();
              logger.error("Wizard dispatch run failed", {
                service: SERVICE,
                wizardId: loaded.wizard.id,
                runId,
                step: step.id,
                canceled,
                error: error instanceof Error ? error.message : String(error),
              });
              await boundedWrite(() => storage.wizards.writeStepProgress(loaded.wizard.id, step.id, runId, {
                status: "failed",
                phase: canceled ? "canceled" : "failed",
                failedAt: new Date().toISOString(),
                error: canceled
                  ? "Run was canceled."
                  : error instanceof Error ? error.message : "Run failed",
              }, false, {}, step.failureStatus));
              notifyPersisted(await storage.wizards.getById(loaded.wizard.id), "failed");
              throw canceled ? new AsyncTaskCanceledError("Wizard run canceled") : error;
            } finally {
              writer.stop();
              clearInterval(heartbeat);
            }
          },
        );
        asyncTaskId = startedTask.taskId;
        await boundedWrite(() =>
          storage.wizards.writeStepProgress(loaded.wizard.id, step.id, runId, { asyncTaskId }),
        ).catch(() => {});
      } catch (error) {
        logger.error("Failed to start wizard async task", {
          service: SERVICE,
          wizardId: loaded.wizard.id,
          runId,
          step: step.id,
          error: error instanceof Error ? error.message : String(error),
        });
        await boundedWrite(() => storage.wizards.writeStepProgress(loaded.wizard.id, step.id, runId, {
          status: "failed",
          failedAt: new Date().toISOString(),
          error: "Could not start background task.",
        }, false, {}, step.failureStatus)).catch(() => {});
        return res.status(503).json({ message: "Run could not be started. Refresh status before retrying." });
      }
      res.status(202).json({ started: true, runId, ...(asyncTaskId ? { asyncTaskId } : {}) });
    },
  );

  // read step output (columns + rows) for results-style steps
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
          res,
        );
        if (!step) return;
        // A step opts into exposing data by defining `getData`; the
        // dispatcher returns its payload verbatim. Otherwise only a
        // `results` step exposes data (from the persisted report rows).
        // This keeps the "who can invoke this step?" answer honest: a
        // laxer step cannot be used to read results a stricter `results`
        // step would gate unless it explicitly opts in.
        if (step.getData) {
          const ctx = buildStepContext(loaded.wizard, step.id, {}, req);
          const payload = await step.getData(ctx);
          if (loaded.plugin.optimisticDataWrites) res.setHeader("Cache-Control", "private, no-store");
          return res.json(payload);
        }
        if (step.kind !== "results") {
          return res
            .status(400)
            .json({ message: `Step '${step.id}' does not expose results` });
        }
        const data: any = loaded.wizard.data || {};
        const reportMeta = data.reportMeta ?? null;
        const rows = await storage.wizards.getReportData(loaded.wizard.id);
        res.json({
          reportMeta,
          columns: reportMeta?.columns ?? [],
          records: rows.map((r) => r.data),
          recordCount: reportMeta?.recordCount ?? rows.length,
        });
      } catch (error) {
        logger.error("Wizard dispatch data read failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
        res.status(500).json({ message: "Failed to read step data" });
      }
    },
  );

  // CSV export for results-style steps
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
          res,
        );
        if (!step) return;
        let columns: Array<{ id: string; header: string; type?: string }>;
        if (step.exportFile) {
          const file = await step.exportFile(
            buildStepContext(loaded.wizard, step.id, {}, req),
            typeof req.query.format === "string" ? req.query.format : "provider",
          );
          res.setHeader("Content-Type", file.mimeType);
          res.setHeader("Content-Disposition", buildContentDisposition("attachment", file.filename));
          res.setHeader("Cache-Control", "no-store");
          return res.send(file.content);
        }
        let rows: Array<Record<string, unknown>>;
        // Mirror the data route: a `getData` step builds the CSV from its
        // returned { columns, records }; otherwise fall back to the
        // persisted report rows of a `results` step.
        if (step.getData) {
          const ctx = buildStepContext(loaded.wizard, step.id, {}, req);
          const payload = (await step.getData(ctx)) as {
            columns?: Array<{ id: string; header: string; type?: string }>;
            records?: Array<Record<string, unknown>>;
          };
          columns = payload.columns ?? [];
          rows = payload.records ?? [];
        } else if (step.kind === "results") {
          const data: any = loaded.wizard.data || {};
          columns = data.reportMeta?.columns ?? [];
          rows = (
            await storage.wizards.getReportData(loaded.wizard.id)
          ).map((r) => r.data as Record<string, unknown>);
        } else {
          return res
            .status(400)
            .json({ message: `Step '${step.id}' does not expose results` });
        }
        // Action / link columns hold a UI-only object or id (e.g. a
        // `{ url, label }` link or a `viewLink` action) that has no
        // meaningful CSV representation. Drop them from the export, matching
        // the legacy report ResultsStep behavior.
        const exportColumns = columns.filter(
          (c) => c.id !== "viewLink" && c.type !== "link",
        );
        const header = exportColumns.map((c) => csvEscape(c.header)).join(",");
        const body = rows
          .map((row) =>
            exportColumns.map((c) => csvEscape(row?.[c.id])).join(","),
          )
          .join("\n");
        const csv = exportColumns.length ? `${header}\n${body}` : "";
        const filename = `${loaded.plugin.id}-${loaded.wizard.id}.csv`;
        res.setHeader("Content-Type", "text/csv");
        res.setHeader(
          "Content-Disposition",
          buildContentDisposition("attachment", filename),
        );
        res.send(csv);
      } catch (error) {
        logger.error("Wizard dispatch export failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
        res.status(500).json({ message: "Failed to export" });
      }
    },
  );

  // step navigation (next / previous) — centrally validates + persists
  app.post(
    "/api/wizards/:id/dispatch/navigate",
    requireAuth,
    async (req, res) => {
      try {
        const loaded = await loadRegisteredWizard(req, res);
        if (!loaded) return;
        const { plugin } = loaded;
        // Re-read fresh: an async run may have written progress since the
        // wizard was loaded, and `storage.wizards.update` replaces `data`
        // wholesale, so navigating off a stale snapshot would clobber it.
        const wizard = await storage.wizards.getById(loaded.wizard.id);
        if (!wizard) {
          return res.status(404).json({ message: "Wizard not found" });
        }
        const direction = req.body?.direction;
        const steps = plugin.steps;
        const currentId = wizard.currentStep || steps[0]?.id;
        // Opt-in clients name the step they saved. A retried navigation must
        // never skip a second step if the first response was lost.
        if (req.body?.expectedStep && req.body.expectedStep !== currentId) {
          return res.status(409).json({ message: "The wizard has already changed steps. Reload to see the saved position." });
        }
        const idx = steps.findIndex((s) => s.id === currentId);
        if (idx === -1) {
          return res
            .status(400)
            .json({ message: "Current step not found in wizard" });
        }
        const data: any = wizard.data || {};
        data.progress = data.progress || {};

        if (direction === "next") {
          if (idx >= steps.length - 1) {
            return res.status(400).json({ message: "Already on last step" });
          }
          const state = await wizardPluginRegistry.stepState(
            plugin,
            steps[idx],
            wizard,
          );
          if (state !== "completed") {
            return res.status(400).json({
              message: "Complete the current step before proceeding",
            });
          }
          const next = steps[idx + 1];
          data.progress[currentId] = {
            ...data.progress[currentId],
            status: "completed",
            completedAt: new Date().toISOString(),
          };
          // Never stamp "in_progress" onto a `run` step on navigation: the
          // run route owns run progress, and "in_progress" there means "a
          // run is executing" (spinner + disabled Run button), not "step is
          // active". Position is already tracked by `currentStep`.
          if (data.progress[next.id]?.status !== "completed" && !next.run) {
            data.progress[next.id] = {
              ...data.progress[next.id],
              status: "in_progress",
            };
          }
          const updated = await storage.wizards.update(wizard.id, {
            currentStep: next.id,
            ...(plugin.mutationPolicy?.preserveDataOnNavigate?.(wizard) ? {} : { data }),
          }, plugin.id);
          return res.json(updated);
        }

        if (direction === "previous") {
          if (idx <= 0) {
            return res.status(400).json({ message: "Already on first step" });
          }
          const prev = steps[idx - 1];
          // Same rule as `next`: never overwrite a run step's status on
          // navigation (it would clobber completed/failed run outcomes and
          // fake an executing run). Also preserve completed/failed progress
          // when navigating back; `currentStep` alone tracks position.
          const prevStatus = data.progress[prev.id]?.status;
          if (!prev.run && prevStatus !== "completed" && prevStatus !== "failed") {
            data.progress[prev.id] = {
              ...data.progress[prev.id],
              status: "in_progress",
            };
          }
          const updated = await storage.wizards.update(wizard.id, {
            currentStep: prev.id,
            ...(plugin.mutationPolicy?.preserveDataOnNavigate?.(wizard) ? {} : { data }),
          }, plugin.id);
          return res.json(updated);
        }

        return res.status(400).json({ message: "Invalid direction" });
      } catch (error) {
        logger.error("Wizard dispatch navigate failed", {
          service: SERVICE,
          error: error instanceof Error ? error.message : String(error),
        });
        res.status(500).json({ message: "Failed to navigate" });
      }
    },
  );
}
