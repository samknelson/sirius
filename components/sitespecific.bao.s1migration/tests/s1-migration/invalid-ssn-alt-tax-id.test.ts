import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  contacts,
  optionsWorkerIdType,
  winstonLogs,
  workerIds,
  workerSsnKeys,
  workers,
} from "@shared/schema";
import { pool } from "../../../../server/storage/db";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import {
  classifyUploadRowScenario,
  isPlaceholderSsn,
  normalizeIdentity,
  scoreWorkerMatch,
  type ClassifyScenarioInput,
} from "../../../worker.duplicates/server/services/worker-match";
import {
  loadWorkerMatchExtras,
  refreshWorkerMatchIndex,
} from "../../../worker.duplicates/server/storage/workers/match-index";
import {
  ALT_TAX_ID_TYPE_ID,
  s1Workers,
} from "../../server/plugins/system/oneoff/plugins/s1-migration/workers";
import { classifyS1Ssn } from "../../scripts/s1-migration/lib/ssn-classification";
import { repairInvalidSsns } from "../../scripts/s1-migration/lib/repair-invalid-ssns";
import {
  FLEET,
  KNOWN_FINDING_KINDS,
  PROFILES,
  validateSyncConfig,
} from "../../scripts/s1-migration/sync-config";

const ROLLBACK = Symbol("rollback invalid-ssn test tx");

const STOP_SETTINGS: ClassifyScenarioInput["settings"] = {
  uploadMode: "stop_and_resolve",
  stopLevels: ["strong"],
  allowInvalidTaxId: false,
};

describe("classifyS1Ssn shared classifier", () => {
  it("classifies empty and non-9-digit inputs without padding", () => {
    expect(classifyS1Ssn(null)).toEqual({ kind: "empty" });
    expect(classifyS1Ssn(undefined)).toEqual({ kind: "empty" });
    expect(classifyS1Ssn("   ")).toEqual({ kind: "empty" });

    for (const raw of ["12345", "1234567", "1234567890", "***-**-1234", "abc", "00-123"]) {
      expect(classifyS1Ssn(raw), `raw=${raw}`).toEqual({ kind: "not_9_digits" });
    }
  });

  it("keeps valid 9-digit SSNs valid and strips formatting", () => {
    expect(classifyS1Ssn("524111112")).toEqual({ kind: "valid", digits: "524111112" });
    expect(classifyS1Ssn("524-11-1112")).toEqual({ kind: "valid", digits: "524111112" });
    expect(classifyS1Ssn(" 524 11 1112 ")).toEqual({ kind: "valid", digits: "524111112" });
  });

  it("classifies every invalid and placeholder 9-digit pattern with the right subtype", () => {
    const cases: Array<[string, string, "itin" | "invalid_ssn"]> = [
      // SSA-invalid areas
      ["000-12-3456", "000123456", "invalid_ssn"],
      ["666-12-3456", "666123456", "invalid_ssn"],
      ["912-70-1234", "912701234", "itin"],
      ["900-11-2222", "900112222", "itin"],
      // SSA-invalid group / serial
      ["512-00-1234", "512001234", "invalid_ssn"],
      ["512-34-0000", "512340000", "invalid_ssn"],
      // All-one-digit placeholders
      ["000-00-0000", "000000000", "invalid_ssn"],
      ["111-11-1111", "111111111", "invalid_ssn"],
      ["888-88-8888", "888888888", "invalid_ssn"],
      ["999-99-9999", "999999999", "itin"],
      // WORKER_MATCH_CONFIG.invalidSsnValues
      ["123-45-6789", "123456789", "invalid_ssn"],
      ["123456789", "123456789", "invalid_ssn"],
    ];

    for (const [raw, digits, subtype] of cases) {
      expect(classifyS1Ssn(raw), `raw=${raw}`).toEqual({
        kind: "invalid",
        digits,
        subtype,
      });
    }
  });
});

describe("sync-config lockstep for invalid SSN findings", () => {
  it("registers both report-only findings and allows them on contacts-workers in dev and production", () => {
    expect(KNOWN_FINDING_KINDS).toContain("invalid_ssn_moved_to_alt_tax_id");
    expect(KNOWN_FINDING_KINDS).toContain("invalid_ssn_alt_id_collision");
    expect(FLEET.find((s) => s.id === "contacts-workers")?.logicVersion).toBe(6);
    expect(PROFILES.dev.steps["contacts-workers"].allowFindings).toEqual(
      expect.arrayContaining(["invalid_ssn_moved_to_alt_tax_id", "invalid_ssn_alt_id_collision"]),
    );
    expect(PROFILES.production.steps["contacts-workers"].allowFindings).toEqual(
      expect.arrayContaining(["invalid_ssn_moved_to_alt_tax_id", "invalid_ssn_alt_id_collision"]),
    );
    expect(() => validateSyncConfig()).not.toThrow();
  });
});

describe("Scenario C upload matching through Alternate Tax ID", () => {
  it.each([
    ["912-70-1234", "912701234"],
    ["666-12-3456", "666123456"],
    ["512-00-1234", "512001234"],
    ["512-34-0000", "512340000"],
  ])("attaches a later upload carrying moved invalid number %s with no review flag", (incomingSsn, digits) => {
    const incoming = normalizeIdentity({
      given: "Rosa",
      family: "Delgado",
      ssn: incomingSsn,
      birthDate: "1988-02-09",
    });
    const stored = normalizeIdentity({
      given: "Rosa",
      family: "Delgado",
      ssn: null,
      birthDate: "1988-02-09",
      altSsns: [{ kind: "alt_tax_id", value: digits }],
    });
    const score = scoreWorkerMatch(incoming, stored);
    const result = classifyUploadRowScenario({
      row: incoming,
      candidates: [{ workerId: "w-rosa", score, hasValidSsn: false }],
      settings: STOP_SETTINGS,
    });

    expect(result.scenario).toBe("C");
    expect(result.openReview).toBe(false);
    expect(result.stops).toBe(false);
    expect(result.decision).toMatchObject({ action: "attach", workerId: "w-rosa" });
  });

  it("preserves non-matching placeholder semantics for repeated digits and 123456789", () => {
    expect(isPlaceholderSsn("000000000")).toBe(true);
    expect(isPlaceholderSsn("999999999")).toBe(true);
    expect(isPlaceholderSsn("123456789")).toBe(true);
  });
});

describe("PostgreSQL integration: importer helpers & one-time S2 invalid-SSN cleanup", () => {
  afterAll(async () => {
    await pool.end();
  });

  async function withRolledBackTx(fn: () => Promise<void>) {
    try {
      await runInTransaction(async () => {
        // Ensure seeded Alternate Tax ID option exists inside the test tx.
        await getClient()
          .insert(optionsWorkerIdType)
          .values({
            id: ALT_TAX_ID_TYPE_ID,
            siriusId: ALT_TAX_ID_TYPE_ID,
            name: "Alternate Tax ID",
            sequence: 903,
          })
          .onConflictDoNothing();
        await fn();
        throw ROLLBACK;
      });
    } catch (err) {
      if (err !== ROLLBACK) throw err;
    }
  }

  it("handles Alternate Tax ID recording, idempotency, collisions, and later valid-SSN correction", async () => {
    await withRolledBackTx(async () => {
      const tx = getClient();
      const prefix = `t1261-${randomUUID().slice(0, 8)}`;
      const makeWorker = async (key: string, ssn: string | null) => {
        const id = `${prefix}-${key}`;
        await tx.insert(contacts).values({
          id,
          displayName: `Test ${key}`,
          given: "Test",
          family: key,
        });
        await tx.insert(workers).values({
          id,
          contactId: id,
          siriusId: null,
          ssn,
        });
        return id;
      };

      const w1 = await makeWorker("w1", null);
      const w2 = await makeWorker("w2", null);
      const w3 = await makeWorker("w3", null);

      // Unique synthetic invalid values so existing DB rows never interfere.
      const suffix = String(Math.floor(1000 + Math.random() * 8999));
      const itin = `91870${suffix}`;
      const placeholder = "000000000";

      // 1. First worker records ITIN -> created with subtype "itin".
      const r1 = await s1Workers.recordInvalidSsnAltTaxIdForMigration({
        workerId: w1,
        digits: itin,
        subtype: "itin",
        source: "s1_contacts_workers_import",
      });
      expect(r1.status).toBe("created");
      if (r1.status === "created") {
        expect(r1.row.typeId).toBe(ALT_TAX_ID_TYPE_ID);
        expect(r1.row.value).toBe(itin);
        expect(r1.row.data).toMatchObject({ subtype: "itin", source: "s1_contacts_workers_import" });
      }

      // 2. Re-running on same worker is an idempotent no-op.
      const r1Repeat = await s1Workers.recordInvalidSsnAltTaxIdForMigration({
        workerId: w1,
        digits: itin,
        subtype: "itin",
        source: "s1_contacts_workers_import",
      });
      expect(r1Repeat.status).toBe("already_present");

      // 3. Second worker with same invalid value -> collision, first worker keeps it, w2.ssn stays null.
      const r2 = await s1Workers.recordInvalidSsnAltTaxIdForMigration({
        workerId: w2,
        digits: itin,
        subtype: "itin",
        source: "s1_contacts_workers_import",
      });
      expect(r2).toEqual({ status: "collision_held_by_other", heldByWorkerId: w1 });
      const [w2Row] = await tx.select({ ssn: workers.ssn }).from(workers).where(eq(workers.id, w2));
      expect(w2Row.ssn).toBeNull();

      // 4. Placeholder value (all zeros) can be stored on w3 (or collides if already held in dev DB).
      const r3 = await s1Workers.recordInvalidSsnAltTaxIdForMigration({
        workerId: w3,
        digits: placeholder,
        subtype: "invalid_ssn",
        source: "s1_contacts_workers_import",
      });
      expect(["created", "collision_held_by_other"]).toContain(r3.status);

      // 5. Later S1 correction to a valid SSN sets workers.ssn and leaves the prior Alternate Tax ID intact.
      const validSsn = `52711${suffix}`;
      await s1Workers.updateWorkerForMigration(w1, { ssn: validSsn });
      const [w1Updated] = await tx.select({ ssn: workers.ssn }).from(workers).where(eq(workers.id, w1));
      expect(w1Updated.ssn).toBe(validSsn);
      const w1Alts = await tx
        .select()
        .from(workerIds)
        .where(and(eq(workerIds.workerId, w1), eq(workerIds.typeId, ALT_TAX_ID_TYPE_ID)));
      expect(w1Alts).toHaveLength(1);
      expect(w1Alts[0].value).toBe(itin);
    });
  });

  it("dry-runs, cleans up invalid SSNs in batched transactions with audit logs & match-index refresh, is idempotent, and enables Scenario C attach", async () => {
    await withRolledBackTx(async () => {
      const tx = getClient();
      // Clear any pre-existing invalid SSNs inside this rolled-back tx so
      // report counts reflect only our fixture workers cleanly.
      const existingRows = await tx
        .select({ id: workers.id, ssn: workers.ssn })
        .from(workers)
        .where(sql`${workers.ssn} IS NOT NULL`);
      const preExistingInvalidIds = existingRows
        .filter((r) => classifyS1Ssn(r.ssn).kind === "invalid")
        .map((r) => r.id);
      if (preExistingInvalidIds.length > 0) {
        await tx
          .update(workers)
          .set({ ssn: null })
          .where(inArray(workers.id, preExistingInvalidIds));
      }

      const prefix = `t1261-clean-${randomUUID().slice(0, 8)}`;
      const suffix = String(Math.floor(1000 + Math.random() * 8999));
      const validSsn = `52811${suffix}`;
      const itinSsn = `91970${suffix}`;
      const area666Ssn = `66612${suffix}`;
      const zeroGroupSsn = `51200${suffix}`;
      const collidingItin = `91770${suffix}`;

      const makeWorker = async (key: string, given: string, family: string, ssn: string | null) => {
        const id = `${prefix}-${key}`;
        await tx.insert(contacts).values({
          id,
          displayName: `${given} ${family}`,
          given,
          family,
          birthDate: "1985-04-12",
        });
        await tx.insert(workers).values({
          id,
          contactId: id,
          siriusId: null,
          ssn,
        });
        await refreshWorkerMatchIndex([id]);
        return id;
      };

      const wValid = await makeWorker("valid", "Val", "Valid", validSsn);
      const wItin = await makeWorker("itin", "Rosa", "Itin", itinSsn);
      const wArea666 = await makeWorker("area666", "Six", "Area", area666Ssn);
      const wZeroGroup = await makeWorker("zerogrp", "Zero", "Group", zeroGroupSsn);
      const wHolder = await makeWorker("holder", "First", "Holder", null);
      const wCollider = await makeWorker("collider", "Second", "Collider", collidingItin);

      // Pre-seed wHolder with collidingItin as Alternate Tax ID so wCollider hits a collision.
      await s1Workers.recordInvalidSsnAltTaxIdForMigration({
        workerId: wHolder,
        digits: collidingItin,
        subtype: "itin",
        source: "test_seed",
      });

      // Confirm zeroGroupSsn initially produced stale worker_ssn_keys (normalizeSsn doesn't filter group 00).
      const keysBefore = await tx
        .select({ key: workerSsnKeys.key })
        .from(workerSsnKeys)
        .where(eq(workerSsnKeys.workerId, wZeroGroup));
      expect(keysBefore.length).toBe(9);

      // 1. Dry-run: reports exact subtype and collision counts, writes nothing, leaks no SSNs.
      const dryReport = await repairInvalidSsns({ wet: false });
      expect(dryReport.wet).toBe(false);
      expect(dryReport.invalidFound).toBe(4);
      expect(dryReport.bySubtype).toEqual({ itin: 2, invalid_ssn: 2 });
      expect(dryReport.plannedMoves).toBe(3);
      expect(dryReport.collisions).toBe(1);
      expect(dryReport.movedToAltTaxId).toBe(0);
      expect(dryReport.workersCleared).toBe(0);
      expect(dryReport.batchesCommitted).toBe(0);

      const dryJson = JSON.stringify(dryReport);
      for (const secret of [validSsn, itinSsn, area666Ssn, zeroGroupSsn, collidingItin]) {
        expect(dryJson).not.toContain(secret);
      }

      // 2. Wet run with batchSize: 2 (exercises 2 batched transactions).
      const wetReport = await repairInvalidSsns({ wet: true, batchSize: 2 });
      expect(wetReport.wet).toBe(true);
      expect(wetReport.invalidFound).toBe(4);
      expect(wetReport.bySubtype).toEqual({ itin: 2, invalid_ssn: 2 });
      expect(wetReport.movedToAltTaxId).toBe(3);
      expect(wetReport.collisions).toBe(1);
      expect(wetReport.workersCleared).toBe(4);
      expect(wetReport.auditLogsWritten).toBe(4);
      expect(wetReport.matchIndexRefreshed).toBe(4);
      expect(wetReport.batchesCommitted).toBe(2);

      // Valid worker's SSN is untouched.
      const [validRow] = await tx.select({ ssn: workers.ssn }).from(workers).where(eq(workers.id, wValid));
      expect(validRow.ssn).toBe(validSsn);

      // All 4 invalid workers have workers.ssn cleared.
      const clearedRows = await tx
        .select({ id: workers.id, ssn: workers.ssn })
        .from(workers)
        .where(inArray(workers.id, [wItin, wArea666, wZeroGroup, wCollider]));
      for (const r of clearedRows) {
        expect(r.ssn).toBeNull();
      }

      // Moved workers have Alternate Tax ID with matching subtypes; wHolder kept collidingItin.
      const altRows = await tx
        .select()
        .from(workerIds)
        .where(
          and(
            eq(workerIds.typeId, ALT_TAX_ID_TYPE_ID),
            inArray(workerIds.workerId, [wItin, wArea666, wZeroGroup, wHolder, wCollider]),
          ),
        );
      const altByWorker = new Map(altRows.map((r) => [r.workerId, r]));
      expect(altByWorker.get(wItin)?.value).toBe(itinSsn);
      expect(altByWorker.get(wItin)?.data).toMatchObject({ subtype: "itin" });
      expect(altByWorker.get(wArea666)?.value).toBe(area666Ssn);
      expect(altByWorker.get(wArea666)?.data).toMatchObject({ subtype: "invalid_ssn" });
      expect(altByWorker.get(wZeroGroup)?.value).toBe(zeroGroupSsn);
      expect(altByWorker.get(wZeroGroup)?.data).toMatchObject({ subtype: "invalid_ssn" });
      expect(altByWorker.get(wHolder)?.value).toBe(collidingItin);
      expect(altByWorker.has(wCollider)).toBe(false);

      // Match index refreshed: stale worker_ssn_keys for wZeroGroup are gone.
      const keysAfter = await tx
        .select({ key: workerSsnKeys.key })
        .from(workerSsnKeys)
        .where(eq(workerSsnKeys.workerId, wZeroGroup));
      expect(keysAfter).toHaveLength(0);

      // Per-worker redacted audit logs exist and never contain any SSN digits.
      const auditRows = await tx
        .select()
        .from(winstonLogs)
        .where(
          and(
            eq(winstonLogs.operation, "moveInvalidSsnToAltTaxId"),
            inArray(winstonLogs.entityId, [wItin, wArea666, wZeroGroup, wCollider]),
          ),
        );
      expect(auditRows).toHaveLength(4);
      const auditDump = JSON.stringify(auditRows);
      for (const secret of [itinSsn, area666Ssn, zeroGroupSsn, collidingItin]) {
        expect(auditDump).not.toContain(secret);
      }

      // 3. Second wet run is a complete no-op.
      const rerunReport = await repairInvalidSsns({ wet: true, batchSize: 2 });
      expect(rerunReport.invalidFound).toBe(0);
      expect(rerunReport.movedToAltTaxId).toBe(0);
      expect(rerunReport.workersCleared).toBe(0);
      expect(rerunReport.auditLogsWritten).toBe(0);
      expect(rerunReport.batchesCommitted).toBe(0);

      // 4. Subsequent upload carrying the moved ITIN matches wItin through Alternate Tax ID with no review flag.
      const extras = await loadWorkerMatchExtras([wItin]);
      const storedIdentity = normalizeIdentity({
        given: "Rosa",
        family: "Itin",
        ssn: null,
        birthDate: "1985-04-12",
        altSsns: extras.get(wItin)?.altSsns ?? [],
      });
      const uploadIdentity = normalizeIdentity({
        given: "Rosa",
        family: "Itin",
        ssn: `${itinSsn.slice(0, 3)}-${itinSsn.slice(3, 5)}-${itinSsn.slice(5)}`,
        birthDate: "1985-04-12",
      });
      const score = scoreWorkerMatch(uploadIdentity, storedIdentity);
      const scenario = classifyUploadRowScenario({
        row: uploadIdentity,
        candidates: [{ workerId: wItin, score, hasValidSsn: false }],
        settings: STOP_SETTINGS,
      });
      expect(scenario.scenario).toBe("C");
      expect(scenario.openReview).toBe(false);
      expect(scenario.stops).toBe(false);
      expect(scenario.decision).toMatchObject({ action: "attach", workerId: wItin });
    });
  });
});
