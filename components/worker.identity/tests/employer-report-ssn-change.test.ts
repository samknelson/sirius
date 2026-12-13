import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
  EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
  SSN_DOCUMENT_FILE_TYPE,
} from "@shared/worker-identity";
import { WorkerSsnIdentityError } from "../server/storage/workers/ssn-identity";

const state = vi.hoisted(() => ({
  user: { id: "user-emp-1", email: "employer@example.com" } as { id: string; email: string } | null,
  permissions: new Set<string>(["employer"]),
  employerMineGranted: new Set<string>(["emp-1"]),
  reportedWorkersByEmployer: new Map<string, Set<string>>([["emp-1", new Set(["worker-1"])]]),
  workerSsnById: new Map<string, string | null>([["worker-1", "199111112"], ["worker-2", "534129876"]]),
  workerIdentityById: new Map([
    [
      "worker-1",
      {
        workerId: "worker-1",
        siriusId: "S-100",
        displayName: "Michael Alvarez",
        given: "Michael",
        middle: null,
        family: "Alvarez",
        birthDate: "1985-03-02",
        ssn: "199111112",
      },
    ],
  ]),
  employerContactLinks: [
    { employerId: "emp-1", employer: { id: "emp-1", name: "Acme Corp", isActive: true } },
  ],
  recordedSystemIds: [] as Array<any>,
  createdReviewItems: [] as Array<any>,
  uploadedFiles: [] as Array<any>,
  replacedSsns: [] as Array<any>,
  componentEnabled: true,
}));

vi.mock("../../../server/storage", () => ({
  storage: {
    users: {
      userHasPermission: vi.fn(async (_userId: string, perm: string) => state.permissions.has(perm)),
    },
    contacts: {
      getContactByEmail: vi.fn(async (email: string) => (email === "employer@example.com" ? { id: "contact-emp-1", email } : null)),
    },
    employerContacts: {
      listByContactId: vi.fn(async () => state.employerContactLinks),
    },
    workerIdentityReview: {
      countOpen: vi.fn(async () => state.createdReviewItems.length),
      workersReportedByEmployer: vi.fn(async (employerId: string, workerIds: string[]) => {
        const set = state.reportedWorkersByEmployer.get(employerId) ?? new Set<string>();
        return new Set(workerIds.filter((id) => set.has(id)));
      }),
      loadWorkerIdentities: vi.fn(async (workerIds: string[]) => {
        const out = new Map<string, any>();
        for (const id of workerIds) {
          const ident = state.workerIdentityById.get(id);
          if (ident) out.set(id, ident);
        }
        return out;
      }),
      createDirectItem: vi.fn(async (input: any) => {
        const id = `review-${state.createdReviewItems.length + 1}`;
        state.createdReviewItems.push({ id, ...input });
        return id;
      }),
    },
    workerSsnIdentity: {
      checkSsnAvailableForReport: vi.fn(async (workerId: string, rawSsn: string) => {
        const digits = rawSsn.replace(/\D/g, "");
        if (digits.length !== 9 || digits.startsWith("000") || digits.startsWith("666") || digits.startsWith("9")) {
          throw new WorkerSsnIdentityError("invalid_ssn", "Invalid SSN");
        }
        if (!state.workerSsnById.has(workerId)) {
          throw new WorkerSsnIdentityError("worker_not_found", "Worker not found");
        }
        if (state.workerSsnById.get(workerId) === digits) {
          throw new WorkerSsnIdentityError("same_ssn", "This is already the worker's SSN.");
        }
        for (const [otherId, ssn] of state.workerSsnById.entries()) {
          if (otherId !== workerId && ssn === digits) {
            throw new WorkerSsnIdentityError(
              "ssn_belongs_to_other_worker",
              "This SSN belongs to another worker. Use the merge wizard if they are the same person.",
              otherId,
            );
          }
        }
        return digits;
      }),
      recordSystemId: vi.fn(async (input: any) => {
        const row = { id: `wid-${state.recordedSystemIds.length + 1}`, ...input };
        state.recordedSystemIds.push(row);
        return { ok: true, row, created: true };
      }),
      replaceSsn: vi.fn(async (input: any) => {
        state.replacedSsns.push(input);
        return { workerId: input.workerId, ssnChanged: true, historyId: "hist-1" };
      }),
    },
  },
}));

vi.mock("../../../server/storage/transaction-context", () => ({
  runInTransaction: async <T>(fn: () => Promise<T>) => fn(),
}));

vi.mock("../../../server/modules/masquerade", () => ({
  getEffectiveUser: vi.fn(async () => ({ dbUser: state.user })),
}));

vi.mock("../../../server/modules/components", () => ({
  requireComponent: () => (_req: any, res: any, next: any) => {
    if (!state.componentEnabled) return res.status(404).json({ message: "Component disabled" });
    return next();
  },
}));

vi.mock("../../../server/services/access-policy-evaluator", () => ({
  requireAccess: () => (_req: any, _res: any, next: any) => next(),
  checkAccessInline: vi.fn(async (_req: any, policy: string, entityId?: string) => {
    if (policy === "employer.mine" && entityId && state.employerMineGranted.has(entityId)) {
      return { granted: true };
    }
    return { granted: false, reason: "Denied" };
  }),
}));

vi.mock("../../../server/plugins/menu/badges", () => ({
  registerMenuBadge: vi.fn(),
}));

vi.mock("../../../server/services/entity-files/registry", () => ({
  getEntityFileContext: vi.fn((id: string) => (id === "worker" ? { id: "worker" } : null)),
}));

vi.mock("../../../server/services/entity-files/upload", () => ({
  uploadEntityAttachment: vi.fn(async (input: any) => {
    const id = `ef-${state.uploadedFiles.length + 1}`;
    state.uploadedFiles.push({ id, ...input });
    return { id };
  }),
}));

import { registerWorkerIdentityReviewRoutes } from "../server/modules/workers/identity-review";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    req.session = {};
    req.user = state.user ? { claims: { sub: state.user.id }, dbUser: state.user } : undefined;
    next();
  });
  registerWorkerIdentityReviewRoutes(
    app,
    (req: any, res, next) => (req.user ? next() : res.status(401).json({ message: "Unauthorized" })),
    () => (_req, _res, next) => next(),
  );
  return app;
}

describe("Employer report an SSN change outside uploads", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = buildApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  beforeEach(() => {
    state.user = { id: "user-emp-1", email: "employer@example.com" };
    state.permissions = new Set(["employer"]);
    state.employerMineGranted = new Set(["emp-1"]);
    state.reportedWorkersByEmployer = new Map([["emp-1", new Set(["worker-1"])]]);
    state.workerSsnById = new Map([["worker-1", "199111112"], ["worker-2", "534129876"]]);
    state.employerContactLinks = [
      { employerId: "emp-1", employer: { id: "emp-1", name: "Acme Corp", isActive: true } },
    ];
    state.recordedSystemIds = [];
    state.createdReviewItems = [];
    state.uploadedFiles = [];
    state.replacedSsns = [];
    state.componentEnabled = true;
  });

  it("saves Reported SSN (unconfirmed) without changing actual SSN and opens review item (without document)", async () => {
    const res = await fetch(`${baseUrl}/api/workers/worker-1/ssn/report-change`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newSsn: "523-45-6789", employerId: "emp-1" }),
    });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toMatchObject({
      reviewItemId: "review-1",
      reportedIdRowId: "wid-1",
      ssnLast4: "6789",
      documentAttached: false,
      documentFileId: null,
    });

    // Actual SSN is never replaced automatically.
    expect(state.replacedSsns).toHaveLength(0);
    expect(state.workerSsnById.get("worker-1")).toBe("199111112");

    // Reported SSN (unconfirmed) saved with employer_ssn_change_report origin.
    expect(state.recordedSystemIds).toHaveLength(1);
    expect(state.recordedSystemIds[0]).toMatchObject({
      workerId: "worker-1",
      kind: "reported_unconfirmed",
      value: "523456789",
      data: {
        employerId: "emp-1",
        wizardId: null,
        rowIndex: null,
        source: EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
      },
    });

    // Review item opened with expected reason and documentAttached: false.
    expect(state.createdReviewItems).toHaveLength(1);
    expect(state.createdReviewItems[0]).toMatchObject({
      scenario: "B",
      employerId: "emp-1",
      workerId: "worker-1",
      provisional: {
        reason: EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
        reviewReason: EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
        source: EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
        documentAttached: false,
        documentFileId: null,
      },
    });
    expect(state.uploadedFiles).toHaveLength(0);
  });

  it("attaches optional SSN document to the worker and records documentAttached: true on the review item", async () => {
    const form = new FormData();
    form.append("newSsn", "523-45-6789");
    form.append("employerId", "emp-1");
    form.append("file", new Blob(["%PDF-1.4 fake ssn card"], { type: "application/pdf" }), "ssa-letter.pdf");

    const res = await fetch(`${baseUrl}/api/workers/worker-1/ssn/report-change`, {
      method: "POST",
      body: form,
    });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toMatchObject({
      documentAttached: true,
      documentFileId: "ef-1",
    });
    expect(state.replacedSsns).toHaveLength(0);
    expect(state.uploadedFiles).toHaveLength(1);
    expect(state.uploadedFiles[0]).toMatchObject({
      entityId: "worker-1",
      uploadedBy: "user-emp-1",
      typeId: SSN_DOCUMENT_FILE_TYPE.id,
    });
    expect(state.createdReviewItems[0].provisional).toMatchObject({
      reviewReason: EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
      documentAttached: true,
      documentFileId: "ef-1",
    });
  });

  it("refuses conflicting SSN ownership BEFORE uploading any attachment", async () => {
    const form = new FormData();
    form.append("newSsn", "534-12-9876"); // belongs to worker-2
    form.append("employerId", "emp-1");
    form.append("file", new Blob(["%PDF-1.4 fake"], { type: "application/pdf" }), "ssa-letter.pdf");

    const res = await fetch(`${baseUrl}/api/workers/worker-1/ssn/report-change`, {
      method: "POST",
      body: form,
    });
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe("ssn_belongs_to_other_worker");
    expect(state.uploadedFiles).toHaveLength(0);
    expect(state.recordedSystemIds).toHaveLength(0);
    expect(state.createdReviewItems).toHaveLength(0);
  });

  it("refuses workers not reported by that employer", async () => {
    const form = new FormData();
    form.append("newSsn", "523-45-6789");
    form.append("employerId", "emp-1");
    form.append("file", new Blob(["%PDF-1.4 fake"], { type: "application/pdf" }), "ssa-letter.pdf");

    const res = await fetch(`${baseUrl}/api/workers/worker-2/ssn/report-change`, {
      method: "POST",
      body: form,
    });

    expect(res.status).toBe(403);
    expect(state.uploadedFiles).toHaveLength(0);
    expect(state.recordedSystemIds).toHaveLength(0);
    expect(state.createdReviewItems).toHaveLength(0);
  });

  it("refuses an employer user who does not have employer.mine for the submitted employerId", async () => {
    const res = await fetch(`${baseUrl}/api/workers/worker-1/ssn/report-change`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newSsn: "523-45-6789", employerId: "emp-other" }),
    });

    expect(res.status).toBe(403);
    expect(state.recordedSystemIds).toHaveLength(0);
    expect(state.createdReviewItems).toHaveLength(0);
  });

  it("reports eligibility accurately for reported vs unreported workers", async () => {
    const okRes = await fetch(`${baseUrl}/api/workers/worker-1/ssn/report-change/eligibility`);
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      eligible: true,
      employers: [{ id: "emp-1", name: "Acme Corp" }],
    });

    const deniedRes = await fetch(`${baseUrl}/api/workers/worker-2/ssn/report-change/eligibility`);
    expect(deniedRes.status).toBe(200);
    expect(await deniedRes.json()).toEqual({
      eligible: false,
      employers: [],
    });
  });
});
