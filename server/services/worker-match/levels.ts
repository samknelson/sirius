import { WORKER_MATCH_CONFIG, type WorkerMatchConfig } from "./config";
import type { NormalizedIdentity } from "./normalize";

/**
 * A2–A4 — how closely one signal agrees between an incoming identity (U)
 * and an existing worker (W). Each comparator returns the best level that
 * applies. Inputs are NORMALIZED identities (see normalize.ts).
 */

export type NameLevel = "exact" | "swapped" | "subset" | "initial" | "close" | "none";
export type SsnLevel = "exact" | "one_digit" | "transposed" | "different" | "missing";
export type DobLevel = "exact" | "day_month_swapped" | "one_digit" | "different" | "missing";

/** Name levels from strongest to weakest — the order results are ranked in. */
export const NAME_LEVEL_ORDER: readonly NameLevel[] = ["exact", "swapped", "subset", "initial", "close", "none"];

// ---------------------------------------------------------------------------
// String similarity
// ---------------------------------------------------------------------------

/** Levenshtein distance (insert / delete / substitute, each cost 1). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Jaro-Winkler similarity in [0, 1]. */
export function jaroWinkler(
  a: string,
  b: string,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): number {
  if (a === b) return a.length ? 1 : 0;
  if (!a.length || !b.length) return 0;
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatched = new Array<boolean>(a.length).fill(false);
  const bMatched = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - window);
    const hi = Math.min(b.length - 1, i + window);
    for (let j = lo; j <= hi; j++) {
      if (bMatched[j] || a[i] !== b[j]) continue;
      aMatched[i] = true;
      bMatched[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;
  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatched[i]) continue;
    while (!bMatched[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }
  const m = matches;
  const jaro = (m / a.length + m / b.length + (m - transpositions / 2) / m) / 3;
  let prefix = 0;
  const maxPrefix = Math.min(config.jaroWinklerMaxPrefix, a.length, b.length);
  while (prefix < maxPrefix && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * config.jaroWinklerPrefixScale * (1 - jaro);
}

/** Two tokens are "close": Jaro-Winkler at the cutoff, or within the edit distance. */
export function tokensClose(
  a: string,
  b: string,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): boolean {
  if (a === b) return true;
  if (jaroWinkler(a, b, config) >= config.jaroWinklerMin) return true;
  const long = Math.min(a.length, b.length) >= config.longTokenMinLength;
  const maxDistance = long ? config.maxEditDistanceLongToken : config.maxEditDistance;
  return editDistance(a, b) <= maxDistance;
}

/**
 * Can every token of `small` be paired with a DISTINCT token of `large` so
 * that each pair is close? A tiny bipartite matching by backtracking — name
 * token sets hold a handful of tokens, so this is cheap.
 */
function allTokensPairClose(
  small: readonly string[],
  large: readonly string[],
  config: WorkerMatchConfig,
): boolean {
  const close = small.map((s) => large.map((l) => tokensClose(s, l, config)));
  const used = new Array<boolean>(large.length).fill(false);
  const assign = (i: number): boolean => {
    if (i === small.length) return true;
    for (let j = 0; j < large.length; j++) {
      if (used[j] || !close[i][j]) continue;
      used[j] = true;
      if (assign(i + 1)) return true;
      used[j] = false;
    }
    return false;
  };
  return assign(0);
}

// ---------------------------------------------------------------------------
// A2 — name
// ---------------------------------------------------------------------------

export function compareNames(
  u: NormalizedIdentity,
  w: NormalizedIdentity,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): NameLevel {
  if (u.tokens.length === 0 || w.tokens.length === 0) return "none";

  // exact: given = given and family = family.
  if (u.given && u.family && u.given === w.given && u.family === w.family) return "exact";

  // swapped: given/family crossed, or the same token set in any order.
  if (u.given && u.family && u.given === w.family && u.family === w.given) return "swapped";
  const uSet = new Set(u.tokens);
  const wSet = new Set(w.tokens);
  if (uSet.size === wSet.size && u.tokens.every((t) => wSet.has(t))) return "swapped";

  // subset: the smaller set (at least N tokens) lies wholly inside the larger.
  const [small, large] = u.tokens.length <= w.tokens.length ? [u.tokens, w.tokens] : [w.tokens, u.tokens];
  const largeSet = new Set(large);
  if (small.length >= config.minTokensForPartialMatch && small.every((t) => largeSet.has(t))) {
    return "subset";
  }

  // initial: same family, one given is a lone letter equal to the other's first letter.
  if (u.family && u.family === w.family) {
    const ug = u.givenTokens[0] ?? "";
    const wg = w.givenTokens[0] ?? "";
    if (ug && wg && ((ug.length === 1 && wg.startsWith(ug)) || (wg.length === 1 && ug.startsWith(wg)))) {
      return "initial";
    }
  }

  // close: every token of the smaller set pairs with a close token of the larger.
  if (small.length >= config.minTokensForPartialMatch && allTokensPairClose(small, large, config)) {
    return "close";
  }

  return "none";
}

// ---------------------------------------------------------------------------
// A3 — SSN
// ---------------------------------------------------------------------------

export interface SsnComparison {
  level: SsnLevel;
  /** 0-based positions that differ (one for one_digit, two for transposed). */
  positions: number[];
}

export function compareSsns(u: string | null, w: string | null): SsnComparison {
  if (!u || !w) return { level: "missing", positions: [] };
  if (u === w) return { level: "exact", positions: [] };
  const diffs: number[] = [];
  for (let i = 0; i < 9; i++) if (u[i] !== w[i]) diffs.push(i);
  if (diffs.length === 1) return { level: "one_digit", positions: diffs };
  if (
    diffs.length === 2 &&
    diffs[1] === diffs[0] + 1 &&
    u[diffs[0]] === w[diffs[1]] &&
    u[diffs[1]] === w[diffs[0]]
  ) {
    return { level: "transposed", positions: diffs };
  }
  return { level: "different", positions: diffs };
}

// ---------------------------------------------------------------------------
// A4 — DOB
// ---------------------------------------------------------------------------

export function compareBirthDates(u: string | null, w: string | null): DobLevel {
  if (!u || !w) return "missing";
  if (u === w) return "exact";
  const [uy, um, ud] = u.split("-");
  const [wy, wm, wd] = w.split("-");
  if (uy === wy && um === wd && ud === wm && Number(um) <= 12 && Number(ud) <= 12) {
    return "day_month_swapped";
  }
  const a = `${uy}${um}${ud}`;
  const b = `${wy}${wm}${wd}`;
  let diffs = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diffs++;
  return diffs === 1 ? "one_digit" : "different";
}
