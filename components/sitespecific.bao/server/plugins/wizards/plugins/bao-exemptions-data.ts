import { createHash } from "node:crypto";
import { parse } from "csv-parse/sync";
import * as XLSX from "xlsx";
import { baoExemptionsConfigSchema } from "../../../../shared/bao-exemptions";
import type { Wizard } from "@shared/schema";
import { storage } from "../../../../../../server/storage";
import { createUnifiedOptionsStorage } from "../../../../../../server/storage/unified-options";
import { downloadWizardAttachment } from "../../../../../../server/plugins/wizards/attachments";
import { isPluginComponentEnabledAsync } from "../../../../../../server/plugins/_core/gating";

export const columns = ["row", "identifier", "workerId", "benefit", "plugins", "status", "reason", "exemptionId"]
  .map(id => ({ id, header: id, key: id, label: id }));
export interface PopulationRow {
  row: number;
  identifier: string;
  workerId: string | null;
  status: "applicable" | "duplicate-input" | "rejected";
  reason: string;
}

export function parseExemptionFile(buffer: Buffer, mime: string): string[][] {
  let rows: unknown[][];
  if (mime === "text/csv") {
    rows = parse(buffer, { relax_column_count: true, skip_empty_lines: true, bom: true });
  } else if (mime.includes("spreadsheet") || mime.includes("excel")) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    if (!workbook.SheetNames.length) throw new Error("The workbook has no worksheets");
    rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], {
      header: 1, raw: false, defval: "", blankrows: false,
    });
  } else throw new Error("Only CSV, XLS and XLSX files are supported");
  if (rows.length > 20001) throw new Error("Upload at most 20,000 data rows at a time");
  // Keep original column positions, including entirely blank columns.
  return rows.map(row => row.map(cell => String(cell ?? "").trim()));
}

export async function choices() {
  const { eligibilityPluginRegistry } = await import("../../../../../trust.benefits/server/plugins/trust/eligibility/registry");
  const pluginChoices: Array<{ id: string; name: string }> = [];
  for (const { id, metadata } of eligibilityPluginRegistry.getAll()) {
    if (await isPluginComponentEnabledAsync(metadata)) pluginChoices.push({ id, name: metadata.name });
  }
  const idTypes = await createUnifiedOptionsStorage().list("worker-id-type");
  return {
    identifierChoices: [
      { id: "sirius", name: "Sirius ID" }, { id: "uuid", name: "Worker UUID" }, { id: "ssn", name: "SSN" },
      ...idTypes.map(t => ({ id: `id-type:${t.id}`, name: t.name })),
    ],
    benefitChoices: await storage.trustBenefits.getActiveTrustBenefitOptions(),
    pluginChoices,
  };
}

export async function validatedConfig(raw: unknown) {
  const config = baoExemptionsConfigSchema.parse(raw);
  const available = await choices();
  if (!available.identifierChoices.some(c => c.id === config.workerIdentifierKind))
    throw new Error("Choose an available worker identifier type");
  for (const benefit of config.benefits) {
    if (!available.benefitChoices.some(c => c.id === benefit.benefitId)) throw new Error("A selected benefit is unavailable");
    if (!benefit.eligibilityPlugins.every(id => available.pluginChoices.some(c => c.id === id)))
      throw new Error("A selected eligibility check is unavailable");
  }
  return { config, available };
}

export function inputHash(wizard: Wizard): string {
  const data = wizard.data as any;
  return createHash("sha256").update(JSON.stringify({
    file: data.uploadedFileId, mapping: data.columnMapping,
    headers: data.hasHeaders, config: data.config,
  })).digest("hex");
}

export function populationHash(rows: PopulationRow[]): string {
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

export async function resolvePopulation(wizard: Wizard) {
  const data = wizard.data as any;
  const { config, available } = await validatedConfig(data.config);
  if (!data.uploadedFileId) throw new Error("Upload a file first");
  const mapping = data.columnMapping?.workerIdentifier;
  if (typeof mapping !== "string" || !/^col_\d+$/.test(mapping)) throw new Error("Map the worker identifier column first");
  const file = await storage.files.getById(data.uploadedFileId);
  if (!file) throw new Error("Uploaded file is unavailable");
  const rawRows = parseExemptionFile(await downloadWizardAttachment(file.id, wizard.id), file.mimeType ?? "");
  const offset = data.hasHeaders === false ? 0 : 1;
  const seen = new Map<string, number>();
  const cache = new Map<string, string[]>();
  const rows: PopulationRow[] = [];
  for (let i = offset; i < rawRows.length; i++) {
    const identifier = rawRows[i][Number(mapping.slice(4))] ?? "";
    let matches = cache.get(identifier);
    if (!matches) {
      matches = await storage.trustBenefitEligibilityExemptions.resolveWorkerIdentifier(config.workerIdentifierKind, identifier);
      cache.set(identifier, matches);
    }
    const workerId = matches.length === 1 ? matches[0] : null;
    const previous = workerId ? seen.get(workerId) : undefined;
    const status = !workerId ? "rejected" : previous !== undefined ? "duplicate-input" : "applicable";
    rows.push({
      row: i + 1, identifier, workerId, status,
      reason: !workerId ? (matches.length > 1 ? "Identifier matches multiple workers" : "No exact existing worker match")
        : previous !== undefined ? `Worker already included at row ${previous}` : "Existing worker matched exactly",
    });
    if (workerId && previous === undefined) seen.set(workerId, i + 1);
  }
  const matchedWorkers = rows.filter(r => r.status === "applicable").length;
  return {
    config, rows, inputHash: inputHash(wizard), populationHash: populationHash(rows),
    summary: {
      identifierLabel: available.identifierChoices.find(c => c.id === config.workerIdentifierKind)!.name,
      startYmd: config.startYmd, endYmd: config.endYmd, description: config.description,
      benefits: config.benefits.map(b => ({
        name: available.benefitChoices.find(c => c.id === b.benefitId)!.name,
        plugins: b.eligibilityPlugins.map(id => available.pluginChoices.find(c => c.id === id)!.name),
      })),
      matchedWorkers, proposedExemptions: matchedWorkers * config.benefits.length,
      rejected: rows.filter(r => r.status === "rejected").length,
      duplicates: rows.filter(r => r.status === "duplicate-input").length,
    },
  };
}

export type PopulationReview = Awaited<ReturnType<typeof resolvePopulation>>;
