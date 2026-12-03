/** A covering grant may be reused, but never widened or assigned new provenance. */
export function exemptionCoversRequest(
  existing: { startYmd: string; endYmd: string | null; eligibilityPlugins: string[] },
  requested: { startYmd: string; endYmd?: string | null; eligibilityPlugins: string[] },
): boolean {
  const canonical = (ids: string[]) => [...new Set(ids.map(id => id.trim()).filter(Boolean))].sort();
  const left = canonical(existing.eligibilityPlugins);
  const right = canonical(requested.eligibilityPlugins);
  return left.length === right.length && left.every((id, i) => id === right[i]) &&
    existing.startYmd <= requested.startYmd &&
    (existing.endYmd === null || (!!requested.endYmd && existing.endYmd >= requested.endYmd));
}
