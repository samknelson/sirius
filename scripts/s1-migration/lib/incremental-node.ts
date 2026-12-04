import type { StagedRecord, StagedRecordMetadata } from "./staging";

/**
 * `extracted_at` is a `timestamptz`, so the driver hands back either a Date or
 * an offset-bearing string — both unambiguous instants. A zone-less string
 * would be parsed in the HOST zone by Date.parse (lib/timezone-contract.ts
 * rule: never do that to a bare string), so it is refused loudly rather than
 * quietly deciding to skip or force a refresh.
 */
const HAS_ZONE_DESIGNATOR = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;
function extractedEpochSeconds(value: string | Date): number | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  const text = String(value).trim();
  if (!HAS_ZONE_DESIGNATOR.test(text)) {
    throw new Error(`extracted_at "${text}" carries no zone designator — refusing to parse a bare timestamp in the host zone`);
  }
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/**
 * Decide whether a daily identity scan must rebuild the full field payload.
 * Besides exact scalar/change comparison, re-read a row once when its
 * second-granularity Drupal `changed` value overlaps the previous extraction
 * second. That closes the common same-second lost-update window.
 */
export function shouldRefreshNodePayload(current: StagedRecord, staged: StagedRecordMetadata | undefined): boolean {
  if (!staged) return true;
  if (
    current.vid !== staged.vid ||
    current.title !== staged.title ||
    current.uid !== staged.uid ||
    current.status !== staged.status ||
    current.created !== staged.created ||
    current.changed !== staged.changed
  ) {
    return true;
  }
  const extractedAt = extractedEpochSeconds(staged.extractedAt);
  return current.changed != null && extractedAt != null && current.changed >= extractedAt - 1;
}
/**
 * Per-bundle "watched fields": fields S1 may save with a stub
 * `field_attach_update()` that moves neither node.changed nor node.vid, so the
 * scalar check above can never see them. Each daily identity-scan range reads
 * their current values and forces a payload refresh on any difference.
 * Generic; only sirius_payment is configured (statement month / defer /
 * category, set from S1's Accrual Backfill Queue and its one-off categorizer).
 */
export const WATCHED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  sirius_payment: [
    "field_sirius_statement_month",
    "field_sirius_statement_defer",
    "field_sirius_payment_category",
  ],
};

export function watchedFieldsFor(bundle: string): readonly string[] {
  return WATCHED_FIELDS[bundle] ?? [];
}

function sortedJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(sortedJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${sortedJson(o[k])}`).join(",")}}`;
}

/** Same shape the staged jsonb holds: JSON round trip, NUL stripped. */
function stagedShape(value: unknown): unknown {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value, (_k, v) => typeof v === "string" ? v.split("\u0000").join("") : v));
}

/**
 * True when any watched field's current source value differs from the staged
 * payload — including a value added (absent → present) or removed.
 */
export function watchedFieldsDiffer(
  fieldNames: readonly string[],
  current: Record<string, unknown> | undefined,
  staged: Record<string, unknown> | undefined,
): boolean {
  for (const name of fieldNames) {
    const a = current && Object.prototype.hasOwnProperty.call(current, name) ? stagedShape(current[name]) : undefined;
    const b = staged && Object.prototype.hasOwnProperty.call(staged, name) ? staged[name] : undefined;
    if (a === undefined && b === undefined) continue;
    if (a === undefined || b === undefined) return true;
    if (sortedJson(a) !== sortedJson(b)) return true;
  }
  return false;
}
