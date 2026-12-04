import { getTodayYmd, isValidYmd, parseYmdParts } from "@shared/utils/date";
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
 * ISO date or null. The configured placeholder dates (1900-01-01) and any
 * date after `today` (site calendar day unless given) count as missing, as
 * does anything that is not a real calendar date.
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
  if (config.placeholderBirthDates.includes(ymd)) return null;
  const today = options.today ?? getTodayYmd();
  if (ymd > today) return null;
  return ymd;
}

export function normalizeIdentity(
  input: WorkerIdentityInput,
  options: { today?: string; config?: WorkerMatchConfig } = {},
): NormalizedIdentity {
  const config = options.config ?? WORKER_MATCH_CONFIG;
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
    ssn: normalizeSsn(input.ssn, config),
    birthDate: normalizeBirthDate(input.birthDate, { today: options.today, config }),
  };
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
