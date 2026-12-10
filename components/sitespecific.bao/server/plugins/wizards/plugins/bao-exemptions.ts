import { randomUUID } from "node:crypto";
import { stringify } from "csv-stringify/sync";
import type { Wizard } from "@shared/schema";
import { storage } from "../../../../../../server/storage";
import { getEffectiveUser } from "../../../../../../server/modules/masquerade";
import { enforcePluginGating } from "../../../../../../server/plugins/_core/gating";
import { registerWizardPlugin } from "../../../../../../server/plugins/wizards/registry";
import { baoExemptionsMutationPolicy } from "../../../storage/wizard-policy";
import { createWizardAttachment } from "../../../../../../server/plugins/wizards/attachments";
import type { WizardPlugin, WizardStepContext, WizardStepHandler } from "../../../../../../server/plugins/wizards/types";
import { choices, columns, inputHash, parseExemptionFile, resolvePopulation, validatedConfig, type PopulationReview } from "./bao-exemptions-data";

const ID = "bao_exemptions";
const dataOf = (wizard: Wizard): any => wizard.data ?? {};
const locked = (wizard: Wizard) => !!dataOf(wizard).progress?.process?.status;
function assertEditable(wizard: Wizard) {
  if (locked(wizard) || dataOf(wizard).progress?.validate?.status === "in_progress")
    throw new Error("Inputs are locked during validation and permanently after Process starts. Use a new upload for changed inputs.");
}
function reset(wizard: Wizard) {
  return {
    validationSnapshot: null, confirmedSnapshot: null,
    progress: { ...dataOf(wizard).progress, validate: null, confirm: null, process: null, results: null },
  };
}
async function reviewFor(wizard: Wizard): Promise<PopulationReview | undefined> {
  const record = (await storage.wizards.getReportData(wizard.id)).find(r => r.pk === "validation");
  const review = record?.data as PopulationReview | undefined;
  return review?.inputHash === inputHash(wizard) && dataOf(wizard).validationSnapshot ? review : undefined;
}
async function reviewData(ctx: WizardStepContext) {
  const review = await reviewFor(ctx.wizard);
  return {
    columns, records: review?.rows ?? [], summary: review?.summary ?? {
      identifierLabel: "Not validated", benefits: [], matchedWorkers: 0, proposedExemptions: 0, rejected: 0, duplicates: 0,
    },
    snapshot: review ? dataOf(ctx.wizard).validationSnapshot : null,
    confirmed: !!review && dataOf(ctx.wizard).confirmedSnapshot === dataOf(ctx.wizard).validationSnapshot,
    locked: locked(ctx.wizard),
  };
}
function processBlocker(wizard: Wizard) {
  const data = dataOf(wizard);
  if (!data.validationSnapshot || data.confirmedSnapshot !== data.validationSnapshot)
    return "Validate and confirm the current input snapshot before processing.";
}
async function processResults(ctx: WizardStepContext) {
  const review = await reviewFor(ctx.wizard);
  const results = (await storage.wizards.getReportData(ctx.wizardId))
    .filter(r => r.pk.startsWith("result:")).map(r => r.data as Record<string, unknown>);
  const excluded = review?.rows.filter(r => r.status !== "applicable") ?? [];
  const records = [...results, ...excluded];
  const counts = Object.fromEntries(["created", "reused", "duplicate-input", "rejected", "failed"].map(
    status => [status, records.filter(r => r.status === status).length],
  ));
  return { columns, records, recordCount: records.length, counts, summary: review?.summary };
}

const upload: WizardStepHandler = {
  id: "upload", name: "Upload", kind: "upload", component: "FeedUpload",
  getState: w => dataOf(w).uploadedFileId ? "completed" : "pending",
  submit: async ctx => {
    assertEditable(ctx.wizard);
    if (!ctx.file || ctx.file.size > 20 * 1024 * 1024) throw new Error("Upload a CSV or Excel file up to 20 MB");
    const rows = await parseExemptionFile(ctx.file.buffer, ctx.file.mimetype);
    if (!rows.length || !rows.some(row => row.some(Boolean))) throw new Error("The file is empty");
    const { dbUser } = await getEffectiveUser((ctx.req as any).session, (ctx.req as any).user);
    if (!dbUser) throw new Error("User not found");
    const file = await createWizardAttachment({
      wizardId: ctx.wizardId, fileName: ctx.file.originalname, bytes: ctx.file.buffer,
      mimeType: ctx.file.mimetype, uploadedBy: dbUser.id,
    });
    return { data: {
      ...reset(ctx.wizard), uploadedFileId: file.id, fileName: file.fileName,
      columnCount: Math.max(...rows.map(r => r.length)), previewRows: rows.slice(0, 6), totalRows: rows.length,
      columnMapping: {}, hasHeaders: true,
    } };
  },
};
const map: WizardStepHandler = {
  id: "map", name: "Map Columns", kind: "custom", component: "FeedMap", submitOnNext: true,
  getState: w => dataOf(w).columnMapping?.workerIdentifier ? "completed" : "pending",
  getData: ctx => ({
    fields: [{ id: "workerIdentifier", name: "Worker Identifier", type: "string", required: true }],
    ...Object.fromEntries(["columnMapping", "hasHeaders", "previewRows", "columnCount", "fileName"].map(k => [k, dataOf(ctx.wizard)[k]])),
    mode: "update", hideMode: true,
  }),
  submit: ctx => {
    assertEditable(ctx.wizard);
    const col = (ctx.input.columnMapping as any)?.workerIdentifier;
    if (typeof col !== "string" || !/^col_\d+$/.test(col) || Number(col.slice(4)) >= dataOf(ctx.wizard).columnCount)
      throw new Error("Choose a column from the uploaded file");
    return { data: { ...reset(ctx.wizard), columnMapping: { workerIdentifier: col }, hasHeaders: ctx.input.hasHeaders !== false } };
  },
};

export const baoExemptionsPlugin: WizardPlugin = {
  mutationPolicy: baoExemptionsMutationPolicy,
  optimisticDataWrites: true,
  listByPluginPolicy: true,
  id: ID, name: "BAO Exemptions",
  description: "Grant existing benefit eligibility exemptions to exactly matched workers from a CSV or Excel file.",
  requiredComponent: "sitespecific.bao", requiredComponents: ["trust.benefits.eligibility.exemptions"],
  requiredPolicy: "staff", category: "Import",
  // Never accept client-injected validation, reports, run state or provenance.
  create: async ctx => ({ wizard: await ctx.storage.wizards.create({
    type: ID, status: "draft", currentStep: "upload", data: {},
  }) }),
  prepareUpdate: () => ({ error: "Use the wizard steps to change inputs. Validation and execution state are server-owned.", status: 400 }),
  steps: [
    upload, map,
    {
      id: "configure", name: "Configure", kind: "custom", component: "ExemptionsConfigure", submitOnNext: true,
      getState: w => dataOf(w).config ? "completed" : "pending",
      getData: async ctx => ({ ...await choices(), config: dataOf(ctx.wizard).config ?? null, locked: locked(ctx.wizard) }),
      submit: async ctx => {
        assertEditable(ctx.wizard);
        const { config } = await validatedConfig(ctx.input);
        if (JSON.stringify(config) === JSON.stringify(dataOf(ctx.wizard).config)) return {};
        return { data: { ...reset(ctx.wizard), config } };
      },
    },
    {
      id: "validate", name: "Validate", kind: "run", component: "RunView", retrySafe: true,
      startData: { validationSnapshot: null, confirmedSnapshot: null },
      getRunBlocker: w => locked(w) ? "Processing has started; inputs and validation are locked." : undefined,
      prepareRun: async ctx => {
        assertEditable(ctx.wizard);
        await validatedConfig(dataOf(ctx.wizard).config);
        return {};
      },
      getState: w => dataOf(w).progress?.validate?.status === "failed" ? "failed"
        : dataOf(w).validationSnapshot ? "completed" : "pending",
      run: async ctx => {
        const review = await resolvePopulation(ctx.wizard);
        const snapshot = randomUUID();
        await ctx.storage.wizards.withOwnedRun(ctx.wizardId, ID, "validate", ctx.runId!, async () => {
          await ctx.storage.wizards.saveReportData(ctx.wizardId, "validation", review);
        });
        return { data: { validationSnapshot: snapshot, confirmedSnapshot: null } };
      },
      getData: reviewData,
    },
    {
      id: "confirm", name: "Confirm", kind: "custom", component: "ExemptionsReview",
      getState: w => dataOf(w).validationSnapshot && dataOf(w).confirmedSnapshot === dataOf(w).validationSnapshot ? "completed" : "pending",
      getData: reviewData,
      submit: async ctx => {
        assertEditable(ctx.wizard);
        const review = await reviewFor(ctx.wizard);
        if (!review || !review.summary.proposedExemptions || ctx.input.snapshot !== dataOf(ctx.wizard).validationSnapshot)
          throw new Error("Validation is missing, stale, or has no applicable exemptions");
        if ((review.summary.rejected || review.summary.duplicates) && ctx.input.acceptValidSubset !== true)
          throw new Error("Explicitly accept processing only the valid subset");
        return { data: { confirmedSnapshot: ctx.input.snapshot } };
      },
    },
    {
      id: "process", name: "Process", kind: "run", component: "RunView", retrySafe: true,
      getRunBlocker: processBlocker,
      prepareRun: async ctx => {
        const blocker = processBlocker(ctx.wizard);
        if (blocker) throw new Error(blocker);
        const review = await reviewFor(ctx.wizard);
        if (!review?.summary.proposedExemptions) throw new Error("No applicable exemptions");
        const fresh = await resolvePopulation(ctx.wizard);
        if (fresh.populationHash !== review.populationHash) throw new Error("Worker matches changed. Create a new upload and review the current matches.");
        return {};
      },
      run: async ctx => {
        const review = await reviewFor(ctx.wizard);
        if (!review || processBlocker(ctx.wizard)) throw new Error("Reviewed inputs are unavailable");
        const { config } = await validatedConfig(dataOf(ctx.wizard).config);
        const prior = new Map((await ctx.storage.wizards.getReportData(ctx.wizardId)).map(r => [r.pk, r.data as any]));
        let processed = 0;
        for (const row of review.rows.filter(r => r.status === "applicable")) {
          for (let b = 0; b < config.benefits.length; b++) {
            const benefit = config.benefits[b];
            const pk = `result:${row.row}:${benefit.benefitId}`;
            if (["created", "reused"].includes(prior.get(pk)?.status)) { processed++; continue; }
            const record = {
              ...row, benefit: review.summary.benefits[b].name, plugins: review.summary.benefits[b].plugins.join("; "),
              status: "failed", reason: "", exemptionId: "",
            };
            try {
              await ctx.storage.wizards.withOwnedRun(ctx.wizardId, ID, "process", ctx.runId!, async () => {
                const gate = await enforcePluginGating(baoExemptionsPlugin, ctx.req);
                if (!gate.ok) throw new Error(gate.message);
                const matches = await ctx.storage.trustBenefitEligibilityExemptions.resolveWorkerIdentifier(config.workerIdentifierKind, row.identifier);
                if (matches.length !== 1 || matches[0] !== row.workerId) throw new Error("Worker identifier changed since review; no grant written");
                const result = await ctx.storage.trustBenefitEligibilityExemptions.grant({
                  subscriberWorkerId: row.workerId!, benefitId: benefit.benefitId,
                  eligibilityPlugins: benefit.eligibilityPlugins, startYmd: config.startYmd, endYmd: config.endYmd,
                  description: config.description, source: { kind: ID, wizardId: ctx.wizardId },
                });
                record.status = result.created ? "created" : "reused";
                record.reason = result.created ? "Created requested exemption" : "Equivalent covering exemption reused; original source retained";
                record.exemptionId = result.exemption.id;
                await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, record);
              });
            } catch (error) {
              // Do not persist DB errors or user identifiers embedded in vendor messages.
              record.status = "failed";
              record.reason = error instanceof Error && error.message === "Worker identifier changed since review; no grant written"
                ? error.message : "Grant or result could not be committed. Retry this unchanged upload; covering grants are reused.";
              record.exemptionId = "";
              await ctx.storage.wizards.withOwnedRun(ctx.wizardId, ID, "process", ctx.runId!, async () => {
                await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, record);
              });
            }
            processed++;
            await ctx.reportProgress(Math.round(processed / review.summary.proposedExemptions * 99));
          }
        }
        const results = await processResults(ctx);
        return { data: { processResults: results.counts }, status: "completed" };
      },
      getData: processResults,
    },
    {
      id: "results", name: "Results", kind: "results", component: "ExemptionsResults",
      getState: w => dataOf(w).progress?.process?.status === "completed" ? "completed" : "pending",
      getData: processResults,
    },
  ],
};
for (const step of baoExemptionsPlugin.steps.filter(step => ["validate", "confirm", "process", "results"].includes(step.id))) {
  step.exportFile = async ctx => {
    const payload = await step.getData!(ctx);
    return {
      content: stringify((Array.isArray(payload.records) ? payload.records : []) as Record<string, unknown>[], {
        header: true, columns: columns.map(c => ({ key: c.id, header: c.header })), escape_formulas: true,
      }),
      filename: `bao-exemptions-${ctx.wizardId}-${step.id}.csv`, mimeType: "text/csv; charset=utf-8",
    };
  };
}
registerWizardPlugin(baoExemptionsPlugin);
