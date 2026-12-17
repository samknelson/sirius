import type { TrustProviderEdiContext } from "./registry";

/**
 * Internal family identity stamped on every membership row at generation.
 * Carrier encoders never read it, and no preview column names it.
 */
export interface EdiFamilyIdentity {
  /** Worker whose subscriber record heads this family. */
  subscriberWorkerId: string;
  benefitId: string;
  role: "subscriber" | "dependent";
  /** The dependent's worker (dependent rows only). */
  dependentWorkerId: string | null;
  /** Display name of the dependent, for run warnings. */
  dependentName: string | null;
  /** A termination row rather than an active one. */
  termination: boolean;
  /**
   * The carrier deliberately leaves this family's subscriber off the file
   * (e.g. the Express Scripts QMSCO-only feed), so a dependent without a
   * subscriber row is expected.
   */
  subscriberOmitted?: boolean;
}

/** Row field holding the family identity. */
export const EDI_FAMILY_FIELD = "ediFamily";
/** Row field holding the generation sequence number. */
export const EDI_SEQ_FIELD = "ediSeq";

/** Family identity keyed by member row key (`wmbId` or `wmbId:relationId`). */
export type EdiMemberFamilies = Map<string, Omit<EdiFamilyIdentity, "termination" | "subscriberOmitted">>;

/** Record the family identity of each member unit, keyed the way carriers key their rows. */
export function recordMemberFamilies(
  units: ReadonlyArray<{
    wmb: { id: string; workerId: string; benefitId: string };
    dependents: ReadonlyArray<{ relationId: string; workerId?: string | null; givenName: string | null; familyName: string | null }>;
  }>,
  ctx: Pick<TrustProviderEdiContext, "memberFamilies">,
): void {
  const families = ctx.memberFamilies;
  if (!families) return;
  for (const unit of units) {
    const base = { subscriberWorkerId: unit.wmb.workerId, benefitId: unit.wmb.benefitId };
    families.set(unit.wmb.id, { ...base, role: "subscriber", dependentWorkerId: null, dependentName: null });
    for (const dep of unit.dependents) {
      families.set(`${unit.wmb.id}:${dep.relationId}`, {
        ...base, role: "dependent",
        dependentWorkerId: dep.workerId ?? null,
        dependentName: [dep.givenName, dep.familyName].filter(Boolean).join(" ") || null,
      });
    }
  }
}

export function readFamily(row: Record<string, unknown>): EdiFamilyIdentity | null {
  const value = row[EDI_FAMILY_FIELD] as EdiFamilyIdentity | undefined;
  return value && typeof value === "object" && value.subscriberWorkerId && value.benefitId ? value : null;
}

function readSeq(row: Record<string, unknown>): number | null {
  const value = row[EDI_SEQ_FIELD];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Comparator for ordering dependent groups within a family block. */
export type EdiDependentComparator = (a: Record<string, unknown>, b: Record<string, unknown>) => number;

/**
 * Put saved rows into file order. Only reorders: never adds or drops a row.
 *
 * 1. Generation order: by sequence number when every row has one; otherwise
 *    the order given (older runs keep their saved order).
 * 2. Each subscriber+benefit family becomes one contiguous block, placed
 *    where the family first appears. Inside it: the subscriber's rows
 *    (active before termination), then each dependent's rows (active before
 *    termination), ordered by `compareDependents` when supplied (preserving
 *    generation order on ties) or by first appearance otherwise.
 * 3. Rows without family identity stay where they are, as their own block.
 */
export function orderEdiFamilies<T>(
  items: readonly T[],
  rowOf: (item: T) => Record<string, unknown>,
  compareDependents?: EdiDependentComparator,
): T[] {
  const indexed = items.map((item, index) => ({ item, index, row: rowOf(item) ?? {} }));
  if (indexed.every(entry => readSeq(entry.row) !== null)) {
    indexed.sort((a, b) => readSeq(a.row)! - readSeq(b.row)! || a.index - b.index);
  }
  type Entry = (typeof indexed)[number];
  interface Block { subscriber: Entry[]; dependents: Map<string, Entry[]> }
  const blocks: Array<Block | Entry> = [];
  const byFamily = new Map<string, Block>();
  for (const entry of indexed) {
    const family = readFamily(entry.row);
    if (!family) {
      blocks.push(entry);
      continue;
    }
    const key = `${family.subscriberWorkerId}|${family.benefitId}`;
    let block = byFamily.get(key);
    if (!block) {
      block = { subscriber: [], dependents: new Map() };
      byFamily.set(key, block);
      blocks.push(block);
    }
    if (family.role === "subscriber") {
      block.subscriber.push(entry);
    } else {
      const depKey = family.dependentWorkerId ?? String(entry.row.pk ?? entry.index);
      const list = block.dependents.get(depKey) ?? [];
      list.push(entry);
      block.dependents.set(depKey, list);
    }
  }
  // Stable: active rows first, generation order otherwise.
  const activeFirst = (rows: Entry[]) =>
    [...rows].sort((a, b) => Number(readFamily(a.row)!.termination) - Number(readFamily(b.row)!.termination));
  const out: T[] = [];
  for (const block of blocks) {
    if (!("subscriber" in block)) {
      out.push(block.item);
      continue;
    }
    for (const entry of activeFirst(block.subscriber)) out.push(entry.item);
    const dependentGroups = Array.from(block.dependents.values(), activeFirst);
    if (compareDependents) {
      dependentGroups.sort((a, b) => compareDependents(a[0].row, b[0].row));
    }
    for (const rows of dependentGroups) for (const entry of rows) out.push(entry.item);
  }
  return out;
}

export interface EdiFamilyWarning {
  dependentWorkerId: string | null;
  dependentName: string | null;
  subscriberWorkerId: string;
  benefitId: string;
}

/**
 * Dependents whose family has no subscriber row anywhere in the file. A
 * family whose subscriber the carrier omits on purpose (QMSCO-only feed) is
 * not counted. Generation holds these dependents' rows back: a dependent is
 * never sent without its subscriber. Returns one entry per dependent with
 * the row keys that belong to it.
 */
export function familiesWithoutSubscriber(rows: ReadonlyArray<Record<string, unknown>>): EdiFamilyWarning[] {
  return orphanDependents(rows).map(({ rowPks: _rowPks, ...warning }) => warning);
}

/** Row keys of every dependent row whose subscriber is not on the file. */
export function dependentRowsWithoutSubscriber(rows: ReadonlyArray<Record<string, unknown>>): string[] {
  return orphanDependents(rows).flatMap(o => o.rowPks);
}

function orphanDependents(rows: ReadonlyArray<Record<string, unknown>>): Array<EdiFamilyWarning & { rowPks: string[] }> {
  const hasSubscriber = new Set<string>();
  const orphans = new Map<string, EdiFamilyWarning & { familyKey: string; rowPks: string[] }>();
  for (const row of rows) {
    const family = readFamily(row);
    if (!family) continue;
    const familyKey = `${family.subscriberWorkerId}|${family.benefitId}`;
    if (family.role === "subscriber") {
      hasSubscriber.add(familyKey);
      continue;
    }
    if (family.subscriberOmitted) continue;
    const depKey = `${familyKey}|${family.dependentWorkerId ?? String(row.pk ?? "")}`;
    let entry = orphans.get(depKey);
    if (!entry) {
      entry = {
        dependentWorkerId: family.dependentWorkerId, dependentName: family.dependentName,
        subscriberWorkerId: family.subscriberWorkerId, benefitId: family.benefitId,
        familyKey, rowPks: [],
      };
      orphans.set(depKey, entry);
    }
    if (row.pk != null) entry.rowPks.push(String(row.pk));
  }
  return [...orphans.values()]
    .filter(entry => !hasSubscriber.has(entry.familyKey))
    .map(({ familyKey: _familyKey, ...rest }) => rest);
}
