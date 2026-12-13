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
import type { NormalizedIdentity, NormalizedName } from "./normalize";
import { EMPLOYER_SSN_CHANGE_REPORT_SOURCE, SYSTEM_WORKER_ID_TYPE_BY_KIND, type AltSsnKind } from "@shared/worker-identity";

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
 *
 * System id hits (v2 spec, section 7): when the incoming SSN equals one of
 * the worker's system id values rather than its actual SSN, the SSN level is
 * `exact` and `ssnSource` names the id kind. A Reported SSN (unconfirmed)
 * hit scores `strong` (still waiting for staff); an Incorrectly reported
 * SSN, Previous SSN or Alternate Tax ID hit scores `same_worker` (attach
 * automatically, no flag), whatever the name and DOB say.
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
  /** Which of the worker's numbers the SSN level was measured against. */
  ssnSource: "actual" | AltSsnKind;
  /** Origin of the matched system id (e.g. "employer_ssn_change_report"), when known. */
  ssnSourceOrigin?: string | null;
  /** Whether the best name level came from the legal name or an alias. */
  nameSource: "legal" | "alias";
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
  const { level: name, source: nameSource } = bestNameLevel(incoming, existing, config);
  const actualCmp = compareSsns(incoming.ssn, existing.ssn);
  const dob = compareBirthDates(incoming.birthDate, existing.birthDate);

  const alt = actualCmp.level === "exact" ? undefined : altSsnHit(incoming, existing);
  if (alt) {
    const type = SYSTEM_WORKER_ID_TYPE_BY_KIND[alt.kind];
    const employerReportedChange = alt.kind === "reported_unconfirmed" && alt.source === EMPLOYER_SSN_CHANGE_REPORT_SOURCE;
    const level: WorkerMatchLevel = type.matchesAs === "strong" && !employerReportedChange ? "strong" : "same_worker";
    const line = `${NAME_PHRASE[name]}, ${DOB_PHRASE[dob]}, same SSN as an SSN reported earlier for this worker`;
    const staff = [
      `${NAME_PHRASE[name]}, ${DOB_PHRASE[dob]}, SSN matches this worker's ${type.name}`,
      level === "strong"
        ? "Waiting for staff to confirm which SSN is right"
        : employerReportedChange
          ? "Matched automatically through an employer-reported SSN change"
          : "Matched automatically through the worker's alternate ID",
    ];
    return {
      level, name, ssn: "exact", dob, ssnPositions: [], ssnSource: alt.kind, ssnSourceOrigin: alt.source ?? null, nameSource,
      reasons: { staff, employer: [line] },
    };
  }

  const level = classifyMatch(name, actualCmp.level, dob);
  const line = headline(name, actualCmp.level, dob);
  const staff = [line];
  if (nameSource === "alias" && name !== "none") staff.push("Name compared with a name this worker is also known by");
  const ssnDetail = staffSsnDetail(actualCmp.level, actualCmp.positions, incoming.ssn, existing.ssn);
  if (ssnDetail && level !== "none") staff.push(ssnDetail);
  if (level === "same_worker") staff.push("Same SSN and name: this is the existing worker, not a new one");

  return {
    level,
    name,
    ssn: actualCmp.level,
    dob,
    ssnPositions: actualCmp.positions,
    ssnSource: "actual",
    nameSource,
    reasons: { staff, employer: [line] },
  };
}

/** The best name level against the legal name and every alias. */
export function bestNameLevel(
  incoming: NormalizedName,
  existing: NormalizedIdentity,
  config: WorkerMatchConfig = WORKER_MATCH_CONFIG,
): { level: NameLevel; source: "legal" | "alias" } {
  let level = compareNames(incoming, existing, config);
  let source: "legal" | "alias" = "legal";
  for (const alias of existing.aliases) {
    if (level === NAME_LEVEL_ORDER[0]) break;
    const candidate = compareNames(incoming, alias, config);
    if (NAME_LEVEL_ORDER.indexOf(candidate) < NAME_LEVEL_ORDER.indexOf(level)) {
      level = candidate;
      source = "alias";
    }
  }
  return { level, source };
}

/** The system id entry whose value equals the incoming SSN digits, if any. */
function altSsnHit(
  incoming: NormalizedIdentity,
  existing: NormalizedIdentity,
): { kind: AltSsnKind; source?: string | null } | undefined {
  if (!incoming.ssnDigits || existing.altSsns.length === 0) return undefined;
  // Several kinds can hold the same value only on different workers (unique
  // on type+value); on one worker prefer the "attach" kinds (or an employer
  // SSN-change report).
  const hits = existing.altSsns.filter((a) => a.value === incoming.ssnDigits);
  if (hits.length === 0) return undefined;
  return hits.find((h) => SYSTEM_WORKER_ID_TYPE_BY_KIND[h.kind].matchesAs === "attach")
    ?? hits.find((h) => h.kind === "reported_unconfirmed" && h.source === EMPLOYER_SSN_CHANGE_REPORT_SOURCE)
    ?? hits[0];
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
