import { afterEach, describe, expect, it, vi } from "vitest";
import "./fixtures/coverage-classification";
import { ediEvidenceFixture as evidenceFixture, requireEdiPlugin, segmentStartRow } from "./fixtures/harness";
import { readCoverageEvidence } from "../../server/plugins/trust/provider-edi/coverage-evidence";
import { CoverageBudget, CoverageBudgetError, COVERAGE_LIMITS } from "../../server/plugins/trust/provider-edi/coverage-budget";
import type { EvidenceRow } from "../../server/plugins/trust/provider-edi/coverage-conflicts";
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
