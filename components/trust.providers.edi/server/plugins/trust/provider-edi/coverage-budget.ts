import { logger } from "../../../../../../server/logger";
import { randomUUID } from "node:crypto";
import os from "node:os";
import { getHeapStatistics, setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

/**
 * Safety ceilings, not historical cutoffs. Crossing one refuses the whole run.
 * There is deliberately no whole-check elapsed-time ceiling: a check reads a
 * bounded population, and every statement carries its own `queryMs` limit.
 */
export const COVERAGE_LIMITS = {
  /** People or coverage records sent to the database in one statement. */
  page: 1000, keys: 400_000, rows: 125_000, bytes: 64 * 1024 * 1024,
  queryMs: 10_000,
  /**
   * Used heap AFTER a full collection, as a share of this process's own V8
   * heap ceiling (`heap_size_limit`), not a fixed byte count. The remaining
   * 25% is the measured transient headroom fingerprinting and row generation
   * need above live evidence (see docs/edi-evidence-background-verification.md).
   */
  heapLimitShare: 0.75,
  /**
   * Process RSS AFTER a full collection, as a share of this process's real
   * memory ceiling (container cgroup limit via `process.constrainedMemory()`
   * when constrained, or bounded host memory when unconstrained). The
   * remaining 25% leaves headroom for OS/kernel overhead, native allocations,
   * allocator fragmentation, and concurrent serving traffic.
   */
  rssLimitShare: 0.75,
  /**
   * Upper bound on the derived memory ceiling when no cgroup limit is active
   * (unless this process's own V8 heap ceiling is larger), so an unconstrained
   * large host does not leave the RSS safeguard effectively unbounded.
   */
  rssUnconstrainedCeilingBytes: 4 * 1024 * 1024 * 1024,
  /** A reading below the limit after collection is trusted this long. */
  heapConfirmMs: 2000,
  /** …unless a reading reaches this share of the ceiling, which is always re-confirmed. */
  heapReconfirmShare: 0.9,
  /** …or RSS reaches this share of the process memory ceiling. */
  rssReconfirmShare: 0.9,
} as const;

/** This process's V8 heap ceiling; fixed for the life of the process. */
export const heapSizeLimit = () => getHeapStatistics().heap_size_limit;
export const heapLimitBytes = () => Math.floor(heapSizeLimit() * COVERAGE_LIMITS.heapLimitShare);

/**
 * This process's effective memory ceiling: the container's cgroup memory limit
 * when `process.constrainedMemory()` reports a finite positive limit below
 * host RAM (unconstrained cgroups may report 0, undefined, or a UINT64_MAX
 * sentinel), otherwise host RAM capped to `rssUnconstrainedCeilingBytes` (or
 * `heapSizeLimit()` when V8's own heap ceiling is larger).
 */
export function processMemoryLimit(): { bytes: number; source: "cgroup" | "host" } {
  const host = os.totalmem();
  const constrained = typeof process.constrainedMemory === "function" ? process.constrainedMemory() : 0;
  if (Number.isFinite(constrained) && constrained > 0 && constrained < host) {
    return { bytes: constrained, source: "cgroup" };
  }
  return {
    bytes: Math.min(host, Math.max(COVERAGE_LIMITS.rssUnconstrainedCeilingBytes, heapSizeLimit())),
    source: "host",
  };
}
export const rssLimitBytes = () => Math.floor(processMemoryLimit().bytes * COVERAGE_LIMITS.rssLimitShare);

let collector: (() => void) | null | undefined;
/**
 * A full, synchronous V8 collection, so a refusal never rests on garbage that
 * has simply not been collected yet. Uses `gc` when the process exposes it;
 * otherwise obtains one the same way Jest's leak detector does, then turns the
 * flag back off. Null when the runtime refuses: the caller re-measures instead.
 */
function fullCollection(): (() => void) | null {
  if (collector !== undefined) return collector;
  try {
    const exposed = (globalThis as { gc?: unknown }).gc;
    if (typeof exposed === "function") return collector = exposed as () => void;
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc");
    setFlagsFromString("--no-expose-gc");
    collector = typeof gc === "function" ? gc : null;
  } catch {
    collector = null;
  }
  return collector ?? null;
}

/**
 * Keyset pages are charged before they enter a caller's accumulated evidence.
 * A population batch is not a result bound: one person can hold many records.
 */
export async function readBudgetedPages<T extends { id: string }>(
  budget: CoverageBudget,
  read: (after: string | undefined, limit: number) => Promise<T[]>,
): Promise<T[]> {
  const result: T[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await read(after, COVERAGE_LIMITS.page);
    for (const row of page) {
      budget.retain(row);
      result.push(row);
    }
    await budget.yield();
    if (page.length < COVERAGE_LIMITS.page) return result;
    after = page[page.length - 1].id;
  }
}

/**
 * `evidencePass` says which read of a generation refused: the first read the
 * file is built from, or the final validation read that re-checks it.
 */
export type CoverageCorrelation = {
  wizardId?: string; runId?: string; evidencePass?: "coverage-check" | "first-read" | "final-validation";
};
export class CoverageBudgetError extends Error {
  constructor(readonly diagnostics: {
    scanId: string; wizardId?: string; runId?: string; phase: string;
    exceeded: { dimension: string; observed: number; limit: number }[];
  }) {
    super(`Coverage evidence exceeded its safe resource budget: ${diagnostics.exceeded.map(
      d => `${d.dimension} ${d.observed} > ${d.limit}`).join("; ")}. Phase: ${diagnostics.phase}. Reference: ${diagnostics.scanId}. No partial review was accepted. Ask an administrator to inspect the scan diagnostics before retrying.`);
    this.name = "CoverageBudgetError";
  }
}

/** Population ceiling plus the resource log every evidence phase writes to. */
export class CoverageBudget {
  private readonly started = performance.now();
  private readonly scanId = randomUUID();
  private readonly baselineRss: number;
  private bytes = 0;
  private rows = 0;
  private keys = 0;
  private scanned = 0;
  private phase = "Starting evidence check";
  /** Highest unconfirmed heap reading above the limit, awaiting a collection. */
  private heapReading = 0;
  private heapConfirmedAt = -Infinity;
  private peakHeap = 0;
  /** Highest unconfirmed RSS reading above the limit, awaiting a collection. */
  private rssReading = 0;
  private rssConfirmedAt = -Infinity;
  private peakRss: number;
  constructor(private readonly correlation: CoverageCorrelation = {}) {
    const rss = process.memoryUsage().rss;
    this.baselineRss = rss;
    this.peakRss = rss;
  }
  /**
   * Synchronous dimensions refuse at once. High heap and RSS readings are only
   * noted: `yield` confirms them after a full collection before refusing.
   */
  check(keys = 0) {
    this.keys = Math.max(this.keys, keys);
    const memory = process.memoryUsage();
    this.peakHeap = Math.max(this.peakHeap, memory.heapUsed);
    this.peakRss = Math.max(this.peakRss, memory.rss);
    if (memory.heapUsed > heapLimitBytes()) this.heapReading = Math.max(this.heapReading, memory.heapUsed);
    if (memory.rss > rssLimitBytes()) this.rssReading = Math.max(this.rssReading, memory.rss);
    const exceeded = [
      { dimension: "coordinateKeys", observed: this.keys, limit: COVERAGE_LIMITS.keys },
      { dimension: "retainedRecords", observed: this.rows, limit: COVERAGE_LIMITS.rows },
      { dimension: "evidenceBytes", observed: this.bytes, limit: COVERAGE_LIMITS.bytes },
    ].filter(d => d.observed > d.limit);
    if (exceeded.length) this.refuse(exceeded);
  }
  /**
   * Re-measure high heap and/or RSS readings after a single full collection.
   * Only memory that still exceeds its share of the runtime ceiling refuses; a
   * reading confirmed safe is trusted for `heapConfirmMs` so collections stay
   * rare, unless it approaches the hard ceiling (`*ReconfirmShare`).
   */
  private confirmMemory() {
    const heapBefore = this.heapReading;
    const rssBefore = this.rssReading;
    this.heapReading = 0;
    this.rssReading = 0;
    if (!heapBefore && !rssBefore) return;
    const now = performance.now();
    const heapCeiling = heapSizeLimit();
    const memLimit = processMemoryLimit();
    // Within the trust window only a reading close to the real ceiling is
    // re-confirmed, so fast growth cannot slip past to an out-of-memory crash.
    const needHeap = !!heapBefore && (
      now - this.heapConfirmedAt >= COVERAGE_LIMITS.heapConfirmMs ||
      heapBefore >= heapCeiling * COVERAGE_LIMITS.heapReconfirmShare
    );
    const needRss = !!rssBefore && (
      now - this.rssConfirmedAt >= COVERAGE_LIMITS.heapConfirmMs ||
      rssBefore >= memLimit.bytes * COVERAGE_LIMITS.rssReconfirmShare
    );
    if (!needHeap && !needRss) return;
    const gc = fullCollection();
    gc?.();
    const after = process.memoryUsage();
    this.peakHeap = Math.max(this.peakHeap, after.heapUsed);
    this.peakRss = Math.max(this.peakRss, after.rss);
    const heapLimit = heapLimitBytes();
    const rssLimit = Math.floor(memLimit.bytes * COVERAGE_LIMITS.rssLimitShare);
    const details: Record<string, unknown> = {
      heapLimit, rssLimit, memoryLimitBytes: memLimit.bytes, memoryLimitSource: memLimit.source,
      collected: !!gc,
      ...(needHeap ? { heapBeforeCollection: heapBefore, heapAfterCollection: after.heapUsed } : {}),
      ...(needRss ? { rssBeforeCollection: rssBefore, rssAfterCollection: after.rss } : {}),
    };
    logger.info("EDI coverage resources", {
      service: "edi-coverage", ...this.snapshot(), event: "memory-confirmation", phase: this.phase, ...details,
    });
    const exceeded: { dimension: string; observed: number; limit: number }[] = [];
    if (needHeap && after.heapUsed > heapLimit) exceeded.push({ dimension: "heapBytes", observed: after.heapUsed, limit: heapLimit });
    if (needRss && after.rss > rssLimit) exceeded.push({ dimension: "rssBytes", observed: after.rss, limit: rssLimit });
    if (exceeded.length) this.refuse(exceeded, details);
    const confirmedAt = performance.now();
    if (needHeap) this.heapConfirmedAt = confirmedAt;
    if (needRss) this.rssConfirmedAt = confirmedAt;
  }
  private refuse(exceeded: { dimension: string; observed: number; limit: number }[], extra: Record<string, unknown> = {}): never {
    const diagnostics = { scanId: this.scanId, ...this.correlation, phase: this.phase, exceeded };
    logger.warn("EDI coverage resources", {
      service: "edi-coverage", event: "budget-exceeded", ...this.snapshot(), ...extra, ...diagnostics,
    });
    throw new CoverageBudgetError(diagnostics);
  }
  retain(row: unknown, evidence = true) {
    if (evidence) this.scanned++;
    this.rows++;
    this.bytes += Buffer.byteLength(JSON.stringify(row));
    this.check();
  }
  /**
   * Evidence the database has only counted so far. Charging it before it is
   * read means an oversized list is refused without ever being loaded.
   */
  reserve(records: number, bytes = 0) {
    this.rows += records;
    this.bytes += bytes;
    this.check();
  }
  /** Bytes of something already counted as a record (see `reserve`). */
  weigh(value: unknown) {
    this.bytes += Buffer.byteLength(JSON.stringify(value));
    this.check();
  }
  release(row: unknown) {
    this.rows--;
    this.bytes -= Buffer.byteLength(JSON.stringify(row));
  }
  log(event: string, phase: string, extra: Record<string, number> = {}) {
    if (this.correlation.evidencePass === "final-validation") phase = `Final evidence validation: ${phase}`;
    if (event === "phase-start") this.phase = phase;
    logger.info("EDI coverage resources", {
      service: "edi-coverage", ...this.snapshot(), event, phase, ...extra,
    });
  }
  private snapshot() {
    const { rss, heapUsed, external } = process.memoryUsage();
    const memLimit = processMemoryLimit();
    return {
      scanId: this.scanId, ...this.correlation, rows: this.rows, scannedRecords: this.scanned,
      evidenceBytes: this.bytes, keys: this.keys,
      elapsedMs: Math.round(performance.now() - this.started),
      rss, baselineRss: this.baselineRss, peakRss: this.peakRss,
      memoryLimitBytes: memLimit.bytes, memoryLimitSource: memLimit.source,
      rssLimit: Math.floor(memLimit.bytes * COVERAGE_LIMITS.rssLimitShare),
      heapUsed, external, peakHeapUsed: this.peakHeap, heapSizeLimit: heapSizeLimit(),
    };
  }
  async yield(keys = 0) {
    this.check(keys);
    this.confirmMemory();
    await new Promise<void>(resolve => setImmediate(resolve));
  }
}
