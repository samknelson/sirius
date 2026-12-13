/**
 * One-time S2 invalid-SSN cleanup library.
 *
 * Scans `workers` where `ssn IS NOT NULL`, classifies each value through the
 * shared `classifyS1Ssn` helper, and (under `wet: true`) moves every 9-digit
 * invalid or placeholder SSN into `worker_ids` under `system:alternate-tax-id`
 * with the matching subtype (`itin` or `invalid_ssn`), clears `workers.ssn`,
 * writes a redacted per-worker audit log entry, and refreshes the worker match
 * index — all in one transaction per batch.
 *
 * Output is aggregate counts only; SSN values are never returned or logged.
 */
import { eq, inArray, isNotNull, asc } from "drizzle-orm";
import { workerIds, workers } from "@shared/schema";
import type { AltTaxIdSubtype } from "@shared/worker-identity";
import { getClient, runInTransaction } from "../../../../../server/storage/transaction-context";
import { storage } from "../../../../../server/storage/database";
import {
  lockWorkerMatchIdentity,
  refreshWorkerMatchIndex,
} from "../../../../worker.duplicates/server/storage/workers/match-index";
import {
  ALT_TAX_ID_TYPE_ID,
  s1Workers,
} from "../../../server/plugins/system/oneoff/plugins/s1-migration/workers";
import { classifyS1Ssn } from "./ssn-classification";

export interface RepairInvalidSsnsOptions {
  wet?: boolean;
  batchSize?: number;
}

export interface RepairInvalidSsnsReport {
  wet: boolean;
  scannedWithSsn: number;
  validSsnSkipped: number;
  non9DigitSkipped: number;
  invalidFound: number;
  bySubtype: {
    itin: number;
    invalid_ssn: number;
  };
  plannedMoves: number;
  alreadyHadAltTaxId: number;
  collisions: number;
  movedToAltTaxId: number;
  workersCleared: number;
  auditLogsWritten: number;
  matchIndexRefreshed: number;
  batchesCommitted: number;
}

interface InvalidCandidate {
  workerId: string;
  digits: string;
  subtype: AltTaxIdSubtype;
}

export async function repairInvalidSsns(
  options: RepairInvalidSsnsOptions = {},
): Promise<RepairInvalidSsnsReport> {
  const wet = options.wet === true;
  const batchSize = Math.max(1, Math.floor(options.batchSize ?? 200));

  await s1Workers.requireAlternateTaxIdTypeForMigration();

  const report: RepairInvalidSsnsReport = {
    wet,
    scannedWithSsn: 0,
    validSsnSkipped: 0,
    non9DigitSkipped: 0,
    invalidFound: 0,
    bySubtype: { itin: 0, invalid_ssn: 0 },
    plannedMoves: 0,
    alreadyHadAltTaxId: 0,
    collisions: 0,
    movedToAltTaxId: 0,
    workersCleared: 0,
    auditLogsWritten: 0,
    matchIndexRefreshed: 0,
    batchesCommitted: 0,
  };

  const client = getClient();
  const rows = await client
    .select({ id: workers.id, ssn: workers.ssn })
    .from(workers)
    .where(isNotNull(workers.ssn))
    .orderBy(asc(workers.id));

  report.scannedWithSsn = rows.length;

  const candidates: InvalidCandidate[] = [];
  for (const row of rows) {
    const classified = classifyS1Ssn(row.ssn);
    if (classified.kind === "valid") {
      report.validSsnSkipped++;
    } else if (classified.kind === "not_9_digits") {
      report.non9DigitSkipped++;
    } else if (classified.kind === "invalid") {
      report.invalidFound++;
      report.bySubtype[classified.subtype]++;
      candidates.push({
        workerId: row.id,
        digits: classified.digits,
        subtype: classified.subtype,
      });
    }
  }

  if (candidates.length === 0) {
    return report;
  }

  // Dry-run: compute exact planned moves, already-present, and collisions
  // without mutating any rows.
  if (!wet) {
    const existingAltRows = await client
      .select({ workerId: workerIds.workerId, value: workerIds.value })
      .from(workerIds)
      .where(eq(workerIds.typeId, ALT_TAX_ID_TYPE_ID));
    const ownerByValue = new Map<string, string>();
    const valueByWorker = new Map<string, string>();
    for (const r of existingAltRows) {
      ownerByValue.set(r.value, r.workerId);
      valueByWorker.set(r.workerId, r.value);
    }

    for (const c of candidates) {
      const existingOwner = ownerByValue.get(c.digits);
      if (existingOwner === c.workerId) {
        report.alreadyHadAltTaxId++;
      } else if (existingOwner) {
        report.collisions++;
      } else if (valueByWorker.has(c.workerId)) {
        report.collisions++;
      } else {
        ownerByValue.set(c.digits, c.workerId);
        valueByWorker.set(c.workerId, c.digits);
        report.plannedMoves++;
      }
    }
    return report;
  }

  // Wet run: one transaction per batch, locking identity rows in contact ->
  // worker order before reading/updating, writing a redacted per-worker audit
  // log entry, and refreshing the match index for touched workers.
  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const batchIds = batch.map((c) => c.workerId);

    await runInTransaction(async () => {
      const tx = getClient();
      await lockWorkerMatchIdentity(batchIds);

      const currentRows = await tx
        .select({ id: workers.id, ssn: workers.ssn })
        .from(workers)
        .where(inArray(workers.id, batchIds))
        .orderBy(asc(workers.id));
      const currentById = new Map(currentRows.map((r) => [r.id, r.ssn]));

      const touchedWorkerIds: string[] = [];

      for (const c of batch) {
        const liveSsn = currentById.get(c.workerId);
        const liveClassified = classifyS1Ssn(liveSsn);
        if (liveClassified.kind !== "invalid") continue;

        const altRes = await s1Workers.recordInvalidSsnAltTaxIdForMigration({
          workerId: c.workerId,
          digits: liveClassified.digits,
          subtype: liveClassified.subtype,
          source: "s1_invalid_ssn_cleanup",
        });

        let altOutcome: string;
        let altIdRowId: string | null = null;
        let description: string;

        if (altRes.status === "created") {
          report.plannedMoves++;
          report.movedToAltTaxId++;
          altOutcome = "moved";
          altIdRowId = altRes.row.id;
          description = `Cleared invalid SSN (${liveClassified.subtype}) and moved to Alternate Tax ID`;
        } else if (altRes.status === "already_present") {
          report.alreadyHadAltTaxId++;
          altOutcome = "already_present";
          altIdRowId = altRes.row.id;
          description = `Cleared invalid SSN (${liveClassified.subtype}); Alternate Tax ID already on file`;
        } else if (altRes.status === "collision_held_by_other") {
          report.collisions++;
          altOutcome = "collision_held_by_other";
          description = `Cleared invalid SSN (${liveClassified.subtype}); Alternate Tax ID skipped due to collision`;
        } else {
          report.collisions++;
          altOutcome = "collision_worker_has_other_alt";
          description = `Cleared invalid SSN (${liveClassified.subtype}); worker already has an Alternate Tax ID`;
        }

        await tx
          .update(workers)
          .set({ ssn: null })
          .where(eq(workers.id, c.workerId));
        report.workersCleared++;
        touchedWorkerIds.push(c.workerId);

        await storage.logs.create(
          {
            level: "info",
            message: description,
            source: "s1-migration",
            module: "workers",
            operation: "moveInvalidSsnToAltTaxId",
            entityId: c.workerId,
            hostEntityId: c.workerId,
            description,
            meta: {
              subtype: liveClassified.subtype,
              outcome: altOutcome,
              workerIdRowId: altIdRowId,
              source: "s1_invalid_ssn_cleanup",
            },
          },
          { publishEvent: false },
        );
        report.auditLogsWritten++;
      }

      if (touchedWorkerIds.length > 0) {
        await refreshWorkerMatchIndex(touchedWorkerIds);
        report.matchIndexRefreshed += touchedWorkerIds.length;
      }
      report.batchesCommitted++;
    });
  }

  return report;
}
