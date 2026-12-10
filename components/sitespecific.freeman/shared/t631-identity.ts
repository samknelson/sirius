/** Only the numeric / uppercase-I convention is an identity alias for direct T631 lookup. */
export function t631IdentityValues(value: string): string[] {
  if (/^I[0-9]+$/.test(value)) return [value, value.slice(1)];
  if (/^[0-9]+$/.test(value)) return [value, `I${value}`];
  return [value];
}

/**
 * Canonical key for comparing T631 IDs across any leading non-digit prefix:
 * strips leading non-digits when the remainder is all digits (e.g. "OA1001145",
 * "I1001145", "Whatever1001145", and "1001145" all normalize to "1001145"),
 * and preserves the exact value for non-numeric IDs.
 */
export function t631CanonicalKey(value: string): string {
  const match = /^[^0-9]*([0-9]+)$/.exec(value);
  return match ? match[1] : value;
}

/** True when two T631 IDs share the same trailing numeric core (or match exactly if non-numeric). */
export function t631IdsMatchAcrossPrefix(a: string, b: string): boolean {
  return t631CanonicalKey(a) === t631CanonicalKey(b);
}
