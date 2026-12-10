import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { randomUUID } from "node:crypto";
import { stringify } from "csv-stringify/sync";
import { sql } from "drizzle-orm";
const fixture = vi.hoisted(() => ({ uploads: new Map<string, any>() }));
vi.mock("../../../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../../../server/plugins/wizards/attachments", async original => ({
  ...await original<any>(),
  getWizardAttachment: vi.fn(async (id: string) => fixture.uploads.get(id)),
  downloadWizardAttachment: vi.fn(async (id: string) => fixture.uploads.get(id).bytes),
  createWizardAttachment: vi.fn(async (input: any) => {
    const record = { ...input, id: randomUUID() }; fixture.uploads.set(record.id, record); return record;
  }),
}));
vi.mock("../../../../server/plugins/_core", async original => ({
  ...await original<any>(), enforcePluginGating: async () => ({ ok: true }),
}));
vi.mock("../../../../server/plugins/wizards/entity-access", () => ({
  enforceWizardEntityAccess: async () => ({ ok: true }), enforceWizardRecordAccess: async () => ({ ok: true }),
}));
// The caller is employer-authorized (above) but never an administrator.
vi.mock("../../../../server/services/access-policy-evaluator", async original => ({
  ...await original<any>(),
  buildContext: async () => ({ user: null }),
  checkAccess: async () => ({ granted: false }),
  checkAccessInline: async () => ({ granted: false }),
}));
import { storage } from "../../../../server/storage";
import { db, databaseSourceInfo } from "../../../../server/storage/db";
import * as schema from "../../../../shared/schema";
import "../../components/sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours";
import "../../server/plugins/ledger/charge/plugins/sitespecific-bao-hourly";
import { registerChargePluginKind } from "../../../../server/plugins/ledger/charge";
import { updateComponentCache } from "../../../../server/services/component/cache";
import { __setDcFundEmployerCache } from "../../server/services/sitespecific/bao/dc-grant";
import { registerWizardDispatcherRoutes } from "../../../../server/plugins/wizards/dispatcher";
import { registerWizardRoutes } from "../../../../server/modules/wizards";
import { wizardPluginRegistry } from "../../../../server/plugins/wizards/registry";
import { BAO_STATUS_SERVER_OWNED, CORRECTION_RERUN_ADMIN_ONLY } from "../../shared/wizard-process-lifecycle";

/**
 * An ordinary monthly upload completes through Process; corrections can then
 * be created against it. Processing a correction replaces only the listed
 * workers' hours, leaves other workers and the original's withholding
 * allocations alone, and posts only the charge difference — even when two
 * corrections for the month run at once. Status is server-owned.
 */
describe.skipIf((databaseSourceInfo as any).source !== "isolated-test")("BAO monthly hours correction Process", () => {
  const YEAR = 2091, MONTH = 6, RATE = 4;
  let employerId: string, accountId: string, msId: string, industryId: string;
  let original: any, base: string, server: any;
  const ssn = { listed: "700-60-0001", other: "700-60-0002", newcomer: "700-60-0003" };
  const workers: Record<string, string> = {};
  const fields = ["ssn", "firstName", "lastName", "dateOfBirth", "employmentStatus", "numberOfHours",
    "phoneNumber", "addressLine1", "city", "state", "postalCode"];
  const row = (s: string, hours: number) =>
    [s, "Synthetic", "Fixture", "1985-06-08", "Active", String(hours), "5550100", "1 Test Street", "Test City", "MN", "55401"];

  async function readyToProcess(type: string, rows: string[][], extra: Record<string, unknown>, decisions: Record<string, string> = {}) {
    const fileId = randomUUID();
    fixture.uploads.set(fileId, { id: fileId, mimeType: "text/csv", fileName: "upload.csv", bytes: Buffer.from(stringify([fields, ...rows])) });
    const wizard = await storage.wizards.createMonthlyWizard({
      wizard: { type, entityId: employerId, status: "draft", currentStep: "process",
        data: { ...extra, uploadedFileId: fileId, hasHeaders: true, mode: "create", newWorkerDecisions: decisions,
          columnMapping: Object.fromEntries(fields.map((f, i) => [f, `col_${i}`])),
          validationResults: { totalRows: rows.length, validRows: rows.length, invalidRows: 0 },
          previewResults: { completedAt: new Date().toISOString() } } } as any,
      employerId, year: YEAR, month: MONTH,
    });
    await db.insert(schema.files).values({ id: fileId, fileName: "upload.csv", storagePath: `synthetic-fixture/${fileId}`,
      size: fixture.uploads.get(fileId).bytes.length, mimeType: "text/csv", uploadedBy: "synthetic-fixture",
      fileSystemId: "synthetic-fixture", entityType: "entity-files:wizard", entityId: wizard.id });
    await db.insert(schema.entityFiles).values({ contextId: "wizard", entityId: wizard.id, fileId, name: "Synthetic fixture" });
    return wizard;
  }
  async function processToEnd(id: string) {
    expect((await fetch(`${base}/api/wizards/${id}/dispatch/process/run`, { method: "POST" })).status).toBe(202);
    for (let i = 0; i < 1200; i++) {
      const loaded = await (await fetch(`${base}/api/wizards/${id}`)).json();
      if (loaded.data.progress.process.status !== "in_progress") return loaded;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error("Process did not terminate");
  }
  const createCorrection = () => wizardPluginRegistry.get("bao_monthly_hours_correction")!.create!({ storage,
    input: { type: "bao_monthly_hours_correction", status: "draft", entityId: employerId,
      data: { launchArguments: { year: YEAR, month: MONTH, confirmCorrectionFile: true } } } } as any) as Promise<any>;
  const monthHours = async () => {
    const rows = await db.execute(sql`select worker_id, sum(hours)::int as hours from worker_hours
      where employer_id = ${employerId} and year = ${YEAR} and month = ${MONTH} group by worker_id`);
    return Object.fromEntries(rows.rows.map((r: any) => [r.worker_id, r.hours]));
  };
  const charged = async () => {
    const rows = await db.execute(sql`select coalesce(sum(l.amount), 0)::numeric as amount from ledger l
      join ledger_ea ea on ea.id = l.ea_id where ea.account_id = ${accountId}`);
    return Number(rows.rows[0].amount);
  };

  beforeAll(async () => {
    registerChargePluginKind();
    await updateComponentCache("sitespecific.bao", true);
    await updateComponentCache("ledger", true);
    __setDcFundEmployerCache(null);
    const [industry] = await db.insert(schema.optionsIndustry).values({ name: "Synthetic Industry" }).returning();
    industryId = industry.id;
    const [ms] = await db.insert(schema.optionsWorkerMs).values({ name: "Synthetic Member", industryId,
      data: { sitespecific: { bao: { threshold: 120 } } } }).returning();
    msId = ms.id;
    const [employer] = await db.insert(schema.employers).values({ name: "Synthetic Employer", industryId }).returning();
    employerId = employer.id;
    const [account] = await db.insert(schema.ledgerAccounts).values({ name: "Synthetic Fund" }).returning();
    accountId = account.id;
    await db.insert(schema.optionsEmploymentStatus).values([
      { name: "Active", code: "active", employed: true }, { name: "FMLA", code: "fmla", employed: true },
    ]);
    await db.insert(schema.optionsWorkerWs).values([{ name: "Active" }, { name: "FMLA" }]);
    await db.insert(schema.sitespecificBaoEmployerRates).values({ employerId, accountId, effectiveYmd: "2020-01-01", rate: `${RATE}.00` });
    const [config] = await db.insert(schema.pluginConfigs).values({
      pluginKind: "charge", pluginId: "bao-hourly", name: "Synthetic Charge", enabled: true, data: {},
    }).returning();
    await db.insert(schema.pluginConfigsCharge).values({ id: config.id, scope: "employer", employerId, account: accountId });
    for (const key of ["listed", "other"] as const) {
      const worker = await storage.workers.createWorker(`Synthetic ${key}`);
      await storage.workers.updateWorkerSSN(worker.id, ssn[key]);
      await db.insert(schema.workerMsh).values({ workerId: worker.id, msId, industryId, date: "2020-01-01" });
      workers[key] = worker.id;
    }
    const app = express(); app.use(express.json());
    registerWizardDispatcherRoutes(app, (_req, _res, next) => next());
    registerWizardRoutes(app, (_req, _res, next) => next(), () => (_req, _res, next) => next());
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
  afterEach(() => vi.restoreAllMocks());

  it("refuses a correction until the ordinary monthly upload is processed, then the upload is completed", async () => {
    original = await readyToProcess("bao_monthly_hours", [row(ssn.listed, 100), row(ssn.other, 100)],
      { launchArguments: { year: YEAR, month: MONTH }, withholdingEnabled: false });
    expect((await createCorrection()).status).toBe(400);
    const loaded = await processToEnd(original.id);
    expect(loaded.data.progress.process.status).toBe("completed");
    expect(loaded.status).toBe("completed");
    expect(await charged()).toBeCloseTo(200 * RATE, 2);
    const created = await createCorrection();
    expect(created.wizard.data.correctsWizardId).toBe(original.id);
    expect(created.wizard.status).toBe("draft");
    // The compliance grid reads only the monthly upload, never the draft correction.
    const grid = await storage.wizardEmployerMonthly.listAllEmployersWithUploadsForRange(YEAR, MONTH, "bao_monthly_hours", 1);
    expect(grid.find(e => e.employer.id === employerId)!.uploads.map(u => [u.id, u.status])).toEqual([[original.id, "completed"]]);
    await storage.wizards.delete(created.wizard.id);
  }, 120_000);

  it("posts concurrent corrections one at a time: only listed workers change, charges match the final hours", async () => {
    const [ea] = await db.insert(schema.ledgerEa).values({ accountId, entityType: "worker", entityId: workers.other }).returning();
    await db.insert(schema.sitespecificBaoWithholdingAllocations).values({ wizardId: original.id, employerId,
      year: YEAR, month: MONTH, workerId: workers.other, workerEaId: ea.id, amount: "25.00" });
    const allocationsBefore = await storage.baoWithholdingAllocations.getByWizard(original.id);
    const link = { launchArguments: { year: YEAR, month: MONTH, confirmCorrectionFile: true }, correctsWizardId: original.id };
    const first = await readyToProcess("bao_monthly_hours_correction", [row(ssn.listed, 130), row(ssn.newcomer, 40)], link,
      { [ssn.newcomer.replace(/\D/g, "")]: "confirm" });
    const second = await readyToProcess("bao_monthly_hours_correction", [row(ssn.listed, 140)], link);
    const [a, b] = await Promise.all([processToEnd(first.id), processToEnd(second.id)]);
    expect(a.data.progress.process.status).toBe("completed");
    expect(b.data.progress.process.status).toBe("completed");
    expect(a.status).toBe("completed");

    const hours = await monthHours();
    expect([130, 140]).toContain(hours[workers.listed]);
    expect(hours[workers.other]).toBe(100);
    const newcomer = Object.keys(hours).find(id => id !== workers.listed && id !== workers.other)!;
    expect(hours[newcomer]).toBe(40);
    // Whatever order they ran in, billing equals the surviving hours.
    const total = Object.values(hours).reduce((sum: number, h: any) => sum + h, 0);
    expect(await charged()).toBeCloseTo(total * RATE, 2);

    expect(await storage.baoWithholdingAllocations.getByWizard(original.id)).toEqual(allocationsBefore);
    expect(await storage.baoWithholdingAllocations.getByWizard(first.id)).toEqual([]);

    // Locked once Process is admitted: no rerun, no delete.
    expect((await fetch(`${base}/api/wizards/${first.id}/dispatch/process/run`, { method: "POST" })).status).toBe(409);
    expect((await fetch(`${base}/api/wizards/${first.id}`, { method: "DELETE" })).status).toBe(409);
    expect(await storage.wizards.delete(first.id)).toBe(false);
  }, 180_000);

  it("keeps a non-administrator from demoting a completed correction to re-run its steps", async () => {
    // A correction recorded complete without an admitted Process run (e.g. migrated).
    const done = await storage.wizards.createMonthlyWizard({
      wizard: { type: "bao_monthly_hours_correction", entityId: employerId, status: "completed", currentStep: "map",
        data: { launchArguments: { year: YEAR, month: MONTH }, correctsWizardId: original.id } } as any,
      employerId, year: YEAR, month: MONTH,
    });
    const demote = await fetch(`${base}/api/wizards/${done.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "draft" }),
    });
    expect(demote.status).toBe(403);
    expect((await demote.json()).message).toBe(BAO_STATUS_SERVER_OWNED);
    expect((await storage.wizards.getById(done.id))?.status).toBe("completed");
    const rerun = await fetch(`${base}/api/wizards/${done.id}/dispatch/map/submit`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ columnMapping: {} }),
    });
    expect(rerun.status).toBe(403);
    expect((await rerun.json()).message).toBe(CORRECTION_RERUN_ADMIN_ONLY);
  });
});
