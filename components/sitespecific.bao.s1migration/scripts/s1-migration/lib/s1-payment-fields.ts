/**
 * S1 statement month, "Defer to S2" flag and payment category — the ONE place
 * their read rules live (T19 payments, T18 ledger and balance parity all use
 * this module). Ported from the spec of S1 `samknelson/grievance@06ce5aa4`
 * (`sirius_ledger.statement_month.inc`, `sirius_ledger.payment_category.inc`).
 *
 * Pure: no database, no clock, no time zone.
 */
import { scalarOf } from "./loader-utils";

export const STATEMENT_MONTH_FIELD = "field_sirius_statement_month";
export const STATEMENT_DEFER_FIELD = "field_sirius_statement_defer";
export const PAYMENT_CATEGORY_FIELD = "field_sirius_payment_category";

/** S1 category machine names (the S1 field's allowed values). */
export const KNOWN_CATEGORIES = ["cobra", "domestic_partnership", "ee_contribution", "ee_hours_purchase"] as const;
export type KnownCategory = (typeof KNOWN_CATEGORIES)[number];

export function isKnownCategory(value: string | null | undefined): value is KnownCategory {
  return value != null && (KNOWN_CATEGORIES as readonly string[]).includes(value);
}

/**
 * S1 `sirius_ledger_statement_month_valid` on the first 7 characters of the
 * stored value ("2026-10-01 00:00:00" → "2026-10"). The value is NEVER parsed
 * as an instant or shifted to any zone: it is a calendar month label.
 * - field absent (null/undefined) → { month: null, invalid: false }
 * - present but not a valid month (incl. empty) → { month: null, invalid: true }
 */
export function parseStatementMonth(raw: unknown): { month: string | null; invalid: boolean } {
  const value = scalarOf(raw);
  if (value === undefined || value === null) return { month: null, invalid: false };
  const ym = String(value).trim().substring(0, 7);
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return { month: null, invalid: true };
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (year < 1900 || year > 2200 || month < 1 || month > 12) return { month: null, invalid: true };
  return { month: ym, invalid: false };
}

/** "YYYY-MM" → statement_ymd "YYYY-MM-01" (string concatenation only). */
export function statementYmdOfMonth(month: string): string {
  return `${month}-01`;
}

function trimmedString(raw: unknown): string | null {
  const value = scalarOf(raw);
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s.length > 0 ? s : null;
}

export interface S1PaymentStatementFields {
  /** Valid "YYYY-MM", or null. */
  month: string | null;
  /** Deferred to S2: flag 'Yes' AND no valid month (the month wins). */
  deferred: boolean;
  /** The month field was present but invalid (finding statement_month_invalid). */
  monthInvalid: boolean;
  /** Category machine name as stored (any value), or null when unset. */
  category: string | null;
}

/** Read the statement and category fields from a staged sirius_payment payload. */
export function readPaymentStatementFields(fields: Record<string, unknown>): S1PaymentStatementFields {
  const { month, invalid } = parseStatementMonth(fields[STATEMENT_MONTH_FIELD]);
  const deferFlag = trimmedString(fields[STATEMENT_DEFER_FIELD]) === "Yes";
  return {
    month,
    deferred: month == null && deferFlag,
    monthInvalid: invalid,
    category: trimmedString(fields[PAYMENT_CATEGORY_FIELD]),
  };
}

const OBJECT_OBJECT_SENTINEL = "[object Object]";

/**
 * Fail closed if a staged `raw_ledger_ar.ledger_json` value is non-string or
 * the coerced JS literal `"[object Object]"` (the signature of `String(obj)` on
 * a mysql2-parsed JSON column). Never logs raw row values (HIPAA-safe).
 */
export function assertValidStagedLedgerJson(json: unknown): asserts json is string | null | undefined {
  if (json == null) return;
  if (typeof json !== "string") {
    throw new Error(
      `Staging defect: raw_ledger_ar.ledger_json is non-string (${typeof json}); restage sirius_ledger_ar before loading`,
    );
  }
  if (json.trim() === OBJECT_OBJECT_SENTINEL) {
    throw new Error(
      `Staging defect: raw_ledger_ar.ledger_json is "${OBJECT_OBJECT_SENTINEL}" (coerced JSON object); restage sirius_ledger_ar before loading`,
    );
  }
}

/**
 * Verbatim serializer for `sirius_ledger_ar.ledger_json` at extraction time:
 * - null / undefined -> null
 * - string -> preserved verbatim (fails closed on `"[object Object]"`)
 * - Buffer / Uint8Array -> decoded as UTF-8 (fails closed on `"[object Object]"`)
 * - mysql2-parsed JSON value (object / array / number / boolean) -> JSON.stringify
 * Anything else fails closed with a staging-defect error.
 */
export function serializeRawLedgerJson(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    assertValidStagedLedgerJson(raw);
    return raw;
  }
  if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
    const text = Buffer.isBuffer(raw)
      ? raw.toString("utf8")
      : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString("utf8");
    assertValidStagedLedgerJson(text);
    return text;
  }
  if (typeof raw === "object" || typeof raw === "number" || typeof raw === "boolean") {
    let text: string | undefined;
    try {
      text = JSON.stringify(raw);
    } catch {
      throw new Error("Staging defect: sirius_ledger_ar.ledger_json could not be serialized to JSON text");
    }
    if (typeof text !== "string") {
      throw new Error("Staging defect: sirius_ledger_ar.ledger_json did not serialize to JSON text");
    }
    assertValidStagedLedgerJson(text);
    return text;
  }
  throw new Error(`Staging defect: sirius_ledger_ar.ledger_json has unsupported type ${typeof raw}`);
}

/**
 * `ledger_json.category`, parsed defensively. Missing/blank JSON → no stamp.
 * Staging defects (`"[object Object]"` or non-string) fail closed. Other JSON
 * that does not parse → no stamp AND unparsed=true (counted as
 * `ledger_json_unparsed`, never rejected).
 */
export function readLedgerJsonCategory(json: string | null | undefined): { category: string | null; unparsed: boolean } {
  assertValidStagedLedgerJson(json);
  if (json == null || json.trim() === "") return { category: null, unparsed: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { category: null, unparsed: true };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { category: null, unparsed: false };
  const raw = (parsed as Record<string, unknown>).category;
  if (raw === undefined || raw === null) return { category: null, unparsed: false };
  const s = String(raw).trim();
  return { category: s.length > 0 ? s : null, unparsed: false };
}

/** Non-PII S1 charge plugin metadata extracted from `raw_ledger_ar.ledger_json`. */
export interface S1LedgerJsonPluginMetadata {
  typeId: string | null;
  uuid: string | null;
}

/**
 * `ledger_json.plugin`, parsed defensively for strictly non-PII discriminator
 * fields (`type_id`, `uuid`). Staging defects (`"[object Object]"` or
 * non-string) fail closed via `assertValidStagedLedgerJson`. Other JSON that
 * does not parse returns `{ plugin: null, unparsed: true }`.
 */
export function readLedgerJsonPlugin(
  json: string | null | undefined,
): { plugin: S1LedgerJsonPluginMetadata | null; unparsed: boolean } {
  assertValidStagedLedgerJson(json);
  if (json == null || json.trim() === "") return { plugin: null, unparsed: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { plugin: null, unparsed: true };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { plugin: null, unparsed: false };
  const rawPlugin = (parsed as Record<string, unknown>).plugin;
  if (!rawPlugin || typeof rawPlugin !== "object" || Array.isArray(rawPlugin)) {
    return { plugin: null, unparsed: false };
  }
  const obj = rawPlugin as Record<string, unknown>;
  const typeId = typeof obj.type_id === "string" && obj.type_id.trim() !== "" ? obj.type_id.trim() : null;
  const uuid = typeof obj.uuid === "string" && obj.uuid.trim() !== "" ? obj.uuid.trim() : null;
  if (typeId == null && uuid == null) return { plugin: null, unparsed: false };
  return { plugin: { typeId, uuid }, unparsed: false };
}

/**
 * S1 read rule for any A/R entry: 1. its own `ledger_json.category` stamp;
 * 2. else the referenced sirius_payment's category; 3. else uncategorized.
 */
export function resolveEntryCategory(stamp: string | null, paymentCategory: string | null): string | null {
  return stamp ?? paymentCategory ?? null;
}

/**
 * The category that decides an A/R row's ACCOUNT. A row referencing a payment
 * must sit on that payment's account, so a referenced payment's category wins
 * over a disagreeing stamp (counted as `category_conflict`). Without a
 * referenced payment, the read rule applies.
 */
export function accountCategoryForEntry(params: {
  stamp: string | null;
  referencesPayment: boolean;
  paymentCategory: string | null;
}): { category: string | null; conflict: boolean } {
  if (params.referencesPayment) {
    const conflict = params.stamp != null && params.stamp !== params.paymentCategory;
    return { category: params.paymentCategory, conflict };
  }
  return { category: params.stamp, conflict: false };
}

/** Fingerprint component of a referenced payment's statement fields. */
export function paymentStatementFingerprint(fields: S1PaymentStatementFields | null | undefined): string {
  if (!fields) return "none";
  return `m=${fields.month ?? ""};d=${fields.deferred ? 1 : 0};c=${fields.category ?? ""}`;
}
