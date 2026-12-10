/** Presence only: no part of a saved SSN is disclosed, even to administrators. */
export const SAVED_SSN = "***-**-****";

/** Editors may resend this exact placeholder, but must never persist it. */
export function isUnchangedSsn(value: unknown): boolean {
  return value === SAVED_SSN;
}
