import { createNoopValidator } from './utils/validation';
import { getClient, onAfterCommit } from './transaction-context';
import {
  workerWsh,
  optionsWorkerWs,
  type WorkerWsh,
} from "@shared/schema";
import { eq, desc, sql } from "drizzle-orm";
import type { StorageLoggingConfig } from "./middleware/logging";
import { defineStorage } from "./registry";
import { notifyWorkerEvidenceChanged } from "./workers/evidence-changed";
import { eventBus, EventType } from "../services/event-bus";
import { logger } from "../logger";
import { parseYmdParts } from '@shared/utils/date';

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

export interface WorkerWshStorage {
  /**
   * The worker's work-status history, newest first, ordered exactly like
   * `getCurrentWorkStatusId` (date, then createdAt nulls last, then id) so the
   * first entry is the current status.
   */
  getWorkerWsh(workerId: string): Promise<any[]>;
  /**
   * The worker's current work status id: the latest work-status history entry
   * (by date, then createdAt, then id; null if none). This is the source of
   * truth the `worker_ws` denorm plugin reads when recomputing
   * `worker_wsh_denorm`.
   *
   * `createdAt` is load-bearing here, not decoration: nothing stops a worker
   * holding two entries for one effective date, and the entry made LAST is the
   * current one. That is why the column survived the provenance retirement its
   * `worker_msh` twin went through — see `docs/architecture/provenance-columns.md`.
   */
  getCurrentWorkStatusId(workerId: string): Promise<string | null>;
  createWorkerWsh(data: { workerId: string; date: string; wsId: string; data?: any }): Promise<WorkerWsh>;
  updateWorkerWsh(id: string, data: { date?: string; wsId?: string; data?: any }): Promise<WorkerWsh | undefined>;
  deleteWorkerWsh(id: string): Promise<boolean>;
}

export function createWorkerWshStorage(
  onWorkerDataChanged?: (workerId: string) => Promise<void>
): WorkerWshStorage {
  // Called after every work-status history mutation. Runs the inline employer
  // denorm + scan invalidation (preserving prior behaviour) and emits
  // WORKER_WSH_SAVED AFTER the surrounding transaction commits so the
  // `worker_ws` denorm plugin recomputes the worker's current work status from
  // committed history. The plugin writes `worker_wsh_denorm`, and the
  // WORKER_WS_CHANGED signal that dispatch eligibility depends on is emitted
  // from that writer when the computed value actually changes.
  async function onWorkStatusHistoryChanged(workerId: string, effectiveYmd: string | null): Promise<void> {
    if (onWorkerDataChanged) {
      await onWorkerDataChanged(workerId).catch(err => {
        console.error("Failed to trigger scan invalidation for worker", workerId, err);
      });
    }

    onAfterCommit(() => {
      void eventBus.emit(EventType.WORKER_WSH_SAVED, { workerId, effectiveYmd }).catch((err) => {
        logger.error("Failed to emit WORKER_WSH_SAVED", {
          service: "worker-wsh",
          workerId,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    });
  }

  const storage: WorkerWshStorage = {
    async getCurrentWorkStatusId(workerId: string): Promise<string | null> {
      const client = getClient();
      const [mostRecent] = await client
        .select({ wsId: workerWsh.wsId })
        .from(workerWsh)
        .where(eq(workerWsh.workerId, workerId))
        .orderBy(desc(workerWsh.date), sql`${workerWsh.createdAt} DESC NULLS LAST`, desc(workerWsh.id))
        .limit(1);
      return mostRecent?.wsId ?? null;
    },

    async getWorkerWsh(workerId: string): Promise<any[]> {
      const client = getClient();
      const results = await client
        .select({
          id: workerWsh.id,
          date: workerWsh.date,
          workerId: workerWsh.workerId,
          wsId: workerWsh.wsId,
          data: workerWsh.data,
          ws: optionsWorkerWs,
        })
        .from(workerWsh)
        .leftJoin(optionsWorkerWs, eq(workerWsh.wsId, optionsWorkerWs.id))
        .where(eq(workerWsh.workerId, workerId))
        // Same total order as getCurrentWorkStatusId, so the first entry here
        // is always the worker's current work status.
        .orderBy(desc(workerWsh.date), sql`${workerWsh.createdAt} DESC NULLS LAST`, desc(workerWsh.id));

      return results;
    },

    async createWorkerWsh(data: { workerId: string; date: string; wsId: string; data?: any }): Promise<WorkerWsh> {
      validate.validateOrThrow(data);
      const client = getClient();
      const [wsh] = await client
        .insert(workerWsh)
        .values(data)
        .returning();
      
      await onWorkStatusHistoryChanged(data.workerId, wsh?.date ?? data.date ?? null);
      
      return wsh;
    },

    async updateWorkerWsh(id: string, data: { date?: string; wsId?: string; data?: any }): Promise<WorkerWsh | undefined> {
      validate.validateOrThrow(data);
      const client = getClient();
      // Capture the pre-update date so a date move can report the EARLIEST
      // date touched (old + new) — listeners rescan every affected period.
      const [before] = await client
        .select({ date: workerWsh.date })
        .from(workerWsh)
        .where(eq(workerWsh.id, id))
        .limit(1);
      const [updated] = await client
        .update(workerWsh)
        .set(data)
        .where(eq(workerWsh.id, id))
        .returning();
      
      if (updated) {
        const oldDate = before?.date ?? null;
        const newDate = updated.date ?? null;
        const effectiveYmd =
          oldDate && newDate ? (oldDate < newDate ? oldDate : newDate) : (newDate ?? oldDate);
        await onWorkStatusHistoryChanged(updated.workerId, effectiveYmd);
      }
      
      return updated || undefined;
    },

    async deleteWorkerWsh(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client
        .delete(workerWsh)
        .where(eq(workerWsh.id, id))
        .returning();
      
      if (result.length > 0 && result[0].workerId) {
        // A deleted entry stops applying from its date onward; that date is
        // the earliest period whose effective status may have changed.
        await onWorkStatusHistoryChanged(result[0].workerId, result[0].date ?? null);
      }
      
      return result.length > 0;
    },
  };

  return storage;
}

export const workerWshLoggingConfig: StorageLoggingConfig<WorkerWshStorage> = {
  module: 'worker-wsh',
  table: 'worker_wsh',
  hostTable: 'workers',
  methods: {
    createWorkerWsh: {
      enabled: true,
      getEntityId: (args, result) => result?.id || 'new work status history',
      getHostEntityId: (args) => args[0]?.workerId,
      getDescription: async (args, result, beforeState, afterState) => {
        const workStatusName = afterState?.workStatus?.name || 'Unknown';
        const date = result?.date || args[0]?.date || 'Unknown';
        let formattedDate = date;
        if (date !== 'Unknown' && typeof date === 'string' && date.match(/^\d{4}-\d{2}-\d{2}$/)) {
          const { year, month, day } = parseYmdParts(date);
          formattedDate = `${month}/${day}/${year}`;
        }
        return `Created Work Status Entry [${workStatusName} ${formattedDate}]`;
      },
      after: async (args, result, storage) => {
        const client = getClient();
        const [workStatus] = await client.select().from(optionsWorkerWs).where(eq(optionsWorkerWs.id, result.wsId));
        return {
          wsh: result,
          workStatus: workStatus,
          metadata: {
            workerId: result.workerId,
            date: result.date,
            workStatusName: workStatus?.name || 'Unknown',
            note: `Work status history entry created: ${workStatus?.name || 'Unknown'} on ${result.date}`
          }
        };
      }
    },
    updateWorkerWsh: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        if (beforeState?.wsh?.workerId) {
          return beforeState.wsh.workerId;
        }
        const client = getClient();
        const [wshEntry] = await client.select().from(workerWsh).where(eq(workerWsh.id, args[0]));
        return wshEntry?.workerId;
      },
      getDescription: async (args, result, beforeState, afterState) => {
        const oldStatusName = beforeState?.workStatus?.name || 'Unknown';
        const newStatusName = afterState?.workStatus?.name || 'Unknown';
        const date = result?.date || beforeState?.wsh?.date || 'Unknown';
        let formattedDate = date;
        if (date !== 'Unknown' && typeof date === 'string' && date.match(/^\d{4}-\d{2}-\d{2}$/)) {
          const { year, month, day } = parseYmdParts(date);
          formattedDate = `${month}/${day}/${year}`;
        }
        return `Updated Work Status Entry [${oldStatusName} → ${newStatusName} ${formattedDate}]`;
      },
      before: async (args, storage) => {
        const client = getClient();
        const [wshEntry] = await client.select().from(workerWsh).where(eq(workerWsh.id, args[0]));
        if (!wshEntry) {
          return null;
        }
        
        const [workStatus] = await client.select().from(optionsWorkerWs).where(eq(optionsWorkerWs.id, wshEntry.wsId));
        return {
          wsh: wshEntry,
          workStatus: workStatus,
          metadata: {
            workerId: wshEntry.workerId,
            date: wshEntry.date,
            workStatusName: workStatus?.name || 'Unknown'
          }
        };
      },
      after: async (args, result, storage) => {
        if (!result) return null;
        
        const client = getClient();
        const [workStatus] = await client.select().from(optionsWorkerWs).where(eq(optionsWorkerWs.id, result.wsId));
        return {
          wsh: result,
          workStatus: workStatus,
          metadata: {
            workerId: result.workerId,
            date: result.date,
            workStatusName: workStatus?.name || 'Unknown',
            note: `Work status history entry updated to: ${workStatus?.name || 'Unknown'} on ${result.date}`
          }
        };
      }
    },
    deleteWorkerWsh: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: async (args, result, beforeState) => {
        if (beforeState?.wsh?.workerId) {
          return beforeState.wsh.workerId;
        }
        const client = getClient();
        const [wshEntry] = await client.select().from(workerWsh).where(eq(workerWsh.id, args[0]));
        return wshEntry?.workerId;
      },
      getDescription: async (args, result, beforeState, afterState) => {
        const workStatusName = beforeState?.workStatus?.name || 'Unknown';
        const date = beforeState?.wsh?.date || 'Unknown';
        let formattedDate = date;
        if (date !== 'Unknown' && typeof date === 'string' && date.match(/^\d{4}-\d{2}-\d{2}$/)) {
          const { year, month, day } = parseYmdParts(date);
          formattedDate = `${month}/${day}/${year}`;
        }
        return `Deleted Work Status Entry [${workStatusName} ${formattedDate}]`;
      },
      before: async (args, storage) => {
        const client = getClient();
        const [wshEntry] = await client.select().from(workerWsh).where(eq(workerWsh.id, args[0]));
        if (!wshEntry) {
          return null;
        }
        
        const [workStatus] = await client.select().from(optionsWorkerWs).where(eq(optionsWorkerWs.id, wshEntry.wsId));
        return {
          wsh: wshEntry,
          workStatus: workStatus,
          metadata: {
            workerId: wshEntry.workerId,
            date: wshEntry.date,
            workStatusName: workStatus?.name || 'Unknown',
            note: `Work status history entry deleted: ${workStatus?.name || 'Unknown'} on ${wshEntry.date}`
          }
        };
      }
    }
  }
};

export const workerWshStorage = defineStorage({
  name: "workerWsh",
  logging: workerWshLoggingConfig,
  build: () =>
    createWorkerWshStorage(async (workerId: string) => {
      await notifyWorkerEvidenceChanged(workerId);
    }),
});
