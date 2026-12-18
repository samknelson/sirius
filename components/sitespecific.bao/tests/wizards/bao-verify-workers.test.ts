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
const storageLoggerInfo = vi.hoisted(() => vi.fn());
vi.mock("../../../../server/logger", () => ({
  storageLogger: { info: storageLoggerInfo, error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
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
  getEffectiveUser: async () => ({
    dbUser: { id: "user-1", email: "hr@employer.example", firstName: "Jamie", lastName: "HR" },
  }),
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

import { buildVerifyStep, employerOptions } from "../../server/plugins/wizards/plugins/bao-verify-step";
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
      updateOpenProvisional: vi.fn(async (id: string, patch: Record<string, unknown>, waiting?: boolean) => {
        const item = reviewItems.get(id);
        if (item) {
          item.provisional = { ...(item.provisional ?? {}), ...patch };
          if (waiting !== undefined) item.employerWaiting = waiting;
        }
        return true;
      }),
      earlierUploadsForWorker: vi.fn(async () => [
        { wizardId: "wiz-prev-1", year: 2026, month: 10, type: "bao_monthly_hours", href: "/wizards/wiz-prev-1" },
      ]),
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
  storageLoggerInfo.mockClear();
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
    // Not reported: fix the file only (no contact_fund option).
    expect(view.rows[0].options).toEqual(["fix_file"]);
    expect(view.rows[0].impact.stop?.resolve).toBe("Fix the file and upload it again.");
    expect(view.fundContact).toEqual({ phone: "555-0100", email: "fund@example.org" });
    await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "attach", workerId: MICHAEL.id })))
      .rejects.toMatchObject({ status: 403 });
    await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" })))
      .rejects.toMatchObject({ status: 403, message: expect.stringContaining("Only the fund can create") });
  });

  it("Scenario A strong (worker at employer): offers acknowledge_a with earlier uploads (no contact_fund), records actor+timestamp on review item and worker log, opens Which SSN is right?", async () => {
    const storage = makeStorage();
    fx.storage = storage;
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
    const { step, data } = await scan(storage);
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].options).toEqual(["fix_file", "acknowledge_a"]);
    expect(view.rows[0].impact.stop?.resolve).toBe("Fix the file and upload it again, or open other ways to resolve this.");
    expect(view.rows[0].workers[0]).toEqual({ workerId: MICHAEL.id, name: "Michael Alvarez", ssnLast4: "1112" });
    expect(view.rows[0].earlierUploads).toEqual([
      expect.objectContaining({ wizardId: "wiz-prev-1", monthLabel: "Oct 2026", href: "/wizards/wiz-prev-1" }),
    ]);

    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "acknowledge_a" }));
    expect(storage.workerIdentityReview.updateOpenProvisional).toHaveBeenCalledWith(
      "review-1",
      expect.objectContaining({
        employerAcknowledgment: expect.objectContaining({
          userId: "user-1",
          userEmail: "hr@employer.example",
          userName: "Jamie HR",
          acknowledgedAt: expect.any(String),
        }),
      }),
      false,
    );
    expect(storage.workerIdentityReview.resolve).not.toHaveBeenCalled();
    expect(storageLoggerInfo).toHaveBeenCalledWith(
      "Employer acknowledged Scenario A SSN mismatch",
      expect.objectContaining({
        host_entity_id: MICHAEL.id,
        user_id: "user-1",
        user_email: "hr@employer.example",
      }),
    );
    const decided = saved(storage);
    expect(verifyProcessBlocker(decided, "stop_and_resolve")).toBeUndefined();
    const plan = planRow(decided, 0) as any;
    expect(plan).toMatchObject({
      action: "use",
      workerId: MICHAEL.id,
      openReview: true,
      reviewReason: "Which SSN is right?",
    });
    await applyVerifySideEffects(plan, {
      workerId: MICHAEL.id, rowIndex: 0, row: keyingRow,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: false,
    });
    expect(storage.workerSsnIdentity.recordSystemId).toHaveBeenCalledWith(expect.objectContaining({
      workerId: MICHAEL.id, kind: "reported_unconfirmed", value: "199111113",
    }));
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      scenario: "A",
      provisional: expect.objectContaining({
        reviewReason: "Which SSN is right?",
        employerAcknowledgment: expect.objectContaining({ userId: "user-1", acknowledgedAt: expect.any(String) }),
      }),
    }));
  });

  it("Scenario A medium: offers fix_file only (no pick-worker, contact_fund, or acknowledge_a)", async () => {
    const storage = makeStorage();
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
    // Near SSN + exact name + different DOB scores medium in Scenario A.
    // Wait: Scenario A requires dob exact or missing; near SSN + exact name + missing DOB is strong,
    // so simulate a Scenario A medium row directly in scan to verify employerOptions & submit gating.
    const { step, data } = await scan(storage);
    data.verifyNewWorkers.rows[0].level = "medium";
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].options).toEqual(["fix_file"]);
    expect(view.rows[0].impact.stop?.resolve).toBe("Fix the file and upload it again.");
    await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "acknowledge_a" })))
      .rejects.toMatchObject({ status: 403 });
    await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "attach", workerId: MICHAEL.id })))
      .rejects.toMatchObject({ status: 403 });
  });

  it("Scenario B (worker at employer): SSN changed (document optional) NEVER replaces actual SSN and opens 'Employer reports this worker's SSN changed'", async () => {
    const storage = makeStorage();
    fx.storage = storage;
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
    const diffSsnRow = { ...keyingRow, ssn: "534-12-9876" };
    const { step, data } = await scan(storage, [diffSsnRow]);
    const view = (await step.getData!(ctxFor(storage, data))) as any;
    expect(view.rows[0].options).toEqual(["fix_file", "ssn_changed", "create_new_b"]);

    // 1. With optional document uploaded: still NEVER sets replaceSsn: true!
    await step.submit!(ctxFor(storage, data, {}, {
      file: { originalname: "card.pdf", mimetype: "application/pdf", size: 3, buffer: Buffer.from("pdf") },
      req: { session: {}, user: {}, body: { rowIndex: "0", workerId: MICHAEL.id } },
    }));
    expect(uploadEntityAttachment).toHaveBeenCalledWith(expect.objectContaining({
      entityId: MICHAEL.id, typeId: "system:ssn-document",
    }));
    const withDoc = saved(storage);
    expect(withDoc.newWorkerDecisions["0"]).toMatchObject({
      scenario: "B",
      openReview: true,
      reviewReason: "Employer reports this worker's SSN changed",
      documentAttached: true,
      result: {
        action: "attach",
        workerId: MICHAEL.id,
        replaceSsn: false,
        documentFileId: "file-1",
        recordSystemId: { kind: "reported_unconfirmed" },
      },
    });
    const planWithDoc = planRow(withDoc, 0) as any;
    await applyVerifySideEffects(planWithDoc, {
      workerId: MICHAEL.id, rowIndex: 0, row: diffSsnRow,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: false,
    });
    expect(storage.workerSsnIdentity.replaceSsn).not.toHaveBeenCalled();
    expect(storage.workerSsnIdentity.recordSystemId).toHaveBeenCalledWith(expect.objectContaining({
      workerId: MICHAEL.id, kind: "reported_unconfirmed", value: "534129876",
    }));
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      scenario: "B",
      provisional: expect.objectContaining({
        reviewReason: "Employer reports this worker's SSN changed",
        documentAttached: true,
        documentFileId: "file-1",
      }),
    }));

    // 2. Without document: also allowed, saves Reported SSN unconfirmed, documentAttached: false.
    storage.workerSsnIdentity.replaceSsn.mockClear();
    storage.workerIdentityReview.upsertOpenForRow.mockClear();
    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "ssn_changed", workerId: MICHAEL.id }));
    const withoutDoc = saved(storage);
    expect(withoutDoc.newWorkerDecisions["0"]).toMatchObject({
      scenario: "B",
      openReview: true,
      reviewReason: "Employer reports this worker's SSN changed",
      documentAttached: false,
      result: { action: "attach", workerId: MICHAEL.id, replaceSsn: false, recordSystemId: { kind: "reported_unconfirmed" } },
    });
    const planNoDoc = planRow(withoutDoc, 0) as any;
    await applyVerifySideEffects(planNoDoc, {
      workerId: MICHAEL.id, rowIndex: 0, row: diffSsnRow,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: false,
    });
    expect(storage.workerSsnIdentity.replaceSsn).not.toHaveBeenCalled();
    expect(storage.workerIdentityReview.upsertOpenForRow).toHaveBeenCalledWith(expect.objectContaining({
      provisional: expect.objectContaining({
        reviewReason: "Employer reports this worker's SSN changed",
        documentAttached: false,
      }),
    }));
  });

  it("Scenario B (worker at employer): 'different person, create a new worker' creates with uploaded SSN and records not-a-duplicate", async () => {
    const storage = makeStorage();
    fx.storage = storage;
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
    const diffSsnRow = { ...keyingRow, ssn: "534-12-9876" };
    const { step, data } = await scan(storage, [diffSsnRow]);

    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" }));
    const decided = saved(storage);
    const plan = planRow(decided, 0) as any;
    expect(plan).toMatchObject({ action: "create", withoutSsn: false });

    await applyVerifySideEffects(plan, {
      workerId: "worker-new-1", rowIndex: 0, row: diffSsnRow,
      wizardId: "wiz-1", employerId: EMPLOYER, isNewWorker: true,
    });
    expect(storage.workerIdentityReview.recordNotDuplicate).toHaveBeenCalledWith(
      "worker-new-1",
      MICHAEL.id,
      "user-1",
      expect.stringContaining("different person"),
    );
  });

  it("E4–E7 medium name matches with an unrelated SSN offer fix_file + 'This is a new worker' (never contact_fund)", async () => {
    const cases = [
      { label: "E4 (initial + exact DOB)", row: { ...keyingRow, firstName: "M", ssn: "534-12-9876" } },
      { label: "E5 (close name + exact DOB)", row: { ...keyingRow, firstName: "Micheal", ssn: "534-12-9876" } },
      { label: "E6 (exact name + swapped DOB)", row: { ...keyingRow, ssn: "534-12-9876", dateOfBirth: "1985-02-03" } },
      { label: "E7 (exact name + one-digit-off DOB)", row: { ...keyingRow, ssn: "534-12-9876", dateOfBirth: "1986-03-02" } },
    ];
    for (const { row } of cases) {
      const storage = makeStorage();
      const { step, data } = await scan(storage, [row]);
      expect(data.verifyNewWorkers.rows[0]).toMatchObject({ scenario: "new_worker", level: "medium" });
      expect(data.verifyNewWorkers.rows[0].nearSsnMatch).toBeUndefined();
      // Simulate stopLevels including medium so the row stops in stop_and_resolve.
      data.verifyNewWorkers.rows[0].stops = true;
      const view = (await step.getData!(ctxFor(storage, data))) as any;
      expect(view.rows[0].options).toEqual(["fix_file", "create_new_possible_dup"]);
      expect(view.rows[0].options).not.toContain("contact_fund");
      expect(view.rows[0].impact.stop?.resolve).toBe("Fix the file and upload it again, or open other ways to resolve this.");
      await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" }));
      expect(planRow(saved(storage), 0)).toMatchObject({ action: "create", withoutSsn: false });
    }
  });

  it("A6 (near SSN + one-digit-off DOB) and A7 (near SSN + different DOB) return fix_file only and refuse employer create", async () => {
    const cases = [
      { label: "A6 (one-digit-off SSN + one-digit-off DOB)", row: { ...keyingRow, ssn: "199-11-1113", dateOfBirth: "1986-03-02" }, level: "strong" },
      { label: "A7 (one-digit-off SSN + different DOB)", row: { ...keyingRow, ssn: "199-11-1113", dateOfBirth: "1972-11-19" }, level: "medium" },
      { label: "A7 transposed (transposed SSN + different DOB)", row: { ...keyingRow, ssn: "199-11-1121", dateOfBirth: "1972-11-19" }, level: "medium" },
    ];
    for (const { row, level } of cases) {
      const storage = makeStorage();
      storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
      const { step, data } = await scan(storage, [row]);
      expect(data.verifyNewWorkers.rows[0]).toMatchObject({
        scenario: "new_worker",
        level,
        nearSsnMatch: true,
      });
      data.verifyNewWorkers.rows[0].stops = true;
      const view = (await step.getData!(ctxFor(storage, data))) as any;
      expect(view.rows[0].options).toEqual(["fix_file"]);
      expect(view.rows[0].options).not.toContain("contact_fund");
      expect(view.rows[0].options).not.toContain("create_new_possible_dup");
      expect(view.rows[0].impact.stop?.resolve).toBe("Fix the file and upload it again.");
      await expect(step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "create" })))
        .rejects.toMatchObject({ status: 403, message: expect.stringContaining("Only the fund can create") });
    }
  });

  it("employerOptions never includes contact_fund for any scenario or flag combination", () => {
    const baseRow: any = {
      rowIndex: 0,
      rowKey: "k",
      ssnMasked: "***-**-1113",
      firstName: "Michael",
      lastName: "Alvarez",
      dateOfBirth: "1985-03-02",
      flagged: true,
      openReview: true,
      reviewReason: null,
      stops: true,
      stopReason: null,
      candidateIds: [MICHAEL.id],
      reportedWorkerIds: [],
      impact: { hours: 0, billed: null, statusName: null, workerDependentCharges: [], benefitMonthYmd: null },
    };
    const scenarios = ["A", "B", "C", "D", "exact", "new_worker"] as const;
    const levels = ["strong", "medium", null] as const;
    for (const scenario of scenarios) {
      for (const level of levels) {
        for (const reported of [false, true]) {
          for (const nearSsnMatch of [false, true]) {
            for (const hardReject of [false, true]) {
              const opts = employerOptions({
                ...baseRow,
                scenario,
                level,
                hardReject,
                nearSsnMatch,
                reportedWorkerIds: reported ? [MICHAEL.id] : [],
                provisional: {
                  action: hardReject ? "reject" : scenario === "new_worker" ? "create" : "attach",
                  workerId: scenario === "new_worker" || hardReject ? null : MICHAEL.id,
                  recordAlias: false,
                  recordSystemId: null,
                  replaceSsn: false,
                  createWithoutSsn: false,
                },
              });
              expect(opts).not.toContain("contact_fund");
              expect(opts[0]).toBe("fix_file");
            }
          }
        }
      }
    }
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

describe("hard rejects (B3 and D8) on Verify Workers", () => {
  it("B3 is a hard reject in every upload mode with no expandable employer options and never attaches to Y or X", async () => {
    const OTHER_X = { id: "worker-ana", given: "Ana", middle: null, family: "Ruiz", displayName: "Ana Ruiz",
      ssn: "523456789", birthDate: "1979-01-01", siriusId: "9999" };
    for (const mode of [null, "post_and_flag", "stop_and_resolve"] as const) {
      env.mode = mode;
      env.staff = false;
      const storage = makeStorage();
      fx.storage = storage;
      const row = { ...keyingRow, ssn: "523-45-6789" };
      storage.workers.getWorkersBySSNs.mockResolvedValue(new Map([[OTHER_X.ssn, { id: OTHER_X.id }]]));
      storage.workerIdentityReview.loadWorkerIdentities.mockImplementation(async (ids: string[]) => {
        const m = new Map<string, any>();
        if (ids.includes(MICHAEL.id)) m.set(MICHAEL.id, { workerId: MICHAEL.id, ...MICHAEL });
        if (ids.includes(OTHER_X.id)) m.set(OTHER_X.id, { workerId: OTHER_X.id, ...OTHER_X });
        return m;
      });
      storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));

      const { step, data } = await scan(storage, [row]);
      const scanRow = data.verifyNewWorkers.rows[0];
      expect(scanRow).toMatchObject({
        scenario: "B",
        hardReject: true,
        stops: true,
        openReview: false,
        provisional: { action: "reject", workerId: null, recordAlias: false, recordSystemId: null },
      });
      expect(planRow(data, 0)).toMatchObject({ action: "block" });
      expect(verifyProcessBlocker(data, mode)).toBeTruthy();

      const empView = (await step.getData!(ctxFor(storage, data))) as any;
      expect(empView.rows[0].hardReject).toBe(true);
      expect(empView.rows[0].options).toEqual(["fix_file"]);
      expect(JSON.stringify(empView)).not.toContain("Ana Ruiz");
    }
  });

  it("D8 is a hard reject in every upload mode with no expandable employer options and never posts to X or saves an alias", async () => {
    for (const mode of [null, "post_and_flag", "stop_and_resolve"] as const) {
      env.mode = mode;
      env.staff = false;
      const storage = makeStorage();
      fx.storage = storage;
      const strangerRow = { ...keyingRow, ssn: "199-11-1112", firstName: "Patricia", lastName: "Lindqvist", dateOfBirth: "1971-11-30" };
      const { step, data } = await scan(storage, [strangerRow]);
      const scanRow = data.verifyNewWorkers.rows[0];
      expect(scanRow).toMatchObject({
        scenario: "D",
        hardReject: true,
        stops: true,
        openReview: false,
        provisional: { action: "reject", workerId: null, recordAlias: false, recordSystemId: null },
      });
      expect(planRow(data, 0)).toMatchObject({ action: "block" });
      expect(verifyProcessBlocker(data, mode)).toBeTruthy();

      const empView = (await step.getData!(ctxFor(storage, data))) as any;
      expect(empView.rows[0].hardReject).toBe(true);
      expect(empView.rows[0].options).toEqual(["fix_file"]);
    }
  });
});

describe("structured display parts for Mask Mode", () => {
  it("tags matched worker names, uploaded aliases, SSN endings, and other SSN-holder names while keeping plain strings identical", async () => {
    const OTHER = {
      id: "worker-ana", given: "Ana", middle: null, family: "Ruiz", displayName: "Ana Ruiz",
      ssn: "523456789", birthDate: "1979-01-01", siriusId: "9999",
    };
    const storage = makeStorage();
    storage.workerIdentityReview.loadWorkerIdentities.mockImplementation(async (ids: string[]) => {
      const m = new Map<string, any>();
      if (ids.includes(MICHAEL.id)) m.set(MICHAEL.id, { workerId: MICHAEL.id, ...MICHAEL });
      if (ids.includes(OTHER.id)) m.set(OTHER.id, { workerId: OTHER.id, ...OTHER });
      return m;
    });
    const { step, data } = await scan(storage, [keyingRow]);
    // Simulate a staff-visible row with alias, reported SSN, and other SSN holder reason.
    data.verifyNewWorkers.rows[0].firstName = "Mike";
    data.verifyNewWorkers.rows[0].provisional.recordAlias = true;
    data.verifyNewWorkers.rows[0].ssnWorkerId = OTHER.id;
    data.verifyNewWorkers.rows[0].reviewReason = "Reported SSN belongs to another worker";

    env.staff = true;
    const staffView = (await step.getData!(ctxFor(storage, data))) as any;
    const row = staffView.rows[0];
    expect(row.reasonParts[0]).toEqual([
      { text: "Reported SSN belongs to another worker (" },
      { text: "Ana Ruiz", kind: "name" },
      { text: ")" },
    ]);
    expect(row.reasons[0]).toBe("Reported SSN belongs to another worker (Ana Ruiz)");
    expect(row.impact.workerRecordParts).toEqual([
      [{ text: "Posts to " }, { text: "Michael Alvarez", kind: "name" }],
      [{ text: 'Saves "' }, { text: "Mike Alvarez", kind: "name" }, { text: '" as another name the worker is known by' }],
      [{ text: "Adds Reported SSN ending " }, { text: "1113", kind: "ssn" }, { text: " as an alternate ID" }],
    ]);
    expect(row.impact.workerRecord).toEqual([
      "Posts to Michael Alvarez",
      'Saves "Mike Alvarez" as another name the worker is known by',
      "Adds Reported SSN ending 1113 as an alternate ID",
    ]);
    expect(row.impact.hoursParts).toEqual([
      { text: "143.5 hours for Nov 2026 go to " },
      { text: "Michael Alvarez", kind: "name" },
    ]);
    expect(row.impact.hours).toBe("143.5 hours for Nov 2026 go to Michael Alvarez");
    expect(row.impact.benefitsParts).toEqual([
      { text: "Counts toward " },
      { text: "Michael Alvarez", kind: "name" },
      { text: "'s eligibility for Dec 2026" },
    ]);
    expect(row.impact.benefits).toBe("Counts toward Michael Alvarez's eligibility for Dec 2026");
    expect(row.impact.followUpParts).toEqual([
      { text: "Opens a Worker Identity Review item: " },
      { text: "Reported SSN belongs to another worker (" },
      { text: "Ana Ruiz", kind: "name" },
      { text: ")" },
      { text: "." },
    ]);
    expect(row.impact.followUp).toBe("Opens a Worker Identity Review item: Reported SSN belongs to another worker (Ana Ruiz).");

    // Employer who does not report Michael gets untagged generic labels and no other-holder leak.
    env.staff = false;
    const empView = (await step.getData!(ctxFor(storage, data))) as any;
    const empRow = empView.rows[0];
    expect(empRow.impact.hoursParts).toEqual([
      { text: "143.5 hours for Nov 2026 go to " },
      { text: "an existing worker" },
    ]);
    expect(empRow.impact.benefitsParts).toEqual([
      { text: "Counts toward " },
      { text: "an existing worker" },
      { text: "'s eligibility for Dec 2026" },
    ]);
    expect(JSON.stringify(empRow)).not.toContain("Ana Ruiz");
    expect(JSON.stringify(empRow)).not.toContain("Michael Alvarez");
  });

  it("Item 2: re-upload invalidates scan via inputHash while preserving decisions on untouched rows across shifted indexes", async () => {
    env.mode = "stop_and_resolve";
    env.staff = false;
    const storage = makeStorage();
    storage.workerIdentityReview.workersReportedByEmployer.mockResolvedValue(new Set([MICHAEL.id]));
    const rowA = { ssn: "199-11-1113", firstName: "Michael", lastName: "Alvarez", dateOfBirth: "1985-03-02", numberOfHours: "100", employmentStatus: "Active" };
    const rowB = { ssn: "199-22-2222", firstName: "Grace", lastName: "Hopper", dateOfBirth: "1980-01-01", numberOfHours: "80", employmentStatus: "Active" };
    // File A: rowB at index 0, rowA (keying error) at index 1.
    const { step, data } = await scan(storage, [rowB, rowA], { uploadedFileId: "file-A" });
    expect(data.verifyNewWorkers.inputHash).toBeTruthy();

    // Employer acknowledges rowA at index 1.
    await step.submit!(ctxFor(storage, data, { rowIndex: 1, action: "acknowledge_a" }));
    const afterDecision = { ...data, ...saved(storage) };
    expect(afterDecision.newWorkerDecisions["1"]).toMatchObject({ kind: "acknowledge_a" });

    // Simulate uploading file B (rowB removed -> rowA shifts to index 0) BEFORE rescanning.
    const staleWizardData = { ...afterDecision, uploadedFileId: "file-B" };
    const stepB = buildVerifyStep(makeEngine([rowA]));
    const staleView = (await stepB.getData!(ctxFor(storage, staleWizardData))) as any;
    expect(staleView.outdated).toBe(true);
    expect(staleView.processBlocker).toContain("file changed");

    // Rescan file B with verifyNewWorkers cleared (as associateFile does) and newWorkerDecisions intact.
    const clearedBeforeRescan = { ...staleWizardData };
    delete clearedBeforeRescan.verifyNewWorkers;
    const engineB = {
      ...makeEngine([rowA]),
      loadMappedRows: async () => ({
        mappedRows: [rowA],
        wizard: { id: "wiz-1", entityId: EMPLOYER, data: { launchArguments: { year: 2026, month: 11 }, ...clearedBeforeRescan } },
      }),
    } as any;
    const stepBRescan = buildVerifyStep(engineB);
    const rescanOut = await stepBRescan.run!(ctxFor(storage, clearedBeforeRescan));
    const rescannedData = { ...clearedBeforeRescan, ...(rescanOut?.data as any) };
    expect(rescannedData.verifyNewWorkers.uploadedFileId).toBe("file-B");
    expect(rescannedData.verifyNewWorkers.inputHash).toBeTruthy();
    expect(rescannedData.verifyNewWorkers.inputHash).not.toBe(data.verifyNewWorkers.inputHash);
    expect(rescannedData.verifyNewWorkers.rows).toHaveLength(1);
    expect(rescannedData.verifyNewWorkers.rows[0].rowIndex).toBe(0);
    // Untouched rowA kept its decision even though it shifted from index 1 to index 0!
    expect(rescannedData.newWorkerDecisions["0"]).toMatchObject({ kind: "acknowledge_a" });
  });

  it("Item 1: detects duplicate new workers within the same file (Walter Twice, near SSN, Medium, twins, identical SSN, staff same_file_row & scale)", async () => {
    env.mode = "stop_and_resolve";
    const storage = makeStorage();
    storage.workers.findWorkerMatchCandidates.mockResolvedValue([]);

    // 1. Walter Twice (synthetic rows 37/38): same name & DOB, unrelated SSNs -> Strong, fix file only.
    const walter1 = { ssn: "199-74-1616", firstName: "Walter", lastName: "Twice", dateOfBirth: "1984-05-12", numberOfHours: "80", employmentStatus: "Active" };
    const walter2 = { ssn: "199-75-1717", firstName: "Walter", lastName: "Twice", dateOfBirth: "1984-05-12", numberOfHours: "40", employmentStatus: "Active" };
    // 2. Near SSN (1 digit apart) -> fix file only.
    const near1 = { ssn: "211-33-4444", firstName: "Sam", lastName: "Near", dateOfBirth: "1990-02-02", numberOfHours: "50", employmentStatus: "Active" };
    const near2 = { ssn: "211-33-4445", firstName: "Sam", lastName: "Near", dateOfBirth: "1990-02-02", numberOfHours: "50", employmentStatus: "Active" };
    // 3. Misspelled first name, same last name + DOB, unrelated SSNs -> Medium, offers create_new_possible_dup.
    const med1 = { ssn: "311-12-3456", firstName: "Jonathan", lastName: "Unique", dateOfBirth: "1987-09-09", numberOfHours: "60", employmentStatus: "Active" };
    const med2 = { ssn: "422-98-7654", firstName: "Jonathon", lastName: "Unique", dateOfBirth: "1987-09-09", numberOfHours: "60", employmentStatus: "Active" };
    // 4. Twins (different first names, same last name + DOB, unrelated SSNs) -> no flag.
    const twin1 = { ssn: "511-11-2222", firstName: "Alice", lastName: "Twinfamily", dateOfBirth: "1995-06-15", numberOfHours: "40", employmentStatus: "Active" };
    const twin2 = { ssn: "622-33-4444", firstName: "Brenda", lastName: "Twinfamily", dateOfBirth: "1995-06-15", numberOfHours: "40", employmentStatus: "Active" };
    // 5. Identical SSN -> unchanged (not flagged as same-file new-worker duplicate).
    const sameSsn1 = { ssn: "711-22-3333", firstName: "Exact", lastName: "Copy", dateOfBirth: "1992-01-01", numberOfHours: "40", employmentStatus: "Active" };
    const sameSsn2 = { ssn: "711-22-3333", firstName: "Exact", lastName: "Copy", dateOfBirth: "1992-01-01", numberOfHours: "40", employmentStatus: "Active" };

    const allRows = [walter1, walter2, near1, near2, med1, med2, twin1, twin2, sameSsn1, sameSsn2];
    const { step, data } = await scan(storage, allRows);
    const flaggedByIdx = new Map<number, any>(data.verifyNewWorkers.rows.map((r: any) => [r.rowIndex, r]));

    // Walter Twice: row 0 not flagged, row 1 flagged Strong with sameFileRow 1, fix_file only.
    expect(flaggedByIdx.has(0)).toBe(false);
    expect(flaggedByIdx.get(1)).toMatchObject({ scenario: "new_worker", level: "strong", stops: true, sameFileRow: 1 });
    expect(employerOptions(flaggedByIdx.get(1))).toEqual(["fix_file"]);

    // Near SSN: row 3 flagged, fix_file only.
    expect(flaggedByIdx.has(2)).toBe(false);
    expect(flaggedByIdx.get(3)).toMatchObject({ scenario: "new_worker", stops: true, sameFileRow: 3, nearSsnMatch: true });
    expect(employerOptions(flaggedByIdx.get(3))).toEqual(["fix_file"]);

    // Medium misspelled first name: row 5 flagged Medium, allows create_new_possible_dup.
    expect(flaggedByIdx.has(4)).toBe(false);
    expect(flaggedByIdx.get(5)).toMatchObject({ scenario: "new_worker", level: "medium", sameFileRow: 5 });
    expect(employerOptions(flaggedByIdx.get(5))).toEqual(["fix_file", "create_new_possible_dup"]);

    // Twins & identical SSN: neither flagged.
    expect(flaggedByIdx.has(6)).toBe(false);
    expect(flaggedByIdx.has(7)).toBe(false);
    expect(flaggedByIdx.has(8)).toBe(false);
    expect(flaggedByIdx.has(9)).toBe(false);

    // Staff chooses "Same person as Row 1" on row 1 -> planRow returns same_file_row targeting index 0.
    env.staff = true;
    await step.submit!(ctxFor(storage, data, { rowIndex: 1, action: "same_file_row" }));
    const afterSameFile = { ...data, ...saved(storage) };
    expect(planRow(afterSameFile, 1)).toMatchObject({ action: "same_file_row", sameFileTargetRowIndex: 0 });
    expect(afterSameFile.newWorkerDecisions["1"].sameFileTargetRowKey).toBeTruthy();

    // Staff chooses "create" on row 5 -> records notDuplicateWithRowIndex: 4.
    await step.submit!(ctxFor(storage, afterSameFile, { rowIndex: 5, action: "create" }));
    const afterCreate = { ...afterSameFile, ...saved(storage) };
    expect(planRow(afterCreate, 5)).toMatchObject({ action: "create", notDuplicateWithRowIndex: 4 });

    // Re-upload with a new row inserted BEFORE Walter Twice -> pair shifts from (0,1) to (1,2)
    // and sameFileTargetRowIndex remaps cleanly from 0 to 1.
    const filler = { ssn: "811-44-5555", firstName: "Filler", lastName: "Above", dateOfBirth: "1991-03-03", numberOfHours: "20", employmentStatus: "Active" };
    const shiftedRows = [filler, walter1, walter2];
    const shiftedWizardData = { ...afterSameFile };
    delete shiftedWizardData.verifyNewWorkers;
    const shiftedStep = buildVerifyStep({
      ...makeEngine(shiftedRows),
      loadMappedRows: async () => ({
        mappedRows: shiftedRows,
        wizard: { id: "wiz-1", entityId: EMPLOYER, data: { launchArguments: { year: 2026, month: 11 }, ...shiftedWizardData } },
      }),
    } as any);
    const shiftedOut = await shiftedStep.run!(ctxFor(storage, shiftedWizardData));
    const shiftedRescanned = { ...shiftedWizardData, ...(shiftedOut?.data as any) };
    expect(shiftedRescanned.newWorkerDecisions["2"]).toMatchObject({
      kind: "same_file_row",
      sameFileTargetRowIndex: 1,
    });
    expect(planRow(shiftedRescanned, 2)).toMatchObject({ action: "same_file_row", sameFileTargetRowIndex: 1 });

    // Re-upload where the earlier Walter Twice row is edited (different SSN) -> pair decision is dropped.
    const editedWalter1 = { ...walter1, ssn: "199-76-1818" };
    const editedRows = [editedWalter1, walter2];
    const editedWizardData = { ...afterSameFile };
    delete editedWizardData.verifyNewWorkers;
    const editedStep = buildVerifyStep({
      ...makeEngine(editedRows),
      loadMappedRows: async () => ({
        mappedRows: editedRows,
        wizard: { id: "wiz-1", entityId: EMPLOYER, data: { launchArguments: { year: 2026, month: 11 }, ...editedWizardData } },
      }),
    } as any);
    const editedOut = await editedStep.run!(ctxFor(storage, editedWizardData));
    const editedRescanned = { ...editedWizardData, ...(editedOut?.data as any) };
    expect(editedRescanned.newWorkerDecisions["1"]).toBeUndefined();
  });

  it("Item 4: Incorrectly reported SSN with matching name+DOB offers confirm_incorrect_ssn (no review item); mismatch removes entry on staff create", async () => {
    env.mode = "stop_and_resolve";
    const storage = makeStorage();
    (storage as any).workerSsnIdentity = { removeSystemId: vi.fn(async () => true) };

    // 1. Agreeing name+DOB on Incorrectly reported SSN -> flagged, employer confirms -> no review item.
    const repeatTypo = { ssn: "199-11-1113", firstName: "Michael", lastName: "Alvarez", dateOfBirth: "1985-03-02", numberOfHours: "100", employmentStatus: "Active" };
    storage.workers.findWorkerMatchCandidates.mockImplementationOnce(async () => [{
      workerId: MICHAEL.id,
      score: scoreWorkerMatch(
        normalizeIdentity({ given: "Michael", family: "Alvarez", ssn: "199111113", birthDate: "1985-03-02" }),
        normalizeIdentity({ ...MICHAEL, altSsns: [{ kind: "incorrectly_reported", value: "199111113" }] }),
      ),
    }]);
    env.staff = false;
    const { step, data } = await scan(storage, [repeatTypo]);
    const row = data.verifyNewWorkers.rows[0];
    expect(row).toMatchObject({ incorrectlyReportedConfirm: true, stops: true, openReview: false });
    expect(row.reviewItemId).toBeUndefined();
    // Privacy gate: when employer does NOT report the worker, only fix_file is offered; when employer reports them, confirm_incorrect_ssn is offered.
    expect(employerOptions({ ...row, reportedWorkerIds: [] })).toEqual(["fix_file"]);
    expect(employerOptions({ ...row, reportedWorkerIds: [MICHAEL.id] })).toEqual(["fix_file", "confirm_incorrect_ssn"]);

    row.reportedWorkerIds = [MICHAEL.id];
    await step.submit!(ctxFor(storage, data, { rowIndex: 0, action: "confirm_incorrect_ssn" }));
    const confirmed = { ...data, ...saved(storage) };
    expect(confirmed.newWorkerDecisions["0"]).toMatchObject({
      kind: "confirm_incorrect_ssn",
      openReview: false,
      result: { action: "attach", workerId: MICHAEL.id, replaceSsn: false, recordSystemId: null },
    });

    // 2. Disagreeing name+DOB on Incorrectly reported SSN -> opens staff review item; staff create removes the system ID.
    const differentPerson = { ssn: "199-11-1113", firstName: "Patricia", lastName: "Lindqvist", dateOfBirth: "1971-11-30", numberOfHours: "100", employmentStatus: "Active" };
    storage.workers.findWorkerMatchCandidates.mockImplementationOnce(async () => [{
      workerId: MICHAEL.id,
      score: scoreWorkerMatch(
        normalizeIdentity({ given: "Patricia", family: "Lindqvist", ssn: "199111113", birthDate: "1971-11-30" }),
        normalizeIdentity({ ...MICHAEL, altSsns: [{ kind: "incorrectly_reported", value: "199111113" }] }),
      ),
    }]);
    const { step: step2, data: data2 } = await scan(storage, [differentPerson]);
    const row2 = data2.verifyNewWorkers.rows[0];
    expect(row2).toMatchObject({ incorrectlyReportedMismatchWorkerId: MICHAEL.id, stops: true, openReview: true });
    expect(employerOptions(row2)).toEqual(["fix_file"]);

    env.staff = true;
    await step2.submit!(ctxFor(storage, data2, { rowIndex: 0, action: "create" }));
    expect((storage as any).workerSsnIdentity.removeSystemId).toHaveBeenCalledWith({
      workerId: MICHAEL.id,
      kind: "incorrectly_reported",
      value: "199111113",
    });
  });
});
