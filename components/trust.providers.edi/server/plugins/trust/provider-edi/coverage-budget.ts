import { logger } from "../../../../../../server/logger";
import { randomUUID } from "node:crypto";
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
  rssBytes: 768 * 1024 * 1024,
  /**
   * Used heap AFTER a full collection, as a share of this process's own V8
   * heap ceiling (`heap_size_limit`), not a fixed byte count. The remaining
   * 25% is the measured transient headroom fingerprinting and row generation
   * need above live evidence (see docs/edi-evidence-background-verification.md).
   */
  heapLimitShare: 0.75,
  /** A reading below the limit after collection is trusted this long. */
  heapConfirmMs: 2000,
  /** …unless a reading reaches this share of the ceiling, which is always re-confirmed. */
  heapReconfirmShare: 0.9,
} as const;

/** This process's V8 heap ceiling; fixed for the life of the process. */
export const heapSizeLimit = () => getHeapStatistics().heap_size_limit;
export const heapLimitBytes = () => Math.floor(heapSizeLimit() * COVERAGE_LIMITS.heapLimitShare);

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
  private bytes = 0;
  private rows = 0;
  private keys = 0;
  private scanned = 0;
  private phase = "Starting evidence check";
  /** Highest unconfirmed heap reading above the limit, awaiting a collection. */
  private heapReading = 0;
  private heapConfirmedAt = -Infinity;
  private peakHeap = 0;
  constructor(private readonly correlation: CoverageCorrelation = {}) {}
  /**
   * Synchronous dimensions refuse at once. A high heap reading is only noted:
   * `yield` confirms it after a full collection before refusing.
   */
  check(keys = 0) {
    this.keys = Math.max(this.keys, keys);
    const memory = process.memoryUsage();
    this.peakHeap = Math.max(this.peakHeap, memory.heapUsed);
    if (memory.heapUsed > heapLimitBytes()) this.heapReading = Math.max(this.heapReading, memory.heapUsed);
    const exceeded = [
      { dimension: "coordinateKeys", observed: this.keys, limit: COVERAGE_LIMITS.keys },
      { dimension: "retainedRecords", observed: this.rows, limit: COVERAGE_LIMITS.rows },
      { dimension: "evidenceBytes", observed: this.bytes, limit: COVERAGE_LIMITS.bytes },
      { dimension: "rssBytes", observed: memory.rss, limit: COVERAGE_LIMITS.rssBytes },
    ].filter(d => d.observed > d.limit);
    if (exceeded.length) this.refuse(exceeded);
  }
  /**
   * Re-measure a high heap reading after a full collection. Only live memory
   * that still exceeds the share of the real heap ceiling refuses; a reading
   * confirmed safe is trusted for `heapConfirmMs` so collections stay rare.
   */
  private confirmHeap() {
    const reading = this.heapReading;
    this.heapReading = 0;
    if (!reading) return;
    // Within the trust window only a reading close to the real ceiling is
    // re-confirmed, so fast growth cannot slip past to an out-of-memory crash.
    if (performance.now() - this.heapConfirmedAt < COVERAGE_LIMITS.heapConfirmMs &&
        reading < heapSizeLimit() * COVERAGE_LIMITS.heapReconfirmShare) return;
    const gc = fullCollection();
    gc?.();
    const after = process.memoryUsage().heapUsed;
    const limit = heapLimitBytes();
    logger.info("EDI coverage resources", {
      service: "edi-coverage", ...this.snapshot(), event: "heap-confirmation", phase: this.phase,
      heapBeforeCollection: reading, heapAfterCollection: after, heapLimit: limit, collected: !!gc,
    });
    if (after > limit) this.refuse([{ dimension: "heapBytes", observed: after, limit }], { heapBeforeCollection: reading, collected: !!gc });
    this.heapConfirmedAt = performance.now();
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
    return { scanId: this.scanId, ...this.correlation, rows: this.rows, scannedRecords: this.scanned,
      evidenceBytes: this.bytes, keys: this.keys,
      elapsedMs: Math.round(performance.now() - this.started), rss, heapUsed, external,
      peakHeapUsed: this.peakHeap, heapSizeLimit: heapSizeLimit() };
  }
  async yield(keys = 0) {
    this.check(keys);
    this.confirmHeap();
    await new Promise<void>(resolve => setImmediate(resolve));
  }
}
