import { afterEach, describe, expect, it, vi } from "vitest";
import "./fixtures/coverage-classification";
import { ediEvidenceFixture as evidenceFixture, ediReadFixture, requireEdiPlugin, segmentStartRow } from "./fixtures/harness";
import { EDI_COVERAGE_REASONS, isChoosableCoverageReason } from "../../shared/edi-coverage-choices";
import { readCoverageEvidence } from "../../server/plugins/trust/provider-edi/coverage-evidence";
import { CoverageEventsNotReadyError } from "../../server/plugins/trust/provider-edi/coverage-readiness";
import os from "node:os";
import { CoverageBudget, CoverageBudgetError, COVERAGE_LIMITS, heapLimitBytes, heapSizeLimit, processMemoryLimit, rssLimitBytes } from "../../server/plugins/trust/provider-edi/coverage-budget";
import { candidateEvidenceDigest, coverageKey, type EvidenceRow } from "../../server/plugins/trust/provider-edi/coverage-conflicts";
import { CoverageDatabaseError } from "../../server/plugins/trust/provider-edi/coverage-database-error";
import { logger } from "../../../../server/logger";
import { DrizzleQueryError } from "drizzle-orm";
vi.mock("../../../../server/services/component/cache", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../server/services/component/cache")>(),
  isComponentEnabledSync: () => true,
}));

// The REAL evidence reader over scripted database answers, in the order it
// asks. Nothing in the reader is mocked; an unexpected read fails the fixture.
const membership = requireEdiPlugin("sitespecific-smf-mlk");
const kaiser = membership;
const coverage = (id: string, workerId: string, month: number, extra: Partial<EvidenceRow> = {}): EvidenceRow => ({
  id, workerId, benefitId: "benefit", year: 2026, month, employerId: "employer", employerSiriusId: "100",
  sourceRelationId: null, ...extra,
});
const ready = (..._configs: string[]) => [{ population: 3, missing: 0, stale: 0, failed: 0, revision: "fixture" }];
const endingSpan = (workerId: string, subscriberWorkerId = workerId) => ({
  id: "span",
  data: { workerId, subscriberWorkerId, benefitId: "benefit", sourceRelationId: subscriberWorkerId === workerId ? null : "relation",
    startMonth: "2026-03-01", continuityStartMonth: "2026-03-01", lastCoveredMonth: "2026-10-01", usable: true, isCobra: false,
    ending: { month: "2026-11-01", reason: "retained-coverage-inference", eventId: "event", eventData: { provenance: "coverage_inferred" } } },
});
const variable = "EDI_EXCLUDE_CONFLICTING_COVERAGE";
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("coverage database failures", () => {
  it.each(["57014", "42883", "42P01", "ECONNRESET", undefined])(
    "reports the lifecycle phase safely for nested database code %s", async code => {
      const fixture = evidenceFixture([[{ id: "benefit", siriusId: "M" }]], false);
      const cause = Object.assign(new Error("private database detail canary"), {
        code, severity: "ERROR", routine: "test_routine", detail: "private row canary",
      });
      const wrapped = new DrizzleQueryError("SELECT private_sql_canary", ["private_parameter_canary"], cause);
      const log = vi.spyOn(logger, "error").mockImplementation(() => logger);
      const read = fixture.ctx.storage.readOnly.query;
      let calls = 0;
      vi.spyOn(fixture.ctx.storage.readOnly, "query").mockImplementation((fn, options) => {
        if (++calls === 2) return Promise.reject(wrapped);
        return read(fn, options);
      });
      fixture.ctx.coverageCorrelation = { wizardId: "fictional-wizard", runId: "fictional-run" };
      const error = await readCoverageEvidence(fixture.ctx, membership).catch(e => e);
      expect(error).toBeInstanceOf(CoverageDatabaseError);
      expect(error.diagnostics).toMatchObject({ phase: "Checking maintained coverage", code,
        wizardId: "fictional-wizard", runId: "fictional-run" });
      expect(error.message).toContain("Reference:");
      expect(error.message).toContain("No partial review was accepted");
      expect(error.cause).toBe(wrapped);
      expect(log).toHaveBeenCalledWith("EDI coverage database operation failed", expect.objectContaining({
        reference: error.diagnostics.reference, phase: "Checking maintained coverage", code,
      }));
      const publicAndLogged = error.message + JSON.stringify(log.mock.calls);
      expect(publicAndLogged).not.toMatch(/private_|private database|private row|SELECT/);
      if (code === "57014") expect(error.message).toContain("a statement timeout or another cancellation");
      fixture.assertReadsConsumed();
      expect(calls).toBe(2); // No coverage, exclusion or file processing follows a failed readiness read.
    });
});

describe("historical family relationship authority", () => {
  const parent = coverage("parent-10", "parent", 10);
  const child = coverage("child-10", "child", 10, { sourceRelationId: "relation" });
  const relation = { relationId: "relation", worker1: "parent", worker2: "child",
    startYmd: "2026-01-01", endYmd: null, relationType: "child" };
  const reads = (changes = {}) => [
    [{ id: "benefit", siriusId: "M" }], ready("trust-wmb-restart", "trust-wmb-terminate"), [],
    [], [endingSpan("parent")],
    [parent], [{ ...child, ...relation, ...changes }], [child],
  ];
  it.each([
    { worker1: "another-subscriber" },
    { worker2: "someone-else" },
  ])("refuses an unconflicted dependent with invalid authority: %j", async changes => {
    const fixture = evidenceFixture(reads(changes), true);
    await expect(readCoverageEvidence(fixture.ctx, membership)).rejects.toThrow(/Correction required.*family relationship.*child-10/s);
    fixture.assertReadsConsumed();
  });
  it("fingerprints a retained historical relationship even when coverage is unchanged", async () => {
    const read = async (changes = {}) => {
      const fixture = evidenceFixture([...reads(changes), [segmentStartRow(parent, { restart: 3 })]], true);
      const evidence = await readCoverageEvidence(fixture.ctx, membership);
      fixture.assertReadsConsumed();
      expect(evidence.exclusions).toEqual([]);
      return evidence;
    };
    const before = await read();
    // Both values authorize the last covered month, but generation must still
    // detect an intervening relationship edit rather than send old evidence.
    const after = await read({ endYmd: "2026-10-31", relationType: "spouse" });
    expect(after.fingerprint).not.toBe(before.fingerprint);
  });
});

describe("termination and supplemental results respect the shared budget as pages arrive", () => {
  const member = coverage("member-11", "member", 11);
  function almostFull(phase: string, remaining: number, dimension: "rows" | "bytes" = "rows") {
    vi.spyOn(CoverageBudget.prototype, "log").mockImplementation(function (this: CoverageBudget, event, name) {
      if (event === "phase-start" && name === phase) {
        if (dimension === "rows") this.reserve(COVERAGE_LIMITS.rows - remaining);
        else this.reserve(0, COVERAGE_LIMITS.bytes - remaining);
      }
    });
  }
  const oversized = (extra: Partial<EvidenceRow> = {}) => Array.from({ length: COVERAGE_LIMITS.page },
    (_, i) => coverage(`record-${String(i).padStart(4, "0")}`, "ended", 10, extra));
  it.each(["member", "subscriber"] as const)("stops during a termination %s page before any further read", async role => {
    const dependent = coverage("dependent", "ended", 10, { sourceRelationId: "relation" });
    const relation = { id: "relation", worker1: "parent", worker2: "ended", startYmd: null, endYmd: null };
    almostFull("Reading termination evidence", role === "member" ? 2 : 5);
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }], ready("trust-wmb-restart", "trust-wmb-terminate"), [],
      [], [endingSpan("ended", role === "subscriber" ? "parent" : "ended")],
      oversized(),
    ], true);
    await expect(readCoverageEvidence(fixture.ctx, membership)).rejects.toBeInstanceOf(CoverageBudgetError);
    fixture.assertReadsConsumed();
    expect(fixture.readLimits.at(-1)).toBe(COVERAGE_LIMITS.page);
  });
  it("stops during a supplemental page before reading another population batch", async () => {
    almostFull("Reading supplemental coverage", 2);
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }], [{ id: "supplemental" }], ready("trust-wmb-restart"), [member],
      oversized({ benefitId: "supplemental", month: 11 }),
    ], false);
    await expect(readCoverageEvidence(fixture.ctx, { ...membership,
      supplementalCoverage: () => ({ benefitSiriusIds: ["SUP"] }),
    })).rejects.toBeInstanceOf(CoverageBudgetError);
    fixture.assertReadsConsumed();
    expect(fixture.readLimits.at(-1)).toBe(COVERAGE_LIMITS.page);
  });
  it.each(["termination", "supplemental"] as const)("enforces the byte ceiling during a %s page too", async kind => {
    almostFull(kind === "termination" ? "Reading termination evidence" : "Reading supplemental coverage", 2000, "bytes");
    const wide = oversized({ employerSiriusId: "x".repeat(1000) });
    const fixture = evidenceFixture(kind === "termination" ? [
      [{ id: "benefit", siriusId: "M" }], ready("trust-wmb-restart", "trust-wmb-terminate"), [],
      [], [endingSpan("ended")],
      wide,
    ] : [
      [{ id: "benefit", siriusId: "M" }], [{ id: "supplemental" }], ready("trust-wmb-restart"), [member], wide,
    ], kind === "termination");
    const plugin = kind === "termination" ? membership : { ...membership,
      supplementalCoverage: () => ({ benefitSiriusIds: ["SUP"] }),
    };
    const error = await readCoverageEvidence(fixture.ctx, plugin).catch(error => error);
    expect(error).toBeInstanceOf(CoverageBudgetError);
    expect(error.diagnostics.exceeded).toEqual([
      expect.objectContaining({ dimension: "evidenceBytes", limit: COVERAGE_LIMITS.bytes }),
    ]);
    fixture.assertReadsConsumed();
    expect(fixture.readLimits.at(-1)).toBe(COVERAGE_LIMITS.page);
  });
});

describe("ended families are judged on every record a family member holds", () => {
  const parent = coverage("parent-10", "parent", 10);
  const attached = coverage("child-10", "child", 10, { sourceRelationId: "relation" });
  // The child's own coverage for the same month: no family relationship leads to it.
  const own = coverage("child-own-10", "child", 10);
  const reads = () => [
    [{ id: "benefit", siriusId: "M" }],
    ready("trust-wmb-restart", "trust-wmb-terminate"),
    [],
    [], [endingSpan("parent")],
    [parent],
    [attached],
    [attached, own],
  ];
  it("leaves the conflicting family member out of the ended family and lists them", async () => {
    const fixture = evidenceFixture([
      ...reads(),
      [segmentStartRow(parent, { restart: 3 })],
      [{ id: "relation", worker1: "parent", worker2: "child", startYmd: null, endYmd: null, relationType: "child" }],
      [{ id: "parent", name: "Fictional Parent" }, { id: "child", name: "Fictional Child" }],
      [{ id: "benefit", name: "Fictional Plan" }],
      [{ id: "employer", name: "Fictional Employer" }],
    ], true);
    const evidence = await readCoverageEvidence(fixture.ctx, membership);
    fixture.assertReadsConsumed();
    // The generator drops every excluded record before counting a family, so
    // the ended subscriber is reported alone rather than with this child.
    expect([...evidence.excludedIds].sort()).toEqual(["child-10", "child-own-10"]);
    expect(evidence.terminationCandidates).toMatchObject([{ familyWmbId: "parent-10", start: "2026-03-01" }]);
    expect(evidence.exclusions).toMatchObject([{
      kind: "exclusion", reason: "family-member-conflict", workerId: "child", personLabel: "Fictional Child", month: "2026-10",
      records: [{ id: "child-10", subscriberLabel: "Fictional Parent" }, { id: "child-own-10", subscriberLabel: "Fictional Child" }],
    }]);

  });
  it("stops the run instead when the temporary rule is off", async () => {
    vi.stubEnv(variable, "false");
    const fixture = evidenceFixture(reads(), true);
    await expect(readCoverageEvidence(fixture.ctx, membership)).rejects.toThrow(/Correction required.*family member of an ended subscriber.*child-own-10.*nothing was excluded/s);
    fixture.assertReadsConsumed();
  });
  it("applies a valid run-scoped choice to a report-month conflict and unblocks its dependent", async () => {
    const parentOwn = coverage("parent-own", "parent", 11);
    const parentCobra = coverage("parent-cobra", "parent", 11, { employerId: "cobra-emp", employerSiriusId: "fixture-continuation" });
    const dep = coverage("child-11", "child", 11, { sourceRelationId: "rel-1" });
    const rel = { relationId: "rel-1", worker1: "parent", worker2: "child", startYmd: null, endYmd: null, relationType: "child" };
    const digest = candidateEvidenceDigest([parentOwn, parentCobra]);
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart"),
      [parentOwn, parentCobra, { ...dep, ...rel }],
      [segmentStartRow(parentOwn, { restart: 3 }), segmentStartRow(dep, { restart: 3 })],
      [{ id: "parent", name: "Fictional Parent" }],
      [{ id: "benefit", name: "Fictional Plan" }],
      [{ id: "employer", name: "Fictional Employer" }, { id: "cobra-emp", name: "COBRA" }],
    ], false);
    fixture.ctx.coverageChoices = [{
      key: coverageKey(parentOwn),
      candidateDigest: digest,
      chosenRecordId: "parent-own",
      chosenBy: "admin-1",
      chosenAt: "2026-11-15T10:00:00.000Z",
      note: "Keep non-COBRA for November",
    }];
    const evidence = await readCoverageEvidence(fixture.ctx, kaiser);
    fixture.assertReadsConsumed();
    expect(evidence.exclusions).toEqual([]);
    expect([...evidence.excludedIds]).toEqual(["parent-cobra"]);
    expect([...evidence.resolvedAnchorIds].sort()).toEqual(["child-11", "parent-own"]);
    expect(evidence.invalidatedChoices).toEqual([]);
    expect(evidence.chosenSources).toMatchObject([{
      key: coverageKey(parentOwn),
      chosenRecordId: "parent-own",
      chosenBy: "admin-1",
      note: "Keep non-COBRA for November",
      reason: "conflicting-coverage",
    }]);
  });
  it("records invalidated choices when underlying coverage changed or conflict disappeared", async () => {
    const member = coverage("member-11", "member", 11);
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart"),
      [member],
      [segmentStartRow(member, { restart: 3 })],
    ], false);
    fixture.ctx.coverageChoices = [{
      key: coverageKey(member),
      candidateDigest: "stale-digest",
      chosenRecordId: "member-11",
      chosenBy: "admin-1",
      chosenAt: "2026-11-15T10:00:00.000Z",
      note: null,
      personLabel: "Fictional Member",
      benefitLabel: "Fictional Plan",
      month: "2026-11",
    }];
    const evidence = await readCoverageEvidence(fixture.ctx, kaiser);
    fixture.assertReadsConsumed();
    expect(evidence.chosenSources).toEqual([]);
    expect(evidence.invalidatedChoices).toMatchObject([{
      key: coverageKey(member),
      chosenRecordId: "member-11",
      reason: expect.stringContaining("no longer present"),
    }]);
  });
  it("unblocks an ended-family dependent when the ended subscriber's termination-conflict is resolved to own coverage", async () => {
    const parentOwn = coverage("parent-10", "parent", 10);
    const parentCobra = coverage("parent-cobra-10", "parent", 10, { employerId: "cobra-emp", employerSiriusId: "fixture-continuation" });
    const dep = coverage("child-10", "child", 10, { sourceRelationId: "relation" });
    const rel = { relationId: "relation", worker1: "parent", worker2: "child", startYmd: null, endYmd: null, relationType: "child" };
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart", "trust-wmb-terminate"),
      [],
      [], [endingSpan("parent")],
      [parentOwn, parentCobra],
      [{ ...dep, ...rel }],
      [dep],
      [segmentStartRow(parentOwn, { restart: 3 }), segmentStartRow(dep, { restart: 3 })],
      [{ id: "parent", name: "Fictional Parent" }],
      [{ id: "benefit", name: "Fictional Plan" }],
      [{ id: "employer", name: "Fictional Employer" }, { id: "cobra-emp", name: "COBRA" }],
    ], true);
    fixture.ctx.coverageChoices = [{
      key: coverageKey(parentOwn),
      candidateDigest: candidateEvidenceDigest([parentOwn, parentCobra]),
      chosenRecordId: "parent-10",
      chosenBy: "admin-1",
      chosenAt: "2026-11-15T10:00:00.000Z",
      note: "Use non-COBRA for ended subscriber",
    }];
    const evidence = await readCoverageEvidence(fixture.ctx, kaiser);
    fixture.assertReadsConsumed();
    expect(evidence.exclusions).toEqual([]);
    expect([...evidence.excludedIds]).toEqual(["parent-cobra-10"]);
    expect([...evidence.resolvedAnchorIds].sort()).toEqual(["child-10", "parent-10"]);
    expect(evidence.starts.get("child-10")?.coverageStartYmd).toBe("2026-03-01");
  });
  it("resolves a family-member-conflict to a competing dependent record under another non-ended subscriber without throwing subscriber-missing", async () => {
    const parentOwn = coverage("parent-10", "parent", 10);
    const depUnderEnded = coverage("child-10", "child", 10, { sourceRelationId: "relation" });
    const depUnderOther = coverage("child-other-10", "child", 10, { sourceRelationId: "other-relation" });
    const rel = { relationId: "relation", worker1: "parent", worker2: "child", startYmd: null, endYmd: null, relationType: "child" };
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart", "trust-wmb-terminate"),
      [],
      [], [endingSpan("parent")],
      [parentOwn],
      [{ ...depUnderEnded, ...rel }],
      [depUnderEnded, depUnderOther],
      [segmentStartRow(parentOwn, { restart: 3 })],
      [{ id: "other-relation", worker1: "other-parent", worker2: "child", startYmd: null, endYmd: null, relationType: "child" }],
      [{ id: "child", name: "Fictional Child" }, { id: "parent", name: "Fictional Parent" }, { id: "other-parent", name: "Other Parent" }],
      [{ id: "benefit", name: "Fictional Plan" }],
      [{ id: "employer", name: "Fictional Employer" }],
    ], true);
    fixture.ctx.coverageChoices = [{
      key: coverageKey(depUnderEnded),
      candidateDigest: candidateEvidenceDigest([depUnderEnded, depUnderOther]),
      chosenRecordId: "child-other-10",
      chosenBy: "admin-1",
      chosenAt: "2026-11-15T10:00:00.000Z",
      note: "Covered under other subscriber",
    }];
    const evidence = await readCoverageEvidence(fixture.ctx, kaiser);
    fixture.assertReadsConsumed();
    expect(evidence.exclusions).toEqual([]);
    expect([...evidence.excludedIds]).toEqual(["child-10"]);
    expect(evidence.resolvedAnchorIds.has("child-other-10")).toBe(false);
    expect(evidence.chosenSources).toMatchObject([{
      key: coverageKey(depUnderEnded),
      chosenRecordId: "child-other-10",
      reason: "family-member-conflict",
    }]);
  });
});

describe("earlier conflicts are budgeted before they are read", () => {
  const member = coverage("member-11", "member", 11);
  it("refuses an oversized history from its counts, without loading the records", async () => {
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }], ready("trust-wmb-restart"), [member],
      [segmentStartRow(member, { restart: 1, conflictMonths: 10, conflictRecords: COVERAGE_LIMITS.rows })],
    ], false);
    const refusal = await readCoverageEvidence(fixture.ctx, membership).catch(error => error);
    expect(refusal).toBeInstanceOf(CoverageBudgetError);
    expect(refusal.diagnostics).toMatchObject({ phase: "Reading coverage start events",
      exceeded: [{ dimension: "retainedRecords", observed: COVERAGE_LIMITS.rows + 1, limit: COVERAGE_LIMITS.rows }] });
    // The conflict records, names and descriptions were never asked for.
    fixture.assertReadsConsumed();
  });
  it("reads only the conflicting months of a history that fits, and lists them as warnings", async () => {
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }], ready("trust-wmb-restart"), [member],
      [segmentStartRow(member, { restart: 1, conflictMonths: 1, conflictRecords: 2 })],
      [{ data: { records: [coverage("member-6", "member", 6),
        coverage("member-6-cobra", "member", 6, { employerId: "cobra", employerSiriusId: "fixture-continuation" })] } }],
      [{ id: "member", name: "Fictional Member" }], [{ id: "benefit", name: "Fictional Plan" }],
      [{ id: "employer", name: "Fictional Employer" }, { id: "cobra", name: "COBRA" }],
    ], false);
    const evidence = await readCoverageEvidence(fixture.ctx, membership);
    fixture.assertReadsConsumed();
    expect(evidence.excludedIds.size).toBe(0);
    expect(evidence.exclusions).toEqual([]);
    expect(evidence.starts.get("member-11")).toMatchObject({ coverageStartYmd: "2026-01-01" });
    expect(evidence.warnings).toMatchObject([{ kind: "warning", reason: "in-run-conflict", workerId: "member", month: "2026-06",
      records: [{ id: "member-6", isCobra: false }, { id: "member-6-cobra", isCobra: true }] }]);
  });
});

describe("the heap and RSS dimensions refuse live memory near runtime ceilings, not transient spikes", () => {
  // The budget prefers an exposed `gc`; this one stands in for a full collection.
  const memory = { heapUsed: 0, afterHeap: 0, rss: 1, afterRss: 1, collections: 0 };
  (globalThis as { gc?: () => void }).gc = () => {
    memory.collections++;
    memory.heapUsed = memory.afterHeap;
    memory.rss = memory.afterRss;
  };
  const reading = (heapUsed: number, afterHeap: number, rss = 1, afterRss = rss) => {
    Object.assign(memory, { heapUsed, afterHeap, rss, afterRss, collections: 0 });
    vi.spyOn(process, "memoryUsage").mockImplementation(() => ({
      rss: memory.rss, heapTotal: memory.heapUsed, heapUsed: memory.heapUsed, external: 0, arrayBuffers: 0 }) as NodeJS.MemoryUsage);
  };
  afterEach(() => vi.restoreAllMocks());
  it("derives heap and RSS limits from runtime memory ceilings (constrained cgroup vs. unconstrained host)", () => {
    expect(heapLimitBytes()).toBe(Math.floor(heapSizeLimit() * COVERAGE_LIMITS.heapLimitShare));

    // Constrained container (e.g. 2 GiB cgroup on a 16 GiB host)
    const GiB = 1024 * 1024 * 1024;
    vi.spyOn(os, "totalmem").mockReturnValue(16 * GiB);
    vi.spyOn(process, "constrainedMemory").mockReturnValue(2 * GiB);
    expect(processMemoryLimit()).toEqual({ bytes: 2 * GiB, source: "cgroup" });
    expect(rssLimitBytes()).toBe(Math.floor(2 * GiB * COVERAGE_LIMITS.rssLimitShare));

    // Unconstrained cgroup returning UINT64_MAX-scale sentinel (> host RAM) falls back to bounded host ceiling
    vi.spyOn(process, "constrainedMemory").mockReturnValue(18_446_744_073_709_552_000);
    const expectedUnconstrained = Math.min(16 * GiB, Math.max(COVERAGE_LIMITS.rssUnconstrainedCeilingBytes, heapSizeLimit()));
    expect(processMemoryLimit()).toEqual({ bytes: expectedUnconstrained, source: "host" });
    expect(rssLimitBytes()).toBe(Math.floor(expectedUnconstrained * COVERAGE_LIMITS.rssLimitShare));

    // Unconstrained cgroup returning 0 on a smaller 2 GiB VM uses host RAM directly
    vi.spyOn(os, "totalmem").mockReturnValue(2 * GiB);
    vi.spyOn(process, "constrainedMemory").mockReturnValue(0);
    expect(processMemoryLimit()).toEqual({ bytes: 2 * GiB, source: "host" });
    expect(rssLimitBytes()).toBe(Math.floor(2 * GiB * COVERAGE_LIMITS.rssLimitShare));
  });
  it("continues when a high heap reading was collectable garbage", async () => {
    reading(heapLimitBytes() + 1, heapLimitBytes() - 1);
    const budget = new CoverageBudget({ evidencePass: "first-read" });
    budget.check();
    await expect(budget.yield()).resolves.toBeUndefined();
    expect(memory.collections).toBe(1);
  });
  it("continues when a transient RSS spike recovers after a full collection", async () => {
    const GiB = 1024 * 1024 * 1024;
    vi.spyOn(os, "totalmem").mockReturnValue(16 * GiB);
    vi.spyOn(process, "constrainedMemory").mockReturnValue(2 * GiB);
    const limit = rssLimitBytes();
    reading(1, 1, 512 * 1024 * 1024, limit - 1);
    const budget = new CoverageBudget({ evidencePass: "first-read" });
    // Transient spike above the 75% RSS ceiling during check() does not refuse synchronously.
    memory.rss = limit + 1024;
    expect(() => budget.check()).not.toThrow();
    await expect(budget.yield()).resolves.toBeUndefined();
    expect(memory.collections).toBe(1);
  });
  it("re-confirms RSS immediately inside the trust window once it approaches the hard memory ceiling", async () => {
    const GiB = 1024 * 1024 * 1024;
    vi.spyOn(os, "totalmem").mockReturnValue(16 * GiB);
    vi.spyOn(process, "constrainedMemory").mockReturnValue(2 * GiB);
    const limit = rssLimitBytes();
    const hardReconfirm = Math.ceil(2 * GiB * COVERAGE_LIMITS.rssReconfirmShare);
    reading(1, 1, limit + 10, limit - 1);
    const budget = new CoverageBudget({ evidencePass: "first-read" });
    await expect(budget.yield()).resolves.toBeUndefined();
    expect(memory.collections).toBe(1);

    // Modest spike within the trust window does not trigger another collection.
    memory.rss = limit + 10;
    memory.afterRss = limit - 1;
    await expect(budget.yield()).resolves.toBeUndefined();
    expect(memory.collections).toBe(1);

    // Spike at/above 90% of container memory ceiling forces immediate re-confirmation and refuses if it persists.
    memory.rss = hardReconfirm;
    memory.afterRss = hardReconfirm;
    const refusal = await budget.yield().catch(error => error);
    expect(memory.collections).toBe(2);
    expect(refusal).toBeInstanceOf(CoverageBudgetError);
    expect(refusal.diagnostics.exceeded).toEqual([{ dimension: "rssBytes", observed: hardReconfirm, limit }]);
  });
  it("refuses persistent RSS above the runtime ceiling with baseline and ceiling diagnostics", async () => {
    const GiB = 1024 * 1024 * 1024;
    vi.spyOn(os, "totalmem").mockReturnValue(16 * GiB);
    vi.spyOn(process, "constrainedMemory").mockReturnValue(2 * GiB);
    vi.spyOn(logger, "warn").mockImplementation(() => logger);
    const limit = rssLimitBytes();
    const baseline = 400 * 1024 * 1024;
    reading(1, 1, baseline, limit + 50);
    const budget = new CoverageBudget({ wizardId: "wizard", runId: "run", evidencePass: "first-read" });
    budget.log("phase-start", "Fingerprinting evidence");
    memory.rss = limit + 100;
    const refusal = await budget.yield().catch(error => error);
    expect(memory.collections).toBe(1);
    expect(refusal).toBeInstanceOf(CoverageBudgetError);
    expect(refusal.diagnostics).toMatchObject({
      wizardId: "wizard", runId: "run", evidencePass: "first-read",
      phase: "Fingerprinting evidence",
      exceeded: [{ dimension: "rssBytes", observed: limit + 50, limit }],
    });
    expect(refusal.message).toMatch(/rssBytes .* Phase: Fingerprinting evidence\. Reference: /);
    expect(logger.warn).toHaveBeenCalledWith("EDI coverage resources", expect.objectContaining({
      event: "budget-exceeded",
      evidencePass: "first-read",
      baselineRss: baseline,
      rssBeforeCollection: limit + 100,
      rssAfterCollection: limit + 50,
      rssLimit: limit,
      memoryLimitBytes: 2 * GiB,
      memoryLimitSource: "cgroup",
      collected: true,
    }));
  });
  it("refuses live heap memory that survives a full collection, naming the pass", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => logger);
    reading(heapLimitBytes() + 10, heapLimitBytes() + 5);
    const budget = new CoverageBudget({ wizardId: "wizard", runId: "run", evidencePass: "final-validation" });
    budget.log("phase-start", "Fingerprinting evidence");
    const refusal = await budget.yield().catch(error => error);
    expect(refusal).toBeInstanceOf(CoverageBudgetError);
    expect(refusal.diagnostics).toMatchObject({
      wizardId: "wizard", runId: "run", evidencePass: "final-validation",
      phase: "Final evidence validation: Fingerprinting evidence",
      exceeded: [{ dimension: "heapBytes", observed: heapLimitBytes() + 5, limit: heapLimitBytes() }],
    });
    expect(refusal.message).toMatch(/heapBytes .* Phase: Final evidence validation: Fingerprinting evidence\. Reference: /);
    expect(logger.warn).toHaveBeenCalledWith("EDI coverage resources", expect.objectContaining({
      event: "budget-exceeded", evidencePass: "final-validation", heapBeforeCollection: heapLimitBytes() + 10, collected: true }));
  });
});

describe("stale coverage maintenance warnings and fail-closed boundaries", () => {
  const member = coverage("member-11", "member", 11);
  it("proceeds with retained spans and returns stale maintenance counts across spans and termination events", async () => {
    const fixture = ediReadFixture([
      [{ id: "benefit", siriusId: "M" }],
      [{ population: 5, missing: 0, stale: 2, failed: 0, revision: "span-rev" }],
      [{ population: 5, missing: 0, stale: 1, failed: 0, revision: "term-rev" }],
      [member],
      [{ population: 5, missing: 0, stale: 2, failed: 0, revision: "span-rev" }],
      [{ population: 5, missing: 0, stale: 1, failed: 0, revision: "term-rev" }],
      [],
      [],
      [{ population: 5, missing: 0, stale: 2, failed: 0, revision: "span-rev" }],
      [{ population: 5, missing: 0, stale: 1, failed: 0, revision: "term-rev" }],
      [segmentStartRow(member, { restart: 1 })],
      [{ population: 5, missing: 0, stale: 2, failed: 0, revision: "span-rev" }],
      [{ population: 5, missing: 0, stale: 1, failed: 0, revision: "term-rev" }],
    ]);
    fixture.ctx.input = { asOfDate: "2026-11-15" };
    fixture.ctx.terminationPolicy = { subscribers: true, dependents: false, months: 1 };
    Object.assign(fixture.ctx.storage, {
      pluginConfigs: { getByKindAndPlugin: async (_kind: string, pluginId: string) => [{ id: pluginId, enabled: true }] },
    });
    const evidence = await readCoverageEvidence(fixture.ctx, kaiser);
    fixture.assertReadsConsumed();
    expect(evidence.staleMaintenance).toEqual({ coverageSpans: 2, terminationEvents: 1, total: 3 });
    expect(evidence.exclusions).toEqual([]);
    expect(evidence.starts.get("member-11")).toMatchObject({ coverageStartYmd: "2026-01-01" });
  });

  it("fails closed when an included member has no computed coverage span yet under stale maintenance", async () => {
    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      [{ population: 3, missing: 0, stale: 1, failed: 0, revision: "stale-uncomputed" }],
      [member],
      [], // maintainedStarts returns no span for member-11
    ], false);
    const error = await readCoverageEvidence(fixture.ctx, kaiser).catch(e => e);
    expect(error).toBeInstanceOf(CoverageEventsNotReadyError);
    expect(error.message).toContain("WMB member-11 has no computed coverage span yet");
    expect(error.message).toContain("No file was generated and no dates were estimated.");
    fixture.assertReadsConsumed();
  });

  it("warns when stale maintenance finishes mid-check and changes the revision", async () => {
    const fixture = ediReadFixture([
      [{ id: "benefit", siriusId: "M" }],
      [{ population: 3, missing: 0, stale: 1, failed: 0, revision: "stale-rev" }],
      [member],
      [{ population: 3, missing: 0, stale: 1, failed: 0, revision: "stale-rev" }],
      [{ population: 3, missing: 0, stale: 1, failed: 0, revision: "stale-rev" }],
      [segmentStartRow(member, { restart: 1 })],
      [{ population: 3, missing: 0, stale: 0, failed: 0, revision: "ok-rev" }],
    ]);
    fixture.ctx.input = { asOfDate: "2026-11-15" };
    fixture.ctx.terminationPolicy = { subscribers: false, dependents: false, months: 1 };
    Object.assign(fixture.ctx.storage, {
      pluginConfigs: { getByKindAndPlugin: async (_kind: string, pluginId: string) => [{ id: pluginId, enabled: true }] },
    });
    const result = await readCoverageEvidence(fixture.ctx, kaiser);
    expect(result.maintenanceChanged).toBe(true);
    expect(result.staleMaintenance?.coverageSpans).toBe(1);
    fixture.assertReadsConsumed();
  });
  it("tracks nested termination revision changes without changing the file fingerprint", async () => {
    async function check(revision: string) {
      const fixture = ediReadFixture([
        [{ id: "benefit", siriusId: "M" }], ready(), ready(), [member],
        ready(), ready(), [], [], ready(), [{ ...ready()[0], revision }],
        [segmentStartRow(member, { restart: 1 })], ready(), ready(),
      ]);
      fixture.ctx.input = { asOfDate: "2026-11-15" };
      fixture.ctx.terminationPolicy = { subscribers: true, dependents: false, months: 1 };
      Object.assign(fixture.ctx.storage, {
        pluginConfigs: { getByKindAndPlugin: async (_kind: string, pluginId: string) => [{ id: pluginId, enabled: true }] },
      });
      const result = await readCoverageEvidence(fixture.ctx, kaiser);
      fixture.assertReadsConsumed();
      return result;
    }
    const stable = await check("fixture");
    expect(stable.maintenanceChanged).toBe(false);
    expect(await check("another")).toMatchObject({ fingerprint: stable.fingerprint, maintenanceChanged: true, staleMaintenance: { total: 0 } });
  });
});

describe("migration-shell worker exclusions", () => {
  const personRow = (id: string, contactId: string, workerSiriusId: string | null, givenName: string, familyName: string) => ({
    contactId,
    workerSiriusId,
    email: null,
    ssn: "123456789",
    givenName,
    familyName,
    middleName: null,
    birthDate: "1985-04-12",
    genderCode: "F",
    id,
  });

  it("excludes only the migration-shell dependent, keeps subscriber and real dependent, and marks no-s1-worker non-choosable", async () => {
    const sub = coverage("sub-11", "sub", 11, { migrationShell: false });
    const realDep = coverage("dep-real-11", "dep-real", 11, { sourceRelationId: "rel-real", migrationShell: false });
    const shellDep = coverage("dep-shell-11", "dep-shell", 11, { sourceRelationId: "rel-shell", migrationShell: true });
    const relReal = { relationId: "rel-real", worker1: "sub", worker2: "dep-real", startYmd: null, endYmd: null, relationType: "child" };
    const relShell = { relationId: "rel-shell", worker1: "sub", worker2: "dep-shell", startYmd: null, endYmd: null, relationType: "child" };

    expect(isChoosableCoverageReason("no-s1-worker")).toBe(false);
    expect(EDI_COVERAGE_REASONS["no-s1-worker"].label).toBe(
      "No S1 worker record (migration placeholder): left off the file until the fund rules on cleanup.",
    );

    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart"),
      [sub, { ...realDep, ...relReal }, { ...shellDep, ...relShell }],
      [segmentStartRow(sub, { restart: 1 }), segmentStartRow(realDep, { restart: 1 })],
      [{ id: "sub", name: "Real Subscriber" }, { id: "dep-shell", name: "Shell Dependent" }],
      [{ id: "benefit", name: "Medical" }],
      [{ id: "employer", name: "Employer" }],
    ], false);

    const evidence = await readCoverageEvidence(fixture.ctx, membership);
    fixture.assertReadsConsumed();

    expect([...evidence.excludedIds]).toEqual(["dep-shell-11"]);
    expect(evidence.exclusions).toHaveLength(1);
    expect(evidence.exclusions[0]).toMatchObject({
      kind: "exclusion",
      reason: "no-s1-worker",
      workerId: "dep-shell",
      personLabel: "Shell Dependent",
      month: "2026-11",
      records: [{ id: "dep-shell-11", subscriberWorkerId: "sub", subscriberLabel: "Real Subscriber" }],
    });
    expect(evidence.exclusions[0].candidateDigest).toBeUndefined();
    expect(evidence.starts.has("sub-11")).toBe(true);
    expect(evidence.starts.has("dep-real-11")).toBe(true);
    expect(evidence.starts.has("dep-shell-11")).toBe(false);
  });

  it("excludes a migration-shell subscriber and cascades real dependents into subscriber-excluded even under refuse-conflicting", async () => {
    vi.stubEnv(variable, "false");
    const shellSub = coverage("sub-shell-11", "sub-shell", 11, { migrationShell: true });
    const realDep = coverage("dep-real-11", "dep-real", 11, { sourceRelationId: "rel-1", migrationShell: false });
    const rel = { relationId: "rel-1", worker1: "sub-shell", worker2: "dep-real", startYmd: null, endYmd: null, relationType: "child" };

    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart"),
      [shellSub, { ...realDep, ...rel }],
      [{ id: "sub-shell", name: "Shell Subscriber" }, { id: "dep-real", name: "Real Dependent" }],
      [{ id: "benefit", name: "Medical" }],
      [{ id: "employer", name: "Employer" }],
    ], false);

    const evidence = await readCoverageEvidence(fixture.ctx, membership);
    fixture.assertReadsConsumed();

    expect(evidence.rule).toBe("refuse-conflicting");
    expect([...evidence.excludedIds].sort()).toEqual(["dep-real-11", "sub-shell-11"]);
    expect(evidence.exclusions).toMatchObject([
      {
        kind: "exclusion",
        reason: "no-s1-worker",
        workerId: "sub-shell",
        personLabel: "Shell Subscriber",
        records: [{ id: "sub-shell-11" }],
      },
      {
        kind: "exclusion",
        reason: "subscriber-excluded",
        workerId: "dep-real",
        personLabel: "Real Dependent",
        records: [{ id: "dep-real-11", subscriberWorkerId: "sub-shell", subscriberLabel: "Shell Subscriber" }],
      },
    ]);
  });

  it("excludes migration-shell terminations and cascades real dependent terminations even under refuse-conflicting", async () => {
    vi.stubEnv(variable, "false");
    const shellSub = coverage("sub-shell-10", "sub-shell", 10, { migrationShell: true });
    const realDep = coverage("dep-real-10", "dep-real", 10, { sourceRelationId: "relation", migrationShell: false });
    const subSpan = {
      id: "span-sub",
      data: {
        workerId: "sub-shell", subscriberWorkerId: "sub-shell", benefitId: "benefit", sourceRelationId: null,
        startMonth: "2026-03-01", continuityStartMonth: "2026-03-01", lastCoveredMonth: "2026-10-01", usable: true, isCobra: false,
        ending: { month: "2026-11-01", reason: "retained-coverage-inference", eventId: "ev-sub", eventData: { provenance: "coverage_inferred" } },
      },
    };
    const depSpan = {
      id: "span-dep",
      data: {
        workerId: "dep-real", subscriberWorkerId: "sub-shell", benefitId: "benefit", sourceRelationId: "relation",
        startMonth: "2026-03-01", continuityStartMonth: "2026-03-01", lastCoveredMonth: "2026-10-01", usable: true, isCobra: false,
        ending: { month: "2026-11-01", reason: "retained-coverage-inference", eventId: "ev-dep", eventData: { provenance: "coverage_inferred" } },
      },
    };

    const fixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart", "trust-wmb-terminate"),
      [],
      [],
      [subSpan, depSpan],
      [shellSub, realDep],
      [{ id: "relation", worker1: "sub-shell", worker2: "dep-real", startYmd: null, endYmd: null, relationType: "child" }],
      [{ id: "sub-shell", name: "Shell Subscriber" }, { id: "dep-real", name: "Real Dependent" }],
      [{ id: "benefit", name: "Medical" }],
      [{ id: "employer", name: "Employer" }],
    ], true);

    const evidence = await readCoverageEvidence(fixture.ctx, membership);
    fixture.assertReadsConsumed();

    expect(evidence.terminationCandidates).toEqual([]);
    expect([...evidence.excludedIds].sort()).toEqual(["dep-real-10", "sub-shell-10"]);
    expect(evidence.exclusions).toMatchObject([
      { reason: "no-s1-worker", workerId: "sub-shell", records: [{ id: "sub-shell-10" }] },
      { reason: "termination-subscriber-excluded", workerId: "dep-real", records: [{ id: "dep-real-10" }] },
    ]);
  });

  it("generates MLK rows without error when migration-shell workers (with null Sirius ID) hold coverage in the as-of month", async () => {
    const sub = coverage("sub-11", "sub", 11, { migrationShell: false });
    const realDep = coverage("dep-real-11", "dep-real", 11, { sourceRelationId: "rel-real", migrationShell: false });
    const shellDep = coverage("dep-shell-11", "dep-shell", 11, { sourceRelationId: "rel-shell", migrationShell: true });
    const shellSub = coverage("sub-shell-11", "sub-shell", 11, { migrationShell: true });
    const relReal = { relationId: "rel-real", worker1: "sub", worker2: "dep-real", startYmd: null, endYmd: null, relationType: "child" };
    const relShell = { relationId: "rel-shell", worker1: "sub", worker2: "dep-shell", startYmd: null, endYmd: null, relationType: "child" };

    const evFixture = evidenceFixture([
      [{ id: "benefit", siriusId: "M" }],
      ready("trust-wmb-restart"),
      [sub, { ...realDep, ...relReal }, { ...shellDep, ...relShell }, shellSub],
      [segmentStartRow(sub, { restart: 1 }), segmentStartRow(realDep, { restart: 1 })],
      [
        { id: "sub", name: "Real Subscriber" },
        { id: "dep-shell", name: "Shell Dependent" },
        { id: "sub-shell", name: "Shell Subscriber" },
      ],
      [{ id: "benefit", name: "Medical" }],
      [{ id: "employer", name: "Employer" }],
    ], false);

    const evidence = await readCoverageEvidence(evFixture.ctx, membership);
    evFixture.assertReadsConsumed();

    // Run real MLK getPrimaryKeys + processBatch with the evidence attached.
    // Both shell workers have workerSiriusId: null; neither reaches requireWorkerSiriusId.
    const runFixture = ediReadFixture([
      // wmbPrimaryKeys: resolveBenefitIds + wmb rows (including both shell rows)
      [{ id: "benefit", siriusId: "M" }],
      [
        { ...sub, subscriberWorkerId: null },
        { ...realDep, subscriberWorkerId: "sub" },
        { ...shellDep, subscriberWorkerId: "sub" },
        { ...shellSub, subscriberWorkerId: null },
      ],
      // buildMemberUnits: trustWmb by keys, trustBenefits, depWmbRows (including shell dep with null SID)
      [sub],
      [{ id: "benefit", siriusId: "M" }],
      [
        {
          depWmbId: "dep-real-11", employerId: "employer", benefitId: "benefit", year: 2026, month: 11,
          depWorkerId: "dep-real", sourceRelationId: "rel-real", relationId: "rel-real",
          subscriberWorkerId: "sub", relationSiriusId: "C",
          ...personRow("dep-real", "c-dep-real", "2002", "Real", "Child"),
        },
        {
          depWmbId: "dep-shell-11", employerId: "employer", benefitId: "benefit", year: 2026, month: 11,
          depWorkerId: "dep-shell", sourceRelationId: "rel-shell", relationId: "rel-shell",
          subscriberWorkerId: "sub", relationSiriusId: "C",
          ...personRow("dep-shell", "c-dep-shell", null, "Shell", "Child"),
        },
      ],
      // options_worker_id_type, subscriber lookup, subscriber postal, subscriber phone, real dependent postal, real dependent phone
      [],
      [personRow("sub", "c-sub", "1001", "Real", "Subscriber")],
      [],
      [],
      [],
      [],
    ]);
    runFixture.ctx.input = { asOfDate: "2026-11-15" };
    runFixture.ctx.coverageEvidence = evidence;

    const keys = await membership.getPrimaryKeys!(runFixture.ctx);
    expect(keys).toEqual(["sub-11"]);

    const rows = await membership.processBatch(keys, runFixture.ctx);
    runFixture.assertReadsConsumed();

    expect(rows.map(r => r.pk)).toEqual(["sub-11", "sub-11:rel-real"]);
    expect(rows[0]).toMatchObject({ memDep: "M", memAcct: "1001", depAcct: "1001" });
    expect(rows[1]).toMatchObject({ memDep: "D", memAcct: "1001", depAcct: "2002" });
  });

  it("changes exclusionDigest and fingerprint when a worker's migrationShell flag changes", async () => {
    const readWithShellFlag = async (isShell: boolean) => {
      const sub = coverage("sub-11", "sub", 11, { migrationShell: false });
      const dep = coverage("dep-11", "dep", 11, { sourceRelationId: "rel-1", migrationShell: isShell });
      const rel = { relationId: "rel-1", worker1: "sub", worker2: "dep", startYmd: null, endYmd: null, relationType: "child" };
      const reads: unknown[][] = [
        [{ id: "benefit", siriusId: "M" }],
        ready("trust-wmb-restart"),
        [sub, { ...dep, ...rel }],
        isShell
          ? [segmentStartRow(sub, { restart: 1 })]
          : [segmentStartRow(sub, { restart: 1 }), segmentStartRow(dep, { restart: 1 })],
      ];
      if (isShell) {
        reads.push(
          [{ id: "sub", name: "Real Subscriber" }, { id: "dep", name: "Dependent" }],
          [{ id: "benefit", name: "Medical" }],
          [{ id: "employer", name: "Employer" }],
        );
      }
      const fixture = evidenceFixture(reads, false);
      const evidence = await readCoverageEvidence(fixture.ctx, membership);
      fixture.assertReadsConsumed();
      return evidence;
    };

    const notShell = await readWithShellFlag(false);
    const shell = await readWithShellFlag(true);

    expect(notShell.exclusions).toEqual([]);
    expect(shell.exclusions).toMatchObject([{ reason: "no-s1-worker", workerId: "dep" }]);
    expect(shell.exclusionDigest).not.toBe(notShell.exclusionDigest);
    expect(shell.fingerprint).not.toBe(notShell.fingerprint);
  });
});
