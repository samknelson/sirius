import { registerWizardPlugin } from "../../../../../../server/plugins/wizards/registry";
import { ediWizardMutationPolicy } from "../../../storage/wizard-policy";
import type { WizardPlugin, WizardStepContext, WizardStepHandler } from "../../../../../../server/plugins/wizards/types";
import type { Wizard, InsertWizard } from "@shared/schema";
import {
  trustProviderEdiPluginRegistry,
  type TrustProviderEdiContext,
  type TrustProviderEdiPlugin,
} from "../../trust/provider-edi/registry";
import { assembleEdiFileLines } from "../../trust/provider-edi/base";
import { carrierLayoutCsv } from "../../trust/provider-edi/carrier-csv";
import {
  EDI_FAMILY_FIELD, EDI_SEQ_FIELD, dependentRowsWithoutSubscriber, familiesWithoutSubscriber, orderEdiFamilies,
} from "../../trust/provider-edi/family-order";
import { logger } from "../../../../../../server/logger";
import {
  effectiveRunTerminationPolicy, newRunTerminationPolicy, terminationPolicyFields,
  readTerminationPolicy, noTerminationPolicy,
} from "../../trust/provider-edi/termination-policy";
import { validateAgainstSchema } from "../../../../../../server/utils/json-schema-validator";
import { peakStale } from "../../trust/provider-edi/coverage-readiness";
import { readCoverageEvidence } from "../../trust/provider-edi/coverage-evidence";
import {
  evidenceHash, type CoverageEvidence, type CoverageSourceChoiceInput,
} from "../../trust/provider-edi/coverage-conflicts";
import { conflictRuleInForce } from "../../trust/provider-edi/coverage-settings";
import {
  COVERAGE_CHOICE_PK, COVERAGE_ENTRY_PK, coverageEntriesCsv, coverageSummary,
  savedCoverageChoices, savedCoverageEntries, snapshotLists,
} from "../../trust/provider-edi/coverage-report";
import {
  isChoosableCoverageReason, type EdiCoverageAcknowledgement, type EdiCoverageEntry,
  type EdiCoverageReview, type EdiCoverageRunSummary, type EdiCoverageSourceChoice,
} from "../../../../shared/edi-coverage-choices";

/**
 * The single trust-provider EDI wizard. Generation, preview, and SFTP
 * delivery of EDI files are generic; the file's contents and encoding are
 * deferred to the EDI plugin named by the configuration picked in the
 * first step. Gated by the same component as the plugin kind.
 *
 * Wizard data shape:
 * - `config`  — { configId, pluginId, name, providerId, sftpClientId, data }
 * - `input`   — parameter-step values (validated against plugin.inputSchema)
 * - `coverageSnapshot` — the last Coverage sources check: rule, counts, lists
 * - `coverageAcknowledgement` — who accepted which exclusion list, and when
 * - `reportMeta` / rows in wizard_report_data — standard report machinery;
 *   `reportMeta.coverage` records the rule and exclusion counts of that run,
 *   and the run's exclusion list is saved beside its rows
 * - `delivery`— { deliveredAt, deliveredBy, filename, rowCount, destinationId, destinationName }
 */

const WIZARD_ID = "trust_provider_edi";
const COMPONENT = "trust.providers.edi";

/** A check answers for these settings under this rule, and nothing else. */
function coverageRevision(data: any) {
  return evidenceHash({
    config: data.config, input: data.input, terminationPolicy: data.terminationPolicy,
    rule: conflictRuleInForce(),
  });
}

/** Only an acknowledgement of exactly this list under this rule counts. */
function acknowledgementFor(data: any, exclusionDigest: string, rule: string): EdiCoverageAcknowledgement | null {
  const saved = data?.coverageAcknowledgement as EdiCoverageAcknowledgement | null | undefined;
  return saved && saved.exclusionDigest === exclusionDigest && saved.rule === rule ? saved : null;
}

function savedCoverageChoicesFromData(data: any): EdiCoverageSourceChoice[] {
  return Array.isArray(data?.coverageChoices) ? (data.coverageChoices as EdiCoverageSourceChoice[]) : [];
}

function coverageSnapshot(evidence: CoverageEvidence, data: any) {
  const staleMaintenance = evidence.staleMaintenance?.total ? evidence.staleMaintenance : null;
  return {
    rule: evidence.rule, fingerprint: evidence.fingerprint, revision: coverageRevision(data),
    exclusionDigest: evidence.exclusionDigest, checkedAt: new Date().toISOString(),
    population: evidence.population, timings: evidence.timings,
    ...(evidence.maintenanceChanged ? { maintenanceChanged: true } : {}),
    ...(staleMaintenance ? { staleMaintenance } : {}),
    ...coverageSummaryCounts(evidence),
    invalidatedChoices: evidence.invalidatedChoices ?? [],
    // Bound what is saved for the screen, never what a run excludes or reports.
    ...snapshotLists(evidence.exclusions, evidence.warnings, evidence.chosenSources ?? []),
  };
}
function coverageSummaryCounts(evidence: CoverageEvidence) {
  const { exclusionCount, warningCount, chosenCount, byReason } = coverageSummary(evidence, null);
  return { exclusionCount, warningCount, chosenCount: chosenCount ?? 0, byReason };
}

function hasGeneratedReport(wizard: Wizard): boolean {
  const data = wizard.data as any;
  const status = data?.progress?.run?.status;
  // Older saved reports predate run progress. Preserve those downloads, but
  // once a run has progress only its completed state can expose output.
  return !!data?.reportMeta && (status === undefined || status === "completed");
}

/** A regeneration may start while rows are read. Never pair those rows with old metadata. */
async function completedRows(ctx: WizardStepContext) {
  const rows = await ctx.storage.wizards.getReportData(ctx.wizardId);
  const fresh = await ctx.storage.wizards.getById(ctx.wizardId);
  if (!fresh || !hasGeneratedReport(fresh) ||
      JSON.stringify((fresh.data as any)?.reportMeta) !== JSON.stringify((ctx.wizard.data as any)?.reportMeta)) {
    throw new Error("Generation changed while reading output. Reload the completed generation.");
  }
  return rows;
}
/**
 * The run's exclusion list is saved beside its rows; it is never a file row.
 * File rows come back in file order: generation sequence, then each family
 * kept together subscriber-first (with any carrier-specific dependent order).
 * Download, preview, QA CSV and SFTP all read through here, so they agree.
 */
const fileRows = <T extends { pk: string; data: unknown }>(
  rows: T[],
  plugin?: Pick<TrustProviderEdiPlugin, "compareFamilyDependents">,
) => orderEdiFamilies(
  rows.filter(row => !row.pk.startsWith(COVERAGE_ENTRY_PK) && !row.pk.startsWith(COVERAGE_CHOICE_PK)),
  row => (row.data ?? {}) as Record<string, unknown>,
  plugin?.compareFamilyDependents,
);
/** Most family warnings saved with a run; the count is always complete. */
const FAMILY_WARNING_LIMIT = 200;
/** Most generation run warnings saved with a run; the count is always complete. */
const RUN_WARNING_LIMIT = 200;

interface SelectedConfig {
  configId: string;
  pluginId: string;
  name: string | null;
  providerId: string | null;
  sftpClientId: string | null;
  data: Record<string, unknown>;
}

function readSelectedConfig(wizard: Wizard): SelectedConfig | null {
  const data = (wizard.data as any) || {};
  return data.config?.configId ? (data.config as SelectedConfig) : null;
}

function resolvePlugin(pluginId: string): TrustProviderEdiPlugin {
  const plugin = trustProviderEdiPluginRegistry.get(pluginId);
  if (!plugin) {
    throw new Error(`EDI plugin '${pluginId}' is not registered`);
  }
  return plugin;
}

/** Whether the run's termination choices apply to this feed's file. */
function usesTerminationPolicy(plugin: TrustProviderEdiPlugin): boolean {
  return !!plugin.benefitSiriusIds?.length && !plugin.omitsTerminations;
}

function savedParameters(wizard: Wizard): Record<string, unknown> {
  const data = (wizard.data as any) ?? {};
  const plugin = readSelectedConfig(wizard);
  return {
    ...data.input,
    ...(plugin && usesTerminationPolicy(resolvePlugin(plugin.pluginId))
      ? terminationPolicyFields(effectiveRunTerminationPolicy(data)) : {}),
  };
}

function parameterSchema(wizard: Wizard) {
  const selected = readSelectedConfig(wizard);
  const plugin = selected && resolvePlugin(selected.pluginId);
  const schema = plugin?.inputSchema ?? { type: "object", properties: {} };
  if (!plugin || !usesTerminationPolicy(plugin)) return schema;
  // AJV/RJSF defaults must reflect this record, not activate an old run.
  const fields = terminationPolicyFields(effectiveRunTerminationPolicy((wizard.data as any) ?? {}));
  return { ...schema, properties: {
    ...schema.properties,
    ...Object.fromEntries(Object.entries(fields).map(([key, value]) =>
      [key, { ...schema.properties?.[key], default: value }])),
  } };
}

function generationBlocker(wizard: Wizard): string | undefined {
  try {
    const selected = readSelectedConfig(wizard);
    if (!selected) return "Pick an EDI configuration first.";
    if (!(wizard.data as any)?.input) return "Save Parameters before generating.";
    const validation = validateAgainstSchema(parameterSchema(wizard), savedParameters(wizard));
    if (!validation.valid) return `Correct and save Parameters: ${validation.errors?.join("; ")}`;
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid saved termination policy.";
  }
}

function invalidatedData(wizard: Wizard) {
  const data = (wizard.data as any) ?? {};
  if (data.progress?.run?.status === "in_progress") throw new Error("Generation is active. Wait before changing settings.");
  if (data.progress?.coverage?.status === "in_progress") throw new Error("Coverage checking is active. Wait before changing settings.");
  return {
    reportMeta: null, recordCount: null, delivery: null,
    // Source choices saved by older runs stay on the record, read-only.
    coverageReviewed: false,
    coverageSnapshot: null,
    coverageChoices: [],
    coverageAcknowledgement: null,
    previousGeneration: data.progress?.run ?? data.previousGeneration ?? null,
    progress: { ...data.progress, coverage: null, run: null, results: null, deliver: null },
  };
}

function buildEdiContext(
  ctx: WizardStepContext,
  selected: SelectedConfig,
  completedOutput = false,
  coverageChoices?: readonly CoverageSourceChoiceInput[],
): TrustProviderEdiContext {
  const data = (ctx.wizard.data as any) || {};
  const snapshot = completedOutput ? data.reportMeta?.generationContext : undefined;
  return {
    coverageCorrelation: { wizardId: ctx.wizardId, runId: ctx.runId },
    coverageChoices,
    configId: selected.configId,
    configData: snapshot?.configData ?? selected.data ?? {},
    providerId: selected.providerId,
    sftpClientId: selected.sftpClientId,
    input: (snapshot?.input ?? data.input ?? {}) as Record<string, unknown>,
    terminationPolicy: trustProviderEdiPluginRegistry.get(selected.pluginId)?.omitsTerminations
      ? noTerminationPolicy
      : snapshot?.terminationPolicy ?? effectiveRunTerminationPolicy(data),
    storage: ctx.storage,
  };
}

/** Step 1 — pick an enabled EDI configuration. */
const configStep: WizardStepHandler = {
  id: "config",
  name: "Configuration",
  description: "Pick which EDI file configuration to generate",
  kind: "custom",
  component: "ConfigPicker",
  getState: (wizard) => (readSelectedConfig(wizard) ? "completed" : "pending"),
  getData: async (ctx) => {
    const envelopes = await ctx.storage.pluginConfigs.search("trust-provider-edi", {
      enabled: true,
    });
    const configs = envelopes
      .map((e) => {
        const plugin = trustProviderEdiPluginRegistry.get(e.config.pluginId);
        return {
          configId: e.config.id,
          pluginId: e.config.pluginId,
          pluginName: plugin?.name ?? e.config.pluginId,
          name: e.config.name,
          providerId: (e.subsidiary as any)?.providerId ?? null,
          sftpClientId: (e.subsidiary as any)?.sftpClientId ?? null,
        };
      })
      .filter((c) => trustProviderEdiPluginRegistry.get(c.pluginId));
    return { configs, selected: readSelectedConfig(ctx.wizard) };
  },
  submit: async (ctx) => {
    const configId = String(ctx.input.configId ?? "");
    if (!configId) throw new Error("configId is required");
    const envelope = await ctx.storage.pluginConfigs.getWithSubsidiary(configId);
    if (
      !envelope ||
      envelope.config.pluginKind !== "trust-provider-edi" ||
      !envelope.config.enabled
    ) {
      throw new Error("Selected EDI configuration was not found or is disabled");
    }
    resolvePlugin(envelope.config.pluginId);
    const selected: SelectedConfig = {
      configId: envelope.config.id,
      pluginId: envelope.config.pluginId,
      name: envelope.config.name,
      providerId: (envelope.subsidiary as any)?.providerId ?? null,
      sftpClientId: (envelope.subsidiary as any)?.sftpClientId ?? null,
      data: (envelope.config.data ?? {}) as Record<string, unknown>,
    };
    // Changing the config invalidates any previously generated output.
    return {
      status: "draft",
      data: {
        ...invalidatedData(ctx.wizard),
        config: selected,
        input: null,
        // Capture OLD effective choices before replacing the snapshot.
        terminationPolicy: terminationPolicyFields(effectiveRunTerminationPolicy((ctx.wizard.data as any) ?? {})),
      },
    };
  },
};

/** Step 2 — plugin-specific run parameters (as-of date, etc.). */
const paramsStep: WizardStepHandler = {
  id: "params",
  name: "Parameters",
  description: "Run parameters for the selected EDI file type",
  kind: "form",
  getSchema: parameterSchema,
  getFormData: savedParameters,
  getState: (wizard) => {
    const data = (wizard.data as any) || {};
    return data.input ? "completed" : "pending";
  },
  submit: (ctx) => {
    const selected = readSelectedConfig(ctx.wizard);
    if (!selected) throw new Error("Pick an EDI configuration first");
    const input = { ...ctx.input };
    const validation = validateAgainstSchema(parameterSchema(ctx.wizard), input);
    if (!validation.valid) throw new Error(`Invalid parameters: ${validation.errors?.join("; ")}`);
    return { status: "draft", data: {
      ...invalidatedData(ctx.wizard), input,
      ...(usesTerminationPolicy(resolvePlugin(selected.pluginId))
        ? { terminationPolicy: terminationPolicyFields(readTerminationPolicy(input)) } : {}),
    } };
  },
};

const coverageStep: WizardStepHandler = {
  id: "coverage",
  name: "Coverage sources",
  description: "Review the coverage records this run leaves out, and acknowledge them",
  kind: "custom",
  component: "CoverageSources",
  requiredPolicy: "admin",
  requiredComponent: COMPONENT,
  retrySafe: true,
  getRunBlocker: generationBlocker,
  getState: wizard => {
    const data = wizard.data as any;
    // An hours-only file reads no coverage: saved Parameters complete the
    // step, with nothing for an administrator to run.
    const selected = readSelectedConfig(wizard);
    if (selected && data?.input && !trustProviderEdiPluginRegistry.get(selected.pluginId)?.benefitSiriusIds?.length)
      return "completed";
    return data?.coverageReviewed === true && data?.progress?.coverage?.status === "completed" ? "completed" : "pending";
  },
  getData: async (ctx): Promise<EdiCoverageReview & Record<string, unknown>> => {
    const selected = readSelectedConfig(ctx.wizard);
    if (!selected) throw new Error("Pick Configuration and save Parameters first.");
    const plugin = resolvePlugin(selected.pluginId);
    const none = {
      exclusions: [], warnings: [], chosenSources: [], invalidatedChoices: [],
      acknowledgement: null, generated: null, legacyDecisions: [],
    };
    if (!plugin.benefitSiriusIds?.length) return { applicable: false, ...none };
    const blocker = generationBlocker(ctx.wizard);
    if (blocker) throw new Error(blocker);
    const data = ctx.wizard.data as any;
    const revision = coverageRevision(data);
    // A check saved under other settings, the other rule, or by the retired
    // source picker is not shown as this run's list.
    const saved = data.coverageSnapshot;
    const snapshot = saved?.revision === revision && saved.exclusionDigest ? saved : null;
    const generated = hasGeneratedReport(ctx.wizard);
    return {
      applicable: true, ...none,
      // Always the rule in force NOW.
      rule: conflictRuleInForce(), revision,
      ready: !!snapshot && data.progress?.coverage?.status === "completed",
      ...(snapshot ? {
        fingerprint: snapshot.fingerprint, checkedAt: snapshot.checkedAt, population: snapshot.population,
        maintenanceChanged: snapshot.maintenanceChanged,
        staleMaintenance: snapshot.staleMaintenance ?? null,
        timings: snapshot.timings, exclusionDigest: snapshot.exclusionDigest,
        exclusionCount: snapshot.exclusionCount, warningCount: snapshot.warningCount,
        chosenCount: snapshot.chosenCount ?? snapshot.chosenSources?.length ?? 0,
        byReason: snapshot.byReason,
        shown: snapshot.shown, exclusions: snapshot.exclusions, warnings: snapshot.warnings,
        chosenSources: snapshot.chosenSources ?? [],
        invalidatedChoices: snapshot.invalidatedChoices ?? [],
        acknowledgement: acknowledgementFor(data, snapshot.exclusionDigest, snapshot.rule),
      } : {}),
      generated: generated ? (data.reportMeta?.coverage as EdiCoverageRunSummary | undefined) ?? null : null,
      // Source choices saved before exclusion became automatic. Read-only:
      // they are shown for the record and applied to nothing.
      legacyDecisions: (generated ? data.reportMeta?.coverageDecisions : null) ?? data.coverageDecisions ?? [],
    };
  },
  exportFile: async (ctx, format) => {
    if (format !== "coverage-exclusions") throw new Error("Unknown EDI download format");
    const data = ctx.wizard.data as any;
    const snapshot = data?.coverageSnapshot;
    const selected = readSelectedConfig(ctx.wizard);
    if (!selected || !snapshot?.exclusionDigest || snapshot.revision !== coverageRevision(data))
      throw new Error("Check Coverage sources before downloading the exclusion list.");
    let entries: EdiCoverageEntry[] = [...snapshot.exclusions, ...snapshot.warnings];
    let chosenSources: EdiCoverageSourceChoice[] = snapshot.chosenSources ?? [];
    const expectedChosen = snapshot.chosenCount ?? chosenSources.length;
    if (entries.length < snapshot.exclusionCount + snapshot.warningCount || chosenSources.length < expectedChosen) {
      // The saved check kept only what the screen shows. The download is
      // always complete, so read the list again and prove it is the same one.
      const evidence = await readCoverageEvidence(
        buildEdiContext(ctx, selected, false, savedCoverageChoicesFromData(data)),
        resolvePlugin(selected.pluginId),
      );
      if (evidence.exclusionDigest !== snapshot.exclusionDigest || evidence.warnings.length !== snapshot.warningCount)
        throw new Error("Coverage changed since it was checked. Check Coverage sources again, then download the list.");
      entries = [...evidence.exclusions, ...evidence.warnings];
      chosenSources = evidence.chosenSources;
    }
    return {
      content: coverageEntriesCsv(entries, snapshot.rule, chosenSources),
      filename: `edi-coverage-exclusions-${String(snapshot.checkedAt ?? "").slice(0, 10) || "check"}.csv`,
      mimeType: "text/csv; charset=utf-8",
    };
  },
  prepareRun: async ctx => {
    const action = String(ctx.input.action ?? "check");
    if (action === "decision" || action === "complete")
      throw new Error("Manual source decisions are no longer accepted. Conflicting coverage is left out automatically: check Coverage sources and acknowledge the exclusion list.");
    if (action !== "check" && action !== "acknowledge" && action !== "choose" && action !== "clear")
      throw new Error("Unknown coverage action.");
    const { getEffectiveUser } = await import("../../../../../../server/modules/masquerade");
    const { dbUser } = await getEffectiveUser((ctx.req as any).session, (ctx.req as any).user);
    if (!dbUser?.id) throw new Error("An effective administrator is required.");
    const selected = readSelectedConfig(ctx.wizard);
    const isCoveragePlugin = !!(selected && resolvePlugin(selected.pluginId).benefitSiriusIds?.length);
    const data = ctx.wizard.data as any;
    const revision = coverageRevision(data);
    if (action === "acknowledge" && isCoveragePlugin) {
      if (data.progress?.coverage?.status !== "completed")
        throw new Error("Check coverage and wait for the check to finish before acknowledging.");
      if (!data.coverageSnapshot?.exclusionDigest) throw new Error("Check Coverage sources first.");
      if (ctx.input.revision !== revision || data.coverageSnapshot.revision !== revision)
        throw new Error("Settings or the exclusion rule changed. Check coverage again before acknowledging.");
      if (ctx.input.exclusionDigest !== data.coverageSnapshot.exclusionDigest)
        throw new Error("The exclusion list changed. Reload Coverage sources and review it again.");
    }
    if ((action === "choose" || action === "clear") && isCoveragePlugin) {
      if (conflictRuleInForce() !== "exclude-conflicting")
        throw new Error("Choosing a coverage source is not allowed while the strict conflict rule is in force.");
      if (data.progress?.coverage?.status !== "completed")
        throw new Error("Check coverage and wait for the check to finish before changing coverage source choices.");
      const snapshot = data.coverageSnapshot;
      if (!snapshot?.exclusionDigest) throw new Error("Check Coverage sources first.");
      if (ctx.input.revision !== revision || snapshot.revision !== revision)
        throw new Error("Settings or the exclusion rule changed. Check coverage again before changing coverage source choices.");
      const exclusions: EdiCoverageEntry[] = snapshot.exclusions ?? [];
      const chosenList: EdiCoverageSourceChoice[] = snapshot.chosenSources ?? [];
      const describeSubject = (
        conflictKey: string,
        entry?: EdiCoverageEntry,
        existingChoice?: EdiCoverageSourceChoice,
      ) => {
        if (entry) return `${entry.personLabel || entry.workerId} · ${entry.benefitLabel || entry.benefitId} · ${entry.month}`;
        if (existingChoice) return `${existingChoice.personLabel || existingChoice.workerId} · ${existingChoice.benefitLabel || existingChoice.benefitId} · ${existingChoice.month}`;
        const parts = conflictKey.split("|");
        if (parts.length === 3 && parts.every(Boolean)) {
          return `Person ${parts[0]} · Benefit ${parts[1]} · ${parts[2]}`;
        }
        return conflictKey || "unknown conflict";
      };
      if (action === "choose") {
        const isBatch = Object.prototype.hasOwnProperty.call(ctx.input, "choices");
        let rawItems: unknown[];
        if (isBatch) {
          if (!Array.isArray(ctx.input.choices) || ctx.input.choices.length === 0)
            throw new Error("Select at least one coverage source choice.");
          rawItems = ctx.input.choices;
        } else {
          rawItems = [ctx.input];
        }
        const seenKeys = new Set<string>();
        const validatedChoices: Array<{
          key: string;
          candidateDigest: string;
          chosenRecordId: string;
          note: string | null;
          subject: string;
        }> = [];
        const shownExclusions = snapshot.shown?.exclusions ?? exclusions.length;
        const shownChoices = snapshot.shown?.chosenSources ?? chosenList.length;
        const totalChoices = snapshot.chosenCount ?? chosenList.length;
        for (const rawItem of rawItems) {
          if (!rawItem || typeof rawItem !== "object")
            throw new Error("Each coverage source choice must be an object.");
          const item = rawItem as Record<string, unknown>;
          const key = typeof item.key === "string" ? item.key.trim() : "";
          if (!key) throw new Error("A conflict key is required.");
          const entry = exclusions.find(e => `${e.workerId}|${e.benefitId}|${e.month}` === key);
          const existingChoice = chosenList.find(c => c.key === key);
          const subject = describeSubject(key, entry, existingChoice);
          if (seenKeys.has(key))
            throw new Error(`Duplicate coverage source choice for ${subject}.`);
          seenKeys.add(key);
          const candidateDigest = typeof item.candidateDigest === "string" ? item.candidateDigest.trim() : "";
          const chosenRecordId = typeof item.chosenRecordId === "string" ? item.chosenRecordId.trim() : "";
          if (!candidateDigest || !chosenRecordId)
            throw new Error(`${subject}: candidateDigest and chosenRecordId are required.`);
          if (item.note !== undefined && item.note !== null && typeof item.note !== "string")
            throw new Error(`${subject}: Note must be plain text.`);
          const trimmedNote = typeof item.note === "string" ? item.note.trim() : "";
          if (trimmedNote.length > 500)
            throw new Error(`${subject}: Note must be 500 characters or fewer.`);
          if (entry) {
            if (!isChoosableCoverageReason(entry.reason))
              throw new Error(`${subject}: A coverage source cannot be chosen for this entry. Resolve the subscriber's conflict instead.`);
            if (entry.candidateDigest !== candidateDigest)
              throw new Error(`${subject}: The conflicting coverage records changed. Reload Coverage sources and review again.`);
            if (!entry.records.some(r => r.id === chosenRecordId))
              throw new Error(`${subject}: The chosen coverage record is not one of the conflicting candidates.`);
          } else if (existingChoice) {
            if (existingChoice.candidateDigest !== candidateDigest)
              throw new Error(`${subject}: The conflicting coverage records changed. Reload Coverage sources and review again.`);
            if (!existingChoice.candidates.some(r => r.id === chosenRecordId))
              throw new Error(`${subject}: The chosen coverage record is not one of the conflicting candidates.`);
          } else if (shownExclusions >= snapshot.exclusionCount && shownChoices >= totalChoices) {
            throw new Error(`${subject}: That conflict is no longer on the current coverage list. Check Coverage sources again.`);
          }
          validatedChoices.push({ key, candidateDigest, chosenRecordId, note: trimmedNote || null, subject });
        }
        return { ...ctx.input, action, actor: dbUser.id, choices: validatedChoices };
      }
      const key = typeof ctx.input.key === "string" ? ctx.input.key.trim() : "";
      if (!key) throw new Error("A conflict key is required.");
      if (!savedCoverageChoicesFromData(data).some(c => c.key === key))
        throw new Error("That saved coverage source choice was not found on this run.");
      return { ...ctx.input, action, actor: dbUser.id, key };
    }
    return { ...ctx.input, action, actor: dbUser.id };
  },
  run: async ctx => {
    const blocker = generationBlocker(ctx.wizard);
    if (blocker) throw new Error(blocker);
    const selected = readSelectedConfig(ctx.wizard)!;
    const plugin = resolvePlugin(selected.pluginId);
    if (!plugin.benefitSiriusIds?.length) return { data: { coverageReviewed: true } };
    const data = ctx.wizard.data as any;
    if (ctx.input.action === "acknowledge") {
      // Binds to the list on screen. Generate reads coverage again and
      // refuses unless what it would exclude is exactly this list.
      const snapshot = data.coverageSnapshot;
      if (!snapshot || snapshot.exclusionDigest !== ctx.input.exclusionDigest)
        throw new Error("The exclusion list changed. Check coverage again before acknowledging.");
      const acknowledgement: EdiCoverageAcknowledgement = {
        acknowledgedBy: String(ctx.input.actor ?? ""), acknowledgedAt: new Date().toISOString(),
        exclusionDigest: snapshot.exclusionDigest, exclusionCount: snapshot.exclusionCount, rule: snapshot.rule,
      };
      return { data: { coverageAcknowledgement: acknowledgement, coverageReviewed: true } };
    }
    const existingChoices = savedCoverageChoicesFromData(data);
    if (ctx.input.action === "choose") {
      if (conflictRuleInForce() !== "exclude-conflicting")
        throw new Error("Choosing a coverage source is not allowed while the strict conflict rule is in force.");
      const rawChoices = Array.isArray(ctx.input.choices)
        ? ctx.input.choices
        : [{
            key: ctx.input.key,
            candidateDigest: ctx.input.candidateDigest,
            chosenRecordId: ctx.input.chosenRecordId,
            note: ctx.input.note,
          }];
      if (rawChoices.length === 0)
        throw new Error("Select at least one coverage source choice.");
      const actor = String(ctx.input.actor ?? "");
      const chosenAt = new Date().toISOString();
      const submittedKeys = new Set<string>();
      const submitted: Array<CoverageSourceChoiceInput & { subject?: string }> = [];
      for (const rawItem of rawChoices as any[]) {
        const key = String(rawItem?.key ?? "").trim();
        const candidateDigest = String(rawItem?.candidateDigest ?? "").trim();
        const chosenRecordId = String(rawItem?.chosenRecordId ?? "").trim();
        const note = typeof rawItem?.note === "string" && rawItem.note.trim() ? rawItem.note.trim() : null;
        const subject = typeof rawItem?.subject === "string" && rawItem.subject.trim() ? rawItem.subject.trim() : undefined;
        if (!key || !candidateDigest || !chosenRecordId)
          throw new Error("key, candidateDigest and chosenRecordId are required.");
        if (submittedKeys.has(key))
          throw new Error(`Duplicate coverage source choice for ${subject ?? key}.`);
        submittedKeys.add(key);
        submitted.push({ key, candidateDigest, chosenRecordId, chosenBy: actor, chosenAt, note, subject });
      }
      const nextChoices: CoverageSourceChoiceInput[] = [
        ...existingChoices.filter(c => !submittedKeys.has(c.key)),
        ...submitted.map(({ subject: _subject, ...choice }) => choice),
      ];
      const evidence = await readCoverageEvidence(
        buildEdiContext(ctx, selected, false, nextChoices), plugin, ctx.reportProgress,
      );
      const missing = submitted.find(choice =>
        !evidence.chosenSources.some(
          c => c.key === choice.key && c.chosenRecordId === choice.chosenRecordId && c.candidateDigest === choice.candidateDigest,
        ),
      );
      if (missing) {
        const matchedEntry = evidence.exclusions.find(e => `${e.workerId}|${e.benefitId}|${e.month}` === missing.key);
        const matchedChoice = evidence.chosenSources.find(c => c.key === missing.key);
        const fallbackParts = missing.key.split("|");
        const subject = missing.subject
          ?? (matchedEntry
            ? `${matchedEntry.personLabel || matchedEntry.workerId} · ${matchedEntry.benefitLabel || matchedEntry.benefitId} · ${matchedEntry.month}`
            : matchedChoice
              ? `${matchedChoice.personLabel || matchedChoice.workerId} · ${matchedChoice.benefitLabel || matchedChoice.benefitId} · ${matchedChoice.month}`
              : fallbackParts.length === 3 && fallbackParts.every(Boolean)
                ? `Person ${fallbackParts[0]} · Benefit ${fallbackParts[1]} · ${fallbackParts[2]}`
                : missing.key);
        throw new Error(`${subject}: The chosen coverage source could not be applied because underlying coverage changed or the conflict is not choosable. Check Coverage sources again.`);
      }
      const acknowledgement = acknowledgementFor(data, evidence.exclusionDigest, evidence.rule);
      return { data: {
        coverageChoices: evidence.chosenSources,
        coverageSnapshot: coverageSnapshot(evidence, data),
        coverageAcknowledgement: acknowledgement,
        coverageReviewed: !evidence.exclusions.length || !!acknowledgement,
      } };
    }
    if (ctx.input.action === "clear") {
      if (conflictRuleInForce() !== "exclude-conflicting")
        throw new Error("Clearing a coverage source choice is not allowed while the strict conflict rule is in force.");
      const key = String(ctx.input.key ?? "");
      const nextChoices = existingChoices.filter(c => c.key !== key);
      const evidence = await readCoverageEvidence(
        buildEdiContext(ctx, selected, false, nextChoices), plugin, ctx.reportProgress,
      );
      const acknowledgement = acknowledgementFor(data, evidence.exclusionDigest, evidence.rule);
      return { data: {
        coverageChoices: evidence.chosenSources,
        coverageSnapshot: coverageSnapshot(evidence, data),
        coverageAcknowledgement: acknowledgement,
        coverageReviewed: !evidence.exclusions.length || !!acknowledgement,
      } };
    }
    const evidence = await readCoverageEvidence(
      buildEdiContext(ctx, selected, false, existingChoices), plugin, ctx.reportProgress,
    );
    const acknowledgement = acknowledgementFor(data, evidence.exclusionDigest, evidence.rule);
    // Nothing excluded needs no acknowledgement; an earlier acknowledgement
    // of this exact list still stands.
    return { data: {
      coverageChoices: evidence.chosenSources ?? [],
      coverageSnapshot: coverageSnapshot(evidence, data),
      ...(data.coverageAcknowledgement ? { coverageAcknowledgement: acknowledgement } : {}),
      coverageReviewed: !evidence.exclusions.length || !!acknowledgement,
    } };
  },
};

function ownedWrite<T>(ctx: WizardStepContext, work: () => Promise<T>) {
  return ctx.runId ? ctx.storage.wizards.withOwnedRun(ctx.wizardId, WIZARD_ID, "run", ctx.runId, work) : work();
}

/** Each pass owns its keys, order, counts and family scratch. Nothing large escapes. */
async function replaceFileRows(ctx: WizardStepContext, plugin: TrustProviderEdiPlugin, ediCtx: TrustProviderEdiContext) {
  const budget = ediCtx.coverageEvidence?.budget;
  // The registry guarantees getPrimaryKeys (default filled at registration).
  const keys = await plugin.getPrimaryKeys!(ediCtx);
  budget?.check(keys.length);
  await ctx.reportProgress(null, { phase: "Generating file rows" });
  const columns = plugin.getColumns();

  await ownedWrite(ctx, () => ctx.storage.wizards.deleteReportData(ctx.wizardId));
  const BATCH = 100;
  let processed = 0;
  let saved = 0;
  const terminationCounts = { subscribers: 0, dependents: 0, inferred: 0 };
  const runWarningsList: string[] = [];
  let runWarningCount = 0;
  // Family identity only (small), to find dependents with no subscriber row.
  const families: Array<Record<string, unknown>> = [];
  const savedIds = new Map<string, { id: string; terminationRole: unknown; inferred: boolean }>();
  const started = performance.now();
  for (let i = 0; i < keys.length; i += BATCH) {
    const batch = keys.slice(i, i + BATCH);
    const batchWarnings: string[] = [];
    const rows = await plugin.processBatch(batch, { ...ediCtx, runWarnings: batchWarnings });
    for (const warning of batchWarnings) {
      runWarningCount++;
      if (runWarningsList.length < RUN_WARNING_LIMIT) {
        runWarningsList.push(warning);
      }
    }
    for (const row of rows) budget?.retain(row, false);
    await ownedWrite(ctx, async () => {
      for (const row of rows) {
        const pk = String(row.pk ?? "");
        if (!pk) continue;
        // Save order is not read order; the sequence number is.
        const record = await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, { ...row, [EDI_SEQ_FIELD]: saved });
        saved++;
        if (row[EDI_FAMILY_FIELD]) {
          families.push({ pk, [EDI_FAMILY_FIELD]: row[EDI_FAMILY_FIELD] });
          savedIds.set(pk, {
            id: record.id, terminationRole: row.terminationRole,
            inferred: row.terminationEvidence === "coverage inferred",
          });
        }
        if (row.terminationRole === "subscriber") terminationCounts.subscribers++;
        if (row.terminationRole === "dependent") terminationCounts.dependents++;
        if (row.terminationEvidence === "coverage inferred") terminationCounts.inferred++;
      }
    });
    for (const row of rows) budget?.release(row);
    // Confirms (or refuses) a high heap reading between batches.
    await budget?.yield();
    processed += batch.length;
    if (keys.length > 0) {
      await ctx.reportProgress(
        Math.min(99, Math.round((processed / keys.length) * 100)),
      );
    }
  }
  budget?.log("phase-end", "Generating file rows", { milliseconds: Math.round(performance.now() - started), rowsSaved: saved });

  // A dependent is never sent without its subscriber (operator rule, every
  // carrier): its rows are held back from the file and listed on Deliver.
  // QMSCO-only feeds omit subscribers on purpose and are not held back.
  const orphans = familiesWithoutSubscriber(families);
  await ownedWrite(ctx, async () => {
    for (const pk of dependentRowsWithoutSubscriber(families)) {
      const held = savedIds.get(pk)!;
      if (!await ctx.storage.wizards.deleteReportDataById(held.id))
        throw new Error("A held-back dependent row could not be removed from the file. Regenerate before delivery.");
      saved--;
      if (held.terminationRole === "subscriber") terminationCounts.subscribers--;
      if (held.terminationRole === "dependent") terminationCounts.dependents--;
      if (held.inferred) terminationCounts.inferred--;
    }
  });
  if (orphans.length) logger.warn("EDI generation held back dependents without a subscriber row", {
    service: "trust-provider-edi", wizardId: ctx.wizardId, count: orphans.length,
  });
  const familyWarnings = {
    count: orphans.length,
    heldBack: true,
    dependents: orphans.slice(0, FAMILY_WARNING_LIMIT),
  };
  if (runWarningCount) logger.warn("EDI generation recorded run warnings", {
    service: "trust-provider-edi", wizardId: ctx.wizardId, count: runWarningCount,
  });
  const runWarnings = {
    count: runWarningCount,
    warnings: runWarningsList,
  };

  return { saved, columns, terminationCounts, familyWarnings, runWarnings };
}

function validateGeneration(ctx: WizardStepContext, evidence: CoverageEvidence, choiceCount: number) {
  if (choiceCount && evidence.rule === "refuse-conflicting")
    throw new Error("Saved coverage source choices cannot be applied while the strict conflict rule is in force. Check Coverage sources again.");
  if (evidence.invalidatedChoices?.length) {
    throw new Error(`${evidence.invalidatedChoices.length} saved coverage source choice(s) are no longer valid because underlying coverage changed. Open Coverage sources, check coverage again, and review your choices before generating.`);
  }
  const acknowledgement = acknowledgementFor(ctx.wizard.data, evidence.exclusionDigest, evidence.rule);
  // Leaving a member out of a replacement membership file can make the
  // carrier end their coverage, so an administrator accepts the exact list.
  if (evidence.exclusions.length && !acknowledgement)
    throw new Error(`This file would leave out ${evidence.exclusions.length} coverage record group(s) that no administrator has acknowledged, or the list changed since it was acknowledged. Check Coverage sources, review the exclusion list and acknowledge it, then generate again.`);
  return acknowledgement;
}

/** Save only the final audit, in bounded writes alongside the winning rows. */
async function saveCoverageAudit(ctx: WizardStepContext, evidence: CoverageEvidence) {
  const choices = evidence.chosenSources ?? [];
  const entries = evidence.exclusions.length + evidence.warnings.length;
  for (let offset = 0; offset < entries + choices.length; offset += 100) {
    await ownedWrite(ctx, async () => {
      for (let i = offset; i < Math.min(offset + 100, entries + choices.length); i++) {
        const index = i < entries ? i : i - entries;
        const pk = (i < entries ? COVERAGE_ENTRY_PK : COVERAGE_CHOICE_PK) + String(index).padStart(7, "0");
        const data = i < entries
          ? { coverageEntry: evidence.exclusions[i] ?? evidence.warnings[i - evidence.exclusions.length] }
          : { coverageChoice: choices[index] };
        await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, data);
      }
    });
    await evidence.budget.yield();
  }
}

/** Generate, validate, and publish a single completed output. */
const runStep: WizardStepHandler = {
  id: "run",
  name: "Generate",
  description: "Generate the EDI file rows",
  kind: "run",
  retrySafe: true,
  component: "RunView",
  getRunBlocker: generationBlocker,
  getState: (wizard) => {
    const data = (wizard.data as any) || {};
    const status = data.progress?.run?.status;
    if (status === "completed") return "completed";
    if (status === "failed") return "failed";
    if (status === "in_progress") return "in_progress";
    return "pending";
  },
  run: async (ctx) => {
    const blocker = generationBlocker(ctx.wizard);
    if (blocker) throw new Error(blocker);
    const selected = readSelectedConfig(ctx.wizard);
    if (!selected) throw new Error("Pick an EDI configuration first");
    const plugin = resolvePlugin(selected.pluginId);
    const savedChoices = savedCoverageChoicesFromData(ctx.wizard.data);
    const ediCtx = buildEdiContext(ctx, selected, false, savedChoices);

    // Invalidate the old description BEFORE replacing any rows. Keep concurrent
    // runner progress intact, and honor the run ownership fence when supplied.
    const invalidated = await ctx.storage.wizards.mergeData(
      ctx.wizardId, { reportMeta: null, recordCount: null, delivery: null },
      "run", ctx.runId,
    );
    if (!invalidated) throw new Error("EDI generation no longer owns this run");

    const usesCoverage = !!plugin.benefitSiriusIds?.length;
    if (usesCoverage && conflictRuleInForce() === "refuse-conflicting" && savedChoices.length)
      throw new Error("Saved coverage source choices cannot be applied while the strict conflict rule is in force. Check Coverage sources again.");

    let evidence = usesCoverage ? await readCoverageEvidence(ediCtx, plugin, ctx.reportProgress, "first-read") : undefined;
    if (evidence) validateGeneration(ctx, evidence, savedChoices.length);
    let output = await replaceFileRows(ctx, plugin, { ...ediCtx, coverageEvidence: evidence });
    let coverage: EdiCoverageRunSummary | null = null;
    if (evidence) {
      // Drop all first-pass maps and lists before reading the population again.
      const { fingerprint, maintenanceRevision, maintenanceChanged, staleMaintenance } = evidence;
      evidence = undefined;
      const fresh = await readCoverageEvidence(ediCtx, plugin,
        (percent, details) => ctx.reportProgress(percent, { ...details, phase: `Final evidence validation: ${details?.phase ?? ""}` }),
        "final-validation");
      const acknowledgement = validateGeneration(ctx, fresh, savedChoices.length);
      // A population revision alone never changes the file. Refresh at most once,
      // using the complete validation pass rather than waiting for a quiet interval.
      const refreshed = fresh.fingerprint !== fingerprint;
      if (refreshed) output = await replaceFileRows(ctx, plugin, { ...ediCtx, coverageEvidence: fresh });
      await saveCoverageAudit(ctx, fresh);
      fresh.maintenanceChanged ||= !!maintenanceChanged || maintenanceRevision !== fresh.maintenanceRevision;
      fresh.staleMaintenance = peakStale(staleMaintenance, fresh.staleMaintenance);
      coverage = coverageSummary(fresh, acknowledgement);
      if (refreshed) coverage.evidenceRefreshed = true;
    }
    const { saved, columns, terminationCounts, familyWarnings, runWarnings } = output;
    return {
      status: "completed",
      data: {
        reportMeta: {
          generatedAt: new Date().toISOString(),
          recordCount: saved,
          columns,
          primaryKeyField: "pk",
          terminationCounts,
          familyWarnings,
          runWarnings,
          coverage,
          terminationPolicy: usesTerminationPolicy(plugin) ? ediCtx.terminationPolicy : null,
          generationContext: {
            input: ediCtx.input, configData: ediCtx.configData,
            terminationPolicy: ediCtx.terminationPolicy,
          },
        },
        recordCount: saved,
        delivery: null,
      },
    };
  },
};

/** Step 4 — standard results preview + CSV export. */
const resultsStep: WizardStepHandler = {
  id: "results",
  name: "Results",
  description: "Preview the generated records",
  kind: "results",
  component: "ResultsTable",
  // Both generic /data and /export use getData, so neither can read a partial
  // batch or stale report after failed regeneration.
  getData: async (ctx) => {
    if (!hasGeneratedReport(ctx.wizard)) {
      throw new Error("Complete EDI generation before viewing or exporting Results");
    }
    const reportMeta = (ctx.wizard.data as any).reportMeta;
    const selected = readSelectedConfig(ctx.wizard);
    const plugin = selected ? resolvePlugin(selected.pluginId) : undefined;
    const rows = fileRows(await completedRows(ctx), plugin);
    return {
      reportMeta, columns: reportMeta.columns ?? [],
      // Family identity and sequence are ordering internals, not preview data.
      records: rows.map(row => {
        const { [EDI_FAMILY_FIELD]: _family, [EDI_SEQ_FIELD]: _seq, ...record } = (row.data ?? {}) as Record<string, unknown>;
        return record;
      }),
      recordCount: reportMeta.recordCount ?? rows.length,
    };
  },
  getState: (wizard) => {
    return hasGeneratedReport(wizard) ? "completed" : "pending";
  },
};

async function encodeAllRows(
  ctx: WizardStepContext,
  plugin: TrustProviderEdiPlugin,
  ediCtx: TrustProviderEdiContext,
): Promise<{ content: string; rowCount: number }> {
  const rows = fileRows(await completedRows(ctx), plugin);
  const lines = assembleEdiFileLines(
    plugin,
    rows.map((r) => (r.data ?? {}) as Record<string, unknown>),
    ediCtx,
  );
  return {
    content: lines.join("\r\n") + (lines.length ? "\r\n" : ""),
    rowCount: rows.length,
  };
}

/** Step 5 — deliver the encoded file to the configured SFTP destination. */
const deliverStep: WizardStepHandler = {
  id: "deliver",
  name: "Deliver",
  description: "Send the encoded file to the configured SFTP destination",
  kind: "custom",
  component: "DeliverStep",
  exportFile: async (ctx, format) => {
    if (format !== "provider" && format !== "carrier-csv" && format !== "coverage-exclusions")
      throw new Error("Unknown EDI download format");
    const selected = readSelectedConfig(ctx.wizard);
    if (!selected || !hasGeneratedReport(ctx.wizard)) {
      throw new Error("Generate the file before downloading it");
    }
    const plugin = resolvePlugin(selected.pluginId);
    const ediCtx = buildEdiContext(ctx, selected, true);
    const filename = plugin.buildFilename(ediCtx);
    if (format === "provider") {
      const { content } = await encodeAllRows(ctx, plugin, ediCtx);
      return { content, filename, mimeType: "text/plain; charset=utf-8" };
    }
    if (format === "coverage-exclusions") {
      // Built on request from what this generated run saved; never stored as a file.
      const summary = (ctx.wizard.data as any).reportMeta?.coverage as EdiCoverageRunSummary | null | undefined;
      if (!summary) throw new Error("This run was generated before exclusion lists were saved. Regenerate it to produce one.");
      const rows = await completedRows(ctx);
      const savedChoices = savedCoverageChoices(rows);
      return {
        content: coverageEntriesCsv(
          savedCoverageEntries(rows),
          summary.rule,
          savedChoices.length ? savedChoices : summary.chosenSources ?? [],
        ),
        filename: `${filename.replace(/\.[^.]+$/, "")}-coverage-exclusions.csv`,
        mimeType: "text/csv; charset=utf-8",
      };
    }
    const rows = fileRows(await completedRows(ctx), plugin);
    return {
      content: carrierLayoutCsv(plugin, rows.map(r => (r.data ?? {}) as Record<string, unknown>), ediCtx),
      filename: `${filename.replace(/\.[^.]+$/, "")}-carrier-layout-qa.csv`,
      mimeType: "text/csv; charset=utf-8",
    };
  },
  getState: (wizard) => {
    const data = (wizard.data as any) || {};
    if (data.delivery?.deliveredAt) return "completed";
    return data.reportMeta ? "in_progress" : "pending";
  },
  getData: async (ctx) => {
    const data = (ctx.wizard.data as any) || {};
    const selected = readSelectedConfig(ctx.wizard);
    if (!selected || !hasGeneratedReport(ctx.wizard)) {
      return { ready: false, delivery: data.delivery ?? null };
    }
    const plugin = resolvePlugin(selected.pluginId);
    const ediCtx = buildEdiContext(ctx, selected, true);
    let destinationName: string | null = null;
    if (selected.sftpClientId) {
      const dest = await ctx.storage.sftpClientDestinations.getById(selected.sftpClientId);
      destinationName = dest?.name ?? null;
    }
    return {
      ready: true,
      filename: plugin.buildFilename(ediCtx),
      rowCount: data.reportMeta.recordCount,
      terminationCounts: data.reportMeta.terminationCounts ?? null,
      familyWarnings: data.reportMeta.familyWarnings ?? null,
      runWarnings: data.reportMeta.runWarnings ?? null,
      // What this file leaves out, shown before anyone sends it.
      coverage: (data.reportMeta.coverage as EdiCoverageRunSummary | undefined) ?? null,
      destinationId: selected.sftpClientId,
      destinationName,
      delivery: data.delivery ?? null,
    };
  },
  submit: async (ctx) => {
    const data = (ctx.wizard.data as any) || {};
    const selected = readSelectedConfig(ctx.wizard);
    if (!selected || !hasGeneratedReport(ctx.wizard)) {
      throw new Error("Generate the file before delivering it");
    }
    if (!selected.sftpClientId) {
      throw new Error(
        "The selected EDI configuration has no SFTP destination — set one on the configuration to deliver.",
      );
    }
    const plugin = resolvePlugin(selected.pluginId);
    const ediCtx = buildEdiContext(ctx, selected, true);
    const { content, rowCount } = await encodeAllRows(ctx, plugin, ediCtx);
    if (!rowCount) throw new Error("There are no records to deliver");

    const destination = await ctx.storage.sftpClientDestinations.getById(
      selected.sftpClientId,
    );
    if (!destination) throw new Error("SFTP destination not found");
    const { connectionDataSchema } = await import(
      "../../../../../system.sftp.client/shared/schema/system/sftp-client-schema"
    );
    const parsed = connectionDataSchema.safeParse(destination.data ?? {});
    if (!parsed.success) {
      throw new Error("SFTP destination connection settings are incomplete");
    }
    const conn = parsed.data;
    const filename = plugin.buildFilename(ediCtx);
    const { testUpload } = await import("../../../../../system.sftp.client/server/services/file-transfer-client");
    const result = await testUpload(
      conn,
      conn.homeDir || "/",
      filename,
      Buffer.from(content, "utf-8"),
      destination.id,
    );
    if (!result.success) {
      throw new Error(result.error || "SFTP upload failed");
    }

    const { getEffectiveUser } = await import("../../../../../../server/modules/masquerade");
    const { dbUser } = await getEffectiveUser(
      (ctx.req as any).session,
      (ctx.req as any).user,
    );
    return {
      status: "completed",
      data: {
        delivery: {
          deliveredAt: new Date().toISOString(),
          deliveredBy: dbUser?.id ?? null,
          filename,
          rowCount,
          destinationId: destination.id,
          destinationName: destination.name,
        },
      },
    };
  },
};

export const trustProviderEdiWizardPlugin: WizardPlugin = {
  id: WIZARD_ID,
  optimisticDataWrites: true,
  scopedRunProgressWrites: true,
  bufferedRunProgress: true,
  mutationPolicy: ediWizardMutationPolicy,
  name: "Trust Provider EDI File",
  description:
    "Generate a provider EDI file from a configured EDI file type, preview the records, and deliver the encoded file via SFTP.",
  requiredComponent: COMPONENT,
  requiredPolicy: "admin",
  category: "Trust",
  isReport: true,
  needsReadOnlyDb: true,
  create: async ({ input, storage }) => ({
    wizard: await storage.wizards.create({
      ...input,
      status: String(input.status ?? "draft"),
      data: { terminationPolicy: { ...newRunTerminationPolicy } },
    } as InsertWizard),
  }),
  prepareUpdate: ({ incoming, merged }) => Object.keys(incoming).every(key => key === "retention")
    ? { data: merged }
    : { error: "Use the EDI wizard steps to change saved settings.", status: 400 },
  steps: [configStep, paramsStep, coverageStep, runStep, resultsStep, deliverStep],
};

registerWizardPlugin(trustProviderEdiWizardPlugin);
