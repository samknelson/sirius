/**
 * Provenance of an employer upload migrated from S1.
 *
 * Migrated uploads are ordinary, runnable monthly-hours wizards (fund ruling
 * 2026-12-03). The S1 loader owns one block, `data.s1Import`, recording where
 * the record came from; it is never written through the app's normal create,
 * update or step routes (storage preserves it on every write).
 *
 * Records written by the first loader version carry the older marker
 * `data.historicalEmployerUpload` instead. Until the loader converts them in
 * place they are read as the same provenance, so the migrated-upload rules
 * (no deletion, Process gated until cutover, withholding kept) apply to both
 * shapes through this one reader.
 */

export const S1_IMPORT_KIND = "s1-employer-upload";

/** Data keys only the S1 loader may write. */
export const S1_PROVENANCE_KEYS = ["s1Import", "historicalEmployerUpload"] as const;

/** Wizard type of a monthly-hours correction upload. */
export const CORRECTION_UPLOAD_TYPE = "bao_monthly_hours_correction";

export const S1_MIGRATED_DELETE_REFUSAL = "Migrated S1 uploads can't be deleted.";
export const S1_MIGRATED_PROCESS_GATE_REFUSAL = "Processing migrated S1 uploads is turned on at cutover.";
export const S1_PROVENANCE_WRITE_REFUSAL = "S1 import provenance is written only by the S1 loader.";

export interface S1ImportedUpload {
  kind: typeof S1_IMPORT_KIND;
  version: number;
  feedNid: number;
  parentNid: number;
  employerNid: number;
  sourceType: string;
  sourceStatus: "complete" | "draft";
  createdEpoch: number;
  changedEpoch: number | null;
  postComplete: boolean | null;
  reviewComplete: boolean | null;
  /**
   * After handoff to S2 only: the S1 status S2 took the record over at (the
   * accepted baseline). While S1's current status differs, the loader keeps
   * reporting `s2_owned_source_changed`; refreshing `sourceStatus` never
   * clears it. Operators accept a new S1 status by updating this baseline.
   */
  handoffSourceStatus?: "complete" | "draft";
  /** Present only on records still in the first loader's shape. */
  year?: number;
  month?: number;
}

/**
 * The first loader's marker. Only the loaders use this type, to recognise and
 * convert records they wrote before `s1Import` existed.
 */
export interface LegacyS1EmployerUploadMarker {
  kind: typeof S1_IMPORT_KIND;
  version: 1;
  feedNid: number;
  parentNid: number;
  employerNid: number;
  sourceType: string;
  sourceStatus: "complete" | "draft";
  createdEpoch: number;
  changedEpoch: number | null;
  year: number;
  month: number;
  postComplete: boolean | null;
  reviewComplete: boolean | null;
  /** @deprecated Always `false`; never read. */
  fileAvailable: false;
}

function block(data: unknown, key: string): S1ImportedUpload | undefined {
  if (!data || typeof data !== "object") return undefined;
  const value = (data as Record<string, unknown>)[key];
  if (!value || typeof value !== "object") return undefined;
  return (value as S1ImportedUpload).kind === S1_IMPORT_KIND ? value as S1ImportedUpload : undefined;
}

/** The record's S1 provenance, or undefined for a native S2 upload. */
export function s1ImportedUpload(data: unknown): S1ImportedUpload | undefined {
  return block(data, "s1Import") ?? block(data, "historicalEmployerUpload");
}

/** True when a data payload carries either S1 provenance key at all. */
export function carriesS1Provenance(data: unknown): boolean {
  return !!data && typeof data === "object" &&
    S1_PROVENANCE_KEYS.some((key) => key in (data as Record<string, unknown>));
}

export function isCorrectionUpload(wizard: { type?: string | null } | null | undefined): boolean {
  return wizard?.type === CORRECTION_UPLOAD_TYPE;
}

/**
 * Whether a monthly-hours upload collects employee withholding. Decided per
 * record: uploads created after withholding was retired carry
 * `withholdingEnabled: false`; native uploads created before carry `true`
 * (one-time backfill); migrated S1 uploads always keep it.
 */
export function monthlyUploadWithholdingEnabled(data: unknown): boolean {
  if (s1ImportedUpload(data)) return true;
  return !!data && typeof data === "object" &&
    (data as Record<string, unknown>).withholdingEnabled === true;
}

export const WITHHOLDING_FIELD_ID = "withholdingAmount";
export const WITHHOLDING_NOT_COLLECTED_REFUSAL =
  "This upload does not collect employee withholding. Remove the Employee Withholding Amount mapping.";

/**
 * The upload's launch arguments (reporting year/month). Records still in the
 * first loader's shape carry the period on their provenance marker instead of
 * in `launchArguments`; every reader of the period goes through here so those
 * records can be prepared and processed without a data repair.
 */
export function uploadLaunchArguments(data: unknown): Record<string, any> {
  const record = data && typeof data === "object" ? data as Record<string, any> : {};
  const launch = record.launchArguments && typeof record.launchArguments === "object" ? record.launchArguments : {};
  if (launch.year != null && launch.month != null) return launch;
  const provenance = s1ImportedUpload(record);
  if (provenance?.year != null && provenance?.month != null) {
    return { ...launch, year: provenance.year, month: provenance.month };
  }
  return launch;
}
