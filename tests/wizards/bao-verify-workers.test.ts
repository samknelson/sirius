/**
 * BAO monthly hours Verify Workers (duplicate-worker spec, Part D): the hold
 * path never gives an employer the candidate's identity, and a Strong match
 * cannot reach Process undecided while blocking is on. No database: storage
 * and the viewer's permissions are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ blocking: "true", staff: false }));
vi.mock("../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../server/services/worker-match/settings", async (original) => {
  const real = await original<any>();
  const current = () => ({ ...real.DEFAULT_WORKER_MATCH_SETTINGS,
    uploadMode: env.blocking === "true" ? "stop_and_resolve" : null });
  return { ...real, getWorkerMatchSettings: async () => current(), getWorkerMatchSettingsSync: () => current() };
});
vi.mock("../../server/services/access-policy-evaluator", () => ({
  checkAccessInline: async (_req: unknown, policy: string) => ({ granted: policy === "staff" && env.staff }),
}));
vi.mock("../../server/modules/masquerade", () => ({
  getEffectiveUser: async () => ({ dbUser: { id: "user-1" } }),
}));

import { buildVerifyStep } from "../../server/plugins/wizards/plugins/bao-verify-step";
import {
  HELD_FOR_REVIEW_MESSAGE,
  planRow,
  verifyProcessBlocker,
} from "../../server/plugins/wizards/engine/types/bao-verify-workers";

const EMPLOYER = "employer-1";
const OTHER_WORKER = { id: "worker-other", given: "Maria", middle: null, family: "Gonzalez", displayName: "Maria Gonzalez",
  ssn: "123456789", birthDate: "1980-04-12", siriusId: "4242" };

const uploadRow = { ssn: "987-65-4321", firstName: "Maria", lastName: "Gonzalez", dateOfBirth: "1980-04-12" };

function makeStorage() {
  const reviewItems = new Map<string, any>();
  return {
    reviewItems,
    workers: {
      getWorkersBySSNs: vi.fn(async () => new Map()),
      findWorkerMatchCandidates: vi.fn(async () => [{
        workerId: OTHER_WORKER.id,
        score: { level: "strong", name: "exact", ssn: "none", dob: "exact",
          reasons: { employer: ["Same name and date of birth"], staff: ["Same name and date of birth"] } },
      }]),
    },
    workerIdentityReview: {
      loadWorkerIdentities: vi.fn(async (ids: string[]) =>
        new Map(ids.filter((id) => id === OTHER_WORKER.id).map((id) => [id, OTHER_WORKER]))),
      workersReportedByEmployer: vi.fn(async () => new Set<string>()),
      holdUploadRow: vi.fn(async (input: any) => {
        reviewItems.set("review-1", { id: "review-1", status: "open", ...input,
          provisional: { legacyHeldRow: true, candidates: input.candidates } });
        return "review-1";
      }),
      withdrawStaleForWizard: vi.fn(async () => 0),
      getById: vi.fn(async (id: string) => reviewItems.get(id)),
      resolveHeldRow: vi.fn(async () => true),
      recordNotDuplicate: vi.fn(async () => {}),
    },
  };
}

function makeEngine(rows: Record<string, unknown>[], data: Record<string, unknown> = {}) {
  return {
    loadMappedRows: async () => ({ mappedRows: rows, wizard: { id: "wiz-1", entityId: EMPLOYER, data } }),
    parseDate: (v: string) => v,
  } as any;
}

function ctxFor(storage: any, data: Record<string, unknown>, input: unknown = {}) {
  return {
    wizardId: "wiz-1",
    wizard: { id: "wiz-1", entityId: EMPLOYER, data, currentStep: "verify" },
    input,
    storage,
    req: { session: {}, user: {} },
    reportProgress: async () => {},
  } as any;
}

beforeEach(() => {
  env.blocking = "true";
  env.staff = false;
});

describe("hold path: a match to a worker this employer does not report", () => {
  it("holds the row, keeps the candidate out of the wizard and out of the employer's view", async () => {
    const storage = makeStorage();
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const { data } = (await step.run!(ctxFor(storage, {}))) as any;

    const scanned = data.verifyNewWorkers.rows[0];
    expect(scanned.held).toBe(true);
    expect(scanned.reviewItemId).toBe("review-1");
    expect(scanned.matches).toEqual([]);
    // The candidate lives only on the fund review item.
    expect(storage.workerIdentityReview.holdUploadRow).toHaveBeenCalledWith(expect.objectContaining({
      wizardId: "wiz-1", rowIndex: 0, employerId: EMPLOYER,
      candidates: [expect.objectContaining({ workerId: OTHER_WORKER.id, level: "strong" })],
    }));
    // Nothing the employer can read through the wizard names the other worker.
    const stored = JSON.stringify(data);
    for (const leak of [OTHER_WORKER.id, OTHER_WORKER.ssn, OTHER_WORKER.ssn.slice(-4), OTHER_WORKER.siriusId]) {
      expect(stored).not.toContain(leak);
    }

    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.viewer).toBe("employer");
    const row = view.rows[0];
    expect(row).toMatchObject({ held: true, heldMessage: HELD_FOR_REVIEW_MESSAGE, matches: [], choices: [], level: null });
    expect(row.reviewItemId).toBeUndefined();
    const shown = JSON.stringify(view);
    for (const leak of [OTHER_WORKER.id, OTHER_WORKER.ssn.slice(-4), OTHER_WORKER.siriusId, "review-1"]) {
      expect(shown).not.toContain(leak);
    }

    // Held rows are left out of the upload; the rest of it can be processed.
    expect(planRow(data, 0, true)).toMatchObject({ action: "skip" });
    expect(verifyProcessBlocker(data, true)).toBeUndefined();
  });

  it("refuses any employer decision on a held row", async () => {
    const storage = makeStorage();
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const { data } = (await step.run!(ctxFor(storage, {}))) as any;
    for (const decision of [{ decision: "create_new" }, { decision: "use_existing", workerId: OTHER_WORKER.id }, null]) {
      await expect(step.submit!(ctxFor(storage, data, { decisions: { 0: decision } })))
        .rejects.toThrow("sent to the fund for review");
    }
    expect(storage.workerIdentityReview.resolveHeldRow).not.toHaveBeenCalled();
  });

  it("shows staff the held row's candidate and lets them resolve it", async () => {
    const storage = makeStorage();
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const { data } = (await step.run!(ctxFor(storage, {}))) as any;
    env.staff = true;
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.viewer).toBe("staff");
    expect(view.rows[0].matches[0]).toMatchObject({ workerId: OTHER_WORKER.id, name: "Maria Gonzalez", ssnLast4: "6789" });
    const out = (await step.submit!(ctxFor(storage, data, {
      decisions: { 0: { decision: "use_existing", workerId: OTHER_WORKER.id } },
    }))) as any;
    expect(storage.workerIdentityReview.resolveHeldRow).toHaveBeenCalledWith("review-1", "use_existing", "user-1");
    const decided = { ...data, newWorkerDecisions: out.data.newWorkerDecisions };
    expect(planRow(decided, 0, true)).toMatchObject({ action: "use", workerId: OTHER_WORKER.id });
  });
});

describe("Strong-match refusal", () => {
  it("refuses Process while a Strong row is undecided, and accepts it once decided", async () => {
    const storage = makeStorage();
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([OTHER_WORKER.id]));
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const { data } = (await step.run!(ctxFor(storage, {}))) as any;
    expect(data.verifyNewWorkers.rows[0]).toMatchObject({ held: false, level: "strong" });

    expect(verifyProcessBlocker(data, true)).toMatch(/Strong match/);
    expect(planRow(data, 0, true)).toMatchObject({ action: "block" });

    // The employer reports this worker: they see it, but cannot create new on a Strong match.
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].choices).not.toContain("create_new");
    expect(view.rows[0].matches[0]).toEqual(expect.objectContaining({ name: "Maria Gonzalez", ssnLast4: "6789" }));
    expect(view.rows[0].matches[0]).not.toHaveProperty("birthDate");
    await expect(step.submit!(ctxFor(storage, data, { decisions: { 0: { decision: "create_new" } } })))
      .rejects.toThrow("A Strong match cannot be submitted as a new worker");

    const out = (await step.submit!(ctxFor(storage, data, {
      decisions: { 0: { decision: "use_existing", workerId: OTHER_WORKER.id } },
    }))) as any;
    const decided = { ...data, newWorkerDecisions: out.data.newWorkerDecisions };
    expect(verifyProcessBlocker(decided, true)).toBeUndefined();
  });

  it("drops a decision when the row's identity changes", async () => {
    const storage = makeStorage();
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([OTHER_WORKER.id]));
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const { data } = (await step.run!(ctxFor(storage, {}))) as any;
    const out = (await step.submit!(ctxFor(storage, data, { decisions: { 0: { decision: "remove" } } }))) as any;
    const decided = { ...data, newWorkerDecisions: out.data.newWorkerDecisions };
    const rescan = buildVerifyStep(makeEngine([{ ...uploadRow, firstName: "Mariana" }], decided));
    const { data: again } = (await rescan.run!(ctxFor(storage, decided))) as any;
    expect(again.newWorkerDecisions).toEqual({});
  });

  it("with blocking off, matches are warnings and never refuse Process", async () => {
    env.blocking = "false";
    const storage = makeStorage();
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const { data } = (await step.run!(ctxFor(storage, {}))) as any;
    expect(data.verifyNewWorkers.rows[0].held).toBe(false);
    expect(storage.workerIdentityReview.holdUploadRow).not.toHaveBeenCalled();
    expect(verifyProcessBlocker(data, false)).toBeUndefined();
    expect(planRow(data, 0, false)).toMatchObject({ action: "create", warning: expect.stringMatching(/^warning: /) });
  });
});

describe("rows reporting a worker's Previous SSN (after a documented SSN replacement)", () => {
  it("surface as a Strong match instead of silently creating a second worker", async () => {
    const storage = makeStorage();
    storage.workers.findWorkerMatchCandidates.mockImplementation(async () => [{
      workerId: OTHER_WORKER.id,
      score: { level: "same_worker", name: "exact", ssn: "exact", dob: "exact", ssnSource: "previous",
        reasons: { employer: ["Same name, same date of birth, same SSN as an SSN reported earlier for this worker"], staff: [] } },
    }] as any);
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const { data } = (await step.run!(ctxFor(storage, {}))) as any;
    expect(data.verifyNewWorkers.rows[0]).toMatchObject({ held: true, level: "strong" });
    expect(storage.workerIdentityReview.holdUploadRow).toHaveBeenCalledWith(expect.objectContaining({
      candidates: [expect.objectContaining({ workerId: OTHER_WORKER.id, level: "strong" })],
    }));
  });
});

describe("Process and Preview honour decisions", () => {
  it("a rescan durably clears a stale Preview (null survives the JSON merge)", async () => {
    const storage = makeStorage();
    const step = buildVerifyStep(makeEngine([uploadRow]));
    const out = (await step.run!(ctxFor(storage, { previewResults: { completedAt: "x" } }))) as any;
    expect(JSON.parse(JSON.stringify(out.data))).toHaveProperty("previewResults", null);
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([OTHER_WORKER.id]));
    const scanned = (await step.run!(ctxFor(storage, {}))) as any;
    const submitted = (await step.submit!(ctxFor(storage, scanned.data, { decisions: { 0: { decision: "remove" } } }))) as any;
    expect(JSON.parse(JSON.stringify(submitted.data))).toHaveProperty("previewResults", null);
  });
});
