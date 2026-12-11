import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { randomUUID } from "node:crypto";
import { stringify } from "csv-stringify/sync";
import { sql } from "drizzle-orm";

/**
 * S1 employer uploads, logic version 2 (fund ruling 2026-12-03): the loader
 * writes runnable monthly-hours / correction wizards, converts first-shape
 * records in place, links corrections to their single original, and stops
 * owning a record once S2 work starts on it. The file loader's upload pointer
 * then makes both an original and its correction runnable through Preview.
 *
 * Runs only against the isolated PostgreSQL cluster:
 *   npx vitest run -c vitest.wizard-isolated.config.ts tests/s1-migration/employer-wizards-v2.test.ts
 */
const fixture = vi.hoisted(() => ({ uploads: new Map<string, any>() }));
vi.mock("../../../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../../../server/plugins/wizards/attachments", async original => ({
  ...await original<any>(),
  getWizardAttachment: vi.fn(async (id: string) => fixture.uploads.get(id)),
  downloadWizardAttachment: vi.fn(async (id: string) => fixture.uploads.get(id).bytes),
}));
vi.mock("../../../../server/plugins/_core", async original => ({
  ...await original<any>(), enforcePluginGating: async () => ({ ok: true }),
}));
vi.mock("../../../../server/plugins/wizards/entity-access", () => ({
  enforceWizardEntityAccess: async () => ({ ok: true }), enforceWizardRecordAccess: async () => ({ ok: true }),
}));
// Staff working a migrated record (completed corrections need an administrator).
vi.mock("../../../../server/services/access-policy-evaluator", async original => ({
  ...await original<any>(),
  buildContext: async () => ({ user: null }),
  checkAccess: async () => ({ granted: true }),
  checkAccessInline: async () => ({ granted: true }),
}));
import { storage } from "../../../../server/storage";
import { db, databaseSourceInfo } from "../../../../server/storage/db";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import * as schema from "../../../../shared/schema";
import "../../../sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours";
import { updateComponentCache } from "../../../../server/services/component/cache";
import { registerWizardDispatcherRoutes } from "../../../../server/plugins/wizards/dispatcher";
import { registerWizardRoutes } from "../../../../server/modules/wizards";
import {
  s1EmployerWizards, migratedUploadWizardId, type MigratedUploadSource,
} from "../../server/plugins/system/oneoff/plugins/s1-migration/employer-wizards";
import { ensureIdMap } from "../../scripts/s1-migration/lib/idmap";
import { emptyUploadPointerCounts, setMigratedUploadPointer } from "../../scripts/s1-migration/lib/upload-pointer";

const ORIGINAL = "sirius_smf_feed_ehrs", CORRECTION = "sirius_smf_feed_ehrs_correction";
const EMPLOYER_NID = 7001, YEAR = 2088, MONTH = 4;

function source(feedNid: number, sourceType: string, opts: { status?: "complete" | "draft"; siblings?: number[];
  year?: number; month?: number } = {}): MigratedUploadSource {
  const correction = sourceType === CORRECTION;
  return {
    s1Import: { kind: "s1-employer-upload", version: 2, feedNid, parentNid: 9000, employerNid: EMPLOYER_NID,
      sourceType, sourceStatus: opts.status ?? "complete", createdEpoch: 1700000000, changedEpoch: null,
      postComplete: true, reviewComplete: null },
    year: opts.year ?? YEAR, month: opts.month ?? MONTH,
    wizardType: correction ? "bao_monthly_hours_correction" : "bao_monthly_hours",
    siblingFeedNids: correction ? opts.siblings ?? [] : [],
  };
}
const wizard = async (id: string) => (await db.execute(sql`SELECT w.*, wm.year, wm.month FROM wizards w
  LEFT JOIN wizard_employer_monthly wm ON wm.wizard_id = w.id WHERE w.id = ${id}`)).rows[0] as any;
const mapping = async (feedNid: number) => (await db.execute(sql`SELECT * FROM s1_staging.id_map
  WHERE entity = 's1_employer_wizard' AND s1_id = ${feedNid}`)).rows[0] as any;

describe.skipIf((databaseSourceInfo as any).source !== "isolated-test")("S1 employer uploads v2", () => {
  let employerId: string, base: string, server: any;
  const fields = ["ssn", "firstName", "lastName", "dateOfBirth", "employmentStatus", "numberOfHours",
    "phoneNumber", "addressLine1", "city", "state", "postalCode"];
  const row = (s: string, hours: number) =>
    [s, "Synthetic", "Fixture", "1985-06-08", "Active", String(hours), "5550100", "1 Test Street", "Test City", "MN", "55401"];

  /** What the S1 file loader writes: an S1-sourced attachment, then the pointer in the same transaction. */
  async function attachS1File(wizardId: string, feedNid: number, fid: number, fileName: string, mimeType: string,
    rows: string[][] = [], raw?: Buffer) {
    const fileId = randomUUID();
    const bytes = raw ?? Buffer.from(stringify([fields, ...rows]));
    fixture.uploads.set(fileId, { id: fileId, mimeType, fileName, bytes });
    const counts = emptyUploadPointerCounts();
    const outcome = await runInTransaction(async () => {
      await db.insert(schema.files).values({ id: fileId, fileName, storagePath: `synthetic-fixture/${fileId}`,
        size: bytes.length, mimeType, uploadedBy: "system:s1-migration", fileSystemId: "synthetic-fixture",
        entityType: "entity-files:wizard", entityId: wizardId, metadata: { s1: { fid } } });
      await db.insert(schema.entityFiles).values({ contextId: "wizard", entityId: wizardId, fileId,
        name: "Employer Upload File", data: { s1Fid: fid, s1FeedNid: feedNid, s1Role: "current" } });
      return setMigratedUploadPointer({ wizardId, feedNid, fileId, fileName, mimeType, created: true,
        readBytes: async () => bytes }, counts);
    });
    return { fileId, outcome, counts };
  }

  beforeAll(async () => {
    await db.execute(sql`CREATE SCHEMA IF NOT EXISTS s1_staging`);
    await ensureIdMap();
    await updateComponentCache("sitespecific.bao", true);
    const [industry] = await db.insert(schema.optionsIndustry).values({ name: "Synthetic Industry" }).returning();
    const [employer] = await db.insert(schema.employers).values({ name: "Synthetic Employer", industryId: industry.id }).returning();
    employerId = employer.id;
    await db.execute(sql`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader)
      VALUES ('employer', ${EMPLOYER_NID}, ${employerId}, 'fixture')`);
    await db.insert(schema.optionsEmploymentStatus).values([{ name: "Active", code: "active", employed: true }]);
    await db.insert(schema.optionsWorkerWs).values([{ name: "Active" }]);
    const worker = await storage.workers.createWorker("Synthetic worker");
    await storage.workers.updateWorkerSSN(worker.id, "700-61-0001");
    const app = express(); app.use(express.json());
    registerWizardDispatcherRoutes(app, (_req, _res, next) => next());
    registerWizardRoutes(app, (_req, _res, next) => next(), () => (_req, _res, next) => next());
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterAll(async () => { if (server) await new Promise<void>(resolve => server.close(() => resolve())); });

  it("converts a first-shape record in place to the runnable shape, id unchanged", async () => {
    const id = migratedUploadWizardId(5001);
    const marker = { kind: "s1-employer-upload", version: 1, feedNid: 5001, parentNid: 9000, employerNid: EMPLOYER_NID,
      sourceType: ORIGINAL, sourceStatus: "complete", createdEpoch: 1700000000, changedEpoch: null, year: YEAR, month: MONTH,
      postComplete: true, reviewComplete: null, fileAvailable: false };
    await db.execute(sql`INSERT INTO wizards (id, type, status, entity_id, data)
      VALUES (${id}, 'bao_monthly_hours', 'completed', ${employerId}, ${JSON.stringify({ historicalEmployerUpload: marker })}::jsonb)`);
    await db.execute(sql`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader)
      VALUES ('s1_employer_wizard', 5001, ${id}, 's1-employer-wizards')`);
    const result = await s1EmployerWizards.reconcile(source(5001, ORIGINAL), 2, false);
    expect(result).toMatchObject({ outcome: "updated", ownership: "loader", sourceChanged: [] });
    const w = await wizard(id);
    expect(w.data.historicalEmployerUpload).toBeUndefined();
    expect(w.data).toMatchObject({ launchArguments: { year: YEAR, month: MONTH }, withholdingEnabled: true,
      s1Import: { version: 2, feedNid: 5001 } });
    expect([w.status, w.current_step, w.year, w.month]).toEqual(["completed", "upload", YEAR, MONTH]);
    expect((await mapping(5001)).logic_version).toBe(2);
    // Rerun on unchanged source is a no-op.
    expect((await s1EmployerWizards.reconcile(source(5001, ORIGINAL), 2, false)).outcome).toBe("unchanged");
  });

  it("writes new records in the runnable shape and links a correction to its single original", async () => {
    expect((await s1EmployerWizards.reconcile(source(5101, ORIGINAL, { status: "draft" }), 2, false)).outcome).toBe("created");
    const original = await wizard(migratedUploadWizardId(5101));
    expect([original.type, original.status, original.current_step]).toEqual(["bao_monthly_hours", "draft", "upload"]);
    const linked = await s1EmployerWizards.reconcile(source(5102, CORRECTION, { siblings: [5101] }), 2, false);
    expect(linked.correctionLink).toBe("linked");
    const correction = await wizard(migratedUploadWizardId(5102));
    expect(correction.type).toBe("bao_monthly_hours_correction");
    expect(correction.data.correctsWizardId).toBe(migratedUploadWizardId(5101));
    expect(correction.data.withholdingEnabled).toBeUndefined();
  });

  it("leaves correctsWizardId null when there is no original or several", async () => {
    const none = await s1EmployerWizards.reconcile(source(5201, CORRECTION, { siblings: [5299] }), 2, false);
    expect(none.correctionLink).toBe("no_original");
    expect((await wizard(migratedUploadWizardId(5201))).data.correctsWizardId).toBeNull();
    await s1EmployerWizards.reconcile(source(5202, ORIGINAL), 2, false);
    await s1EmployerWizards.reconcile(source(5203, ORIGINAL), 2, false);
    const two = await s1EmployerWizards.reconcile(source(5204, CORRECTION, { siblings: [5202, 5203] }), 2, false);
    expect(two.correctionLink).toBe("several_originals");
    expect((await wizard(migratedUploadWizardId(5204))).data.correctsWizardId).toBeNull();
  });

  it("after handoff refreshes only provenance and reports what S1 changed", async () => {
    const id = migratedUploadWizardId(5301);
    await s1EmployerWizards.reconcile(source(5301, ORIGINAL, { status: "draft" }), 2, false);
    await db.execute(sql`UPDATE wizards SET data = data || '{"progress":{"validate":{"status":"completed"}}}'::jsonb,
      current_step = 'validate' WHERE id = ${id}`);
    const before = await wizard(id);
    const result = await s1EmployerWizards.reconcile(source(5301, ORIGINAL, { status: "complete", month: MONTH + 1 }), 2, false);
    expect(result.ownership).toBe("s2");
    expect(result.sourceChanged.sort()).toEqual(["period", "status"]);
    const after = await wizard(id);
    expect([after.status, after.current_step, after.month, after.data.launchArguments])
      .toEqual([before.status, before.current_step, before.month, before.data.launchArguments]);
    expect(after.data.s1Import.sourceStatus).toBe("complete");
    expect(after.data.progress).toEqual(before.data.progress);
    // The status drift is measured against the accepted baseline, so the
    // finding repeats on every run until an operator reconciles it.
    expect(after.data.s1Import.handoffSourceStatus).toBe("draft");
    const again = await s1EmployerWizards.reconcile(source(5301, ORIGINAL, { status: "complete", month: MONTH + 1 }), 2, false);
    expect(again.sourceChanged.sort()).toEqual(["period", "status"]);
    expect(again.outcome).toBe("unchanged");
    expect((await wizard(id)).data.s1Import.handoffSourceStatus).toBe("draft");
  });

  it("never adopts a native wizard at the migrated id", async () => {
    const id = migratedUploadWizardId(5401);
    await db.execute(sql`INSERT INTO wizards (id, type, status, entity_id, data)
      VALUES (${id}, 'bao_monthly_hours', 'draft', ${employerId}, '{}'::jsonb)`);
    await expect(s1EmployerWizards.reconcile(source(5401, ORIGINAL), 2, false)).rejects.toThrow("destination_identity_conflict");
    expect((await wizard(id)).data).toEqual({});
  });

  it("sets the upload pointer before handoff, moves it on replacement, and never after handoff", async () => {
    const id = migratedUploadWizardId(5501);
    await s1EmployerWizards.reconcile(source(5501, ORIGINAL, { status: "draft" }), 2, false);
    const pdf = await attachS1File(id, 5501, 1, "upload.pdf", "application/pdf");
    expect(pdf.outcome).toBe("not_runnable");
    expect(pdf.counts.file_not_runnable).toEqual({ pdf: 1 });
    expect((await wizard(id)).current_step).toBe("upload");
    const first = await attachS1File(id, 5501, 2, "upload.csv", "text/csv");
    expect(first.outcome).toBe("set");
    let w = await wizard(id);
    expect([w.data.uploadedFileId, w.data.fileName, w.current_step]).toEqual([first.fileId, "upload.csv", "map"]);
    // Map metadata is prepared exactly as the Upload step stores it.
    expect([w.data.columnCount, w.data.previewRows[0], w.data.totalRows]).toEqual([fields.length, fields, 1]);
    // The employer-wizard loader keeps the pointer and agrees on Map.
    expect((await s1EmployerWizards.reconcile(source(5501, ORIGINAL, { status: "draft" }), 2, false)).outcome).toBe("unchanged");
    const replaced = await attachS1File(id, 5501, 3, "upload-v2.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(replaced.outcome).toBe("moved");
    w = await wizard(id);
    expect(w.data.uploadedFileId).toBe(replaced.fileId);
    expect([w.data.columnCount, w.data.previewRows[0]]).toEqual([fields.length, fields]);
    // A file the Upload step's parser refuses is attached but never set.
    const corrupt = await attachS1File(id, 5501, 5, "broken.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", [], Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff]));
    expect([corrupt.outcome, corrupt.counts.file_not_runnable]).toEqual(["cleared", { xlsx: 1 }]);
    w = await wizard(id);
    expect([w.data.uploadedFileId, w.data.columnCount, w.current_step]).toEqual([undefined, undefined, "upload"]);
    const restored = await attachS1File(id, 5501, 6, "upload-v2b.csv", "text/csv");
    expect(restored.outcome).toBe("set");
    await db.execute(sql`UPDATE wizards SET data = data || '{"progress":{"map":{"status":"completed"}}}'::jsonb WHERE id = ${id}`);
    const late = await attachS1File(id, 5501, 4, "upload-v3.csv", "text/csv");
    expect(late.outcome).toBe("s2_owned");
    expect(late.counts.s2_owned_file_changed).toBe(1);
    w = await wizard(id);
    expect(w.data.uploadedFileId).toBe(restored.fileId);
  });

  it("runs a migrated original and its migrated correction through Map to Preview", async () => {
    const year = YEAR + 1;
    await s1EmployerWizards.reconcile(source(5601, ORIGINAL, { year }), 2, false);
    await s1EmployerWizards.reconcile(source(5602, CORRECTION, { year, siblings: [5601] }), 2, false);
    for (const [feedNid, fid] of [[5601, 11], [5602, 12]]) {
      const id = migratedUploadWizardId(feedNid);
      const { outcome } = await attachS1File(id, feedNid, fid, "upload.csv", "text/csv", [row("700-61-0001", 120)]);
      expect(outcome).toBe("set");
      const post = (path: string, body?: unknown) => fetch(`${base}/api/wizards/${id}/dispatch/${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
      const runToEnd = async (step: string) => {
        expect((await post(`${step}/run`)).status).toBe(202);
        for (let i = 0; i < 600; i++) {
          const loaded = await (await fetch(`${base}/api/wizards/${id}`)).json();
          if (loaded.data.progress?.[step]?.status !== "in_progress") {
            expect([step, loaded.data.progress?.[step]]).toEqual([step, expect.objectContaining({ status: "completed" })]);
            return loaded;
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error(`${step} did not terminate`);
      };
      // What the Map UI loads: the file's columns, without re-uploading.
      const mapData = await (await fetch(`${base}/api/wizards/${id}/dispatch/map/data`)).json();
      expect([mapData.fileName, mapData.columnCount, mapData.previewRows[0]]).toEqual(["upload.csv", fields.length, fields]);
      const map = await post("map/submit", { input: { columnMapping: Object.fromEntries(fields.map((f, i) => [f, `col_${i}`])),
        hasHeaders: true, mode: "create" } });
      expect([map.status, map.status === 200 ? "" : await map.text()]).toEqual([200, ""]);
      expect((await runToEnd("validate")).data.validationResults.invalidRows).toBe(0);
      await runToEnd("verify");
      const preview = await runToEnd("preview");
      expect(preview.data.progress.preview.status).toBe("completed");
      expect(preview.data.previewResults).toBeTruthy();
    }
    // Starting a run on one wizard never writes progress onto another (that
    // would also hand every other migrated upload to S2).
    expect((await wizard(migratedUploadWizardId(5101))).data.progress).toBeUndefined();
  }, 120_000);
});
