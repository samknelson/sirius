import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { eq, sql } from "drizzle-orm";
import { storage } from "../../../../server/storage";
import { db, databaseSourceInfo } from "../../../../server/storage/db";
import { getClient, isInTransaction } from "../../../../server/storage/transaction-context";
import * as schema from "@shared/schema";
import { registerWizardDispatcherRoutes } from "../../../../server/plugins/wizards/dispatcher";
import { wizardPluginRegistry } from "../../../../server/plugins/wizards/registry";
import * as notesConfig from "../../../../server/services/entity-notes/config";
import * as masquerade from "../../../../server/modules/masquerade";
import "../../server/plugins/wizards/plugins/bao-care-incentives";
import "../../server/plugins/ledger/charge/plugins/sitespecific-bao-care-incentive";

const fixture = vi.hoisted(() => ({
  bytes: Buffer.from("worker,date\nCI-1,2026-05-14\nCI-1,2026-05-14\nunknown,2026-05-14\nCI-1,2026-05-15\n"),
}));
vi.mock("../../../../server/plugins/wizards/attachments", () => ({
  downloadWizardAttachment: async () => fixture.bytes,
  createWizardAttachment: vi.fn(),
}));
// Authentication/component admission is not the ownership contract under test.
vi.mock("../../../../server/plugins/_core/gating", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../server/plugins/_core/gating")>(),
  enforcePluginGating: async () => ({ ok: true }),
}));

const TYPE = "bao_care_incentives";
const CHARGE = "sitespecific-bao-care-incentive";
const plugin = () => wizardPluginRegistry.get(TYPE)!;
const step = (id: string) => plugin().steps.find(s => s.id === id)!;

// Never run financial fixtures against the application's configured database.
describe.skipIf((databaseSourceInfo as any).source !== "isolated-test")("Care Incentives with real transactional ownership", () => {
  let origin: string;
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  let workerId: string, accountId: string, noteTypeId: string;
  let envelope: any;

  beforeAll(async () => {
    const identity = await db.execute(sql`select current_database() as name`);
    expect(identity.rows[0].name).toBe("postgres");
    const [contact] = await db.insert(schema.contacts).values({ displayName: "Synthetic Care Worker" }).returning();
    const [worker] = await db.insert(schema.workers).values({ contactId: contact.id, siriusId: "CI-1" }).returning();
    workerId = worker.id;
    const [account] = await db.insert(schema.ledgerAccounts).values({ name: "Synthetic Care Account" }).returning();
    accountId = account.id;
    const [noteType] = await db.insert(schema.optionsNoteType).values({
      name: "Synthetic Care Note", data: { contextIds: ["worker"] },
    }).returning();
    noteTypeId = noteType.id;
    const [config] = await db.insert(schema.pluginConfigs).values({
      pluginKind: "charge", pluginId: CHARGE, enabled: true, name: "Synthetic Care",
      data: { rate: 18.29, noteTypeId },
    }).returning();
    envelope = { config, subsidiary: { id: config.id, scope: "global", account: accountId, employerId: null } };
    const app = express();
    app.use(express.json());
    registerWizardDispatcherRoutes(app, (req, _res, next) => {
      req.user = { claims: { sub: "synthetic" }, dbUser: { id: "synthetic", role: "admin" } } as any;
      next();
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  });

  function setupSources() {
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValue([envelope]);
    vi.spyOn(storage.files, "getById").mockResolvedValue({ id: "synthetic-file", mimeType: "text/csv" } as any);
    vi.spyOn(notesConfig, "getEntityNotesContextConfig").mockResolvedValue({} as any);
    vi.spyOn(masquerade, "getEffectiveUser").mockResolvedValue({ dbUser: null } as any);
  }
  async function post(id: string, action: string, body = {}) {
    return fetch(`${origin}/api/wizards/${id}/dispatch/${action}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  }
  async function wait(id: string, name: string) {
    for (let i = 0; i < 500; i++) {
      const wizard = await storage.wizards.getById(id);
      const progress = (wizard?.data as any)?.progress?.[name];
      if (["completed", "failed"].includes(progress?.status)) return wizard!;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error("Synthetic run did not finish");
  }

  it.each(["bao_exemptions", TYPE])("fences %s by locked type, step, run, and running status before any callback write", async type => {
    const wizard = await storage.wizards.create({
      type, status: "draft", data: { progress: { validate: { runId: "owner", status: "in_progress" } } },
    });
    for (const [id, expectedType, name, runId] of [
      ["missing-wizard", type, "validate", "owner"],
      [wizard.id, type === TYPE ? "bao_exemptions" : TYPE, "validate", "owner"],
      [wizard.id, type, "process", "owner"],
      [wizard.id, type, "validate", "stale"],
    ]) {
      const refused = vi.fn(async () => storage.wizards.saveReportData(wizard.id, "forbidden", {}));
      await expect(storage.wizards.withOwnedRun(id, expectedType, name, runId, refused)).rejects.toThrow("no longer owns");
      expect(refused).not.toHaveBeenCalled();
    }
    await storage.wizards.withOwnedRun(wizard.id, type, "validate", "owner", async () => {
      expect(isInTransaction()).toBe(true);
      await storage.wizards.saveReportData(wizard.id, "owned", { ok: true });
    });
    // A callback error must roll its writes back along with the guarded unit.
    await expect(storage.wizards.withOwnedRun(wizard.id, type, "validate", "owner", async () => {
      await storage.wizards.saveReportData(wizard.id, "rolled-back", {});
      throw new Error("Synthetic rollback");
    })).rejects.toThrow("Synthetic rollback");
    for (const status of ["failed", "completed", "pending", ""]) {
      await getClient().update(schema.wizards).set({ data: { progress: { validate: { runId: "owner", status } } } })
        .where(eq(schema.wizards.id, wizard.id));
      const refused = vi.fn(async () => storage.wizards.saveReportData(wizard.id, "forbidden", {}));
      await expect(storage.wizards.withOwnedRun(wizard.id, type, "validate", "owner", refused)).rejects.toThrow("no longer owns");
      expect(refused).not.toHaveBeenCalled();
    }
    expect((await storage.wizards.getReportData(wizard.id)).map(r => r.pk)).toEqual(["owned"]);
  });

  it("holds the wizard row lock through the protected callback and fences work after a competing terminal write", async () => {
    const wizard = await storage.wizards.create({
      type: TYPE, status: "draft", data: { progress: { process: { runId: "owner", status: "in_progress" } } },
    });
    let unlock!: () => void;
    let locked!: (pid: number) => void;
    const release = new Promise<void>(resolve => { unlock = resolve; });
    const acquired = new Promise<number>(resolve => { locked = resolve; });
    const protectedWork = storage.wizards.withOwnedRun(wizard.id, TYPE, "process", "owner", async () => {
      const pid = await getClient().execute(sql`select pg_backend_pid() as pid`);
      locked(Number(pid.rows[0].pid));
      await release;
      await storage.wizards.saveReportData(wizard.id, "before-terminal", {});
    });
    const pid = await acquired;
    const terminal = storage.wizards.writeStepProgress(wizard.id, "process", "owner", { status: "completed" });
    try {
      let observedBlocked = false;
      for (let i = 0; i < 100; i++) {
        const result = await db.execute(sql`select exists (
          select 1 from pg_stat_activity where ${pid} = any(pg_blocking_pids(pid))
        ) as blocked`);
        if (result.rows[0].blocked) { observedBlocked = true; break; }
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      expect(observedBlocked).toBe(true);
    } finally {
      unlock();
      await protectedWork;
      await terminal;
    }
    const refused = vi.fn(async () => storage.wizards.saveReportData(wizard.id, "after-terminal", {}));
    await expect(storage.wizards.withOwnedRun(wizard.id, TYPE, "process", "owner", refused)).rejects.toThrow("no longer owns");
    expect(refused).not.toHaveBeenCalled();
    expect((await storage.wizards.getReportData(wizard.id)).map(r => r.pk)).toEqual(["before-terminal"]);
  });

  it("retries the saved failed validation, reaches Review Matches and atomically posts credit/note/results", async () => {
    setupSources();
    const wizard = await storage.wizards.create({
      type: TYPE, status: "draft", currentStep: "validate",
      data: {
        uploadedFileId: "synthetic-file", fileName: "synthetic-care.csv",
        columnMapping: { workerIdentifier: "col_0", serviceDate: "col_1" }, hasHeaders: true, sources: ["sirius"],
        progress: { validate: { status: "failed", runId: "old-failure", error: "This run no longer owns the wizard" } },
      },
    });
    expect((await post(wizard.id, "validate/run")).status).toBe(202);
    let current = await wait(wizard.id, "validate");
    expect((current.data as any).progress.validate).toMatchObject({
      status: "completed", attempts: [expect.objectContaining({ runId: "old-failure", status: "failed" })],
    });
    expect(step("validate").getState!(current)).toBe("completed");
    expect((await storage.wizards.getReportData(wizard.id)).find(r => r.pk === "review")).toBeDefined();
    const next = await post(wizard.id, "navigate", { direction: "next", expectedStep: "validate" });
    expect(next.status).toBe(200);
    expect((await next.json()).currentStep).toBe("review");
    const ctx = () => ({ wizardId: wizard.id, wizard: current, storage, input: {}, req: {} as any, reportProgress: async () => {} });
    const review = await step("review").getData!(ctx());
    expect((review.rows as Array<{ status: string }>).map(r => r.status)).toEqual(["applicable", "duplicate_file", "no_match", "applicable"]);
    expect((await post(wizard.id, "review/submit", { input: { snapshot: review.snapshot, confirm: true } })).status).toBe(200);

    // Fail one note after its credit insert, and the other result after its
    // credit AND note inserts. Neither failed unit may leave financial effects.
    const createNote = storage.entityNotes.create.bind(storage.entityNotes);
    const noteFailure = vi.spyOn(storage.entityNotes, "create").mockImplementation(async note => {
      if ((note.data as any)?.serviceDate === "2026-05-14") throw new Error("Synthetic note failure");
      return createNote(note);
    });
    const saveReport = storage.wizards.saveReportData.bind(storage.wizards);
    const resultFailure = vi.spyOn(storage.wizards, "saveReportData").mockImplementation(async (id, pk, data) => {
      if (pk === "result:5" && data.status === "credited") throw new Error("Synthetic result failure");
      return saveReport(id, pk, data);
    });
    expect((await post(wizard.id, "process/run")).status).toBe(202);
    current = await wait(wizard.id, "process");
    expect((current.data as any).processResults).toEqual({ credited: 0, duplicate: 1, skipped: 1, failed: 2 });
    expect(await db.select().from(schema.ledger).where(eq(schema.ledger.referenceId, wizard.id))).toHaveLength(0);
    expect(await storage.entityNotes.listByEntity("worker", workerId)).toHaveLength(0);
    // Failed financial units were rolled back, so the unchanged confirmation
    // remains valid and normal retry admission can execute them again.
    noteFailure.mockRestore();
    resultFailure.mockRestore();
    expect((await post(wizard.id, "process/run")).status).toBe(202);
    current = await wait(wizard.id, "process");
    expect((current.data as any).processResults).toEqual({ credited: 2, duplicate: 1, skipped: 1, failed: 0 });
    let entries = await db.select().from(schema.ledger).where(eq(schema.ledger.referenceId, wizard.id));
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ amount: "18.29", chargePlugin: CHARGE });
    const notes = await storage.entityNotes.listByEntity("worker", workerId);
    expect(notes).toHaveLength(2);
    expect(notes.map(note => (note.data as any).serviceDate).sort()).toEqual(["2026-05-14", "2026-05-15"]);
    expect(new Set(notes.map(note => (note.data as any).careIncentiveKey)).size).toBe(2);
    expect((await storage.wizards.getReportData(wizard.id)).filter(r => r.pk.startsWith("result:")).map(r => r.data))
      .toEqual(expect.arrayContaining(entries.map(entry => expect.objectContaining({ entryId: entry.id, status: "credited" }))));
    // Replaying the confirmed snapshot must not create another credit or note.
    // Once a credit changes the review snapshot, ordinary admission refuses a
    // repeat before work; no bypass or forced progress reset is needed.
    const retry = await post(wizard.id, "process/run");
    expect(retry.status).toBe(400);
    expect(await retry.text()).toContain("changed after confirmation");
    entries = await db.select().from(schema.ledger).where(eq(schema.ledger.referenceId, wizard.id));
    expect(entries).toHaveLength(2);
    expect(await storage.entityNotes.listByEntity("worker", workerId)).toHaveLength(2);
  });

  it("records a duplicate found inside the locked credit branch without adding a note or credit", async () => {
    setupSources();
    const oldBytes = fixture.bytes;
    fixture.bytes = Buffer.from("worker,date\nCI-1,2026-06-01\n");
    try {
      const wizard = await storage.wizards.create({
        type: TYPE, status: "draft", currentStep: "validate",
        data: {
          uploadedFileId: "synthetic-file", columnMapping: { workerIdentifier: "col_0", serviceDate: "col_1" },
          sources: ["sirius"],
        },
      });
      expect((await post(wizard.id, "validate/run")).status).toBe(202);
      const current = await wait(wizard.id, "validate");
      const ctx = { wizardId: wizard.id, wizard: current, storage, input: {}, req: {} as any, reportProgress: async () => {} };
      const review = await step("review").getData!(ctx);
      expect((await post(wizard.id, "review/submit", { input: { snapshot: review.snapshot, confirm: true } })).status).toBe(200);
      const ea = await storage.ledger.ea.getOrCreate("worker", workerId, accountId);
      const [prior] = await db.insert(schema.ledger).values({
        eaId: ea.id, chargePlugin: CHARGE, chargePluginKey: `care-incentive:${accountId}:${workerId}:2026-06-01`,
        amount: "18.29", statementYmd: "2026-06-01",
      }).returning();
      const lookup = storage.ledger.entries.getByChargePluginKey.bind(storage.ledger.entries);
      // Simulate a competitor committing between the unlocked resolution reads
      // and the advisory-locked check. Only those two reads miss the prior credit.
      vi.spyOn(storage.ledger.entries, "getByChargePluginKey")
        .mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockImplementation(lookup);
      const noteCount = (await storage.entityNotes.listByEntity("worker", workerId)).length;
      expect((await post(wizard.id, "process/run")).status).toBe(202);
      const complete = await wait(wizard.id, "process");
      expect((complete.data as any).processResults).toEqual({ credited: 0, duplicate: 1, skipped: 0, failed: 0 });
      const result = (await storage.wizards.getReportData(wizard.id)).find(r => r.pk === "result:2");
      expect(result?.data).toMatchObject({ status: "duplicate", entryId: prior.id, noteId: null });
      expect(await storage.entityNotes.listByEntity("worker", workerId)).toHaveLength(noteCount);
      expect(await db.select().from(schema.ledger).where(eq(schema.ledger.chargePluginKey, prior.chargePluginKey))).toHaveLength(1);
    } finally {
      fixture.bytes = oldBytes;
    }
  });
});
