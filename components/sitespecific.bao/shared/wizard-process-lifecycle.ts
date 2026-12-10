import { CORRECTION_UPLOAD_TYPE, s1ImportedUpload } from "../../../shared/s1-imported-upload";

export const PROCESS_PROTOCOL = "bao-process-v1";

/** Wizard types that post monthly hours through the once-only Process run. */
export const BAO_MONTHLY_HOURS_TYPES = ["bao_monthly_hours", "bao_monthly_hours_correction"] as const;
export const BAO_MONTHLY_HOURS_CORRECTION_TYPE = CORRECTION_UPLOAD_TYPE;

export function isBaoMonthlyHoursType(type: string | null | undefined): boolean {
  return (BAO_MONTHLY_HOURS_TYPES as readonly string[]).includes(type ?? "");
}

/** A side-effecting upload's record is reconciliation evidence, not a draft. */
export function isBaoProcessAdmitted(wizard: { type: string; data?: unknown }): boolean {
  if (!isBaoMonthlyHoursType(wizard.type) && wizard.type !== "bao_exemptions") return false;
  const data = wizard.data as { progress?: { process?: { status?: string; protocol?: string } } } | null;
  return Boolean(data?.progress?.process?.status ||
    data?.progress?.process?.protocol === PROCESS_PROTOCOL ||
    (data && Object.prototype.hasOwnProperty.call(data, "processResults")));
}

export const BAO_PROCESS_DELETE_REFUSAL =
  "This BAO upload has entered Process and must be retained for tracking and reconciliation. It cannot be deleted, including after completion or an unconfirmed final status.";

export const CORRECTION_REQUIRES_COMPLETED_MONTHLY =
  "Corrections can't be uploaded until the monthly upload is complete.";
export const CORRECTION_EXISTS_WARNING =
  "A correction exists for this month. Processing this one will overwrite those workers' hours with this file's values.";
export const CORRECTION_RERUN_ADMIN_ONLY =
  "This correction is complete. Only an administrator can re-run its steps.";

export const BAO_STATUS_SERVER_OWNED =
  "An upload's status is set by processing. Only an administrator can change it.";

/**
 * Completion from server-owned state: the saved status (which only
 * processing or an administrator can set), or S1's recorded status on a
 * migrated upload (provenance cannot be rewritten).
 */
export function isBaoUploadCompleted(wizard: { status?: string | null; data?: unknown }): boolean {
  if (wizard.status === "completed" || wizard.status === "complete") return true;
  return s1ImportedUpload(wizard.data)?.sourceStatus === "complete";
}
