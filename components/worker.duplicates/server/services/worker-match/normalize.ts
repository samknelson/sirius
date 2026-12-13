import { getTodayYmd, isValidYmd, parseYmdParts } from "@shared/utils/date";
import type { AltSsnKind } from "@shared/worker-identity";
import { WORKER_MATCH_CONFIG, type WorkerMatchConfig } from "./config";

/**
 * A1 — normalization of the three identity signals (name, SSN, DOB).
 *
 * Pure functions, no I/O. The same code produces both the incoming row's
 * identity and the stored index rows, so a token or SSN key can only ever
 * match when both sides were normalized identically.
 */

/** Raw identity as an upload row or a stored worker supplies it. */
export interface WorkerIdentityInput {
  given?: string | null;
  middle?: string | null;
  family?: string | null;
  /** Any further surname a source keeps separately (e.g. a maternal surname). */
  extraSurnames?: ReadonlyArray<string | null | undefined> | null;
  ssn?: string | null;
  /** ISO `YYYY-MM-DD` (a longer ISO timestamp is cut to its date part). */
  birthDate?: string | null;
  /**
   * Further names a stored worker is known by (contact_names aliases and
   * preferred name). Names are scored against the best of the legal name
   * and these. An incoming upload row never has any.
   */
  aliases?: ReadonlyArray<NameInput> | null;
  /**
   * SSN-shaped values held in the worker's system id types (Reported SSN
   * (unconfirmed), Incorrectly reported SSN, Previous SSN, Alternate Tax ID).
   */
  altSsns?: ReadonlyArray<{ kind: AltSsnKind; value: string; source?: string | null }> | null;
}

export interface NameInput {
  given?: string | null;
  middle?: string | null;
  family?: string | null;
}

/** The name half of a normalized identity: one legal name or one alias. */
export interface NormalizedName {
  /** Given-name tokens joined by a single space ("" when absent). */
  given: string;
  /** Family-name tokens (family + extra surnames) joined by a single space. */
  family: string;
  givenTokens: string[];
  familyTokens: string[];
  /** Every token from every name part, de-duplicated and sorted. */
  tokens: string[];
}

export interface NormalizedIdentity {
  /** Given-name tokens joined by a single space ("" when absent). */
  given: string;
  /** Family-name tokens (family + extra surnames) joined by a single space. */
  family: string;
  givenTokens: string[];
  familyTokens: string[];
  /** Every token from every name part, de-duplicated and sorted. */
  tokens: string[];
  /** Nine digits, or null when missing/invalid (never matched on). */
  ssn: string | null;
  /** `YYYY-MM-DD`, or null when missing/placeholder/future. */
  birthDate: string | null;
  /**
   * The SSN as nine digits even when it is not a valid SSN (an ITIN, area
   * 000/666), for exact lookups of system id values. Null when missing,
   * longer than nine digits, or a placeholder (one repeated digit,
   * 123456789) that many different people are reported under.
   */
  ssnDigits: string | null;
  /** Normalized aliases (legal name excluded); empty for an upload row. */
  aliases: NormalizedName[];
  /** System id values, digits only, nine long. */
  altSsns: Array<{ kind: AltSsnKind; value: string; source?: string | null }>;
}

/**
 * Split one name part into normalized tokens: lowercase, accents stripped
 * (NFD then combining marks removed), hyphens and apostrophes become spaces,
 * any other punctuation is dropped, whitespace collapsed, suffix tokens
 * (jr, sr, ii, …) removed.
 */
export function nameTokens(
  value: string | null | undefined,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): string[] {
  if (!value) return [];
  const cleaned = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-\u2010-\u2015'\u2018\u2019`]/g, " ")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];
  const suffixes = new Set(config.suffixTokens);
  return cleaned.split(" ").filter((t) => t && !suffixes.has(t));
}

/**
 * Digits only, left-padded to nine. Returns null — "missing, never match on
 * it" — for empty input, more than nine digits, a single repeated digit,
 * the configured junk values (123456789) and never-issued areas (000, 666,
 * 9xx).
 */
export function normalizeSsn(
  value: string | null | undefined,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length === 0 || digits.length > 9) return null;
  const ssn = digits.padStart(9, "0");
  if (/^(\d)\1{8}$/.test(ssn)) return null;
  if (config.invalidSsnValues.includes(ssn)) return null;
  if (config.invalidSsnPrefixes.some((p) => ssn.startsWith(p))) return null;
  return ssn;
}

/**
 * Digits only, left-padded to nine, WITHOUT the SSA validity rules: the form
 * system id values (ITINs, invalid SSNs as reported) are stored and looked
 * up in. Null for empty input, more than nine digits, and placeholders.
 */
export function ssnLookupDigits(
  value: string | null | undefined,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length === 0 || digits.length > 9) return null;
  const padded = digits.padStart(9, "0");
  return isPlaceholderSsn(padded, config) ? null : padded;
}

/**
 * One repeated digit (000000000, 999999999) or a configured junk value
 * (123456789): many different people get reported under these, so they are
 * never stored as, or matched through, a system id.
 */
export function isPlaceholderSsn(
  digits: string,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): boolean {
  return /^(\d)\1*$/.test(digits) || config.invalidSsnValues.includes(digits);
}

/**
 * ISO date or null. Any date before `placeholderBirthDateBefore` (1901-01-01)
 * and any date after `today` (site calendar day unless given) count as missing,
 * as does anything that is not a real calendar date.
 */
export function normalizeBirthDate(
  value: string | null | undefined,
  options: { today?: string; config?: WorkerMatchConfig } = {},
): string | null {
  if (!value) return null;
  const config = options.config ?? WORKER_MATCH_CONFIG;
  const ymd = value.trim().slice(0, 10);
  if (!isValidYmd(ymd)) return null;
  const { year, month, day } = parseYmdParts(ymd);
  if (month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  if (ymd < config.placeholderBirthDateBefore) return null;
  const today = options.today ?? getTodayYmd();
  if (ymd > today) return null;
  return ymd;
}

export function normalizeName(
  input: NameInput & { extraSurnames?: ReadonlyArray<string | null | undefined> | null },
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): NormalizedName {
  const givenTokens = nameTokens(input.given, config);
  const middleTokens = nameTokens(input.middle, config);
  const familyTokens = [
    ...nameTokens(input.family, config),
    ...(input.extraSurnames ?? []).flatMap((s) => nameTokens(s, config)),
  ];
  const tokens = Array.from(new Set([...givenTokens, ...middleTokens, ...familyTokens])).sort();
  return {
    given: givenTokens.join(" "),
    family: familyTokens.join(" "),
    givenTokens,
    familyTokens,
    tokens,
  };
}

export function normalizeIdentity(
  input: WorkerIdentityInput,
  options: { today?: string; config?: WorkerMatchConfig } = {},
): NormalizedIdentity {
  const config = options.config ?? WORKER_MATCH_CONFIG;
  const legal = normalizeName(input, config);
  const aliases = (input.aliases ?? [])
    .map((a) => normalizeName(a, config))
    .filter((a) => a.tokens.length > 0);
  const altSsns: Array<{ kind: AltSsnKind; value: string; source?: string | null }> = [];
  for (const alt of input.altSsns ?? []) {
    const value = ssnLookupDigits(alt.value, config);
    if (value) altSsns.push({ kind: alt.kind, value, ...(alt.source ? { source: alt.source } : {}) });
  }
  return {
    ...legal,
    ssn: normalizeSsn(input.ssn, config),
    birthDate: normalizeBirthDate(input.birthDate, { today: options.today, config }),
    ssnDigits: ssnLookupDigits(input.ssn, config),
    aliases,
    altSsns,
  };
}

/** Legal-name and alias tokens together: what the name index stores. */
export function identityIndexTokens(identity: NormalizedIdentity): string[] {
  const all = new Set(identity.tokens);
  for (const alias of identity.aliases) for (const t of alias.tokens) all.add(t);
  return Array.from(all).sort();
}

/**
 * The nine "SSN with position k removed" keys of a normalized SSN. Two SSNs
 * that differ in exactly one position share the key for that position, so
 * an equality lookup on these keys finds every one-digit-off SSN. The
 * position is part of the key so different positions never collide.
 */
export function ssnBlockingKeys(ssn: string | null): string[] {
  if (!ssn) return [];
  const keys: string[] = [];
  for (let k = 0; k < 9; k++) {
    keys.push(`${k}:${ssn.slice(0, k)}${ssn.slice(k + 1)}`);
  }
  return keys;
}

/** Tokens long enough to be stored in, and looked up through, the name block. */
export function indexableNameTokens(
  tokens: readonly string[],
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): string[] {
  return tokens.filter((t) => t.length >= config.minBlockingTokenLength);
}
