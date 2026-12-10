/**
 * BAO monthly hours Verify Workers, v2 (duplicate workers v2, sections 3–5):
 * no row is held; post_and_flag posts every row under its provisional
 * decision; stop_and_resolve refuses Process until stopped rows are resolved;
 * unset mode keeps today's behaviour. Employers never see a worker they do
 * not report. No database: storage, settings and permissions are stubbed;
 * match scores come from the real match library.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ mode: "post_and_flag" as string | null, staff: false }));
const fx = vi.hoisted(() => ({ storage: null as any }));
vi.mock("../../../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../../worker.duplicates/server/services/worker-match/settings", async (original) => {
  const real = await original<any>();
  const current = () => ({ ...real.DEFAULT_WORKER_MATCH_SETTINGS, uploadMode: env.mode,
    fundContactPhone: "555-0100", fundContactEmail: "fund@example.org" });
  return { ...real, getWorkerMatchSettings: async () => current(), getWorkerMatchSettingsSync: () => current() };
});
vi.mock("../../../../server/services/access-policy-evaluator", () => ({
  checkAccessInline: async (_req: unknown, policy: string) => ({ granted: policy === "staff" && env.staff }),
}));
vi.mock("../../../../server/modules/masquerade", () => ({
  getEffectiveUser: async () => ({ dbUser: { id: "user-1" } }),
}));
vi.mock("../../../worker.duplicates/server/storage/workers/match-index", () => ({
  loadWorkerMatchExtras: async () => new Map(),
}));
vi.mock("../../server/services/sitespecific/bao/dc-grant", () => ({
  resolveHoursBenefitLag: async () => 1,
}));
vi.mock("../../../../server/services/entity-files/registry", () => ({
  getEntityFileContext: () => ({ id: "worker" }),
}));
const uploadEntityAttachment = vi.hoisted(() => vi.fn(async () => ({ id: "file-1" })));
vi.mock("../../../../server/services/entity-files/upload", () => ({ uploadEntityAttachment }));
vi.mock("../../../../server/storage/transaction-context", () => ({
  runInTransaction: async (fn: () => Promise<unknown>) => fn(),
}));
vi.mock("../../../../server/storage/index.js", () => ({ get storage() { return fx.storage; } }));

import { buildVerifyStep } from "../../server/plugins/wizards/plugins/bao-verify-step";
import { planRow, verifyProcessBlocker } from "../../server/plugins/wizards/engine/types/bao-verify-workers";
import { applyVerifySideEffects } from "../../server/plugins/wizards/engine/types/bao-verify-effects";
import { normalizeIdentity, scoreWorkerMatch } from "../../../worker.duplicates/server/services/worker-match";

const EMPLOYER = "employer-1";
const MICHAEL = { id: "worker-michael", given: "Michael", middle: null, family: "Alvarez", displayName: "Michael Alvarez",
  ssn: "199111112", birthDate: "1985-03-02", siriusId: "4242" };
/** Scenario A: one digit off Michael's SSN. */
const keyingRow = { ssn: "199-11-1113", firstName: "Michael", lastName: "Alvarez", dateOfBirth: "1985-03-02",
  numberOfHours: "143.5", employmentStatus: "Active" };

function makeStorage() {
  const reviewItems = new Map<string, any>();
  let n = 0;
  const storage = {
    reviewItems,
    wizards: wizardStore(),
    workers: {
      getWorker: vi.fn(async (id: string) => (id === MICHAEL.id ? { id, contactId: "contact-1" } : undefined)),
      getWorkersBySSNs: vi.fn(async (ssns: string[]) =>
        new Map(ssns.filter((s) => s === MICHAEL.ssn).map((s) => [s, { id: MICHAEL.id }]))),
      findWorkerMatchCandidates: vi.fn(async (row: any) => {
        const score = scoreWorkerMatch(normalizeIdentity(row), normalizeIdentity(MICHAEL));
        return score.level === "none" ? [] : [{ workerId: MICHAEL.id, score }];
      }),
    },
    workerIdentityReview: {
      loadWorkerIdentities: vi.fn(async (ids: string[]) =>
        new Map(ids.filter((id) => id === MICHAEL.id).map((id) => [id, { workerId: id, ...MICHAEL }]))),
      workersReportedByEmployer: vi.fn(async () => new Set<string>()),
      upsertOpenForRow: vi.fn(async (input: any) => {
        const id = `review-${++n}`;
        reviewItems.set(id, { id, status: "open", ...input });
        return id;
      }),
      withdrawStaleForWizard: vi.fn(async () => 0),
      getById: vi.fn(async (id: string) => reviewItems.get(id)),
      resolve: vi.fn(async () => true),
      setEmployerWaiting: vi.fn(async () => true),
      recordNotDuplicate: vi.fn(async () => {}),
    },
    contactNames: { recordName: vi.fn(async () => ({ name: { id: "n1" }, created: true, isLegalName: false })) },
    workerSsnIdentity: {
      recordSystemId: vi.fn(async () => ({ ok: true })),
      replaceSsn: vi.fn(async () => ({ ssnChanged: true })),
    },
  };
  return storage;
}

function makeEngine(rows: Record<string, unknown>[], opts: { statusCode?: string; billed?: () => string } = {}) {
  return {
    loadMappedRows: async () => ({ mappedRows: rows,
      wizard: { id: "wiz-1", entityId: EMPLOYER, data: { launchArguments: { year: 2026, month: 11 } } } }),
    computePreview: async () => ({ workers: rows.map((r, i) => ({ rowIndex: i, totalHours: parseFloat(String(r.numberOfHours)),
      billedAmount: opts.billed?.() ?? "286.99", statusName: "Active", statusCode: opts.statusCode ?? "ACTIVE" })) }),
    parseDate: (v: string) => v,
  } as any;
}

/** The stored upload: a submit saves its decision there, not in its return value. */
function wizardStore() {
  const store: { data: any } = { data: {} };
  return {
    store,
    update: vi.fn(async () => ({})),
    lockForUpdate: vi.fn(async () => {}),
    getById: vi.fn(async (id: string) => ({ id, entityId: EMPLOYER, data: store.data })),
    mergeData: vi.fn(async (_id: string, patch: Record<string, unknown>) => {
      store.data = { ...store.data, ...structuredClone(patch) };
      return { data: store.data };
    }),
  };
}
const saved = (storage: any) => storage.wizards.store.data;

/** A step context; the stored upload starts as `data` unless `keepStore`. */
function ctxFor(storage: any, data: Record<string, unknown>, input: unknown = {}, extra: Record<string, unknown> = {}) {
  if (storage.wizards?.store && !extra.keepStore) storage.wizards.store.data = structuredClone(data);
  return {
    wizardId: "wiz-1",
    wizard: { id: "wiz-1", entityId: EMPLOYER, data, currentStep: "verify" },
    input,
    storage,
    req: { session: {}, user: {}, body: {} },
    reportProgress: async () => {},
    ...extra,
  } as any;
}

async function scan(storage: any, rows = [keyingRow], data: Record<string, unknown> = {}, opts = {}) {
  const step = buildVerifyStep(makeEngine(rows, opts));
  const out = (await step.run!(ctxFor(storage, { launchArguments: { year: 2026, month: 11 }, ...data }))) as any;
  return { step, data: { launchArguments: { year: 2026, month: 11 }, ...out.data } };
}

beforeEach(() => {
  env.mode = "post_and_flag";
  env.staff = false;
  uploadEntityAttachment.mockClear();
});

describe("post_and_flag", () => {
  it("posts a Scenario A row to the matched worker, never holds it, and shows its impact", async () => {
    const storage = makeStorage();
    const { step, data } = await scan(storage);
    const row = data.verifyNewWorkers.rows[0];
    expect(row).toMatchObject({ scenario: "A", stops: false, openReview: true,
      provisional: { action: "attach", workerId: MICHAEL.id, recordSystemId: { kind: "reported_unconfirmed" } } });
    // No SSN digits of the row (beyond the last 4) are stored in the wizard.
    expect(JSON.stringify(data)).not.toContain("199111113");
    // Review items open at Process in this mode.
    expect(storage.workerIdentityReview.upsertOpenForRow).not.toHaveBeenCalled();
    expect(verifyProcessBlocker(data, "post_and_flag")).toBeUndefined();
    expect(planRow(data, 0)).toMatchObject({ action: "use", workerId: MICHAEL.id });

    const view = (await step.getData!(ctxFor(storage, data))) as any;
    const shown = view.rows[0];
    expect(shown.scenarioLabel).toBe("Scenario A: apparent SSN keying error");
    expect(shown.employerNote).toBe("We matched this row to an existing worker. The fund may follow up.");
    expect(shown.impact.workerRecord).toContain("Adds Reported SSN ending 1113 as an alternate ID");
    expect(shown.impact.hours).toBe("143.5 hours for Nov 2026 go to an existing worker");
    expect(shown.impact.benefits).toContain("Dec 2026");
    expect(shown.impact.employerBalance).toBe("$286.99 billed now. Same as if this row had matched exactly.");
    expect(view.summary).toMatchObject({ flaggedRows: 1, byScenario: { A: 1 }, hours: 143.5, dollars: "286.99", blockingRows: 0 });
    // The employer does not report Michael: nothing names him.
    const text = JSON.stringify(view);
    for (const leak of ["Michael Alvarez", "1112", MICHAEL.siriusId]) expect(text).not.toContain(leak);
    expect(shown.options).toEqual([]);
  });

  it("says an ECHP row's amount depends on the worker", async () => {
    const storage = makeStorage();
    const { step, data } = await scan(storage, [keyingRow], {}, { statusCode: "ECHP" });
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].impact.employerBalance).toMatch(/depends on which worker/);
    expect(view.rows[0].impact.employerBalance).not.toMatch(/Same as if/);
  });
});

describe("stop_and_resolve", () => {
  beforeEach(() => { env.mode = "stop_and_resolve"; });

  it("stops the row with an Employer-is-waiting review item and refuses Process", async () => {
    const storage = makeStorage();
    const { step, data } = await scan(storage);
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      rowIndex: 0, employerWaiting: true, scenario: "A" }));
    expect(verifyProcessBlocker(data, "stop_and_resolve")).toMatch(/stopped in Verify Workers/);
    expect(planRow(data, 0)).toMatchObject({ action: "block" });
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    // Not reported: fix the file or contact the fund only.
    expect(view.rows[0].options).toEqual(["fix_file", "contact_fund"]);
    expect(view.fundContact).toEqual({ phone: "555-0100", email: "fund@example.org" });
    await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "attach", workerId: MICHAEL.id })))
      .rejects.toMatchObject({ status: 403, message: "Choose one of the workers you report" });
    await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" })))
      .rejects.toMatchObject({ status: 403, message: expect.stringContaining("Only the fund can create") });
  });

  it("lets the employer pick a worker they report, which unblocks without closing the fund's item", async () => {
    const storage = makeStorage();
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
    const { step, data } = await scan(storage);
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].options).toEqual(["fix_file", "pick_worker", "ssn_document", "contact_fund"]);
    expect(view.rows[0].workers[0]).toEqual({ workerId: MICHAEL.id, name: "Michael Alvarez", ssnLast4: "1112" });
    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "attach", workerId: MICHAEL.id }));
    expect(storage.workerIdentityReview.setEmployerWaiting).toHaveBeenCalledWith("review-1", false);
    expect(storage.workerIdentityReview.resolve).not.toHaveBeenCalled();
    const decided = saved(storage);
    expect(verifyProcessBlocker(decided, "stop_and_resolve")).toBeUndefined();
    expect(planRow(decided, 0)).toMatchObject({ action: "use", workerId: MICHAEL.id, openReview: true });
  });

  it("an employer SSN document makes the row Scenario B with the SSN replaced", async () => {
    const storage = makeStorage();
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
    const { step, data } = await scan(storage);
    await step.submit!(ctxFor(storage, data, {}, {
      file: { originalname: "card.pdf", mimetype: "application/pdf", size: 3, buffer: Buffer.from("pdf") },
      req: { session: {}, user: {}, body: { rowIndex: "0" } },
    }));
    expect(uploadEntityAttachment).toHaveBeenCalledWith(expect.objectContaining({ entityId: MICHAEL.id,
      typeId: "system:ssn-document" }));
    expect(saved(storage).newWorkerDecisions["0"]).toMatchObject({ scenario: "B", openReview: true,
      result: { action: "attach", workerId: MICHAEL.id, replaceSsn: true, documentFileId: "file-1" } });
  });

  it("staff resolving the review item elsewhere unblocks the upload", async () => {
    const storage = makeStorage();
    const { data } = await scan(storage);
    storage.reviewItems.get("review-1").status = "confirmed";
    storage.wizards.store.data = structuredClone(data);
    const { reconcileResolvedReviews } = await import("../../server/plugins/wizards/plugins/bao-verify-step");
    const next = await reconcileResolvedReviews({ storage, wizardId: "wiz-1" } as any, { data });
    expect(verifyProcessBlocker(next, "stop_and_resolve")).toBeUndefined();
    expect(planRow(next, 0)).toMatchObject({ action: "use", workerId: MICHAEL.id, source: "review" });
    expect(saved(storage).newWorkerDecisions["0"]).toMatchObject({ kind: "review_resolved" });
  });
});

describe("upload mode unset (production)", () => {
  it("only warns: no review items, no blocker, rows post as before", async () => {
    env.mode = null;
    const storage = makeStorage();
    const { data } = await scan(storage);
    expect(storage.workerIdentityReview.upsertOpenForRow).not.toHaveBeenCalled();
    expect(verifyProcessBlocker(data, null)).toBeUndefined();
    expect(planRow(data, 0)).toMatchObject({ action: "warn" });
  });
});

describe("Process side effects", () => {
  it("an alternate ID already on another worker sends the row to review instead of failing", async () => {
    const storage = makeStorage();
    fx.storage = storage;
    storage.workerSsnIdentity.recordSystemId.mockResolvedValue({ ok: false, reason: "held_by_other_worker" } as any);
    const { data } = await scan(storage);
    const plan = planRow(data, 0) as any;
    const problems = await applyVerifySideEffects(plan, { workerId: MICHAEL.id, rowIndex: 0, row: keyingRow,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: false });
    expect(problems[0]).toMatch(/already on another worker's record/);
    expect(storage.workerSsnIdentity.recordSystemId).toHaveBeenCalledWith(expect.objectContaining({
      workerId: MICHAEL.id, kind: "reported_unconfirmed", value: "199111113",
      data: expect.objectContaining({ employerId: EMPLOYER, wizardId: "wiz-1", rowIndex: 0 }) }));
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      rowIndex: 0, workerId: MICHAEL.id, employerWaiting: false }));
  });
});

describe("staff decisions", () => {
  it("a staff create on a row whose SSN another worker holds never posts to that worker", async () => {
    // Scenario D shape: Michael's own SSN, different name.
    const storage = makeStorage();
    const row = { ...keyingRow, ssn: "199-11-1112", firstName: "Mike" };
    const { step, data } = await scan(storage, [row]);
    env.staff = true;
    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" }));
    const decided = saved(storage);
    expect(planRow(decided, 0)).toMatchObject({ action: "create", withoutSsn: true });
  });

  it("refreshes the row's impact figures when a decision moves the row", async () => {
    const storage = makeStorage();
    let billed = "286.99";
    const step = buildVerifyStep(makeEngine([keyingRow], { billed: () => billed }));
    const first = (await step.run!(ctxFor(storage, { launchArguments: { year: 2026, month: 11 } }))) as any;
    const data = { launchArguments: { year: 2026, month: 11 }, ...first.data };
    env.staff = true;
    billed = "100.00";
    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" }));
    const out = { data: saved(storage) };
    expect(out.data.verifyNewWorkers.rows[0].impact.billed).toBe("100.00");
    // A decision made elsewhere (review list) is picked up on read.
    billed = "55.00";
    const elsewhere = { ...out.data, newWorkerDecisions: { ...out.data.newWorkerDecisions,
      0: { ...out.data.newWorkerDecisions["0"], result: { ...out.data.newWorkerDecisions["0"].result, action: "attach", workerId: MICHAEL.id } } } };
    const view = (await step.getData!(ctxFor(storage, elsewhere))) as any;
    expect(view.rows[0].impact.employerBalance).toContain("$55.00");
  });
});

describe("saving decisions", () => {
  it("decisions on two rows saved from the same page both survive", async () => {
    const storage = makeStorage();
    const rows = [keyingRow, { ...keyingRow, ssn: "199-11-1112", firstName: "Mike" }];
    const { step, data } = await scan(storage, rows);
    env.staff = true;
    // Both requests start from the page's (same, stale) copy of the upload.
    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" }));
    await step.submit!(ctxFor(storage, data, { rowIndex: 1, action: "create" }, { keepStore: true }));
    expect(Object.keys(saved(storage).newWorkerDecisions).sort()).toEqual(["0", "1"]);
    expect(storage.wizards.lockForUpdate).toHaveBeenCalledTimes(2);
  });

  it("refuses a decision when Verify Workers ran again meanwhile", async () => {
    const storage = makeStorage();
    const { step, data } = await scan(storage);
    env.staff = true;
    ctxFor(storage, data);
    storage.wizards.store.data = { ...data, verifyNewWorkers: { ...(data as any).verifyNewWorkers, completedAt: "later" } };
    await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" }, { keepStore: true })))
      .rejects.toMatchObject({ status: 400, message: expect.stringMatching(/ran again/) });
  });
});

describe("round 1 duplicate-matching fixes", () => {
  it("Strong name+DOB with different SSN shows Possible changed SSN and preserves review title at Process (E1-E3, B2)", async () => {
    const storage = makeStorage();
    fx.storage = storage;
    const diffSsnRow = { ...keyingRow, ssn: "534-12-9876" };
    const { step, data } = await scan(storage, [diffSsnRow]);
    const row = data.verifyNewWorkers.rows[0];
    expect(row).toMatchObject({
      scenario: "B",
      openReview: true,
      reviewReason: "New SSN reported for this worker: SSN changed or a different person?",
      provisional: { action: "attach", workerId: MICHAEL.id, recordSystemId: { kind: "reported_unconfirmed" } },
    });
    env.staff = true;
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].scenarioLabel).toBe("Scenario B: Possible changed SSN");

    const plan = planRow(data, 0) as any;
    await applyVerifySideEffects(plan, {
      workerId: MICHAEL.id, rowIndex: 0, row: diffSsnRow,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: false,
    });
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      scenario: "B",
      provisional: expect.objectContaining({
        reason: "New SSN reported for this worker: SSN changed or a different person?",
        reviewReason: "New SSN reported for this worker: SSN changed or a different person?",
      }),
    }));
  });

  it("B3 refusal returns mergeUrl and does NOT upload a stray SSN document", async () => {
    const OTHER = { id: "worker-ana", given: "Ana", middle: null, family: "Ruiz", displayName: "Ana Ruiz",
      ssn: "523456789", birthDate: "1979-01-01", siriusId: "9999" };
    const storage = makeStorage();
    const row = { ...keyingRow, ssn: "523-45-6789" };
    storage.workers.getWorkersBySSNs.mockResolvedValue(new Map([[OTHER.ssn, { id: OTHER.id }]]));
    storage.workerIdentityReview.loadWorkerIdentities.mockImplementation(async (ids: string[]) => {
      const m = new Map<string, any>();
      if (ids.includes(MICHAEL.id)) m.set(MICHAEL.id, { workerId: MICHAEL.id, ...MICHAEL });
      if (ids.includes(OTHER.id)) m.set(OTHER.id, { workerId: OTHER.id, ...OTHER });
      return m;
    });
    const { step, data } = await scan(storage, [row]);
    env.staff = true;
    await expect(step.submit!(ctxFor(storage, data, {}, {
      file: { originalname: "card.pdf", mimetype: "application/pdf", size: 3, buffer: Buffer.from("pdf") },
      req: { session: {}, user: {}, body: { rowIndex: "0", workerId: MICHAEL.id } },
    }))).rejects.toMatchObject({
      status: 400,
      message: expect.stringMatching(/another worker/),
      details: expect.objectContaining({
        code: "ssn_belongs_to_other_worker",
        workerId: MICHAEL.id,
        conflictingWorkerId: OTHER.id,
        mergeUrl: `/workers/merge?keep=${MICHAEL.id}&remove=${OTHER.id}`,
      }),
    });
    expect(uploadEntityAttachment).not.toHaveBeenCalled();
  });

  it("matched Scenario C on a worker with a valid SSN does not stop in stop_and_resolve and keeps SSN on file (C1-C6)", async () => {
    env.mode = "stop_and_resolve";
    const storage = makeStorage();
    const itinRow = { ...keyingRow, ssn: "912-70-1234" };
    const { step, data } = await scan(storage, [itinRow]);
    const row = data.verifyNewWorkers.rows[0];
    expect(row).toMatchObject({
      scenario: "C",
      stops: false,
      openReview: true,
      reviewReason: "Employer reported an invalid SSN for this worker",
      provisional: { action: "attach", workerId: MICHAEL.id, recordSystemId: { kind: "alt_tax_id", subtype: "itin" } },
    });
    expect(verifyProcessBlocker(data, "stop_and_resolve")).toBeUndefined();
    env.staff = true;
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].impact.workerRecord.join(". ")).toContain(
      "Worker's SSN on file is kept. The reported number is saved as an alternate tax ID",
    );
  });

  it("cross-employer Scenario D opens a fund review item and keeps the employer panel minimal (H1)", async () => {
    const storage = makeStorage();
    // Employer has NOT reported Michael (default workersReportedByEmployer returns empty set).
    const crossRow = { ...keyingRow, ssn: "199-11-1112", firstName: "Mike" };
    const { step, data } = await scan(storage, [crossRow]);
    expect(data.verifyNewWorkers.rows[0]).toMatchObject({
      scenario: "D",
      openReview: true,
      reviewReason: "SSN matches a worker this employer hasn't reported before, under a different name",
      stops: false,
    });

    // Employer view: minimal panel, no alias-saving details, no internal review reason.
    env.staff = false;
    const empView = (await step.getData!(ctxFor(storage, data))) as any;
    expect(empView.rows[0].minimalEmployerPanel).toBe(true);
    expect(empView.rows[0].employerNote).toBe("We matched this row to an existing worker. The fund may follow up.");
    expect(empView.rows[0].reasons).toEqual([]);
    expect(empView.rows[0].impact.followUp).toBeNull();
    expect(empView.rows[0].impact.workerRecord.join(" ")).not.toMatch(/another name/i);

    // Staff view: full details including review reason and alias-saving line.
    env.staff = true;
    const staffView = (await step.getData!(ctxFor(storage, data))) as any;
    expect(staffView.rows[0].minimalEmployerPanel).toBe(false);
    expect(staffView.rows[0].reasons).toContain("SSN matches a worker this employer hasn't reported before, under a different name");
    expect(staffView.rows[0].impact.workerRecord.join(" ")).toMatch(/another name/i);
  });
});

describe("round 2 duplicate-matching fixes (B3 routing and deferred alias)", () => {
  it("B3 routes to Y (strong name+DOB), saves Reported SSN on Y, names X on staff review, and keeps employer panel safe", async () => {
    const OTHER_X = { id: "worker-ana", given: "Ana", middle: null, family: "Ruiz", displayName: "Ana Ruiz",
      ssn: "523456789", birthDate: "1979-01-01", siriusId: "9999" };
    const storage = makeStorage();
    fx.storage = storage;
    // Uploaded row has Michael's name+DOB (Y) with Ana's SSN (X).
    const row = { ...keyingRow, ssn: "523-45-6789" };
    storage.workers.getWorkersBySSNs.mockResolvedValue(new Map([[OTHER_X.ssn, { id: OTHER_X.id }]]));
    storage.workerIdentityReview.loadWorkerIdentities.mockImplementation(async (ids: string[]) => {
      const m = new Map<string, any>();
      if (ids.includes(MICHAEL.id)) m.set(MICHAEL.id, { workerId: MICHAEL.id, ...MICHAEL });
      if (ids.includes(OTHER_X.id)) m.set(OTHER_X.id, { workerId: OTHER_X.id, ...OTHER_X });
      return m;
    });

    const { step, data } = await scan(storage, [row]);
    const scanRow = data.verifyNewWorkers.rows[0];
    expect(scanRow).toMatchObject({
      scenario: "B",
      openReview: true,
      reviewReason: "Reported SSN belongs to another worker",
      ssnWorkerId: OTHER_X.id,
      provisional: {
        action: "attach",
        workerId: MICHAEL.id,
        recordAlias: false,
        recordSystemId: { kind: "reported_unconfirmed" },
      },
    });
    expect(scanRow.candidateIds).toContain(OTHER_X.id);
    // Stored wizard data must never leak X's name to employers.
    expect(JSON.stringify(data)).not.toContain("Ana Ruiz");

    // Employer view in post_and_flag shows standard matched message and no X/Y identity leak.
    env.staff = false;
    const empView = (await step.getData!(ctxFor(storage, data))) as any;
    expect(empView.rows[0].employerNote).toBe("We matched this row to an existing worker. The fund may follow up.");
    expect(JSON.stringify(empView)).not.toContain("Ana Ruiz");

    // Staff view names X in the reason and includes both workers.
    env.staff = true;
    const staffView = (await step.getData!(ctxFor(storage, data))) as any;
    expect(staffView.rows[0].reasons).toContain("Reported SSN belongs to another worker (Ana Ruiz)");
    expect(staffView.rows[0].workers.map((w: any) => w.workerId)).toEqual(expect.arrayContaining([MICHAEL.id, OTHER_X.id]));

    // Process side effects: saves Reported SSN on Y, NO alias on X, opens review item naming X.
    const plan = planRow(data, 0) as any;
    expect(plan).toMatchObject({ action: "use", workerId: MICHAEL.id });
    await applyVerifySideEffects(plan, {
      workerId: MICHAEL.id, rowIndex: 0, row,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: false,
    });
    expect(storage.contactNames.recordName).not.toHaveBeenCalled();
    expect(storage.workerSsnIdentity.recordSystemId).toHaveBeenCalledWith(expect.objectContaining({
      workerId: MICHAEL.id, kind: "reported_unconfirmed", value: OTHER_X.ssn,
    }));
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      scenario: "B",
      workerId: MICHAEL.id,
      provisional: expect.objectContaining({
        reason: "Reported SSN belongs to another worker (Ana Ruiz)",
        reviewReason: "Reported SSN belongs to another worker (Ana Ruiz)",
        ssnWorkerId: OTHER_X.id,
      }),
    }));
  });

  it("differentPerson without Y attaches to X without saving an alias provisionally", async () => {
    const storage = makeStorage();
    fx.storage = storage;
    const strangerRow = { ...keyingRow, ssn: "199-11-1112", firstName: "Patricia", lastName: "Lindqvist", dateOfBirth: "1971-11-30" };
    const { data } = await scan(storage, [strangerRow]);
    const scanRow = data.verifyNewWorkers.rows[0];
    expect(scanRow).toMatchObject({
      scenario: "D",
      openReview: true,
      reviewReason: "SSN belongs to someone with a different name and birth date",
      provisional: { action: "attach", workerId: MICHAEL.id, recordAlias: false },
    });
    const plan = planRow(data, 0) as any;
    await applyVerifySideEffects(plan, {
      workerId: MICHAEL.id, rowIndex: 0, row: strangerRow,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: false,
    });
    expect(storage.contactNames.recordName).not.toHaveBeenCalled();
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      scenario: "D",
      workerId: MICHAEL.id,
      provisional: expect.objectContaining({ recordAlias: false }),
    }));
  });
});
