/**
 * Safe abort-message formatting for S1 migration CLI loaders.
 *
 * Surfaces structured loader error codes (e.g. `cobra_cases_table_missing`,
 * `cobra_status_unresolved:enrolled`, `cobra_mass_delete_refused:planned=30,migrated=100,limit=25`)
 * after the current phase while withholding all raw database errors, SQL text,
 * and arbitrary exception strings that could carry source PII.
 */

const STRUCTURED_ERROR_CODE_RE = /^[a-z][a-z0-9_]*(?::[a-zA-Z0-9_.,=-]+)?$/;
const MAX_ERROR_CODE_LENGTH = 120;

/** Return the error message only if it strictly matches a structured loader code. */
export function extractLoaderErrorCode(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const message = error.message;
  if (message.length === 0 || message.length > MAX_ERROR_CODE_LENGTH) return null;
  return STRUCTURED_ERROR_CODE_RE.test(message) ? message : null;
}

/** Format a CLI loader abort message with the phase and optional structured code. */
export function formatLoaderAbortMessage(label: string, phase: string, error: unknown): string {
  const code = extractLoaderErrorCode(error);
  const codePart = code ? ` (${code})` : "";
  return `${label} aborted during ${phase}${codePart}; no successful result was issued. ` +
    "Check the runbook prerequisites. Database messages are withheld to protect source data.";
}
