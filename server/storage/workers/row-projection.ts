import { SAVED_SSN } from "@shared/utils/worker-ssn";

/** Storage records omit the internal profile blob but retain SSNs for identity work. */
export function stripWorkerData<T extends { data?: unknown }>(row: T): Omit<T, "data"> {
  const { data: _data, ...rest } = row;
  return rest;
}

/**
 * HTTP boundary only. Internal storage retains SSNs for matching/reconciliation.
 * Never use a viewer's search permission as authority to return saved digits.
 */
export function toPublicWorker<T extends { ssn?: string | null; data?: unknown }>(
  row: T,
): Omit<T, "data" | "ssn"> & { ssn: typeof SAVED_SSN | null } {
  const { data: _data, ssn, ...rest } = row;
  return { ...rest, ssn: ssn ? SAVED_SSN : null };
}

/** List and export records do not need even an SSN presence indicator. */
export function toPublicWorkerListRow<T extends { ssn?: string | null; data?: unknown }>(
  row: T,
): Omit<T, "data" | "ssn"> {
  const { data: _data, ssn: _ssn, ...rest } = row;
  return rest;
}
