import { getClient, runInTransaction } from '../../../../../../../../server/storage/transaction-context';
import { optionsWorkerIdType, workerIds, workers, type Worker, type WorkerId } from "@shared/schema";
import { SYSTEM_WORKER_ID_TYPE_BY_KIND, type AltTaxIdSubtype } from "@shared/worker-identity";

import { and, eq, sql } from "drizzle-orm";

import { advanceWorkerSequenceSafely, applySiriusIdOwnershipPlan, readSiriusIdOwnershipSnapshot, type ApplySiriusIdOwnershipPlanInput, type ApplySiriusIdOwnershipPlanResult } from "./sirius-id-ownership";
import type { SiriusIdOwnershipSnapshot } from "./sirius-id-ownership-plan";
import { stripWorkerData } from '../../../../../../../../server/storage/workers/row-projection';
import { lockWorkerMatchIdentity, refreshWorkerMatchIndex } from '../../../../../../../worker.duplicates/server/storage/workers/match-index';

export const ALT_TAX_ID_TYPE_ID = SYSTEM_WORKER_ID_TYPE_BY_KIND.alt_tax_id.id;

export type RecordInvalidSsnAltTaxIdResult =
  | { status: "created"; row: WorkerId }
  | { status: "already_present"; row: WorkerId }
  | { status: "collision_held_by_other"; heldByWorkerId: string }
  | { status: "collision_worker_has_other_alt"; existingRowId: string };

export interface S1WorkerOperations {

  /** S1-migration only: source workers must supply their authoritative S1
   * ID. Relationship shells explicitly persist a NULL Sirius ID; their UUID
   * remains the relationship identity. */
  createWorkerForMigration(input: {
    siriusId?: string;
    contactId: string;
    ssn: string | null;
    data?: Record<string, unknown> | null;
    kind?: "relationship-shell";
  }): Promise<Worker>;

  /** Read-only source/target ownership evidence for migration preflight and
   * operator diagnostics. */
  getMigrationSiriusIdOwnershipSnapshot(): Promise<SiriusIdOwnershipSnapshot>;

  /** Explicit hash-approved operator repair; ordinary loaders never call it. */
  applyMigrationSiriusIdOwnershipPlan(input: ApplySiriusIdOwnershipPlanInput): Promise<ApplySiriusIdOwnershipPlanResult>;

  /** S1-migration only: absorb a stub worker created by an earlier loader —
   * stamps the real sirius_id / ssn / data onto the existing row. */
  updateWorkerForMigration(workerId: string, updates: { siriusId?: string; contactId?: string; ssn?: string | null; data?: Record<string, unknown> | null }): Promise<Worker | undefined>;

  /** Verify the seeded Alternate Tax ID option row exists before recording any
   * invalid SSN under `system:alternate-tax-id`. */
  requireAlternateTaxIdTypeForMigration(): Promise<void>;

  /** S1-migration only: idempotently store a 9-digit invalid/placeholder SSN
   * in `worker_ids` under `system:alternate-tax-id` without aborting an active
   * transaction on `(type_id, value)` or `(worker_id, type_id)` collisions. */
  recordInvalidSsnAltTaxIdForMigration(input: {
    workerId: string;
    digits: string;
    subtype: AltTaxIdSubtype;
    source: string;
  }): Promise<RecordInvalidSsnAltTaxIdResult>;
}

export function createS1WorkerOperations(): S1WorkerOperations {
  return {

    async createWorkerForMigration(input: {
      siriusId?: string;
      contactId: string;
      ssn: string | null;
      data?: Record<string, unknown> | null;
      kind?: "relationship-shell";
    }): Promise<Worker> {
      return runInTransaction(async () => {
        const isRelationshipShell = input.kind === "relationship-shell";
        if (!isRelationshipShell && input.siriusId == null) {
          throw new Error("Migration source workers require an authoritative Sirius ID; no generated replacement is allowed.");
        }
        if (isRelationshipShell && input.siriusId != null) {
          throw new Error("Relationship shell workers must retain a NULL Sirius ID.");
        }
        // Keep an explicit authoritative import serial-safe for a later S2
        // cutover. Shells do not take this lock because they never consume or
        // advance the sequence.
        if (!isRelationshipShell) {
          await getClient().execute(sql`LOCK TABLE workers IN EXCLUSIVE MODE`);
        }
        const data = isRelationshipShell
          ? {
              ...(input.data ?? {}),
              migrationShell: true,
            }
          : input.data ?? null;
        const [worker] = await getClient()
          .insert(workers)
          // Explicit NULL is critical: after S2 cutover the database default
          // allocates omitted values, but a migration relationship shell must
          // never receive one.
          .values({
            siriusId: isRelationshipShell ? null : input.siriusId!,
            contactId: input.contactId,
            ssn: input.ssn,
            data,
          })
          .returning();
        if (!isRelationshipShell) await advanceWorkerSequenceSafely();
        await refreshWorkerMatchIndex([worker.id]);
        return stripWorkerData(worker);
      });
    },

    async getMigrationSiriusIdOwnershipSnapshot(): Promise<SiriusIdOwnershipSnapshot> {
      return readSiriusIdOwnershipSnapshot();
    },

    async applyMigrationSiriusIdOwnershipPlan(
      input: ApplySiriusIdOwnershipPlanInput,
    ): Promise<ApplySiriusIdOwnershipPlanResult> {
      return applySiriusIdOwnershipPlan(input);
    },

    async updateWorkerForMigration(workerId: string, updates: { siriusId?: string; contactId?: string; ssn?: string | null; data?: Record<string, unknown> | null }): Promise<Worker | undefined> {
      const client = getClient();
      const set: Record<string, unknown> = {};
      if (updates.siriusId !== undefined) set.siriusId = updates.siriusId;
      if (updates.contactId !== undefined) set.contactId = updates.contactId;
      if (updates.ssn !== undefined) set.ssn = updates.ssn;
      if (updates.data !== undefined) set.data = updates.data;
      if (Object.keys(set).length === 0) {
        const [w] = await client.select().from(workers).where(eq(workers.id, workerId));
        return w ? stripWorkerData(w) : undefined;
      }
      // Only an actual SSN or contact change re-derives the duplicate-match
      // index (a data-only drift on a daily sync must not rewrite it); the
      // change and its index rows commit together.
      const worker = await runInTransaction(async () => {
        const tx = getClient();
        const identityChange = updates.ssn !== undefined || updates.contactId !== undefined;
        // Lock (contact → worker) BEFORE reading the previous values, so a
        // concurrent SSN/name edit cannot slip between the comparison read
        // and the update and leave the keys describing its value.
        if (identityChange) await lockWorkerMatchIdentity([workerId], [updates.contactId]);
        const [before] = identityChange
          ? await tx
              .select({ ssn: workers.ssn, contactId: workers.contactId })
              .from(workers)
              .where(eq(workers.id, workerId))
          : [];
        const [row] = await tx
          .update(workers)
          .set(set)
          .where(eq(workers.id, workerId))
          .returning();
        if (row && before && (before.ssn !== row.ssn || before.contactId !== row.contactId)) {
          await refreshWorkerMatchIndex([row.id]);
        }
        return row;
      });
      return worker ? stripWorkerData(worker) : undefined;
    },

    async requireAlternateTaxIdTypeForMigration(): Promise<void> {
      const [row] = await getClient()
        .select({ id: optionsWorkerIdType.id })
        .from(optionsWorkerIdType)
        .where(eq(optionsWorkerIdType.id, ALT_TAX_ID_TYPE_ID))
        .limit(1);
      if (!row) {
        throw new Error(
          `Seeded Alternate Tax ID worker ID type (${ALT_TAX_ID_TYPE_ID}) is missing from options_worker_id_type. Run database migrations before importing or cleaning up invalid SSNs.`,
        );
      }
    },

    async recordInvalidSsnAltTaxIdForMigration(input: {
      workerId: string;
      digits: string;
      subtype: AltTaxIdSubtype;
      source: string;
    }): Promise<RecordInvalidSsnAltTaxIdResult> {
      const client = getClient();
      const [created] = await client
        .insert(workerIds)
        .values({
          workerId: input.workerId,
          typeId: ALT_TAX_ID_TYPE_ID,
          value: input.digits,
          data: {
            subtype: input.subtype,
            source: input.source,
            recordedAt: new Date().toISOString(),
          },
        })
        .onConflictDoNothing()
        .returning();
      if (created) return { status: "created", row: created };

      const [held] = await client
        .select()
        .from(workerIds)
        .where(and(eq(workerIds.typeId, ALT_TAX_ID_TYPE_ID), eq(workerIds.value, input.digits)))
        .limit(1);
      if (held) {
        if (held.workerId === input.workerId) {
          return { status: "already_present", row: held };
        }
        return { status: "collision_held_by_other", heldByWorkerId: held.workerId };
      }

      const [existingForWorker] = await client
        .select()
        .from(workerIds)
        .where(and(eq(workerIds.workerId, input.workerId), eq(workerIds.typeId, ALT_TAX_ID_TYPE_ID)))
        .limit(1);
      if (existingForWorker) {
        return { status: "collision_worker_has_other_alt", existingRowId: existingForWorker.id };
      }

      throw new Error(
        `Alternate Tax ID insert conflicted for worker ${input.workerId} but no conflicting row was found`,
      );
    },
  };
}

export const s1Workers = createS1WorkerOperations();
