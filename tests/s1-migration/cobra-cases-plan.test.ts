import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  tableExists: vi.fn(async () => true),
  deleteCase: vi.fn(async () => undefined),
  createMigrated: vi.fn(),
  updateMigrated: vi.fn(),
  getById: vi.fn(async () => null),
  setLink: vi.fn(async () => undefined),
}));

vi.mock("../../server/storage/db", () => ({ db: { execute: mocks.execute }, pool: {} }));
vi.mock("../../server/storage/database", () => ({
  storage: {
    baoCobraCases: {
      tableExists: mocks.tableExists,
      delete: mocks.deleteCase,
      createMigrated: mocks.createMigrated,
      updateMigrated: mocks.updateMigrated,
    },
  },
}));
vi.mock("../../server/plugins/system/oneoff/plugins/s1-migration/elections", () => ({
  s1Elections: {
    getById: mocks.getById,
    setCobraCaseLinkForMigration: mocks.setLink,
  },
}));

const {
  planCobraCases, desiredCaseFields, checkCobraDeleteGuard, cobraMassDeleteLimit, syncCobraCases,
} = await import("../../scripts/s1-migration/lib/cobra-cases");

const election = (id: string, over: Record<string, unknown> = {}) => ({
  id, workerId: "w1", startYmd: "2025-01-01", endYmd: null as string | null, s1Nid: 1, cobraCaseId: null as string | null,
  ...over,
});
const caseRow = (id: string, over: Record<string, unknown> = {}) => ({
  id, source: "manual", coveredPersonWorkerId: "w1", subscriberWorkerId: "w1", relationship: "self",
  cobraEffectiveYmd: "2024-01-01", electionMadeYmd: "2024-01-01", maxPeriodYmd: "2024-06-30" as string | null,
  offerYmd: null, lastDayToElectYmd: null, initialPaymentDeadlineYmd: null, statusClosed: true,
  data: null as Record<string, unknown> | null, ...over,
});

describe("S1 COBRA case planning", () => {
  it("creates one migrated case per election, closed once the election ended", () => {
    const plan = planCobraCases([
      election("e1", { endYmd: "2025-03-31" }),
      election("e2", { workerId: "w2", s1Nid: 2 }),
    ], [], "2026-01-15");
    expect(plan.map((a) => [a.kind, (a as any).closed])).toEqual([["create", true], ["create", false]]);
    expect((plan[0] as any).fields).toMatchObject({
      cobraEffectiveYmd: "2025-01-01", electionMadeYmd: "2025-01-01", maxPeriodYmd: "2025-03-31",
      initialPaymentDeadlineYmd: null, relationship: "self",
    });
  });

  it("refuses an election overlapping or alongside an open native case", () => {
    expect(planCobraCases([election("e1")], [caseRow("n1", { maxPeriodYmd: "2025-06-30" })], "2026-01-15")[0])
      .toMatchObject({ kind: "conflict", reason: "overlapping_case" });
    expect(planCobraCases([election("e1", { endYmd: "2025-02-28" })],
      [caseRow("n1", { cobraEffectiveYmd: "2026-01-01", maxPeriodYmd: null, statusClosed: false })], "2026-01-15")[0])
      .toMatchObject({ kind: "create" });
    expect(planCobraCases([election("e1", { cobraCaseId: "n1" })], [caseRow("n1")], "2026-01-15")[0])
      .toMatchObject({ kind: "conflict", reason: "election_linked_to_native_case" });
  });

  it("is idempotent, follows S1 end dates, relinks, and deletes orphans", () => {
    const e = election("e1", { cobraCaseId: "m1" });
    const fields = desiredCaseFields(e);
    const migrated = caseRow("m1", { ...fields, source: "migrated", statusClosed: false });
    expect(planCobraCases([e], [migrated], "2026-01-15")).toEqual([{ kind: "unchanged", caseId: "m1" }]);
    expect(planCobraCases([{ ...e, endYmd: "2025-12-31" }], [migrated], "2026-01-15")[0])
      .toMatchObject({ kind: "update", changes: { maxPeriodYmd: "2025-12-31" }, closed: true });
    expect(planCobraCases([{ ...e, cobraCaseId: null }], [migrated], "2026-01-15")[1])
      .toEqual({ kind: "link", electionId: "e1", caseId: "m1" });
    // Orphan deletion requires a non-empty election set; empty elections plan no deletes.
    const e2 = election("e2", { workerId: "w2", s1Nid: 2, cobraCaseId: "m2" });
    const migrated2 = caseRow("m2", { ...desiredCaseFields(e2), source: "migrated", statusClosed: false });
    expect(planCobraCases([e2], [migrated, migrated2], "2026-01-15"))
      .toEqual([
        { kind: "unchanged", caseId: "m2" },
        { kind: "delete", caseId: "m1", unlinkElectionId: "e1" },
      ]);
    expect(planCobraCases([], [migrated], "2026-01-15")).toEqual([]);
  });
});

describe("S1 COBRA case corrections", () => {
  const e = election("e1", { cobraCaseId: "m1", endYmd: "2025-03-31" });
  const migrated = caseRow("m1", { ...desiredCaseFields(e), source: "migrated", statusClosed: true });
  const nativeOpen = caseRow("n1", { cobraEffectiveYmd: "2025-09-01", maxPeriodYmd: null, statusClosed: false });

  it("refuses reopening a migrated case while a native case is open", () => {
    expect(planCobraCases([{ ...e, endYmd: null }], [migrated, nativeOpen], "2026-01-15"))
      .toEqual([{ kind: "conflict", electionId: "e1", s1Nid: 1, reason: "update_conflicts_with_case" }]);
  });

  it("refuses extending a closed migrated case into a native case's window", () => {
    const nativeClosed = { ...nativeOpen, maxPeriodYmd: "2025-10-31", statusClosed: true };
    expect(planCobraCases([{ ...e, endYmd: "2025-09-30" }], [migrated, nativeClosed], "2026-01-15")[0])
      .toMatchObject({ kind: "conflict", reason: "update_conflicts_with_case" });
    // An extension that stays clear of the native window is applied.
    expect(planCobraCases([{ ...e, endYmd: "2025-06-30" }], [migrated, nativeClosed], "2026-01-15")[0])
      .toMatchObject({ kind: "update", changes: { maxPeriodYmd: "2025-06-30" } });
  });

  it("refuses moving a migrated case to a worker with an overlapping case", () => {
    const other = caseRow("n2", { coveredPersonWorkerId: "w2", subscriberWorkerId: "w2",
      cobraEffectiveYmd: "2024-06-01", maxPeriodYmd: "2025-02-28" });
    expect(planCobraCases([{ ...e, workerId: "w2" }], [migrated, other], "2026-01-15")[0])
      .toMatchObject({ kind: "conflict", reason: "update_conflicts_with_case" });
  });
});

describe("S1 COBRA deletion guards and sync phases", () => {
  const statusRows = [
    { id: "st-open", name: "Enrolled", closed: false },
    { id: "st-closed", name: "Closed", closed: true },
  ];
  const makeDbCase = (i: number) => ({
    id: `m${i}`, source: "migrated", covered_person_worker_id: `w${i}`, subscriber_worker_id: `w${i}`,
    relationship: "self", cobra_effective_ymd: "2025-01-01", election_made_ymd: "2025-01-01",
    max_period_ymd: null, offer_ymd: null, last_day_to_elect_ymd: null, initial_payment_deadline_ymd: null,
    closed: false, data: { source: "s1-migration", s1ElectionId: `e${i}`, s1Nid: i, electionMadeYmdConvention: "cobra-effective-date" },
  });
  const makeDbElection = (i: number) => ({
    id: `e${i}`, worker_id: `w${i}`, start_ymd: "2025-01-01", end_ymd: null, s1_nid: i, cobra_case_id: `m${i}`,
  });

  it("enforces max(10% of migrated cases, 25) mass-delete threshold and empty-election refusal", () => {
    expect(cobraMassDeleteLimit(0)).toBe(25);
    expect(cobraMassDeleteLimit(100)).toBe(25);
    expect(cobraMassDeleteLimit(250)).toBe(25);
    expect(cobraMassDeleteLimit(300)).toBe(30);

    // Zero elections alongside migrated cases ALWAYS refuses, even with allowMassDelete.
    expect(checkCobraDeleteGuard({ electionsCount: 0, migratedCount: 5, plannedDeletes: 0, allowMassDelete: true }))
      .toMatchObject({ ok: false, reason: "empty_elections", code: "cobra_empty_elections_refused:migrated=5,planned=0" });
    // Zero elections and zero migrated cases is fine.
    expect(checkCobraDeleteGuard({ electionsCount: 0, migratedCount: 0, plannedDeletes: 0 })).toMatchObject({ ok: true });

    // Threshold boundary: 25 of 100 allowed, 26 refused.
    expect(checkCobraDeleteGuard({ electionsCount: 75, migratedCount: 100, plannedDeletes: 25 })).toMatchObject({ ok: true, limit: 25 });
    expect(checkCobraDeleteGuard({ electionsCount: 74, migratedCount: 100, plannedDeletes: 26 }))
      .toMatchObject({ ok: false, reason: "mass_delete", code: "cobra_mass_delete_refused:planned=26,migrated=100,limit=25" });

    // 10% dominates above 250: 30 of 300 allowed, 31 refused unless allowMassDelete.
    expect(checkCobraDeleteGuard({ electionsCount: 270, migratedCount: 300, plannedDeletes: 30 })).toMatchObject({ ok: true, limit: 30 });
    expect(checkCobraDeleteGuard({ electionsCount: 269, migratedCount: 300, plannedDeletes: 31 }))
      .toMatchObject({ ok: false, reason: "mass_delete", code: "cobra_mass_delete_refused:planned=31,migrated=300,limit=30" });
    expect(checkCobraDeleteGuard({ electionsCount: 269, migratedCount: 300, plannedDeletes: 31, allowMassDelete: true }))
      .toMatchObject({ ok: true, limit: 30 });
  });

  it("refuses zero S1 COBRA elections with migrated cases in both dry-run and live runs", async () => {
    for (const dryRun of [true, false]) {
      mocks.execute.mockReset();
      mocks.deleteCase.mockReset();
      mocks.execute
        .mockResolvedValueOnce({ rows: statusRows })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [makeDbCase(1), makeDbCase(2)] });
      const phases: string[] = [];
      await expect(syncCobraCases({ dryRun, allowMassDelete: true, onPhase: (p) => phases.push(p) }))
        .rejects.toThrow("cobra_empty_elections_refused:migrated=2,planned=0");
      expect(phases).toEqual(["status options", "read elections", "read cases", "apply plan"]);
      expect(mocks.deleteCase).not.toHaveBeenCalled();
    }
  });

  it("refuses mass deletes above threshold unless --allow-mass-delete is passed, and reports plannedDeletes either way", async () => {
    const cases30 = Array.from({ length: 30 }, (_, i) => makeDbCase(i + 1));
    const elections4 = Array.from({ length: 4 }, (_, i) => makeDbElection(i + 1)); // 26 deletes > 25

    // Without --allow-mass-delete: refuses (even in dry run) and reports planned=26 in error code.
    mocks.execute.mockReset();
    mocks.deleteCase.mockReset();
    mocks.execute
      .mockResolvedValueOnce({ rows: statusRows })
      .mockResolvedValueOnce({ rows: elections4 })
      .mockResolvedValueOnce({ rows: cases30 });
    await expect(syncCobraCases({ dryRun: true }))
      .rejects.toThrow("cobra_mass_delete_refused:planned=26,migrated=30,limit=25");
    expect(mocks.deleteCase).not.toHaveBeenCalled();

    // With --allow-mass-delete: succeeds, reports plannedDeletes=26, and traverses all 5 phases.
    mocks.execute.mockReset();
    mocks.execute
      .mockResolvedValueOnce({ rows: statusRows })
      .mockResolvedValueOnce({ rows: elections4 })
      .mockResolvedValueOnce({ rows: cases30 });
    const phases: string[] = [];
    const run = await syncCobraCases({ dryRun: true, allowMassDelete: true, onPhase: (p) => phases.push(p) });
    expect(phases).toEqual(["status options", "read elections", "read cases", "apply plan", "verify"]);
    expect(run.summary.deleted).toBe(26);
    expect(run.detail).toMatchObject({ plannedDeletes: 26, migratedCases: 30, massDeleteLimit: 25, allowMassDelete: true });
  });
});
