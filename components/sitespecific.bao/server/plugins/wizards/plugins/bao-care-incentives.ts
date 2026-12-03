import { createHash } from "node:crypto";
import { parse as parseCsv } from "csv-parse/sync";
import * as XLSX from "xlsx";
import { sql } from "drizzle-orm";
import { TriggerType, type CareIncentiveSavedContext } from "../../../../../../server/plugins/ledger/charge/types";
import type { ChargePluginConfig } from "@shared/schema";
import { getChargePlugin } from "../../../../../../server/plugins/ledger/charge/registry";
import { createLedgerEntries } from "../../../../../../server/plugins/ledger/charge/executor";
import { registerWizardPlugin } from "../../../../../../server/plugins/wizards/registry";
import { createWizardAttachment, downloadWizardAttachment } from "../../../../../../server/plugins/wizards/attachments";
import { storage } from "../../../../../../server/storage";
import { createUnifiedOptionsStorage } from "../../../../../../server/storage/unified-options";
import { getEntityNotesContextConfig } from "../../../../../../server/services/entity-notes/config";
import { runInTransaction, getClient } from "../../../../../../server/storage/transaction-context";
import { getEffectiveUser } from "../../../../../../server/modules/masquerade";
import type { Wizard } from "@shared/schema";
import type { PluginConfigWithSubsidiary } from "../../../../../../server/storage/system/plugin-configs";
import type { WizardPlugin, WizardStepContext, WizardStepHandler } from "../../../../../../server/plugins/wizards/types";

const ID = "bao_care_incentives";
const CHARGE_PLUGIN_ID = "sitespecific-bao-care-incentive";
const REPORT_PK = "review";
const DATA_LIMIT = 20_000;
type IncentiveRowStatus = "applicable" | "no_match" | "conflict" | "duplicate_file" | "duplicate_prior";
interface IncentiveCandidate { id: string; label: string }
interface IncentiveRow {
  row: number;
  identifier: string;
  serviceDate: string;
  workerId: string | null;
  candidates: IncentiveCandidate[];
  status: IncentiveRowStatus;
  reason: string;
  entryId?: string | null;
  noteId?: string | null;
}
interface IncentiveSetup {
  accountId: string;
  accountName: string;
  rate: number;
  noteTypeId: string;
  noteTypeName: string;
  config: ChargePluginConfig;
}
const dataOf = (wizard: Wizard): Record<string, any> => (wizard.data ?? {}) as Record<string, any>;
function assertEditable(wizard: Wizard): void {
  if (dataOf(wizard).confirmedSnapshot) {
    throw new Error("Confirmed import inputs are locked. Create a new wizard to make changes.");
  }
}
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const ymd = (value: unknown): string | null => {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T12:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
  }
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (us) {
    const month = Number(us[1]);
    const day = Number(us[2]);
    const year = Number(us[3]);
    const date = new Date(Date.UTC(year, month - 1, day, 12));
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  return null;
};

function readRows(buffer: Buffer, mimeType: string): string[][] {
  let rows: unknown[][];
  if (mimeType === "text/csv") rows = parseCsv(buffer, { bom: true, relax_column_count: true, skip_empty_lines: true });
  else if (mimeType.includes("spreadsheet") || mimeType.includes("excel")) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    if (!workbook.SheetNames.length) throw new Error("The workbook has no worksheets");
    rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, raw: false, defval: "", blankrows: false });
  } else throw new Error("Upload a CSV or Excel file");
  if (rows.length > DATA_LIMIT + 1) throw new Error(`Upload no more than ${DATA_LIMIT} data rows`);
  return rows.map(row => row.map(cell => String(cell ?? "").trim()));
}

async function availableSources() {
  const idTypes = await createUnifiedOptionsStorage().list("worker-id-type");
  return [
    { id: "sirius", name: "Sirius ID" },
    ...idTypes.map((type: any) => ({ id: `id-type:${type.id}`, name: type.name })),
  ];
}

async function resolveSetup(): Promise<{ setup?: IncentiveSetup; error?: string }> {
  if (!(await getEntityNotesContextConfig("worker"))) return { error: "Enable worker notes under Config → Entity Notes before importing." };
  const options = createUnifiedOptionsStorage();
  const noteTypes = await options.list("note-type");
  const applicableTypes = noteTypes.filter((type: any) =>
    Array.isArray(type.data?.contextIds) && type.data.contextIds.includes("worker"),
  );
  const configs = await storage.pluginConfigs.search("charge", { pluginId: CHARGE_PLUGIN_ID, enabled: true });
  if (configs.length !== 1 || (configs[0].subsidiary as any)?.scope !== "global") {
    return { error: "Enable exactly one global BAO Care Incentive charge configuration with a dedicated worker account." };
  }
  const envelope = configs[0] as PluginConfigWithSubsidiary;
  const subsidiary = envelope.subsidiary as any;
  const accountId = subsidiary?.account;
  if (!accountId) return { error: "The BAO Care Incentive charge configuration needs a ledger account." };
  const account = await storage.ledger.accounts.get(accountId);
  if (!account) return { error: "The configured BAO Care Incentive ledger account is unavailable." };
  const settings = envelope.config.data as any;
  const rate = Number(settings?.rate);
  if (!Number.isFinite(rate) || rate < 0.01 || Math.abs(rate * 100 - Math.round(rate * 100)) >= 1e-7) {
    return { error: "Configure a positive per-appointment rate in whole cents." };
  }
  const noteTypeId = settings?.noteTypeId;
  const noteType = applicableTypes.find((type: any) => type.id === noteTypeId);
  if (!noteType) return { error: "Configure a note type that applies to Worker records in the BAO Care Incentive charge plugin." };
  const plugin = getChargePlugin(CHARGE_PLUGIN_ID);
  if (!plugin) return { error: "The BAO Care Incentive charge plugin is not registered." };
  const chargeConfig: ChargePluginConfig = {
    id: envelope.config.id, pluginId: envelope.config.pluginId, name: envelope.config.name,
    enabled: envelope.config.enabled, scope: subsidiary.scope, employerId: subsidiary.employerId,
    account: accountId, settings,
  };
  const valid = await plugin.validateConfig(settings);
  if (!valid.valid) return { error: `BAO Care Incentive charge settings are invalid: ${valid.errors?.join(", ")}` };
  return { setup: { accountId, accountName: account.name, rate, noteTypeId, noteTypeName: noteType.name, config: chargeConfig } };
}

function inputSnapshot(wizard: Wizard): string {
  const d = dataOf(wizard);
  return sha(JSON.stringify({ file: d.uploadedFileId, mapping: d.columnMapping, hasHeaders: d.hasHeaders, sources: d.sources }));
}

async function mappedRecords(wizard: Wizard): Promise<Array<{ row: number; identifier: string; serviceDate: string }>> {
  const d = dataOf(wizard);
  const mapping = d.columnMapping ?? {};
  const workerColumn = mapping.workerIdentifier;
  const dateColumn = mapping.serviceDate;
  if (!d.uploadedFileId) throw new Error("Upload a report first.");
  if (!/^col_\d+$/.test(workerColumn ?? "") || !/^col_\d+$/.test(dateColumn ?? "") || workerColumn === dateColumn) {
    throw new Error("Map separate worker ID and service-date columns before validating.");
  }
  const file = await storage.files.getById(d.uploadedFileId);
  if (!file) throw new Error("Uploaded report is unavailable.");
  const rows = readRows(await downloadWizardAttachment(file.id, wizard.id), file.mimeType ?? "");
  const offset = d.hasHeaders === false ? 0 : 1;
  const workerIndex = Number(workerColumn.slice(4));
  const dateIndex = Number(dateColumn.slice(4));
  const out: Array<{ row: number; identifier: string; serviceDate: string }> = [];
  for (let i = offset; i < rows.length; i++) {
    const identifier = rows[i]?.[workerIndex]?.trim() ?? "";
    const dateRaw = rows[i]?.[dateIndex]?.trim() ?? "";
    if (!identifier && !dateRaw) continue;
    out.push({ row: i + 1, identifier, serviceDate: ymd(dateRaw) ?? "" });
  }
  return out;
}

async function matchesForSource(source: string, identifier: string): Promise<string[]> {
  if (!identifier) return [];
  if (source === "sirius") {
    return storage.workers.getWorkerIdsBySiriusId(identifier);
  }
  if (!source.startsWith("id-type:")) return [];
  const typeId = source.slice("id-type:".length);
  const rows = await storage.workerIds.getWorkerIdsByTypeAndValueWithOptionalPrefix(typeId, identifier);
  return [...new Set(rows.filter(row => row.value.trim().toLowerCase() === identifier.toLowerCase()).map(row => row.workerId))];
}

async function resolveRows(wizard: Wizard, resolutions: Record<string, string> = {}): Promise<{ rows: IncentiveRow[]; setup: IncentiveSetup; snapshot: string }> {
  const setupResult = await resolveSetup();
  if (!setupResult.setup) throw new Error(setupResult.error ?? "Care Incentive setup is incomplete.");
  const sources = await availableSources();
  const selected = dataOf(wizard).sources as string[] | undefined;
  if (!Array.isArray(selected) || selected.length === 0 || selected.some(id => !sources.some(source => source.id === id))) {
    throw new Error("Choose at least one available worker ID source.");
  }
  const priorWorkers = new Map<string, string>();
  const idCache = new Map<string, string[]>();
  const rows: IncentiveRow[] = [];
  for (const input of await mappedRecords(wizard)) {
    let candidates: string[] = [];
    if (input.identifier) {
      for (const source of selected) {
        const cacheKey = `${source}\u0000${input.identifier.toLowerCase()}`;
        let found = idCache.get(cacheKey);
        if (!found) {
          found = await matchesForSource(source, input.identifier);
          idCache.set(cacheKey, found);
        }
        candidates.push(...found);
      }
    }
    candidates = [...new Set(candidates)];
    const chosen = resolutions[String(input.row)];
    const workerId = candidates.length === 1 ? candidates[0]
      : candidates.length > 1 && chosen && candidates.includes(chosen) ? chosen
      : null;
    const candidatePayload = await Promise.all(candidates.map(async id => ({
      id, label: `${await storage.workers.getWorkerDisplayName(id)} · ${id.slice(0, 8)}`,
    })));
    let status: IncentiveRowStatus;
    let reason: string;
    if (!input.identifier) { status = "no_match"; reason = "Worker identifier is blank."; }
    else if (!input.serviceDate) { status = "no_match"; reason = "Service date is missing or invalid (use YYYY-MM-DD or MM/DD/YYYY)."; }
    else if (candidates.length === 0) { status = "no_match"; reason = "No selected worker ID source matched."; }
    else if (!workerId) { status = "conflict"; reason = "Selected ID sources identify different workers. Choose the correct worker or leave unresolved."; }
    else {
      const dedupeKey = `${workerId}:${input.serviceDate}`;
      const previousRow = priorWorkers.get(dedupeKey);
      if (previousRow !== undefined) {
        status = "duplicate_file";
        reason = `Same worker and service date already appear on file row ${previousRow}.`;
      } else {
        priorWorkers.set(dedupeKey, String(input.row));
        const key = `care-incentive:${setupResult.setup.accountId}:${workerId}:${input.serviceDate}`;
        const priorEntry = await storage.ledger.entries.getByChargePluginKey(CHARGE_PLUGIN_ID, key);
        if (priorEntry) { status = "duplicate_prior"; reason = "This worker and service date were already credited in an earlier import."; }
        else { status = "applicable"; reason = "Worker matched; appointment is ready to credit."; }
      }
    }
    rows.push({ ...input, workerId, candidates: candidatePayload, status, reason });
  }
  const snapshot = sha(JSON.stringify({
    input: inputSnapshot(wizard),
    config: {
      id: setupResult.setup.config.id,
      accountId: setupResult.setup.accountId,
      rate: setupResult.setup.rate,
      noteTypeId: setupResult.setup.noteTypeId,
    },
    rows: rows.map(({ row, identifier, serviceDate, workerId, candidates, status }) =>
      ({ row, identifier, serviceDate, workerId, candidates, status })),
  }));
  return { rows, setup: setupResult.setup, snapshot };
}

function resetData(d: Record<string, any>) {
  return {
    ...d, validationSnapshot: null, confirmedSnapshot: null, processResults: null,
    resolutions: {}, progress: { ...d.progress, validate: null, process: null },
  };
}

const upload: WizardStepHandler = {
  id: "upload", name: "Upload", kind: "upload", component: "FeedUpload",
  getState: w => dataOf(w).uploadedFileId ? "completed" : "pending",
  submit: async ctx => {
    assertEditable(ctx.wizard);
    if (!ctx.file || ctx.file.size > 50 * 1024 * 1024) throw new Error("Upload a CSV or Excel report up to 50 MB.");
    const rows = readRows(ctx.file.buffer, ctx.file.mimetype);
    if (!rows.length || rows.length < 2) throw new Error("The report has no data rows.");
    const { dbUser } = await getEffectiveUser((ctx.req as any).session, (ctx.req as any).user);
    if (!dbUser) throw new Error("User not found.");
    const file = await createWizardAttachment({
      wizardId: ctx.wizardId, fileName: ctx.file.originalname, bytes: ctx.file.buffer,
      mimeType: ctx.file.mimetype, uploadedBy: dbUser.id, metadata: { wizardType: ID, purpose: "feed-upload" },
    });
    return { data: {
      ...resetData(dataOf(ctx.wizard)), uploadedFileId: file.id, fileName: file.fileName,
      previewRows: rows.slice(0, 6), columnCount: Math.max(...rows.map(row => row.length)),
      totalRows: rows.length, columnMapping: {}, hasHeaders: true,
    } };
  },
};

const map: WizardStepHandler = {
  id: "map", name: "Map Columns", kind: "custom", component: "FeedMap", submitOnNext: true,
  getState: w => dataOf(w).columnMapping?.workerIdentifier && dataOf(w).columnMapping?.serviceDate ? "completed" : "pending",
  getData: ctx => ({
    fields: [
      { id: "workerIdentifier", name: "Worker Identifier", type: "string", required: true },
      { id: "serviceDate", name: "Service Date", type: "string", required: true },
    ],
    previewRows: dataOf(ctx.wizard).previewRows ?? [], columnCount: dataOf(ctx.wizard).columnCount ?? 0,
    fileName: dataOf(ctx.wizard).fileName ?? null, columnMapping: dataOf(ctx.wizard).columnMapping ?? {},
    hasHeaders: dataOf(ctx.wizard).hasHeaders ?? true, mode: "update", hideMode: true,
  }),
  submit: ctx => {
    assertEditable(ctx.wizard);
    const mapping = ctx.input.columnMapping as Record<string, string> | undefined;
    if (!/^col_\d+$/.test(mapping?.workerIdentifier ?? "") || !/^col_\d+$/.test(mapping?.serviceDate ?? "") ||
      mapping!.workerIdentifier === mapping!.serviceDate ||
      Number(mapping!.workerIdentifier.slice(4)) >= dataOf(ctx.wizard).columnCount ||
      Number(mapping!.serviceDate.slice(4)) >= dataOf(ctx.wizard).columnCount) {
      throw new Error("Map the worker ID and service date to two different columns.");
    }
    return { data: {
      ...resetData(dataOf(ctx.wizard)), columnMapping: mapping,
      hasHeaders: ctx.input.hasHeaders !== false,
    } };
  },
};

const configure: WizardStepHandler = {
  id: "configure", name: "ID Sources", kind: "custom", component: "CareConfigure",
  getState: w => Array.isArray(dataOf(w).sources) && dataOf(w).sources.length ? "completed" : "pending",
  getData: async ctx => {
    const setup = await resolveSetup();
    return {
      sources: await availableSources(), selectedSources: dataOf(ctx.wizard).sources ?? [],
      locked: !!dataOf(ctx.wizard).confirmedSnapshot, setup: setup.setup ? {
        accountId: setup.setup.accountId, accountName: setup.setup.accountName, rate: setup.setup.rate,
      } : null,
      setupError: setup.error ?? null,
    };
  },
  submit: async ctx => {
    if (dataOf(ctx.wizard).confirmedSnapshot) throw new Error("A confirmed import is locked. Create a new wizard to change its sources.");
    const choices = await availableSources();
    const selected = [...new Set((ctx.input.sources as string[] | undefined) ?? [])];
    if (!selected.length || selected.some(id => !choices.some(choice => choice.id === id))) {
      throw new Error("Choose at least one available worker ID source.");
    }
    return { data: { ...resetData(dataOf(ctx.wizard)), sources: selected } };
  },
};

const validate: WizardStepHandler = {
  id: "validate", name: "Validate", kind: "run", component: "RunView", retrySafe: true,
  getState: w => dataOf(w).validationSnapshot && dataOf(w).validationSnapshot === inputSnapshot(w) ? "completed" : "pending",
  getRunBlocker: w => dataOf(w).confirmedSnapshot ? "This import is confirmed and cannot be revalidated." : undefined,
  run: async ctx => {
    const result = await resolveRows(ctx.wizard);
    await ctx.storage.wizards.withOwnedRun(ctx.wizardId, "validate", ctx.runId!, async () => {
      await ctx.storage.wizards.saveReportData(ctx.wizardId, REPORT_PK, { rows: result.rows, snapshot: result.snapshot });
    });
    return { data: { validationSnapshot: inputSnapshot(ctx.wizard), confirmedSnapshot: null } };
  },
  getData: async ctx => {
    const resolved = await resolveRows(ctx.wizard);
    return {
      rows: resolved.rows, snapshot: resolved.snapshot, recordCount: resolved.rows.length,
      setup: { accountId: resolved.setup.accountId, accountName: resolved.setup.accountName, rate: resolved.setup.rate },
    };
  },
};

const review: WizardStepHandler = {
  id: "review", name: "Review Matches", kind: "custom", component: "CareReview",
  getState: w => dataOf(w).confirmedInputSnapshot === inputSnapshot(w) && dataOf(w).confirmedSnapshot ? "completed"
    : dataOf(w).validationSnapshot ? "in_progress" : "pending",
  getData: async ctx => {
    const resolved = await resolveRows(ctx.wizard, dataOf(ctx.wizard).resolutions ?? {});
    return {
      ...resolved, confirmed: dataOf(ctx.wizard).confirmedInputSnapshot === inputSnapshot(ctx.wizard) &&
        dataOf(ctx.wizard).confirmedSnapshot === resolved.snapshot,
      locked: !!dataOf(ctx.wizard).confirmedSnapshot,
      resolutions: dataOf(ctx.wizard).resolutions ?? {},
      setup: {
        accountId: resolved.setup.accountId, accountName: resolved.setup.accountName,
        rate: resolved.setup.rate,
      },
    };
  },
  submit: async ctx => {
    if (dataOf(ctx.wizard).confirmedSnapshot) throw new Error("This import has already been confirmed.");
    const resolutions = (ctx.input.resolutions ?? {}) as Record<string, string>;
    if (dataOf(ctx.wizard).validationSnapshot !== inputSnapshot(ctx.wizard)) {
      throw new Error("Validate the current report before confirming it.");
    }
    const displayed = await resolveRows(ctx.wizard, dataOf(ctx.wizard).resolutions ?? {});
    if (ctx.input.snapshot !== displayed.snapshot) {
      throw new Error("The review changed since it was displayed. Reload the current outcomes before submitting.");
    }
    const resolved = await resolveRows(ctx.wizard, resolutions);
    const byRow = new Map(resolved.rows.map(row => [String(row.row), row]));
    for (const [rowNumber, workerId] of Object.entries(resolutions)) {
      const row = byRow.get(rowNumber);
      if (!row || !row.candidates.some(candidate => candidate.id === workerId)) {
        throw new Error(`The selected worker is not a candidate for report row ${rowNumber}.`);
      }
    }
    if (ctx.input.confirm !== true) return { data: { resolutions } };
    const snapshot = resolved.snapshot;
    await ctx.storage.wizards.saveReportData(ctx.wizardId, REPORT_PK, { rows: resolved.rows, snapshot });
    return { data: {
      resolutions, validationSnapshot: inputSnapshot(ctx.wizard),
      confirmedSnapshot: snapshot, confirmedInputSnapshot: inputSnapshot(ctx.wizard),
      setupSnapshot: {
        accountId: resolved.setup.accountId, accountName: resolved.setup.accountName,
        rate: resolved.setup.rate,
      },
    } };
  },
};

const process: WizardStepHandler = {
  id: "process", name: "Process", kind: "run", component: "RunView", retrySafe: true,
  getState: w => dataOf(w).processResults ? "completed" : "pending",
  getRunBlocker: w => !dataOf(w).confirmedSnapshot || dataOf(w).confirmedInputSnapshot !== inputSnapshot(w)
    ? "Review and confirm the current report before processing." : undefined,
  prepareRun: async ctx => {
    if (!dataOf(ctx.wizard).confirmedSnapshot || dataOf(ctx.wizard).confirmedInputSnapshot !== inputSnapshot(ctx.wizard)) {
      throw new Error("Review and confirm the current report before processing.");
    }
    const fresh = await resolveRows(ctx.wizard, dataOf(ctx.wizard).resolutions ?? {});
    if (fresh.snapshot !== dataOf(ctx.wizard).confirmedSnapshot) throw new Error("The report changed after confirmation.");
    return {};
  },
  run: async ctx => {
    const resolution = await resolveRows(ctx.wizard, dataOf(ctx.wizard).resolutions ?? {});
    if (resolution.snapshot !== dataOf(ctx.wizard).confirmedSnapshot ||
      dataOf(ctx.wizard).confirmedInputSnapshot !== inputSnapshot(ctx.wizard)) {
      throw new Error("The reviewed report is no longer current.");
    }
    const priorResults = new Map((await ctx.storage.wizards.getReportData(ctx.wizardId))
      .filter(row => row.pk.startsWith("result:")).map(row => [row.pk, row.data as any]));
    let completed = 0;
    for (const row of resolution.rows) {
      const pk = `result:${row.row}`;
      if (priorResults.get(pk)?.status === "credited" || priorResults.get(pk)?.status === "duplicate") { completed++; continue; }
      let result: Record<string, unknown> = { ...row, status: row.status, reason: row.reason, entryId: null, noteId: null };
      if (row.status === "applicable" && row.workerId) {
        try {
          await ctx.storage.wizards.withOwnedRun(ctx.wizardId, "process", ctx.runId!, async () => {
            const setupNow = await resolveSetup();
            if (!setupNow.setup || setupNow.setup.config.id !== resolution.setup.config.id ||
              setupNow.setup.accountId !== resolution.setup.accountId || setupNow.setup.rate !== resolution.setup.rate ||
              setupNow.setup.noteTypeId !== resolution.setup.noteTypeId) {
              throw new Error("Incentive configuration changed after confirmation; no credit was posted.");
            }
            const key = `care-incentive:${resolution.setup.accountId}:${row.workerId}:${row.serviceDate}`;
            await runInTransaction(async () => {
              await getClient().execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
              const prior = await storage.ledger.entries.getByChargePluginKey(CHARGE_PLUGIN_ID, key);
              if (prior) {
                result = { ...result, status: "duplicate", reason: "This worker and service date were already credited.", entryId: prior.id };
                return;
              }
              const plugin = getChargePlugin(CHARGE_PLUGIN_ID);
              if (!plugin) throw new Error("BAO Care Incentive charge plugin is unavailable.");
              const context: CareIncentiveSavedContext = {
                trigger: TriggerType.CARE_INCENTIVE_SAVED,
                workerId: row.workerId!, serviceDate: new Date(`${row.serviceDate}T12:00:00.000Z`),
                accountId: resolution.setup.accountId,
                reportName: dataOf(ctx.wizard).fileName ?? "Care eligibility report",
                wizardId: ctx.wizardId, rowIndex: row.row,
              };
              const execution = await plugin.execute(context, resolution.setup.config);
              if (!execution.success || execution.transactions.length !== 1) {
                throw new Error(execution.error ?? "Charge plugin did not create exactly one incentive credit.");
              }
              await createLedgerEntries(execution.transactions, true);
              const createdEntry = await storage.ledger.entries.getByChargePluginKey(CHARGE_PLUGIN_ID, key);
              if (!createdEntry) throw new Error("The incentive credit was not committed.");
              const noteRows = await storage.entityNotes.listByEntity("worker", row.workerId!);
              const existingNote = noteRows.find(note => (note.data as any)?.careIncentiveKey === key);
              let noteId = existingNote?.id;
              if (!noteId) {
                const actor = await getEffectiveUser((ctx.req as any).session ?? {}, (ctx.req as any).user);
                const note = await storage.entityNotes.create({
                  contextId: "worker", entityId: row.workerId!, typeId: resolution.setup.noteTypeId,
                  subject: "BAO Care Incentive eligibility",
                  body: `${context.reportName} — service date ${row.serviceDate}.`,
                  data: { careIncentiveKey: key, reportName: context.reportName, serviceDate: row.serviceDate },
                  userId: actor.dbUser?.id ?? null,
                });
                noteId = note.id;
              }
              result = { ...result, status: "credited", reason: "Incentive credit and internal worker note created.",
                entryId: createdEntry.id, noteId };
            });
            await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, result);
          });
        } catch (error) {
          result = { ...result, status: "failed", reason: error instanceof Error ? error.message : "Credit could not be committed." };
          await ctx.storage.wizards.withOwnedRun(ctx.wizardId, "process", ctx.runId!, async () => {
            await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, result);
          });
        }
      } else {
        result = { ...result, status: row.status === "duplicate_prior" || row.status === "duplicate_file" ? "duplicate" : "skipped" };
        await ctx.storage.wizards.withOwnedRun(ctx.wizardId, "process", ctx.runId!, async () => {
          await ctx.storage.wizards.saveReportData(ctx.wizardId, pk, result);
        });
      }
      completed++;
      await ctx.reportProgress(resolution.rows.length ? Math.round(completed / resolution.rows.length * 99) : 99);
    }
    const records = (await ctx.storage.wizards.getReportData(ctx.wizardId))
      .filter(row => row.pk.startsWith("result:"))
      .map(row => row.data as Record<string, unknown>)
      .sort((a, b) => Number(a.row) - Number(b.row));
    const counts = Object.fromEntries(["credited", "duplicate", "skipped", "failed"].map(status =>
      [status, records.filter(record => record.status === status).length],
    ));
    return { data: { processResults: counts }, status: "completed" };
  },
  getData: async ctx => {
    const records = (await ctx.storage.wizards.getReportData(ctx.wizardId))
      .filter(row => row.pk.startsWith("result:"))
      .map(row => row.data as Record<string, unknown>)
      .sort((a, b) => Number(a.row) - Number(b.row));
    return {
      rows: records, records, counts: dataOf(ctx.wizard).processResults ?? null,
      setup: dataOf(ctx.wizard).setupSnapshot ?? null,
    };
  },
};

const results: WizardStepHandler = {
  id: "results", name: "Results", kind: "custom", component: "CareResults",
  getState: w => dataOf(w).processResults ? "completed" : "pending",
  getData: process.getData,
};

const plugin: WizardPlugin = {
  id: ID, name: "BAO Care Incentives",
  description: "Credit eligible primary-care appointments from a BAO report to workers' Entity Accounts.",
  requiredComponent: "sitespecific.bao", requiredPolicy: "staff", category: "Import",
  create: async ctx => ({ wizard: await ctx.storage.wizards.create({ type: ID, status: "draft", currentStep: "upload", data: {} }) }),
  prepareUpdate: () => ({ error: "Change the report using the wizard steps. Create a new wizard to revise a confirmed import.", status: 400 }),
  steps: [upload, map, configure, validate, review, process, results],
};

registerWizardPlugin(plugin);
