/**
 * Historical uploads retain their real wizard type/status, never runnable data.
 * Their migrated S1 files (if any) are attached read-only by the s1-files
 * loader: viewing and downloading them is allowed, changing them is not.
 */
export const HISTORICAL_UPLOAD_REFUSAL =
  "This is historical S1 upload history. Resume, processing, rerun and editing are not supported.";

/** S1 feed type of a corrections upload; it has its own historical wizard. */
export const HISTORICAL_CORRECTION_SOURCE_TYPE = "sirius_smf_feed_ehrs_correction";

export interface HistoricalEmployerUpload {
  kind: "s1-employer-upload";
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
  /**
   * @deprecated Written as `false` by the original import and left in place
   * (rewriting it would rewrite every historical wizard). Not authoritative:
   * migrated files are wizard attachments. Do not read it.
   */
  fileAvailable: false;
}

export function historicalEmployerUpload(data: unknown): HistoricalEmployerUpload | undefined {
  if (!data || typeof data !== "object") return undefined;
  const history = (data as Record<string, unknown>).historicalEmployerUpload;
  if (!history || typeof history !== "object") return undefined;
  return (history as HistoricalEmployerUpload).kind === "s1-employer-upload"
    ? history as HistoricalEmployerUpload : undefined;
}

export function isHistoricalCorrection(history: HistoricalEmployerUpload | undefined): boolean {
  return history?.sourceType === HISTORICAL_CORRECTION_SOURCE_TYPE;
}
