import { WORKER_MATCH_CONFIG, type WorkerMatchConfig } from "./config";
import {
  NAME_LEVEL_ORDER,
  compareBirthDates,
  compareNames,
  compareSsns,
  type DobLevel,
  type NameLevel,
  type SsnLevel,
} from "./levels";
import type { NormalizedIdentity } from "./normalize";

/**
 * A5 — combine the three levels into one outcome, with plain-language
 * reasons.
 *
 *   same_worker — exact/swapped name AND exact SSN: the same person already
 *                 on file. Not a new-worker case (the existing SSN lookup
 *                 handles it); reported so callers never treat it as a
 *                 possible duplicate.
 *   strong      — blocks creating a new worker until someone decides.
 *   medium      — shown for review, does not block.
 *   none        — not flagged.
 */
export type WorkerMatchLevel = "same_worker" | "strong" | "medium" | "none";

/** Outcomes from most to least significant — the order results are ranked in. */
export const MATCH_LEVEL_ORDER: readonly WorkerMatchLevel[] = ["same_worker", "strong", "medium", "none"];

export interface WorkerMatchReasons {
  /**
   * For staff. May name the existing worker's SSN last 4 and which digit
   * position differs; never a full SSN.
   */
  staff: string[];
  /**
   * Employer-safe. Describes HOW the records agree without any value from
   * the other worker — no name, no SSN digits, no date of birth.
   */
  employer: string[];
}

export interface WorkerMatchScore {
  level: WorkerMatchLevel;
  name: NameLevel;
  ssn: SsnLevel;
  dob: DobLevel;
  /** 0-based SSN positions that differ (for one_digit / transposed). */
  ssnPositions: number[];
  reasons: WorkerMatchReasons;
}

const NAME_EXACTISH: readonly NameLevel[] = ["exact", "swapped"];
const SSN_NEAR: readonly SsnLevel[] = ["one_digit", "transposed"];
const SSN_ABSENT_OR_DIFFERENT: readonly SsnLevel[] = ["different", "missing"];

/** The A5 table, top to bottom; the first matching row wins. */
export function classifyMatch(name: NameLevel, ssn: SsnLevel, dob: DobLevel): WorkerMatchLevel {
  const exactish = NAME_EXACTISH.includes(name);
  const near = SSN_NEAR.includes(ssn);
  if (exactish && ssn === "exact") return "same_worker";
  if ((exactish || name === "subset") && SSN_ABSENT_OR_DIFFERENT.includes(ssn) && dob === "exact") return "strong";
  if (exactish && near && dob !== "different") return "strong";
  if (exactish && near && dob === "different") return "medium";
  if ((name === "initial" || name === "close") && SSN_ABSENT_OR_DIFFERENT.includes(ssn) && dob === "exact") return "medium";
  if ((name === "subset" || name === "initial" || name === "close") && near && (dob === "exact" || dob === "missing")) return "strong";
  if (exactish && ssn === "different" && (dob === "day_month_swapped" || dob === "one_digit")) return "medium";
  if (name === "none" && near && dob === "exact") return "medium";
  return "none";
}

const NAME_PHRASE: Record<NameLevel, string> = {
  exact: "Same name",
  swapped: "Same name with first and last name swapped",
  subset: "One name contains the other (extra or missing name part)",
  initial: "Same last name and matching first initial",
  close: "Similar name (likely a spelling difference)",
  none: "Different name",
};

const DOB_PHRASE: Record<DobLevel, string> = {
  exact: "same date of birth",
  day_month_swapped: "date of birth with day and month swapped",
  one_digit: "date of birth differs by one digit",
  different: "different date of birth",
  missing: "date of birth missing on one record",
};

const SSN_PHRASE: Record<SsnLevel, string> = {
  exact: "same SSN",
  one_digit: "SSN differs by one digit",
  transposed: "SSN has two neighbouring digits swapped",
  different: "different SSN",
  missing: "SSN missing on one record",
};

const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "last"];

/** Staff-only SSN detail: last 4 of the existing worker plus the differing position. */
function staffSsnDetail(level: SsnLevel, positions: number[], incoming: string | null, existing: string | null): string | null {
  if (!existing) return null;
  const last4 = existing.slice(-4);
  if (level === "one_digit" && incoming) {
    const p = positions[0];
    // Digit values are shown only inside the last 4, which staff may see.
    const values = p >= 5 ? ` ${incoming[p]} vs ${existing[p]}` : "";
    return `SSN differs by one digit (${ORDINAL[p]} digit${values}); existing worker's SSN ends ${last4}`;
  }
  if (level === "transposed") {
    return `SSN has the ${ORDINAL[positions[0]]} and ${ORDINAL[positions[1]]} digits swapped; existing worker's SSN ends ${last4}`;
  }
  if (level === "different") return `Existing worker's SSN ends ${last4}`;
  return null;
}

function headline(name: NameLevel, ssn: SsnLevel, dob: DobLevel): string {
  const parts = [NAME_PHRASE[name], DOB_PHRASE[dob], SSN_PHRASE[ssn]].join(", ");
  return name === "none" && SSN_NEAR.includes(ssn) ? `${parts} (possible name change, e.g. a married name)` : parts;
}

/**
 * Score an incoming identity against one existing worker. Both sides must be
 * normalized with normalizeIdentity first.
 */
export function scoreWorkerMatch(
  incoming: NormalizedIdentity,
  existing: NormalizedIdentity,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): WorkerMatchScore {
  const name = compareNames(incoming, existing, config);
  const ssnCmp = compareSsns(incoming.ssn, existing.ssn);
  const dob = compareBirthDates(incoming.birthDate, existing.birthDate);
  const level = classifyMatch(name, ssnCmp.level, dob);

  const line = headline(name, ssnCmp.level, dob);
  const staff = [line];
  const ssnDetail = staffSsnDetail(ssnCmp.level, ssnCmp.positions, incoming.ssn, existing.ssn);
  if (ssnDetail && level !== "none") staff.push(ssnDetail);
  if (level === "same_worker") staff.push("Same SSN and name: this is the existing worker, not a new one");

  return {
    level,
    name,
    ssn: ssnCmp.level,
    dob,
    ssnPositions: ssnCmp.positions,
    reasons: { staff, employer: [line] },
  };
}

/** Sort comparator: outcome first, then name level (strongest first). */
export function compareMatchScores(a: WorkerMatchScore, b: WorkerMatchScore): number {
  const byLevel = MATCH_LEVEL_ORDER.indexOf(a.level) - MATCH_LEVEL_ORDER.indexOf(b.level);
  if (byLevel !== 0) return byLevel;
  return NAME_LEVEL_ORDER.indexOf(a.name) - NAME_LEVEL_ORDER.indexOf(b.name);
}

/** Canonical (a < b) ordering of a worker pair, as worker_not_duplicate stores it. */
export function orderedWorkerPair(x: string, y: string): [string, string] {
  if (x === y) throw new Error("A worker cannot be paired with itself");
  return x < y ? [x, y] : [y, x];
}
