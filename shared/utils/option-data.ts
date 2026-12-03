function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Merge opaque option JSON without erasing siblings; null leaves clear keys. */
export function mergeOptionData(existing: unknown, patch: Record<string, unknown>): Record<string, unknown> {
  const base: Record<string, unknown> = isPlainObject(existing) ? { ...existing } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete base[key];
    } else if (isPlainObject(value)) {
      const merged = mergeOptionData(base[key], value);
      if (Object.keys(merged).length === 0) delete base[key];
      else base[key] = merged;
    } else {
      base[key] = value;
    }
  }
  return base;
}
