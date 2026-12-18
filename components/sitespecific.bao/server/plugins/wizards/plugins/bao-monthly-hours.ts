import { registerWizardPlugin } from "../../../../../../server/plugins/wizards/registry";
import { baoMonthlyMutationPolicy } from "../../../storage/wizard-policy";
import { PROCESS_PROTOCOL } from "../../../../shared/wizard-process-lifecycle";
import type {
  WizardPlugin,
  WizardStepHandler,
  WizardStepContext,
  WizardStepResult,
  WizardCreateContext,
  WizardCreateResult,
  WizardUpdateContext,
  WizardUpdateResult,
} from "../../../../../../server/plugins/wizards/types";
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
} from "../../../../shared/s1-imported-upload";
import { getEnvironmentVariable } from "../../../../../../server/config/env-registry";
import { logger } from "../../../../../../server/logger";
import { baoEmployerHoursLock } from "../../../services/bao-stale-employment-calendar";
import {
  BAO_MONTHLY_HOURS_CORRECTION_TYPE,
  CORRECTION_REQUIRES_COMPLETED_MONTHLY,
} from "../../../../shared/wizard-process-lifecycle";
import {
  buildUploadStep,
  buildMapStep,
  buildProcessStep,
  buildFeedResultsStep,
  buildStatusMappingValidateStep,
  prepareFeedDataUpdate,
} from "../../../../../../server/plugins/wizards/plugins/feed-steps";
import { buildMonthlyLaunchSchema } from "../../../../../../server/plugins/wizards/plugins/monthly-launch-schema";

import { buildVerifyStep } from "./bao-verify-step";
import { currentVerifyMode, verifyProcessBlocker } from "../engine/types/bao-verify-workers";
import { reconcileResolvedReviews } from "./bao-verify-step";
import { checkAccessInline } from "../../../../../../server/services/access-policy-evaluator";

/** Registered in the environment-variable registry; in-app overridable. */
const S1_MIGRATED_UPLOAD_PROCESSING_ENABLED = "S1_MIGRATED_UPLOAD_PROCESSING_ENABLED";

/**
 * BAO Monthly Hours Upload wizard — employer-scoped monthly feed, gated by
 * the `sitespecific.bao` component:
 *
 *   Upload → Map → Validate → Verify New Workers → Process → Review
 *
 * Modeled on the GBHET legal-workers monthly wizard MINUS the benefits step,
 * PLUS a `verify` step (bao-verify-step.ts): every row is checked for a
 * possible existing worker with the duplicate-worker match library, and the
 * decisions made there decide which worker a row posts to, whether it is
 * removed, or whether it is held for fund review.
 */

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
  // Verify Workers state is server-owned: a generic data update can never
  // write it (it would choose a row's worker or lift a hold). Keep what the
  // step stored; the reset below may still clear it.
  if (mergedData) {
    for (const key of ["verifyNewWorkers", "newWorkerDecisions"] as const) {
      if (key in existing) mergedData[key] = existing[key];
      else delete mergedData[key];
    }
  }
  if (mergedData && mergedData.validationResults === undefined) {
    delete mergedData.verifyNewWorkers;
    delete mergedData.previewResults;
    if (mergedData.progress) {
      delete mergedData.progress.verify;
      delete mergedData.progress.preview;
    }
  }
  // A validation RERUN (incoming update writes new validationResults) also
  // stales any previously computed verify scan and preview: both must be
  // recomputed from the current validated data (decisions on untouched rows
  // stay in newWorkerDecisions and are matched by rowKey on rescan).
  const incomingData = (ctx.incoming ?? {}) as any;
  const existingData = ((ctx.existing?.data ?? {})) as any;
  if (
    mergedData &&
    incomingData.validationResults !== undefined &&
    incomingData.validationResults !== existingData.validationResults
  ) {
    delete mergedData.verifyNewWorkers;
    delete mergedData.previewResults;
    if (mergedData.progress) {
      delete mergedData.progress.verify;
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
  base.getRunBlocker = (wizard) => migratedProcessBlocker(wizard) ?? verifyProcessBlocker((wizard.data as any) || {});
  const baseRun = base.run!;
  base.run = async (ctx: WizardStepContext) => {
    // A row the fund resolved (review list) unblocks the upload.
    const data = await reconcileResolvedReviews(ctx, ctx.wizard);
    if (!data.previewResults) {
      throw new Error(
        "Preview is missing or out of date — run the Preview step before processing",
      );
    }
    const blocker = migratedProcessBlocker(ctx.wizard) ?? verifyProcessBlocker(data, await currentVerifyMode());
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
    [],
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

function buildBaoValidateStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  const base = buildStatusMappingValidateStep(engine);
  const baseGetData = base.getData!;
  base.getData = async (ctx: WizardStepContext) => {
    let staff = false;
    try {
      staff = (await checkAccessInline(ctx.req, "staff")).granted;
    } catch {
      staff = false;
    }
    return {
      ...await baseGetData(ctx),
      viewer: staff ? "staff" : "employer",
    };
  };
  return base;
}

function buildBaoSteps(engine: BaoMonthlyHoursWizard, uploadDescription: string): WizardStepHandler[] {
  return [
    buildUploadStep(engine, uploadDescription),
    buildBaoMapStep(engine),
    buildBaoValidateStep(engine),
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

/**
 * Only correction creation may set the link to an original upload, and only
 * the Verify step's own handlers may write its scan and decisions (they
 * decide which worker a row posts to and whether it is held).
 */
function withoutCorrectionLink(data: unknown): Record<string, unknown> {
  const { correctsWizardId: _link, verifyNewWorkers: _scan, newWorkerDecisions: _decisions, ...rest } =
    (data ?? {}) as Record<string, unknown>;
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

const BAO_PERIOD_OPTIONS = {
  yearTitle: "Work Year",
  monthTitle: "Work Month",
  yearDescription: "Calendar year in which the hours were worked.",
  monthDescription: "Calendar month in which the hours were worked.",
} as const;

function buildBaoLaunchSchema(): JsonSchema {
  return buildMonthlyLaunchSchema(BAO_PERIOD_OPTIONS);
}

function buildBaoCorrectionLaunchSchema(): JsonSchema {
  return buildMonthlyLaunchSchema({
    ...BAO_PERIOD_OPTIONS,
    extraRequired: ["confirmCorrectionFile"],
    extraProperties: {
      confirmCorrectionFile: {
        type: "boolean",
        title: "I have a correction file to upload.",
        const: true,
      },
    },
  });
}

export const baoMonthlyHoursPlugin: WizardPlugin = {
  id: "bao_monthly_hours",
  mutationPolicy: baoMonthlyMutationPolicy,
  managedProcess: { stepId: "process", protocol: PROCESS_PROTOCOL, serverOwnedStatus: true },
  name: "BAO Monthly Hours Upload",
  description:
    "Monthly hours upload for a BAO employer, with new-worker verification and optional employee withholding payments",
  requiredComponent: "sitespecific.bao",
  entityType: "employer",
  category: "Feed",
  isMonthly: true,
  getLaunchSchema: buildBaoLaunchSchema,
  create: createMonthly,
  prepareUpdate: prepareBaoDataUpdate,
  getFields: () => baoMonthlyHours.getFields?.() ?? [],
  steps: buildBaoSteps(baoMonthlyHours, "Upload the monthly hours file"),
};

export const baoMonthlyHoursCorrectionPlugin: WizardPlugin = {
  id: CORRECTION_TYPE,
  mutationPolicy: baoMonthlyMutationPolicy,
  managedProcess: { stepId: "process", protocol: PROCESS_PROTOCOL, serverOwnedStatus: true, rerunCompletedAdminOnly: true },
  isCorrection: true,
  name: "BAO Monthly Hours Correction",
  description:
    "Corrected monthly totals for workers in a completed BAO monthly hours upload; replaces only the listed workers' hours for that month",
  requiredComponent: "sitespecific.bao",
  entityType: "employer",
  category: "Feed",
  isMonthly: true,
  getLaunchSchema: buildBaoCorrectionLaunchSchema,
  create: createCorrection,
  prepareUpdate: prepareBaoDataUpdate,
  getFields: () => baoMonthlyHoursCorrection.getFieldsFor({}),
  steps: buildBaoSteps(baoMonthlyHoursCorrection, "Upload the correction file"),
};

registerWizardPlugin(baoMonthlyHoursPlugin);
registerWizardPlugin(baoMonthlyHoursCorrectionPlugin);
