/**
 * Verify Workers decisions are enforced where rows are actually written and
 * cannot be forged through the generic wizard update: held/removed rows are
 * skipped in BOTH feed modes, a chosen worker keeps its identity, and a
 * client PATCH can never write the scan or the decisions.
 */
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ names: [] as string[], dobs: [] as string[], hours: [] as string[] }));
vi.mock("../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../server/storage/index.js", () => ({
  storage: {
    workers: {
      getWorkersBySSNs: vi.fn(async () => new Map([["111223333", { id: "worker-own" }]])),
      updateWorkerContactNameComponents: vi.fn(async (id: string) => { calls.names.push(id); }),
      updateWorkerContactBirthDate: vi.fn(async (id: string) => { calls.dobs.push(id); }),
      createWorker: vi.fn(async () => { throw new Error("must not create"); }),
      updateWorkerSSN: vi.fn(),
    },
    ledger: { entries: { getByReference: vi.fn(async () => []) } },
    wizards: { update: vi.fn(async () => ({})) },
  },
}));

import { FeedWizard } from "../../server/plugins/wizards/engine/feed";
import { prepareBaoDataUpdate } from "../../components/sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours";

function fakeEngine(mode: "create" | "update", plans: Record<number, unknown>) {
  const rows = [
    { ssn: "111-22-3333", firstName: "Removed", lastName: "Row" },
    { ssn: "111-22-3333", firstName: "Held", lastName: "Row" },
    { ssn: "444-55-6666", firstName: "Chosen", lastName: "Row", dateOfBirth: "1980-01-01" },
  ];
  return Object.assign(Object.create(FeedWizard.prototype), {
    loadMappedRows: async () => ({ wizard: { id: "wiz", data: {} }, wizardData: { validationResults: {} },
      file: null, rawRows: [], hasHeaders: true, mode, mappedRows: rows }),
    parseDate: (v: string) => v,
    resolveRowWorker: async (i: number) => plans[i],
    processWorkerHours: async (workerId: string) => { calls.hours.push(workerId); },
    generateResultsCsv: async () => undefined,
  });
}

describe("feed processing applies Verify decisions in both modes", () => {
  for (const mode of ["create", "update"] as const) {
    it(`${mode} mode: skips held/removed rows and posts a chosen worker without changing its identity`, async () => {
      calls.names.length = 0; calls.dobs.length = 0; calls.hours.length = 0;
      const engine = fakeEngine(mode, {
        0: { skip: "Removed from this upload in Verify Workers" },
        1: { skip: "Held for fund review" },
        2: { workerId: "worker-chosen", message: "Hours posted to the existing worker chosen in Verify Workers" },
      });
      const results = await FeedWizard.prototype.processFeedData.call(engine, "wiz");
      expect(results.skippedCount).toBe(2);
      expect(results.rowResults.map((r: any) => r.status)).toEqual(["skipped", "skipped", "success"]);
      expect(calls.hours).toEqual(["worker-chosen"]);
      expect(calls.names).toEqual([]);
      expect(calls.dobs).toEqual([]);
    });
  }

  it("refuses a row whose plan blocks it", async () => {
    const engine = fakeEngine("update", { 0: { block: "A Strong match must be resolved" }, 1: { skip: "x" }, 2: { skip: "x" } });
    const results = await FeedWizard.prototype.processFeedData.call(engine, "wiz");
    expect(results.rowResults[0]).toMatchObject({ status: "error", message: expect.stringContaining("Strong match") });
  });
});

describe("generic wizard updates cannot write Verify state", () => {
  const stored = {
    uploadedFileId: "f1", validationResults: { totalRows: 1 },
    verifyNewWorkers: { version: 2, blocking: true, rows: [{ rowIndex: 0, held: true }] },
    newWorkerDecisions: {},
  };
  const existing = { id: "wiz", type: "bao_monthly_hours", data: stored } as any;

  it("keeps the stored scan and decisions when a PATCH tries to replace them", () => {
    const incoming = {
      verifyNewWorkers: { version: 2, blocking: true, rows: [] },
      newWorkerDecisions: { 0: { decision: "use_existing", workerId: "any-worker", rowKey: "k" } },
    };
    const out = prepareBaoDataUpdate({ existing, incoming, merged: { ...stored, ...incoming } }) as any;
    expect(out.data.verifyNewWorkers).toEqual(stored.verifyNewWorkers);
    expect(out.data.newWorkerDecisions).toEqual({});
  });

  it("does not let a PATCH add Verify state that the step never wrote", () => {
    const bare = { id: "wiz", type: "bao_monthly_hours", data: { uploadedFileId: "f1", validationResults: { totalRows: 1 } } } as any;
    const incoming = { newWorkerDecisions: { 0: { decision: "remove", rowKey: "k" } } };
    const out = prepareBaoDataUpdate({ existing: bare, incoming, merged: { ...bare.data, ...incoming } }) as any;
    expect(out.data).not.toHaveProperty("newWorkerDecisions");
  });
});
