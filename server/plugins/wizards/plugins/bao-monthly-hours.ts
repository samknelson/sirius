import { registerWizardPlugin } from "../registry";
import type {
  WizardPlugin,
  WizardStepHandler,
  WizardStepContext,
  WizardCreateContext,
  WizardCreateResult,
  WizardUpdateContext,
  WizardUpdateResult,
} from "../types";
import type { JsonSchema } from "@shared/json-schema-form";
import { baoMonthlyHours, mappingIncludesWithholding } from "../engine/types/bao_monthly_hours";
import {
  monthlyUploadWithholdingEnabled,
  s1ImportedUpload,
  S1_MIGRATED_PROCESS_GATE_REFUSAL,
  WITHHOLDING_NOT_COLLECTED_REFUSAL,
} from "@shared/s1-imported-upload";
import { getEnvironmentVariable } from "../../../config/env-registry";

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

function buildVerifyStep(): WizardStepHandler {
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
      const { mappedRows, wizard } = await baoMonthlyHours.loadMappedRows(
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
            birthDate = (baoMonthlyHours as any).parseDate(rawDob) ?? null;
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
function buildPreviewStep(): WizardStepHandler {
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
      const previewResults = await baoMonthlyHours.computePreview(ctx.wizardId);
      return { data: { previewResults } };
    },
    getData: async (ctx: WizardStepContext) => {
      const data = (ctx.wizard.data as any) || {};
      return { previewResults: data.previewResults ?? null };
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
  if (!monthlyUploadWithholdingEnabled(existing) && mappingIncludesWithholding(incoming.columnMapping)) {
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
  // Whether the upload collects withholding is decided once, at creation.
  if (mergedData) {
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
function buildBaoReviewStep(): WizardStepHandler {
  const base = buildFeedResultsStep({ id: "review", name: "Review" });
  const baseGetData = base.getData!;
  base.getData = async (ctx: WizardStepContext) => {
    const data = await baseGetData(ctx);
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

function buildBaoProcessStep(): WizardStepHandler {
  const base = buildProcessStep(baoMonthlyHours);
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
    return baseRun(ctx);
  };
  return base;
}

/** Map step whose withholding field exists only on uploads that collect it. */
function buildBaoMapStep(): WizardStepHandler {
  const base = buildMapStep(
    baoMonthlyHours,
    "Map Columns",
    "Map file columns to worker hour fields",
    (data) => baoMonthlyHours.getFieldsFor(data),
  );
  const baseGetData = base.getData!;
  base.getData = async (ctx: WizardStepContext) => ({
    ...await baseGetData(ctx),
    withholdingRetired: !monthlyUploadWithholdingEnabled(ctx.wizard.data),
  });
  const baseSubmit = base.submit!;
  base.submit = (ctx: WizardStepContext) => {
    const input = (ctx.input ?? {}) as { columnMapping?: Record<string, string> };
    if (!monthlyUploadWithholdingEnabled(ctx.wizard.data) && mappingIncludesWithholding(input.columnMapping)) {
      throw new Error(WITHHOLDING_NOT_COLLECTED_REFUSAL);
    }
    return baseSubmit(ctx);
  };
  return base;
}

function buildBaoSteps(): WizardStepHandler[] {
  return [
    buildUploadStep(baoMonthlyHours, "Upload the monthly hours file"),
    buildBaoMapStep(),
    buildGbhetValidateStep(baoMonthlyHours),
    buildVerifyStep(),
    buildPreviewStep(),
    buildBaoProcessStep(),
    buildBaoReviewStep(),
  ];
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
    wizard: { ...input, data: { ...(input.data ?? {}), withholdingEnabled: false } },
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
  steps: buildBaoSteps(),
};

registerWizardPlugin(baoMonthlyHoursPlugin);
