/**
 * Automated tests for Task #1192:
 * - C8: Unmatched invalid SSN/ITIN/placeholder rejection at validation in every
 *   upload mode (post_and_flag, stop_and_resolve, unset) when allowInvalidTaxId
 *   is off, passing when allowInvalidTaxId is on, and matched Scenario C rows
 *   passing validation.
 * - Worker Identity Review for B3 (includes X in candidates, names X, confirm
 *   keep_actual marks reported SSN as incorrectly_reported on Y) and deferred
 *   alias recording on differentPerson confirm.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  uploadMode: "post_and_flag" as "post_and_flag" | "stop_and_resolve" | null,
  allowInvalidTaxId: false,
  candidates: [] as any[],
  reviewItem: null as any,
  identities: new Map<string, any>(),
  reportedSsns: [] as any[],
}));

vi.mock("../../../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../../worker.duplicates/server/services/worker-match/settings", async (original) => {
  const real = await original<any>();
  const current = () => ({
    ...real.DEFAULT_WORKER_MATCH_SETTINGS,
    uploadMode: state.uploadMode,
    allowInvalidTaxId: state.allowInvalidTaxId,
  });
  return { ...real, getWorkerMatchSettings: async () => current(), getWorkerMatchSettingsSync: () => current() };
});
vi.mock("../../server/services/sitespecific/bao/dc-settings", async (original) => ({
  ...(await original<any>()),
  getDcRetiredDisabilityRowMode: async () => "flag",
}));
vi.mock("../../../../server/storage/unified-options", async (original) => {
  const real = await original<any>();
  return {
    ...real,
    createUnifiedOptionsStorage: () => ({
      ...real.createUnifiedOptionsStorage(),
      list: async () => [{ id: "active", name: "Active", code: "active", employed: true }],
    }),
  };
});
vi.mock("../../../../server/storage/transaction-context", () => ({
  runOutsideTransaction: async (fn: any) => fn(),
  runInTransaction: async (fn: () => Promise<unknown>) => fn(),
}));

import { storage } from "../../../../server/storage";
import {
  B3_SSN_BELONGS_TO_DIFFERENT_WORKER_MESSAGE,
  BaoMonthlyHoursCorrectionWizard,
  BaoMonthlyHoursWizard,
  SSN_BELONGS_TO_DIFFERENT_PERSON_MESSAGE,
  UNMATCHED_INVALID_SSN_MESSAGE,
} from "../../server/plugins/wizards/engine/types/bao_monthly_hours";
import {
  confirmIdentityReviewItem,
  getIdentityReviewDetail,
} from "../../../worker.identity/server/services/worker-identity-review";
import { normalizeIdentity, scoreWorkerMatch } from "../../../worker.duplicates/server/services/worker-match";

function validRow(extra: Record<string, unknown> = {}) {
  return {
    ssn: "512-34-5678",
    firstName: "Rosa",
    lastName: "Delgado",
    dateOfBirth: "1988-02-09",
    employmentStatus: "Active",
    numberOfHours: "160",
    phoneNumber: "5550100",
    addressLine1: "1 Test St",
    city: "Test",
    state: "MN",
    postalCode: "55401",
    ...extra,
  };
}

beforeEach(() => {
  state.uploadMode = "post_and_flag";
  state.allowInvalidTaxId = false;
  state.candidates = [];
  state.reviewItem = null;
  state.identities = new Map();
  state.reportedSsns = [];
  vi.restoreAllMocks();
  vi.spyOn(storage.wizards, "getById").mockResolvedValue({ id: "wiz-1", entityId: "emp-1" } as any);
  vi.spyOn(storage.wizards, "mergeData").mockResolvedValue({ id: "wiz-1" } as any);
  vi.spyOn(storage.wizardEmploymentStatusMappings, "getByEmployer").mockResolvedValue([]);
  vi.spyOn(storage.workers, "getWorkersBySSNs").mockResolvedValue(new Map());
  vi.spyOn(storage.workers, "getWorkerBySSN").mockResolvedValue(undefined);
  vi.spyOn(storage.workers, "findWorkerMatchCandidates").mockImplementation(async () => state.candidates);
  vi.spyOn(storage.workerIdentityReview, "loadWorkerIdentities").mockImplementation(async () => state.identities);
  vi.spyOn(storage.workerIdentityReview, "workersReportedByEmployer").mockResolvedValue(new Set());
});

describe("C8: unmatched invalid SSN validation", () => {
  for (const mode of ["post_and_flag", "stop_and_resolve", null] as const) {
    it(`rejects unmatched ITIN, placeholder, and zero-segment SSNs in mode=${String(mode)} when allowInvalidTaxId is off`, async () => {
      state.uploadMode = mode;
      state.allowInvalidTaxId = false;
      const wizard = new BaoMonthlyHoursWizard();
      const rows = [
        validRow({ ssn: "912-70-1234" }), // ITIN
        validRow({ ssn: "000-00-0000" }), // placeholder all zeros
        validRow({ ssn: "123-45-6789" }), // placeholder sequence
        validRow({ ssn: "666-12-3456" }), // reserved area
        validRow({ ssn: "512-00-1234" }), // zero group
        validRow({ ssn: "512-34-0000" }), // zero serial
        validRow({ ssn: "512-34-5678" }), // valid SSN
      ];
      vi.spyOn(wizard, "loadMappedRows").mockResolvedValue({ mappedRows: rows, mode: "create" } as any);
      const res = await wizard.validateFeedData("wiz-1");
      expect(res.invalidRows).toBe(6);
      expect(res.validRows).toBe(1);
      for (let i = 0; i < 6; i++) {
        expect(res.errors).toContainEqual(
          expect.objectContaining({
            rowIndex: i,
            field: "ssn",
            message: UNMATCHED_INVALID_SSN_MESSAGE,
          }),
        );
      }
      expect(res.errors.some((e) => e.rowIndex === 6)).toBe(false);
    });

    it(`allows unmatched invalid SSNs in mode=${String(mode)} when allowInvalidTaxId is on`, async () => {
      state.uploadMode = mode;
      state.allowInvalidTaxId = true;
      const wizard = new BaoMonthlyHoursWizard();
      const rows = [
        validRow({ ssn: "912-70-1234" }),
        validRow({ ssn: "000-00-0000" }),
        validRow({ ssn: "123-45-6789" }),
      ];
      vi.spyOn(wizard, "loadMappedRows").mockResolvedValue({ mappedRows: rows, mode: "create" } as any);
      const res = await wizard.validateFeedData("wiz-1");
      expect(res.invalidRows).toBe(0);
      expect(res.validRows).toBe(3);
    });
  }

  it("allows an invalid SSN that matches an existing worker by Alternate Tax ID or Strong name+DOB", async () => {
    const rosa = normalizeIdentity({ given: "Rosa", family: "Delgado", birthDate: "1988-02-09", ssn: null });
    const incoming = normalizeIdentity({ given: "Rosa", family: "Delgado", birthDate: "1988-02-09", ssn: "912-70-1234" });
    state.candidates = [{ workerId: "w-rosa", score: scoreWorkerMatch(incoming, rosa) }];

    const wizard = new BaoMonthlyHoursWizard();
    vi.spyOn(wizard, "loadMappedRows").mockResolvedValue({
      mappedRows: [validRow({ ssn: "912-70-1234" })],
      mode: "create",
    } as any);
    const res = await wizard.validateFeedData("wiz-1");
    expect(res.invalidRows).toBe(0);
    expect(res.validRows).toBe(1);

    // Also passes when matched by Alternate Tax ID system ID.
    const rosaWithAlt = normalizeIdentity({
      given: "Different", family: "Name", birthDate: "1970-01-01", ssn: null,
      altSsns: [{ kind: "alt_tax_id", value: "912701234" }],
    });
    state.candidates = [{ workerId: "w-rosa", score: scoreWorkerMatch(incoming, rosaWithAlt) }];
    const resAlt = await wizard.validateFeedData("wiz-1");
    expect(resAlt.invalidRows).toBe(0);
    expect(resAlt.validRows).toBe(1);
  });

  it("memoizes invalid-SSN candidate lookups within a validation pass by (padded SSN, normalized name, DOB)", async () => {
    const findSpy = vi.mocked(storage.workers.findWorkerMatchCandidates);
    const rosa = normalizeIdentity({ given: "Rosa", family: "Delgado", birthDate: "1988-02-09", ssn: null });
    findSpy.mockImplementation(async (row) => {
      if (row.ssn === "912701234") {
        const incoming = normalizeIdentity({
          given: row.given ?? null,
          family: row.family ?? null,
          birthDate: row.birthDate ?? null,
          ssn: row.ssn ?? null,
        });
        return [{ workerId: "w-rosa", score: scoreWorkerMatch(incoming, rosa) }] as any;
      }
      return [];
    });

    const wizard = new BaoMonthlyHoursWizard();
    const rows = [
      // Same unmatched person repeated 3 times with formatting differences -> 1 lookup, 3 errors
      validRow({ ssn: "000-00-0000", firstName: "Elena", lastName: "Vega", dateOfBirth: "1990-05-14" }),
      validRow({ ssn: "000000000", firstName: " ELENA ", lastName: "vega", dateOfBirth: "5/14/90" }),
      validRow({ ssn: "000-00-0000", firstName: "Elena", lastName: "Vega Jr.", dateOfBirth: "05/14/1990" }),
      // Different DOB -> distinct lookup, 1 error
      validRow({ ssn: "000-00-0000", firstName: "Elena", lastName: "Vega", dateOfBirth: "1991-05-14" }),
      // Different name -> distinct lookup, 1 error
      validRow({ ssn: "000-00-0000", firstName: "Marco", lastName: "Vega", dateOfBirth: "1990-05-14" }),
      // Matched invalid SSN repeated twice -> 1 lookup, 0 errors
      validRow({ ssn: "912-70-1234", firstName: "Rosa", lastName: "Delgado", dateOfBirth: "1988-02-09" }),
      validRow({ ssn: "912701234", firstName: "ROSA", lastName: "DELGADO", dateOfBirth: "2/9/88" }),
    ];
    vi.spyOn(wizard, "loadMappedRows").mockResolvedValue({ mappedRows: rows, mode: "create" } as any);

    const res = await wizard.validateFeedData("wiz-1");
    expect(findSpy).toHaveBeenCalledTimes(4);
    expect(res.invalidRows).toBe(5);
    expect(res.validRows).toBe(2);
    for (const idx of [0, 1, 2, 3, 4]) {
      expect(res.errors).toContainEqual({
        rowIndex: idx,
        field: "ssn",
        message: UNMATCHED_INVALID_SSN_MESSAGE,
        value: "000-00-0000",
      });
    }
    expect(res.errors.some((e) => e.rowIndex === 5 || e.rowIndex === 6)).toBe(false);

    // A new validation pass does not reuse the previous pass's memo.
    findSpy.mockClear();
    await wizard.validateFeedData("wiz-1");
    expect(findSpy).toHaveBeenCalledTimes(4);
  });
});

describe("Worker Identity Review: B3 detail and deferred alias confirm", () => {
  it("B3 review detail names X, includes X in candidates even when score.level is none, and offers confirmSsn + merge", async () => {
    const item = {
      id: "rev-b3",
      scenario: "B",
      wizardId: "wiz-1",
      rowIndex: 0,
      employerId: "emp-1",
      workerId: "wY",
      payload: { firstName: "Patricia", lastName: "Lindqvist", ssn: "199-11-1112", dateOfBirth: "1971-11-30" },
      provisional: {
        action: "attach",
        workerId: "wY",
        reviewReason: "Reported SSN belongs to another worker",
        ssnWorkerId: "wX",
        candidateIds: ["wY", "wX"],
      },
      status: "open",
      employerWaiting: false,
      resolvedBy: null,
      resolvedAt: null,
      note: null,
      createdAt: new Date("2026-12-08T12:00:00Z"),
      employerName: "Test Employer",
      uploadYear: 2026,
      uploadMonth: 11,
      wizardType: "bao_monthly_hours",
      wizardStatus: "completed",
      resolvedByEmail: null,
    };
    vi.spyOn(storage.workerIdentityReview, "listView").mockResolvedValue([item] as any);
    vi.spyOn(storage.workerIdentityReview, "loadWorkerIdentities").mockImplementation(async (ids: string[]) => {
      const m = new Map<string, any>();
      if (ids.includes("wY")) {
        m.set("wY", { workerId: "wY", siriusId: "1001", displayName: "Patricia Lindqvist", given: "Patricia", middle: null, family: "Lindqvist", birthDate: "1971-11-30", ssn: "523456789" });
      }
      if (ids.includes("wX")) {
        m.set("wX", { workerId: "wX", siriusId: "1002", displayName: "Michael Alvarez", given: "Michael", middle: null, family: "Alvarez", birthDate: "1985-03-02", ssn: "199111112" });
      }
      return m;
    });
    vi.spyOn(storage.workerSsnIdentity, "listSystemIds").mockResolvedValue([
      { id: "sys-1", workerId: "wY", typeId: "system:ssn-reported-unconfirmed", value: "199111112", data: {} } as any,
    ]);
    // Simulate findWorkerMatchCandidates returning empty (level "none" for X).
    state.candidates = [];

    const detail = await getIdentityReviewDetail("rev-b3", true);
    expect(detail.reason).toBe("Reported SSN belongs to another worker (Michael Alvarez)");
    expect(detail.worker?.id).toBe("wY");
    expect(detail.candidates).toEqual([
      expect.objectContaining({
        id: "wX",
        name: "Michael Alvarez",
        reasons: ["Holds the reported SSN on file"],
      }),
    ]);
    expect(detail.actions.confirmSsn).toBe(true);
    expect(detail.actions.merge).toBe(true);
    expect(detail.actions.recordMerge).toBe(true);
  });

  it("confirmIdentityReviewItem records the uploaded name as an alias on X when Scenario D had recordAlias: false", async () => {
    const item = {
      id: "rev-d",
      scenario: "D",
      wizardId: "wiz-1",
      rowIndex: 0,
      employerId: "emp-1",
      workerId: "wX",
      payload: { firstName: "Patricia", lastName: "Lindqvist", ssn: "199-11-1112", dateOfBirth: "1971-11-30" },
      provisional: { action: "attach", workerId: "wX", recordAlias: false, reviewReason: "SSN belongs to someone with a different name and birth date" },
      status: "open",
      employerWaiting: false,
      resolvedBy: null,
      resolvedAt: null,
      note: null,
      createdAt: new Date("2026-12-08T12:00:00Z"),
      employerName: "Test Employer",
      uploadYear: 2026,
      uploadMonth: 11,
      wizardType: "bao_monthly_hours",
      wizardStatus: "completed",
      resolvedByEmail: null,
    };
    vi.spyOn(storage.workerIdentityReview, "lockForAction").mockResolvedValue(item as any);
    vi.spyOn(storage.workerIdentityReview, "listView").mockResolvedValue([item] as any);
    vi.spyOn(storage.workers, "getWorker").mockResolvedValue({ id: "wX", contactId: "contact-x" } as any);
    const recordNameSpy = vi.spyOn(storage.contactNames, "recordName").mockResolvedValue({ name: { id: "alias-1" }, created: true, isLegalName: false } as any);
    const resolveSpy = vi.spyOn(storage.workerIdentityReview, "resolve").mockResolvedValue(true);

    await confirmIdentityReviewItem("rev-d", "staff-1", "Verified with employer");

    expect(recordNameSpy).toHaveBeenCalledWith({
      contactId: "contact-x",
      given: "Patricia",
      family: "Lindqvist",
      kind: "alias",
      source: "upload",
      employerId: "emp-1",
    });
    expect(resolveSpy).toHaveBeenCalledWith("rev-d", {
      status: "confirmed",
      resolvedBy: "staff-1",
      note: "Verified with employer",
      decision: "confirmed",
    });
  });

  it("getIdentityReviewDetail surfaces Scenario A employerAcknowledgment and Scenario B documentAttached status", async () => {
    const item = {
      id: "rev-b-doc",
      scenario: "B",
      wizardId: "wiz-1",
      rowIndex: 0,
      employerId: "emp-1",
      workerId: "wY",
      payload: { firstName: "Patricia", lastName: "Lindqvist", ssn: "534-12-9876", dateOfBirth: "1971-11-30" },
      provisional: {
        action: "attach",
        workerId: "wY",
        reviewReason: "Employer reports this worker's SSN changed",
        documentAttached: true,
        documentFileId: "file-99",
        employerAcknowledgment: {
          userId: "u-1",
          userEmail: "hr@example.org",
          userName: "Jamie HR",
          acknowledgedAt: "2026-12-10T15:00:00.000Z",
        },
      },
      status: "open",
      employerWaiting: false,
      resolvedBy: null,
      resolvedAt: null,
      note: null,
      createdAt: new Date("2026-12-10T15:00:00Z"),
      employerName: "Test Employer",
      uploadYear: 2026,
      uploadMonth: 11,
      wizardType: "bao_monthly_hours",
      wizardStatus: "completed",
      resolvedByEmail: null,
    };
    vi.spyOn(storage.workerIdentityReview, "listView").mockResolvedValue([item] as any);
    vi.spyOn(storage.workerIdentityReview, "loadWorkerIdentities").mockResolvedValue(new Map([
      ["wY", { workerId: "wY", siriusId: "1001", displayName: "Patricia Lindqvist", given: "Patricia", middle: null, family: "Lindqvist", birthDate: "1971-11-30", ssn: "523456789" }],
    ]) as any);
    vi.spyOn(storage.workerSsnIdentity, "listSystemIds").mockResolvedValue([
      { id: "sys-1", workerId: "wY", typeId: "system:ssn-reported-unconfirmed", value: "534129876", data: {} } as any,
    ]);
    const detail = await getIdentityReviewDetail("rev-b-doc", true);
    expect(detail.reason).toBe("Employer reports this worker's SSN changed");
    expect(detail.documentAttached).toBe(true);
    expect(detail.documentFileId).toBe("file-99");
    expect(detail.employerAcknowledgment).toEqual({
      userId: "u-1",
      userEmail: "hr@example.org",
      userName: "Jamie HR",
      acknowledgedAt: "2026-12-10T15:00:00.000Z",
    });
  });
});

describe("B3 and D8 hard validation rejects across all upload modes + employer-scoped D8 hint", () => {
  const WORKER_X = {
    workerId: "wX",
    siriusId: "1001",
    displayName: "Michael Alvarez",
    given: "Michael",
    middle: null,
    family: "Alvarez",
    birthDate: "1985-03-02",
    ssn: "199111112",
  };
  const WORKER_Y = {
    workerId: "wY",
    siriusId: "1002",
    displayName: "Patricia Lindqvist",
    given: "Patricia",
    middle: null,
    family: "Lindqvist",
    birthDate: "1971-11-30",
    ssn: "523456789",
  };

  for (const mode of [null, "post_and_flag", "stop_and_resolve"] as const) {
    it(`rejects D8 on Validate in mode=${String(mode)} and appends hint ONLY when matched worker is reported by uploading employer`, async () => {
      state.uploadMode = mode;
      const incoming = normalizeIdentity({
        given: "P", family: "Lindqvist", birthDate: "1971-11-30", ssn: "199111112",
      });
      const yNorm = normalizeIdentity({
        given: WORKER_Y.given, family: WORKER_Y.family, birthDate: WORKER_Y.birthDate, ssn: WORKER_Y.ssn,
      });
      state.candidates = [{ workerId: WORKER_Y.workerId, score: scoreWorkerMatch(incoming, yNorm) }];
      state.identities = new Map([
        [WORKER_X.workerId, WORKER_X],
        [WORKER_Y.workerId, WORKER_Y],
      ]);
      vi.mocked(storage.workers.getWorkersBySSNs).mockResolvedValue(new Map([[WORKER_X.ssn, { id: WORKER_X.workerId }]]) as any);

      // Case 1: Uploading employer does NOT report worker Y -> no hint, no worker name leak.
      vi.mocked(storage.workerIdentityReview.workersReportedByEmployer).mockResolvedValue(new Set());
      const wizard = new BaoMonthlyHoursWizard();
      const row = validRow({ ssn: "199-11-1112", firstName: "P", lastName: "Lindqvist", dateOfBirth: "1971-11-30" });
      vi.spyOn(wizard, "loadMappedRows").mockResolvedValue({ mappedRows: [row], mode: "create" } as any);
      const resNoHint = await wizard.validateFeedData("wiz-1");
      expect(resNoHint.invalidRows).toBe(1);
      expect(resNoHint.errors[0].message).toBe(SSN_BELONGS_TO_DIFFERENT_PERSON_MESSAGE);
      expect(resNoHint.errors[0].message).not.toContain("Patricia");
      expect(resNoHint.errors[0].message).not.toContain("Michael");
      expect((resNoHint.errors[0] as any).hintWorkerId).toBeUndefined();

      // Case 2: Uploading employer DOES report worker Y -> appends hint with name + SSN last 4 + hintWorkerId.
      vi.mocked(storage.workerIdentityReview.workersReportedByEmployer).mockResolvedValue(new Set([WORKER_Y.workerId]));
      const resWithHint = await wizard.validateFeedData("wiz-1");
      expect(resWithHint.invalidRows).toBe(1);
      expect(resWithHint.errors[0].message).toBe(
        `${SSN_BELONGS_TO_DIFFERENT_PERSON_MESSAGE} A worker you report, Patricia Lindqvist, SSN ending 6789, has this name and date of birth. Did you mean their SSN?`,
      );
      expect((resWithHint.errors[0] as any).hintWorkerId).toBe(WORKER_Y.workerId);
    });

    it(`rejects B3 on Validate in mode=${String(mode)} for both monthly uploads and corrections`, async () => {
      state.uploadMode = mode;
      const incoming = normalizeIdentity({
        given: "Patricia", family: "Lindqvist", birthDate: "1971-11-30", ssn: "199111112",
      });
      const yNorm = normalizeIdentity({
        given: WORKER_Y.given, family: WORKER_Y.family, birthDate: WORKER_Y.birthDate, ssn: WORKER_Y.ssn,
      });
      state.candidates = [{ workerId: WORKER_Y.workerId, score: scoreWorkerMatch(incoming, yNorm) }];
      state.identities = new Map([
        [WORKER_X.workerId, WORKER_X],
        [WORKER_Y.workerId, WORKER_Y],
      ]);
      vi.mocked(storage.workers.getWorkersBySSNs).mockResolvedValue(new Map([[WORKER_X.ssn, { id: WORKER_X.workerId }]]) as any);
      vi.mocked(storage.workerIdentityReview.workersReportedByEmployer).mockResolvedValue(new Set());

      const row = validRow({ ssn: "199-11-1112", firstName: "Patricia", lastName: "Lindqvist", dateOfBirth: "1971-11-30" });
      for (const wizard of [new BaoMonthlyHoursWizard(), new BaoMonthlyHoursCorrectionWizard()]) {
        vi.spyOn(wizard, "loadMappedRows").mockResolvedValue({ mappedRows: [row], mode: "create" } as any);
        const res = await wizard.validateFeedData("wiz-1");
        expect(res.invalidRows).toBe(1);
        expect(res.errors[0]).toMatchObject({
          rowIndex: 0,
          field: "ssn",
          message: B3_SSN_BELONGS_TO_DIFFERENT_WORKER_MESSAGE,
        });
      }
    });
  }
});
