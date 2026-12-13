/** Presence only: no part of a saved SSN is disclosed in ordinary worker records. */
export const SAVED_SSN = "***-**-****";

/** Explicit permission required to reveal a worker's full unmasked SSN. Granted to no role by default. */
export const WORKER_SSN_VIEW_PERMISSION = "workers.ssn.view";

/** Editors may resend this exact placeholder, but must never persist it. */
export function isUnchangedSsn(value: unknown): boolean {
  return value === SAVED_SSN;
}

/** Format a stored SSN as XXX-XX-XXXX when 9 digits; otherwise return it as stored. */
export function formatDisplaySsn(ssn: string | null | undefined): string | null {
  if (!ssn) return null;
  const digits = ssn.replace(/\D/g, "");
  return digits.length === 9
    ? `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5, 9)}`
    : ssn;
}
