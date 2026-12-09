import { createNoopValidator } from '../../../../../server/storage/utils/validation';
import { getClient } from '../../../../../server/storage/transaction-context';
import {
  workerDispatchAsi,
  type WorkerDispatchAsi,
} from "@shared/schema";
import { eq } from "drizzle-orm";
import { type StorageLoggingConfig } from "../../../../../server/storage/middleware/logging";
import { defineStorage, getStorage } from "../../../../../server/storage/registry";

export const validate = createNoopValidator();

export interface WorkerDispatchAsiStorage {
  getByWorker(workerId: string): Promise<WorkerDispatchAsi | undefined>;
  upsertByWorker(workerId: string, asi: boolean): Promise<WorkerDispatchAsi>;
}

export const workerDispatchAsiLoggingConfig: StorageLoggingConfig<WorkerDispatchAsiStorage> = {
  module: 'worker-dispatch-asi',
  table: 'worker_dispatch_asi',
  hostTable: 'workers',
  methods: {
    upsertByWorker: {
      enabled: true,
      getEntityId: (args, result) => result?.id,
      getHostEntityId: (args, result) => result?.workerId || args[0],
      getDescription: async (args, result) => {
        const { storage } = await import('../../../../../server/storage/index');
        const workerName = await storage.workers.getWorkerDisplayName(result?.workerId || args[0]);
        return `Set auto sign-in to "${result?.asi ? 'on' : 'off'}" for ${workerName}`;
      },
      after: async (args, result) => {
        return { asi: result };
      }
    }
  }
};

export function createWorkerDispatchAsiStorageImpl(): WorkerDispatchAsiStorage {
  return {
    async getByWorker(workerId: string) {
      const client = getClient();
      const [entry] = await client
        .select()
        .from(workerDispatchAsi)
        .where(eq(workerDispatchAsi.workerId, workerId));
      return entry;
    },

    async upsertByWorker(workerId: string, asi: boolean) {
      const client = getClient();
      const [result] = await client
        .insert(workerDispatchAsi)
        .values({ workerId, asi })
        .onConflictDoUpdate({
          target: workerDispatchAsi.workerId,
          set: { asi },
        })
        .returning();
      return result;
    },
  };
}

/**
 * The composed `storage.workerDispatchAsi`: one instance, with the logging wrapper
 * this module's config asks for already applied.
 *
 * Call this rather than `createWorkerDispatchAsiStorageImpl()`, which is assembly-only — an instance
 * built here would silently skip it.
 */
export function createWorkerDispatchAsiStorage(): WorkerDispatchAsiStorage {
  return getStorage(workerDispatchAsiStorage);
}

export const workerDispatchAsiStorage = defineStorage({
  name: "workerDispatchAsi",
  logging: workerDispatchAsiLoggingConfig,
  build: () => createWorkerDispatchAsiStorageImpl(),
});
