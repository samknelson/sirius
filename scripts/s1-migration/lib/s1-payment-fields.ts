/**
 * S1 statement month, "Defer to S2" flag and payment category — the ONE place
 * their read rules live (T19 payments, T18 ledger and balance parity all use
 * this module). Ported from the spec of S1 `samknelson/grievance@06ce5aa4`
 * (`sirius_ledger.statement_month.inc`, `sirius_ledger.payment_category.inc`).
 *
 * Pure: no database, no clock, no time zone.
 */
import { parseUtcInstant, scalarOf } from "./loader-utils";
import { MIGRATION_SYSTEM_TIME_ZONE } from "./timezone-pin";

export const STATEMENT_MONTH_FIELD = "field_sirius_statement_month";
export const STATEMENT_DEFER_FIELD = "field_sirius_statement_defer";
export const PAYMENT_CATEGORY_FIELD = "field_sirius_payment_category";
export const PAYMENT_CREATED_FIELD = "field_sirius_datetime_created";

/**
 * First month (`YYYY-MM`) in which S1 stamped `ledger_json.category =
 * 'domestic_partnership'` on DP charges. Historical pre-2026-11 S1 DP payments
 * already carried `field_sirius_payment_category = 'domestic_partnership'`
 * while their matching charges remained uncategorized on Employee Contributions;
 * keeping pre-cutoff DP payments (and their referencing AR allocations) on
 * Employee Contributions preserves both accounts' balances without synthetic
 * adjustments (operator ruling, Dec 2026).
 */
export const DP_PAYMENT_ROUTING_CUTOFF_MONTH = "2026-11";

const LA_YMD = new Intl.DateTimeFormat("en-CA", {
  timeZone: MIGRATION_SYSTEM_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** S1 UTC site-datetime field → America/Los_Angeles calendar month ("YYYY-MM"). */
export function laMonthOfUtcInstant(raw: unknown): string | null {
  const value = scalarOf(raw);
  if (value === undefined || value === null) return null;
  const d = parseUtcInstant(String(value));
  return d ? LA_YMD.format(d).slice(0, 7) : null;
}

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
  /**
   * Effective calendar month ("YYYY-MM") for account-routing cutoffs: valid
   * `field_sirius_statement_month` when set, else the LA calendar month of
   * `field_sirius_datetime_created`, or null when neither is present/valid.
   */
  effectiveMonth: string | null;
}

/** Read the statement, category and created-date fields from a staged sirius_payment payload. */
export function readPaymentStatementFields(fields: Record<string, unknown>): S1PaymentStatementFields {
  const { month, invalid } = parseStatementMonth(fields[STATEMENT_MONTH_FIELD]);
  const deferFlag = trimmedString(fields[STATEMENT_DEFER_FIELD]) === "Yes";
  return {
    month,
    deferred: month == null && deferFlag,
    monthInvalid: invalid,
    category: trimmedString(fields[PAYMENT_CATEGORY_FIELD]),
    effectiveMonth: month ?? laMonthOfUtcInstant(fields[PAYMENT_CREATED_FIELD]),
  };
}

/**
 * Effective account-routing category for a payment (or an A/R row referencing
 * that payment). Pre-2026-11 `domestic_partnership` payments stay on
 * `ee_contribution` alongside their uncategorized pre-2026-11 DP charges;
 * 2026-11+ DP payments route to `domestic_partnership`. Other categories are
 * unaffected.
 */
export function routingCategoryForPayment(
  category: string | null,
  effectiveMonth: string | null | undefined,
): { category: string | null; heldOnEeByCutoff: boolean } {
  if (
    category === "domestic_partnership" &&
    effectiveMonth != null &&
    effectiveMonth < DP_PAYMENT_ROUTING_CUTOFF_MONTH
  ) {
    return { category: "ee_contribution", heldOnEeByCutoff: true };
  }
  return { category, heldOnEeByCutoff: false };
}

/**
 * `ledger_json.category`, parsed defensively. Missing/blank JSON → no stamp.
 * JSON that does not parse → no stamp AND unparsed=true (counted as
 * `ledger_json_unparsed`, never rejected).
 */
export function readLedgerJsonCategory(json: string | null | undefined): { category: string | null; unparsed: boolean } {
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

/**
 * S1 read rule for any A/R entry: 1. its own `ledger_json.category` stamp;
 * 2. else the referenced sirius_payment's category; 3. else uncategorized.
 */
export function resolveEntryCategory(stamp: string | null, paymentCategory: string | null): string | null {
  return stamp ?? paymentCategory ?? null;
}

/**
 * The category that decides an A/R row's ACCOUNT. A row referencing a payment
 * must sit on that payment's account, so a referenced payment's category (with
 * the DP payment cutoff applied) wins over a disagreeing stamp (counted as
 * `category_conflict`). Without a referenced payment, the read rule applies.
 */
export function accountCategoryForEntry(params: {
  stamp: string | null;
  referencesPayment: boolean;
  paymentCategory: string | null;
  paymentEffectiveMonth?: string | null;
}): { category: string | null; conflict: boolean; heldOnEeByCutoff: boolean } {
  if (params.referencesPayment) {
    const conflict = params.stamp != null && params.stamp !== params.paymentCategory;
    const routed = routingCategoryForPayment(params.paymentCategory, params.paymentEffectiveMonth);
    return { category: routed.category, conflict, heldOnEeByCutoff: routed.heldOnEeByCutoff };
  }
  return { category: params.stamp, conflict: false, heldOnEeByCutoff: false };
}

/** Fingerprint component of a referenced payment's statement fields. */
export function paymentStatementFingerprint(fields: S1PaymentStatementFields | null | undefined): string {
  if (!fields) return "none";
  return `m=${fields.month ?? ""};d=${fields.deferred ? 1 : 0};c=${fields.category ?? ""};em=${fields.effectiveMonth ?? ""}`;
}
