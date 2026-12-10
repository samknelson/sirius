/**
 * PostgreSQL diagnostics, independent of the driver or query wrapper.
 * Fields always come from the same error in the cause chain.
 */
export interface DatabaseErrorInfo {
  readonly code: string;
  readonly constraint?: string;
  readonly detail?: string;
  readonly schema?: string;
  readonly table?: string;
  readonly column?: string;
  readonly message?: string;
}

function readProperty(value: object, key: string): unknown {
  // Inspection must not replace the original failure if a foreign error has a
  // throwing getter (or is a Proxy).
  try {
    return Reflect.get(value, key);
  } catch {
    return undefined;
  }
}

/**
 * Inspect a direct PostgreSQL error or the nearest one in nested `cause`s.
 *
 * Accept PostgreSQL SQLSTATE classes, not Node/vendor codes such as ENOENT,
 * EPIPE or resource_missing. Numeric classes plus F0, HV, P0 and XX cover
 * PostgreSQL's named classes. A code alone never implies business meaning:
 * constraint-specific handling and retry decisions belong to the caller.
 *
 * No imports from Drizzle, storage, or app initialization: this is safe in
 * boot scripts and removable components too. Never mutates or rethrows errors.
 */
export function getDatabaseError(error: unknown): DatabaseErrorInfo | undefined {
  const seen = new Set<object>();
  while (error !== null && typeof error === "object" && !seen.has(error)) {
    seen.add(error);
    const code = readProperty(error, "code");
    if (typeof code === "string" && /^(?:[0-9]{2}|F0|HV|P0|XX)[0-9A-Z]{3}$/.test(code)) {
      const result: { -readonly [K in keyof DatabaseErrorInfo]: DatabaseErrorInfo[K] } = { code };
      for (const key of ["constraint", "detail", "schema", "table", "column", "message"] as const) {
        const value = readProperty(error, key);
        if (typeof value === "string") result[key] = value;
      }
      return result;
    }
    error = readProperty(error, "cause");
  }
  return undefined;
}
