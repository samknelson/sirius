import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/storage/db", () => ({ db: {}, pool: {} }));
vi.mock("../../server/storage/database", () => ({ storage: {} }));
vi.mock("../../server/plugins/system/oneoff/plugins/s1-migration/elections", () => ({ s1Elections: {} }));

const { planCobraCases, desiredCaseFields } = await import("../../scripts/s1-migration/lib/cobra-cases");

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
    expect(planCobraCases([], [migrated], "2026-01-15"))
      .toEqual([{ kind: "delete", caseId: "m1", unlinkElectionId: "e1" }]);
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
