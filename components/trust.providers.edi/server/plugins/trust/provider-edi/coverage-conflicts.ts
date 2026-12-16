import { createHash } from "node:crypto";
import type {
  EdiStaleMaintenanceSummary,
  EdiCoverageEntry, EdiCoverageEntryReason, EdiCoverageExclusionReason,
  EdiCoverageInvalidatedChoice, EdiCoverageRule, EdiCoverageSourceChoice,
} from "../../../../shared/edi-coverage-choices";
import { isEdiCobra, type SegmentCoverage } from "./coverage-segments";
import { monthEnd, monthIndex, monthStart } from "./termination-policy";
import type { SegmentStart } from "./coverage-starts";
import type { CoverageBudget } from "./coverage-budget";

/**
 * The conflict rule for carrier feeds. Pure: no database, no settings read.
 *
 * A conflict is more than one coverage record for the same person, benefit and
 * month with a different subscriber/dependent source or COBRA classification.
 * Source coverage records are never changed; a feed only decides what it reads.
 */
export type EvidenceRow = SegmentCoverage & {
  employerSiriusId: string | null;
  migrationShell?: boolean;
};
export interface EvidenceRelation {
  id: string; worker1: string; worker2: string;
  startYmd: string | null; endYmd: string | null;
  relationType?: string | null; dataFingerprint?: string | null;
}

export const coverageKey = (r: Pick<SegmentCoverage, "workerId" | "benefitId" | "year" | "month">) =>
  `${r.workerId}|${r.benefitId}|${r.year}-${String(r.month).padStart(2, "0")}`;

const classOf = (r: SegmentCoverage) => `${r.sourceRelationId ?? ""}|${isEdiCobra(r.employerSiriusId)}`;
export function competingSources(rows: readonly SegmentCoverage[]): boolean {
  return new Set(rows.map(classOf)).size > 1;
}

/** Run-scoped administrator choice input evaluated against competing candidates. */
export interface CoverageSourceChoiceInput {
  key: string;
  candidateDigest: string;
  chosenRecordId: string;
  chosenBy: string;
  chosenAt: string;
  note: string | null;
  /** Optional display metadata carried from the saved choice for stale-choice reporting. */
  workerId?: string;
  personLabel?: string;
  benefitId?: string;
  benefitLabel?: string;
  month?: string;
}

/** Canonical digest of the exact competing candidate records for one person-benefit-month. */
export function candidateEvidenceDigest(rows: readonly EvidenceRow[]): string {
  const first = rows[0];
  const month = first ? monthStart(monthIndex(first.year, first.month)).slice(0, 7) : "";
  return evidenceHash({
    workerId: first?.workerId ?? "",
    benefitId: first?.benefitId ?? "",
    month,
    records: [...rows].sort((a, b) => a.id.localeCompare(b.id)).map(r => ({
      id: r.id,
      employerId: r.employerId,
      employerSiriusId: r.employerSiriusId ?? null,
      sourceRelationId: r.sourceRelationId ?? null,
    })),
  });
}

export interface AppliedChoiceGroup {
  choice: CoverageSourceChoiceInput;
  reason: EdiCoverageExclusionReason;
  rows: EvidenceRow[];
}

export interface InvalidatedChoiceRecord {
  choice: CoverageSourceChoiceInput;
  reason: string;
}

export function matchValidChoice(
  group: readonly EvidenceRow[],
  choices: ReadonlyMap<string, CoverageSourceChoiceInput> | undefined,
): { choice: CoverageSourceChoiceInput; chosen: EvidenceRow } | { stale: CoverageSourceChoiceInput } | null {
  if (!choices?.size || !group.length) return null;
  const choice = choices.get(coverageKey(group[0]));
  if (!choice) return null;
  if (candidateEvidenceDigest(group) !== choice.candidateDigest) return { stale: choice };
  const chosen = group.find(r => r.id === choice.chosenRecordId);
  if (!chosen) return { stale: choice };
  return { choice, chosen };
}

/** Family identity only. Eligibility plugins, not relationship dates, grant coverage. */
export function relationCoversMonth(relation: EvidenceRelation | undefined, row: SegmentCoverage): relation is EvidenceRelation {
  return !!relation && relation.worker2 === row.workerId && relation.worker1 !== row.workerId;
}

/** Every record of one person, benefit and month that a feed leaves out, and why. */
export interface ExcludedGroup {
  reason: EdiCoverageEntryReason;
  rows: EvidenceRow[];
  /** Non-conflict exclusions (migration shells and dependents cascaded from them) stay excluded even under refuse-conflicting. */
  alwaysExclude?: boolean;
}
/**
 * Never excluded, with the temporary rule on or off: a dependent whose
 * subscriber holds no coverage of their own is not a conflict, and leaving the
 * dependent out would extend the temporary rule to a different data problem.
 */
export interface RefusedGroup {
  reason: EdiCoverageEntryReason | "subscriber-missing";
  rows: EvidenceRow[];
}

/**
 * The months a file uses directly: every candidate of an unresolved conflicting
 * month goes, then every dependent whose subscriber's month went with it (or
 * whose subscriber was resolved to a dependent record instead of own coverage).
 * A valid run-scoped choice keeps only the chosen record, excludes competing
 * candidates, and restores dependents when the subscriber's own coverage is chosen.
 */
export function applyConflictRule(
  rows: readonly EvidenceRow[],
  relations: ReadonlyMap<string, EvidenceRelation>,
  choices?: ReadonlyMap<string, CoverageSourceChoiceInput>,
): {
  excludedIds: Set<string>;
  groups: ExcludedGroup[];
  refused: RefusedGroup[];
  appliedChoices: AppliedChoiceGroup[];
  resolvedAnchorIds: Set<string>;
  invalidatedChoices: InvalidatedChoiceRecord[];
} {
  const months = new Map<string, EvidenceRow[]>();
  for (const row of rows) {
    const key = coverageKey(row);
    const group = months.get(key);
    if (group) group.push(row); else months.set(key, [row]);
  }
  const excludedIds = new Set<string>();
  const groups: ExcludedGroup[] = [];
  const refused: RefusedGroup[] = [];
  const appliedChoices: AppliedChoiceGroup[] = [];
  const resolvedAnchorIds = new Set<string>();
  const invalidatedChoices: InvalidatedChoiceRecord[] = [];
  const sorted = (group: EvidenceRow[]) => [...group].sort((a, b) => a.id.localeCompare(b.id));
  const exclude = (reason: EdiCoverageExclusionReason, group: EvidenceRow[], alwaysExclude = false) => {
    for (const row of group) excludedIds.add(row.id);
    groups.push(alwaysExclude ? { reason, rows: sorted(group), alwaysExclude: true } : { reason, rows: sorted(group) });
  };
  const shellKeys = new Set<string>();
  for (const [key, group] of months) {
    if (group.some(r => r.migrationShell === true)) {
      shellKeys.add(key);
      exclude("no-s1-worker", group, true);
    }
  }
  const conflicted = new Set<string>();
  const resolved = new Map<string, EvidenceRow>();
  for (const [key, group] of months) {
    if (shellKeys.has(key)) continue;
    if (competingSources(group)) {
      const matched = matchValidChoice(group, choices);
      if (matched && "chosen" in matched) {
        resolved.set(key, matched.chosen);
        resolvedAnchorIds.add(matched.chosen.id);
        for (const row of group) if (row.id !== matched.chosen.id) excludedIds.add(row.id);
        appliedChoices.push({ choice: matched.choice, reason: "conflicting-coverage", rows: sorted(group) });
      } else {
        if (matched && "stale" in matched) {
          invalidatedChoices.push({
            choice: matched.stale,
            reason: "Underlying coverage records changed since this choice was saved.",
          });
        }
        conflicted.add(key);
        exclude("conflicting-coverage", group);
      }
    }
  }
  for (const [key, group] of months) {
    if (shellKeys.has(key) || conflicted.has(key)) continue;
    const activeGroup = resolved.has(key) ? [resolved.get(key)!] : group;
    const row = activeGroup[0];
    if (!row.sourceRelationId) continue;
    const relation = relations.get(row.sourceRelationId);
    if (!relationCoversMonth(relation, row)) { refused.push({ reason: "subscriber-missing", rows: sorted(activeGroup) }); continue; }
    const parent = coverageKey({ ...row, workerId: relation.worker1 });
    if (shellKeys.has(parent)) {
      exclude("subscriber-excluded", activeGroup, true);
    } else if (conflicted.has(parent)) {
      exclude("subscriber-excluded", activeGroup);
    } else if (resolved.has(parent)) {
      const parentChosen = resolved.get(parent)!;
      if (!parentChosen.sourceRelationId) {
        // Subscriber's own coverage was chosen: unblock this dependent's maintained span.
        for (const depRow of activeGroup) resolvedAnchorIds.add(depRow.id);
      } else {
        // Subscriber was resolved to a dependent record instead of own coverage: dependent stays excluded.
        exclude("subscriber-excluded", activeGroup);
      }
    } else if (!(months.get(parent) ?? []).some(r => !r.sourceRelationId)) {
      refused.push({ reason: "subscriber-missing", rows: sorted(activeGroup) });
    }
  }
  return { excludedIds, groups, refused, appliedChoices, resolvedAnchorIds, invalidatedChoices };
}

const describeRow = (r: EvidenceRow) =>
  `WMB ${r.id} (employer ${r.employerId}, Sirius ID ${r.employerSiriusId ?? "none"}, ${isEdiCobra(r.employerSiriusId) ? "COBRA" : "non-COBRA"}, ${r.sourceRelationId ? `dependent via relation ${r.sourceRelationId}` : "subscriber"})`;
const REFUSAL: Record<RefusedGroup["reason"], string> = {
  "no-s1-worker": "coverage on a migration placeholder worker with no S1 worker record",
  "conflicting-coverage": "conflicting coverage",
  "subscriber-excluded": "dependent of a subscriber with conflicting coverage",
  "subscriber-missing": "dependent whose family relationship or subscriber coverage is missing for the month (standalone subscriber coverage cannot be invented)",
  "termination-conflict": "ended coverage with a conflicting last covered month",
  "termination-subscriber-excluded": "ended dependent whose subscriber has conflicting coverage",
  "family-member-conflict": "family member of an ended subscriber with conflicting coverage in the last covered month",
  "supplemental-conflict": "conflicting supplemental coverage",
  "in-run-conflict": "conflicting coverage earlier in the current coverage run",
};

/** Name the records and exclude nothing. */
export function correctionRequired(groups: readonly RefusedGroup[]): Error {
  const shown = groups.slice(0, 20).map(({ reason, rows }) => {
    const first = rows[0];
    return `${REFUSAL[reason]} for person ${first.workerId}, benefit ${first.benefitId}, coverage month ${monthStart(monthIndex(first.year, first.month)).slice(0, 7)}: ${rows.map(describeRow).join("; ")}`;
  });
  return new Error(`Correction required: ${groups.length} person-month(s) this file uses cannot be reported. ${shown.join(". ")}${groups.length > shown.length ? `. ${groups.length - shown.length} more are not listed here` : ""}. Correct the coverage records and check again; nothing was excluded.`);
}

/** Stable across JSONB key order and query ordering. */
export function evidenceHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") return Object.fromEntries(
    Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)]));
  return v;
}

/** An own key `Object.fromEntries` places first: an array index (0 … 2³²−2). */
const isArrayIndex = (key: string) => /^(?:0|[1-9]\d*)$/.test(key) && Number(key) < 4294967295;

type OrderedKey = { key: string; quoted: string };

function orderObjectKeys(keys: string[], shapeCache: Map<string, OrderedKey[]>): OrderedKey[] {
  let cacheable = true;
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].includes("\0")) { cacheable = false; break; }
  }
  const signature = cacheable ? keys.join("\0") : "";
  if (cacheable) {
    const cached = shapeCache.get(signature);
    if (cached) return cached;
  }
  keys.sort((a, b) => a.localeCompare(b));
  const ordered = keys.some(isArrayIndex)
    ? [...keys.filter(isArrayIndex).sort((a, b) => Number(a) - Number(b)), ...keys.filter(k => !isArrayIndex(k))]
    : keys;
  const entries = ordered.map(key => ({ key, quoted: JSON.stringify(key) }));
  if (cacheable && shapeCache.size < 256) shapeCache.set(signature, entries);
  return entries;
}

const isOmittedJsonValue = (v: unknown) => v === undefined || typeof v === "function" || typeof v === "symbol";

/**
 * Streams `JSON.stringify(canonical(value))`, byte for byte, directly into
 * `write`: no canonical copy of the object, no per-object concatenated string,
 * and cached key ordering/quoting for repeated row shapes.
 * Keys keep canonical's order — localeCompare, with array-index keys first in
 * numeric order, as the copy made by `Object.fromEntries` would hold them.
 * Like JSON.stringify, undefined/function/symbol members are omitted from
 * objects and written as null in arrays. Not for values with a `toJSON` member.
 */
function writeCanonicalJson(v: unknown, write: (text: string) => void, shapeCache: Map<string, OrderedKey[]>): void {
  if (Array.isArray(v)) {
    write("[");
    for (let i = 0; i < v.length; i++) {
      if (i) write(",");
      const item = v[i];
      if (isOmittedJsonValue(item)) write("null");
      else writeCanonicalJson(item, write, shapeCache);
    }
    write("]");
    return;
  }
  if (v && typeof v === "object") {
    const entries = orderObjectKeys(Object.keys(v), shapeCache);
    const obj = v as Record<string, unknown>;
    write("{");
    let first = true;
    for (let i = 0; i < entries.length; i++) {
      const { key, quoted } = entries[i];
      const value = obj[key];
      if (isOmittedJsonValue(value)) continue;
      if (!first) write(",");
      write(quoted);
      write(":");
      writeCanonicalJson(value, write, shapeCache);
      first = false;
    }
    write("}");
    return;
  }
  const serialized = JSON.stringify(v);
  if (serialized !== undefined) write(serialized);
}

/** Hash input buffered to this many characters before one `update`. */
const HASH_CHUNK = 64 * 1024;
/**
 * Same canonical bytes as evidenceHash, without one large synchronous copy.
 * Rows are serialized one at a time in the order each iterable yields them, so
 * callers can pass lazy (filtered/mapped) iterables over already-sorted arrays.
 */
export async function evidenceHashRecords(records: Record<string, Iterable<unknown>>): Promise<string> {
  const hash = createHash("sha256");
  const shapeCache = new Map<string, OrderedKey[]>();
  let chunk = "{";
  const write = (text: string) => {
    chunk += text;
    if (chunk.length >= HASH_CHUNK) { hash.update(chunk); chunk = ""; }
  };
  let first = true;
  for (const key of Object.keys(records).sort()) {
    write(`${first ? "" : ","}${JSON.stringify(key)}:[`);
    first = false;
    let i = 0;
    for (const row of records[key]) {
      if (i) write(",");
      if (isOmittedJsonValue(row)) write("null");
      else writeCanonicalJson(row, write, shapeCache);
      if (i % 500 === 0) await new Promise<void>(resolve => setImmediate(resolve));
      i++;
    }
    write("]");
  }
  hash.update(`${chunk}}`);
  return hash.digest("hex");
}

/** What a generated run was told to leave out (and any run-scoped choices applied). Order-independent. */
export function exclusionDigest(
  rule: EdiCoverageRule,
  entries: readonly EdiCoverageEntry[],
  chosenSources: readonly Pick<EdiCoverageSourceChoice, "key" | "candidateDigest" | "chosenRecordId">[] = [],
): string {
  const payload: Record<string, unknown> = {
    rule,
    entries: entries
      .map(e => `${e.reason}|${e.workerId}|${e.benefitId}|${e.month}|${e.records.map(r => r.id).sort().join(",")}`).sort(),
  };
  if (chosenSources.length) {
    payload.choices = chosenSources
      .map(c => `${c.key}|${c.candidateDigest}|${c.chosenRecordId}`).sort();
  }
  return evidenceHash(payload);
}

/**
 * The bounded evidence one check or one generation works from. Ephemeral:
 * only the lists, the counts and the fingerprint are ever saved with a run.
 */
export interface CoverageEvidence {
  rule: EdiCoverageRule;
  /** Coverage records the run must not read, in any month it uses. */
  excludedIds: ReadonlySet<string>;
  /** Anchor IDs explicitly resolved by run-scoped choices (and their unblocked dependents). */
  resolvedAnchorIds: ReadonlySet<string>;
  /** Segment starts by anchor coverage record id. */
  starts: Map<string, SegmentStart>;
  /** Null when the run reports no terminations. */
  terminationCandidates: import("./termination-population").TerminationCandidate[] | null;
  exclusions: EdiCoverageEntry[];
  warnings: EdiCoverageEntry[];
  chosenSources: EdiCoverageSourceChoice[];
  invalidatedChoices: EdiCoverageInvalidatedChoice[];
  exclusionDigest: string;
  fingerprint: string;
  /** People with coverage in the months this run reads. */
  population: number;
  /** Population-wide revision, deliberately excluded from the file fingerprint. */
  maintenanceRevision?: string;
  maintenanceChanged?: boolean;
  staleMaintenance?: EdiStaleMaintenanceSummary;
  /** Per-phase wall time, in the order the phases ran. */
  timings: { phase: string; milliseconds: number }[];
  budget: CoverageBudget;
}

/** Applied before every deduplication, suppression and family join. */
export function retainCoverage<T>(rows: readonly T[], evidence: CoverageEvidence | undefined, id: (r: T) => string): T[] {
  return evidence ? rows.filter(r => !evidence.excludedIds.has(id(r))) : [...rows];
}
