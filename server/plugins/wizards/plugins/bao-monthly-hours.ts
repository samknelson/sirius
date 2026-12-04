import { registerWizardPlugin } from "../registry";
import type {
  WizardPlugin,
  WizardStepHandler,
  WizardStepContext,
  WizardStepResult,
  WizardCreateContext,
  WizardCreateResult,
  WizardUpdateContext,
  WizardUpdateResult,
} from "../types";
import type { JsonSchema } from "@shared/json-schema-form";
import {
  baoMonthlyHours,
  baoMonthlyHoursCorrection,
  mappingIncludesWithholding,
  type BaoMonthlyHoursWizard,
} from "../engine/types/bao_monthly_hours";
import {
  s1ImportedUpload,
  uploadLaunchArguments,
  S1_MIGRATED_PROCESS_GATE_REFUSAL,
  WITHHOLDING_NOT_COLLECTED_REFUSAL,
} from "@shared/s1-imported-upload";
import { getEnvironmentVariable } from "../../../config/env-registry";
import { logger } from "../../../logger";
import { baoEmployerHoursLock } from "../../../services/bao-stale-employment-calendar";
import {
  BAO_MONTHLY_HOURS_CORRECTION_TYPE,
  CORRECTION_REQUIRES_COMPLETED_MONTHLY,
} from "@shared/wizard-process-lifecycle";

import { buildGbhetValidateStep } from "./gbhet-legal-workers";
import {
  buildUploadStep,
  buildMapStep,
  buildProcessStep,
  buildFeedResultsStep,
  prepareFeedDataUpdate,
} from "./feed-steps";

/** Registered in the environment-variable registry; in-app overridable. */
const S1_MIGRATED_UPLOAD_PROCESSING_ENABLED = "S1_MIGRATED_UPLOAD_PROCESSING_ENABLED";

/**
 * BAO Monthly Hours Upload wizard — employer-scoped monthly feed, gated by
 * the `sitespecific.bao` component:
 *
 *   Upload → Map → Validate → Verify New Workers → Process → Review
 *
 * Modeled on the GBHET legal-workers monthly wizard MINUS the benefits step,
 * PLUS a `verify` step: before processing, every row whose SSN matches no
 * existing worker is listed together with near-match candidates (same
 * name/DOB, different SSN) for optional review. Confirmed and unreviewed
 * rows create a new worker during processing (unreviewed rows carry a
 * warning in the results); explicitly rejected rows fail with a clear
 * per-row error instead of creating a possible duplicate.
 */

interface VerifyRow {
  rowIndex: number;
  ssnDigits: string;
  ssnMasked: string;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  candidates: Array<{
    id: string;
    siriusId: string | null;
    displayName: string | null;
    given: string | null;
    family: string | null;
    birthDate: string | null;
    ssnLast4: string | null;
  }>;
}

function maskSsnDigits(digits: string): string {
  if (digits.length < 4) return "***-**-****";
  return `***-**-${digits.slice(-4)}`;
}

function buildVerifyStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  return {
    id: "verify",
    name: "Verify New Workers",
    description:
      "Confirm or reject creation of workers whose SSN is not in the system",
    kind: "run",
    retrySafe: true,
    component: "VerifyNewWorkers",
    getState: (wizard) => {
      const data = (wizard.data as any) || {};
      // Verification only makes sense after a clean validation.
      const vr = data.validationResults;
      const validated =
        vr &&
        (vr.invalidRows ?? 0) === 0 &&
        !(vr.unmappedStatuses && vr.unmappedStatuses.length > 0);
      if (!validated) {
        return wizard.currentStep === "verify" ? "in_progress" : "pending";
      }
      const verify = data.verifyNewWorkers as
        | { rows: VerifyRow[]; completedAt?: string }
        | undefined;
      if (!verify) {
        return wizard.currentStep === "verify" ? "in_progress" : "pending";
      }
      // Once the scan has run, the step is complete: reviewing each row is
      // recommended but not required. Unreviewed rows are still created
      // during processing, with a warning attached; rejected rows are
      // skipped.
      return "completed";
    },
    run: async (ctx: WizardStepContext) => {
      const { mappedRows, wizard } = await engine.loadMappedRows(
        ctx.wizardId,
      );

      // Bulk-resolve every SSN in the file in one query instead of a
      // per-row lookup; padded SSNs absent from the map are new workers.
      const paddedSsns: string[] = [];
      for (const row of mappedRows) {
        const rawSsn = row.ssn?.toString().trim();
        if (!rawSsn) continue;
        const digits = rawSsn.replace(/\D/g, "");
        if (digits.length === 0 || digits.length > 9) continue;
        paddedSsns.push(digits.padStart(9, "0"));
      }
      const existingBySsn =
        await ctx.storage.workers.getWorkersBySSNs(paddedSsns);

      const rows: VerifyRow[] = [];
      const seenSsns = new Set<string>();
      let processed = 0;
      for (let i = 0; i < mappedRows.length; i++) {
        const row = mappedRows[i];
        processed++;
        if (processed % 50 === 0) {
          const pct = Math.min(
            99,
            Math.round((processed / mappedRows.length) * 100),
          );
          void ctx.reportProgress(pct);
        }
        const rawSsn = row.ssn?.toString().trim();
        if (!rawSsn) continue;
        const digits = rawSsn.replace(/\D/g, "");
        if (digits.length === 0 || digits.length > 9) continue;
        const padded = digits.padStart(9, "0");
        if (seenSsns.has(padded)) continue;

        const existing = existingBySsn.get(padded);
        if (existing) continue;
        seenSsns.add(padded);

        const firstName = row.firstName?.toString().trim() || null;
        const lastName = row.lastName?.toString().trim() || null;
        let birthDate: string | null = null;
        const rawDob = row.dateOfBirth?.toString().trim();
        if (rawDob) {
          try {
            birthDate = (engine as any).parseDate(rawDob) ?? null;
          } catch {
            birthDate = null;
          }
        }

        const candidates = await ctx.storage.workers.findPotentialSsnMatches({
          given: firstName,
          family: lastName,
          birthDate,
          employerId: wizard.entityId,
        });

        rows.push({
          rowIndex: i,
          ssnDigits: padded,
          ssnMasked: maskSsnDigits(padded),
          firstName,
          lastName,
          dateOfBirth: birthDate,
          candidates,
        });
      }

      // Drop stale decisions for SSNs no longer in the file.
      const data = (wizard.data as any) || {};
      const priorDecisions = (data.newWorkerDecisions || {}) as Record<
        string,
        string
      >;
      const keptDecisions: Record<string, string> = {};
      for (const r of rows) {
        if (priorDecisions[r.ssnDigits]) {
          keptDecisions[r.ssnDigits] = priorDecisions[r.ssnDigits];
        }
      }

      return {
        data: {
          verifyNewWorkers: {
            rows,
            completedAt: new Date().toISOString(),
          },
          newWorkerDecisions: keptDecisions,
        },
      };
    },
    getData: async (ctx: WizardStepContext) => {
      const data = (ctx.wizard.data as any) || {};
      return {
        verifyNewWorkers: data.verifyNewWorkers ?? null,
        newWorkerDecisions: data.newWorkerDecisions ?? {},
      };
    },
    submit: async (ctx: WizardStepContext) => {
      const input = ctx.input as {
        decisions?: Record<string, string>;
      };
      const decisions = input.decisions;
      if (!decisions || typeof decisions !== "object") {
        throw new Error("A decisions object is required");
      }
      const data = (ctx.wizard.data as any) || {};
      const verify = data.verifyNewWorkers as
        | { rows: VerifyRow[] }
        | undefined;
      if (!verify) {
        throw new Error(
          "Run the new-worker scan before submitting decisions",
        );
      }
      const knownSsns = new Set(verify.rows.map((r) => r.ssnDigits));
      const merged: Record<string, string> = {
        ...((data.newWorkerDecisions || {}) as Record<string, string>),
      };
      for (const [ssnDigits, decision] of Object.entries(decisions)) {
        if (!knownSsns.has(ssnDigits)) {
          throw new Error(
            `Decision submitted for an SSN not in the scan results`,
          );
        }
        if (decision !== "confirm" && decision !== "reject") {
          throw new Error(
            `Invalid decision "${decision}" — must be "confirm" or "reject"`,
          );
        }
        merged[ssnDigits] = decision;
      }
      return { data: { newWorkerDecisions: merged } };
    },
  };
}

/**
 * Preview step: read-only computation of per-worker hour totals (with the
 * Active/FMLA breakout), the amount that would be billed, and expected
 * employee withholding. Nothing is persisted to worker hours, ledger, or
 * withholding allocations — the results live only in wizard data.
 */
function buildPreviewStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  return {
    id: "preview",
    name: "Preview",
    description:
      "Preview per-worker hours, billing impact, and expected withholding before processing",
    kind: "run",
    retrySafe: true,
    component: "BaoPreview",
    getState: (wizard) => {
      const data = (wizard.data as any) || {};
      const vr = data.validationResults;
      const validated =
        vr &&
        (vr.invalidRows ?? 0) === 0 &&
        !(vr.unmappedStatuses && vr.unmappedStatuses.length > 0);
      if (!validated) {
        return wizard.currentStep === "preview" ? "in_progress" : "pending";
      }
      if (!data.previewResults) {
        return wizard.currentStep === "preview" ? "in_progress" : "pending";
      }
      return "completed";
    },
    run: async (ctx: WizardStepContext) => {
      const previewResults = await engine.computePreview(ctx.wizardId);
      return { data: { previewResults } };
    },
    getData: async (ctx: WizardStepContext) => {
      const data = (ctx.wizard.data as any) || {};
      return {
        previewResults: data.previewResults ?? null,
        // Guard: re-posting a monthly upload overwrites a later correction.
        correctionExists: engine === baoMonthlyHours ? await monthHasCorrection(ctx) : false,
      };
    },
  };
}

/**
 * Wrap the shared feed prepareUpdate to ALSO clear verify-step data whenever
 * the upstream input changes (new upload, changed mapping/headers/mode) —
 * i.e. exactly when validationResults get cleared.
 */
export function prepareBaoDataUpdate(ctx: WizardUpdateContext): WizardUpdateResult {
  const existing = (ctx.existing?.data ?? {}) as any;
  const incoming = (ctx.incoming ?? {}) as any;
  const engine = ctx.existing?.type === CORRECTION_TYPE ? baoMonthlyHoursCorrection : baoMonthlyHours;
  if (!engine.collectsWithholding(existing) && mappingIncludesWithholding(incoming.columnMapping)) {
    return { error: WITHHOLDING_NOT_COLLECTED_REFUSAL, status: 400 };
  }
  const result = prepareFeedDataUpdate(ctx);
  if ("error" in result && result.error) return result;
  const mergedData = (result as { data?: any }).data;
  if (mergedData && mergedData.validationResults === undefined) {
    delete mergedData.verifyNewWorkers;
    delete mergedData.newWorkerDecisions;
    delete mergedData.previewResults;
    if (mergedData.progress) {
      delete mergedData.progress.verify;
      delete mergedData.progress.preview;
    }
  }
  // A validation RERUN (incoming update writes new validationResults) also
  // stales any previously computed preview: the projection must be recomputed
  // from the current validated data before Process can trust it.
  const incomingData = (ctx.incoming ?? {}) as any;
  const existingData = ((ctx.existing?.data ?? {})) as any;
  if (
    mergedData &&
    incomingData.validationResults !== undefined &&
    incomingData.validationResults !== existingData.validationResults
  ) {
    delete mergedData.previewResults;
    if (mergedData.progress) {
      delete mergedData.progress.preview;
    }
  }
  // Whether the upload collects withholding is decided once, at creation;
  // the link from a correction to its original is fixed at creation too.
  if (mergedData) {
    if ("correctsWizardId" in existing) mergedData.correctsWizardId = existing.correctsWizardId;
    else delete mergedData.correctsWizardId;
    if ("withholdingEnabled" in existing) mergedData.withholdingEnabled = existing.withholdingEnabled;
    else delete mergedData.withholdingEnabled;
  }
  return result;
}

/**
 * Review step: the shared feed results step, plus the upload's total stored
 * withholding (summed from the first-class allocation rows) so the operator
 * can see how much an employer payment must cover to consume this upload.
 */
function buildBaoReviewStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  const base = buildFeedResultsStep({ id: "review", name: "Review" });
  const baseGetData = base.getData!;
  base.getData = async (ctx: WizardStepContext) => {
    const data = await baseGetData(ctx);
    // Corrections never read withholding allocations, the original's included.
    if (engine === baoMonthlyHoursCorrection) return data;
    let withholdingTotal: string | null = null;
    let withholdingWorkerCount = 0;
    let withholdingConsumedByPaymentId: string | null = null;
    try {
      const allocations = await ctx.storage.baoWithholdingAllocations.getByWizard(
        ctx.wizardId,
      );
      if (allocations.length > 0) {
        withholdingTotal = allocations
          .reduce((sum, a) => sum + parseFloat(a.amount), 0)
          .toFixed(2);
        withholdingWorkerCount = allocations.length;
        withholdingConsumedByPaymentId =
          allocations.find((a) => a.consumedByPaymentId)?.consumedByPaymentId ?? null;
      }
    } catch {
      // Allocation table absent (component disabled) — omit the summary.
    }
    return {
      ...data,
      withholdingTotal,
      withholdingWorkerCount,
      withholdingConsumedByPaymentId,
    };
  };
  return base;
}

/**
 * Process step gated on a FRESH preview: previewResults are cleared whenever
 * the upload, mapping, or validation changes, so requiring their presence
 * here guarantees the operator saw a projection of the data about to be
 * written.
 */
export function migratedProcessBlocker(wizard: { data: unknown }): string | undefined {
  if (!s1ImportedUpload(wizard.data)) return undefined;
  return getEnvironmentVariable(S1_MIGRATED_UPLOAD_PROCESSING_ENABLED) === "true" ? undefined : S1_MIGRATED_PROCESS_GATE_REFUSAL;
}

function buildBaoProcessStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  const base = buildProcessStep(engine);
  // Migrated S1 uploads can be prepared now; posting them waits for cutover.
  base.getRunBlocker = migratedProcessBlocker;
  const baseRun = base.run!;
  base.run = async (ctx: WizardStepContext) => {
    const data = (ctx.wizard.data as any) || {};
    if (!data.previewResults) {
      throw new Error(
        "Preview is missing or out of date — run the Preview step before processing",
      );
    }
    const blocker = migratedProcessBlocker(ctx.wizard);
    if (blocker) throw new Error(blocker);
    // The monthly upload and every correction for an employer/month post to
    // the same hours rows and ledger totals: one posting at a time, covering
    // the per-worker replace AND the charge flush, so a second run reads the
    // first one's committed rows and charges only its own difference.
    const la = uploadLaunchArguments(ctx.wizard.data);
    const lockName = `bao-monthly-posting:${ctx.wizard.entityId}:${la.year}-${la.month}`;
    const lock = await ctx.storage.advisoryLock.tryAcquireSession(lockName, {
      timeoutMs: MONTH_POSTING_WAIT_MS,
      pollIntervalMs: 1000,
      onWaitStart: () => logger.info("Process waiting for another posting to the same employer/month",
        { service: "bao-monthly-hours", wizardId: ctx.wizardId }),
    });
    if (!lock) throw new Error(MONTH_POSTING_BUSY);
    let out: WizardStepResult | void;
    try {
      // Coordinate the WHOLE multi-row replacement + charge flush with stale
      // termination, not merely individual inserts or the same upload month.
      const employerLock = await ctx.storage.advisoryLock.tryAcquireSession(
        baoEmployerHoursLock(ctx.wizard.entityId!), { timeoutMs: MONTH_POSTING_WAIT_MS },
      );
      if (!employerLock) throw new Error(MONTH_POSTING_BUSY);
      try {
        out = await baseRun(ctx);
      } finally {
        await employerLock.release();
      }
    } finally {
      await lock.release();
    }
    // Processing is what completes an upload (a correction requires it).
    return out ? { ...out, status: "completed" } : out;
  };
  return base;
}

/** How long Process waits for another posting to the same employer/month. */
const MONTH_POSTING_WAIT_MS = 4 * 60 * 60 * 1000;
const MONTH_POSTING_BUSY =
  "Another upload or correction for this employer and month was still processing. Ask an administrator to reconcile this run.";

/** Map step whose withholding field exists only on uploads that collect it. */
function buildBaoMapStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  const base = buildMapStep(
    engine,
    "Map Columns",
    "Map file columns to worker hour fields",
    (data) => engine.getFieldsFor(data),
  );
  const baseGetData = base.getData!;
  base.getData = async (ctx: WizardStepContext) => ({
    ...await baseGetData(ctx),
    withholdingRetired: !engine.collectsWithholding(ctx.wizard.data),
  });
  const baseSubmit = base.submit!;
  base.submit = (ctx: WizardStepContext) => {
    const input = (ctx.input ?? {}) as { columnMapping?: Record<string, string> };
    if (!engine.collectsWithholding(ctx.wizard.data) && mappingIncludesWithholding(input.columnMapping)) {
      throw new Error(WITHHOLDING_NOT_COLLECTED_REFUSAL);
    }
    return baseSubmit(ctx);
  };
  return base;
}

function buildBaoSteps(engine: BaoMonthlyHoursWizard, uploadDescription: string): WizardStepHandler[] {
  return [
    buildUploadStep(engine, uploadDescription),
    buildBaoMapStep(engine),
    buildGbhetValidateStep(engine),
    buildVerifyStep(engine),
    buildPreviewStep(engine),
    buildBaoProcessStep(engine),
    buildBaoReviewStep(engine),
  ];
}

const CORRECTION_TYPE = BAO_MONTHLY_HOURS_CORRECTION_TYPE;

/** True when the wizard's employer/month already has a correction upload. */
async function monthHasCorrection(ctx: WizardStepContext): Promise<boolean> {
  const employerId = ctx.wizard.entityId;
  const la = uploadLaunchArguments(ctx.wizard.data);
  const year = Number(la.year);
  const month = Number(la.month);
  if (!employerId || !Number.isInteger(year) || !Number.isInteger(month)) return false;
  const corrections = await ctx.storage.wizards.findMonthlyWizardsForPeriod(employerId, year, month, CORRECTION_TYPE);
  return corrections.length > 0;
}

function parseYearMonth(
  input: WizardCreateContext["input"],
): { year: number; month: number } | { error: string; status: number } {
  const la = ((input.data as any)?.launchArguments as any) || {};
  const year = Number(la.year);
  const month = Number(la.month);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    return {
      error: "Year must be a valid integer between 1900 and 2100",
      status: 400,
    };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { error: "Month must be an integer between 1 and 12", status: 400 };
  }
  return { year, month };
}

/** Only correction creation may set the link to an original upload. */
function withoutCorrectionLink(data: unknown): Record<string, unknown> {
  const { correctsWizardId: _link, ...rest } = (data ?? {}) as Record<string, unknown>;
  return rest;
}

async function createMonthly(
  ctx: WizardCreateContext,
): Promise<WizardCreateResult> {
  const entityId = ctx.input.entityId;
  if (!entityId) {
    return {
      error: "An employer is required for BAO monthly hours wizards",
      status: 400,
    };
  }
  const parsed = parseYearMonth(ctx.input);
  if ("error" in parsed) return parsed;
  const existing = await ctx.storage.wizards.findMonthlyWizardsForPeriod(
    entityId,
    parsed.year,
    parsed.month,
    "bao_monthly_hours",
  );
  if (existing.length > 0) {
    return {
      error: `A BAO monthly hours wizard already exists for this employer in ${parsed.month}/${parsed.year}`,
      status: 400,
    };
  }
  // Uploads created from now on do not collect employee withholding; older
  // native uploads were backfilled `true` and migrated S1 uploads keep it.
  const input = ctx.input as any;
  const wizard = await ctx.storage.wizards.createMonthlyWizard({
    wizard: { ...input, data: { ...withoutCorrectionLink(input.data), withholdingEnabled: false } },
    employerId: entityId,
    year: parsed.year,
    month: parsed.month,
  });
  return { wizard };
}

/**
 * A correction requires a COMPLETED monthly upload for the same employer and
 * month; any number of corrections may follow. The original is linked via
 * `correctsWizardId`, which is fixed at creation.
 */
export async function createCorrection(
  ctx: WizardCreateContext,
): Promise<WizardCreateResult> {
  const entityId = ctx.input.entityId;
  if (!entityId) {
    return { error: "An employer is required for BAO monthly hours corrections", status: 400 };
  }
  const parsed = parseYearMonth(ctx.input);
  if ("error" in parsed) return parsed;
  const input = ctx.input as any;
  if (input.data?.launchArguments?.confirmCorrectionFile !== true) {
    return { error: "Confirm that you have a correction file to upload.", status: 400 };
  }
  const original = await ctx.storage.wizards.findCompletedMonthlyWizardForPeriod(
    entityId,
    parsed.year,
    parsed.month,
    "bao_monthly_hours",
  );
  if (!original) {
    return { error: CORRECTION_REQUIRES_COMPLETED_MONTHLY, status: 400 };
  }
  const { withholdingEnabled: _ignored, ...data } = withoutCorrectionLink(input.data);
  const wizard = await ctx.storage.wizards.createMonthlyWizard({
    wizard: { ...input, data: { ...data, correctsWizardId: original.id } },
    employerId: entityId,
    year: parsed.year,
    month: parsed.month,
  });
  return { wizard };
}

const LAUNCH_SCHEMA: JsonSchema = {
  type: "object",
  required: ["year", "month"],
  properties: {
    year: {
      type: "integer",
      title: "Year",
      minimum: 1900,
      maximum: 2100,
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
        "December",
      ],
    },
  },
};

export const baoMonthlyHoursPlugin: WizardPlugin = {
  id: "bao_monthly_hours",
  name: "BAO Monthly Hours Upload",
  description:
    "Monthly hours upload for a BAO employer, with new-worker verification and optional employee withholding payments",
  requiredComponent: "sitespecific.bao",
  entityType: "employer",
  category: "Feed",
  isMonthly: true,
  launchSchema: LAUNCH_SCHEMA,
  create: createMonthly,
  prepareUpdate: prepareBaoDataUpdate,
  getFields: () => baoMonthlyHours.getFields?.() ?? [],
  steps: buildBaoSteps(baoMonthlyHours, "Upload the monthly hours file"),
};

const CORRECTION_LAUNCH_SCHEMA: JsonSchema = {
  type: "object",
  required: ["year", "month", "confirmCorrectionFile"],
  properties: {
    ...LAUNCH_SCHEMA.properties,
    confirmCorrectionFile: {
      type: "boolean",
      title: "I have a correction file to upload.",
      const: true,
    },
  },
};

export const baoMonthlyHoursCorrectionPlugin: WizardPlugin = {
  id: CORRECTION_TYPE,
  name: "BAO Monthly Hours Correction",
  description:
    "Corrected monthly totals for workers in a completed BAO monthly hours upload; replaces only the listed workers' hours for that month",
  requiredComponent: "sitespecific.bao",
  entityType: "employer",
  category: "Feed",
  isMonthly: true,
  launchSchema: CORRECTION_LAUNCH_SCHEMA,
  create: createCorrection,
  prepareUpdate: prepareBaoDataUpdate,
  getFields: () => baoMonthlyHoursCorrection.getFieldsFor({}),
  steps: buildBaoSteps(baoMonthlyHoursCorrection, "Upload the correction file"),
};

registerWizardPlugin(baoMonthlyHoursPlugin);
registerWizardPlugin(baoMonthlyHoursCorrectionPlugin);
