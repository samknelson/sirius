import {
  eventBus,
  init_event_bus
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context,
  onAfterCommit,
  runInTransaction
} from "./chunk-HVPAGSF3.js";
import {
  createNoopValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  init_schema11 as init_schema,
  workerDispatchStatus
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/dispatch/worker-status.ts
import { eq } from "drizzle-orm";
function emitStatusSaved(payload) {
  onAfterCommit(() => {
    void eventBus.emit("dispatch.status.saved" /* DISPATCH_STATUS_SAVED */, payload);
  });
}
async function assertAvailableAllowed(workerId) {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  if (await storage.dispatches.hasAcceptedPrimary(workerId)) {
    throw new WorkerOnPrimaryDispatchError();
  }
}
function createWorkerDispatchStatusStorage() {
  return {
    async getAll() {
      const client = getClient();
      return client.select().from(workerDispatchStatus);
    },
    async get(id) {
      const client = getClient();
      const [status] = await client.select().from(workerDispatchStatus).where(eq(workerDispatchStatus.id, id));
      return status;
    },
    async getByWorker(workerId) {
      const client = getClient();
      const [status] = await client.select().from(workerDispatchStatus).where(eq(workerDispatchStatus.workerId, workerId));
      return status;
    },
    async create(status) {
      validate.validateOrThrow(status);
      return runInTransaction(async () => {
        if ((status.status ?? "available") === "available") {
          await assertAvailableAllowed(status.workerId);
        }
        const client = getClient();
        const [created] = await client.insert(workerDispatchStatus).values(status).returning();
        emitStatusSaved({
          statusId: created.id,
          workerId: created.workerId,
          status: created.status,
          row: created,
          previousStatus: null
        });
        return created;
      });
    },
    async update(id, status) {
      validate.validateOrThrow(id);
      return runInTransaction(async () => {
        const client = getClient();
        const existing = await this.get(id);
        if (status.status === "available" && existing) {
          await assertAvailableAllowed(existing.workerId);
        }
        const [updated] = await client.update(workerDispatchStatus).set(status).where(eq(workerDispatchStatus.id, id)).returning();
        if (updated) {
          emitStatusSaved({
            statusId: updated.id,
            workerId: updated.workerId,
            status: updated.status,
            row: updated,
            previousStatus: existing?.status ?? null
          });
        }
        return updated;
      });
    },
    async upsertByWorker(workerId, status) {
      return runInTransaction(async () => {
        const client = getClient();
        const existing = await this.getByWorker(workerId);
        if (status.status === "available" || !existing && status.status === void 0) {
          await assertAvailableAllowed(workerId);
        }
        let result;
        if (existing) {
          const [updated] = await client.update(workerDispatchStatus).set(status).where(eq(workerDispatchStatus.id, existing.id)).returning();
          result = updated;
        } else {
          const [created] = await client.insert(workerDispatchStatus).values({ workerId, ...status }).returning();
          result = created;
        }
        emitStatusSaved({
          statusId: result.id,
          workerId: result.workerId,
          status: result.status,
          row: result,
          previousStatus: existing?.status ?? null
        });
        return result;
      });
    },
    async delete(id) {
      return runInTransaction(async () => {
        const client = getClient();
        const existing = await this.get(id);
        const result = await client.delete(workerDispatchStatus).where(eq(workerDispatchStatus.id, id)).returning();
        if (result.length > 0 && existing) {
          emitStatusSaved({
            statusId: id,
            workerId: existing.workerId,
            status: existing.status,
            row: existing,
            isDeleted: true
          });
        }
        return result.length > 0;
      });
    }
  };
}
var validate, WORKER_ON_PRIMARY_DISPATCH_MESSAGE, WorkerOnPrimaryDispatchError, workerDispatchStatusLoggingConfig;
var init_worker_status = __esm({
  "server/storage/dispatch/worker-status.ts"() {
    init_validation();
    init_transaction_context();
    init_schema();
    init_event_bus();
    validate = createNoopValidator();
    WORKER_ON_PRIMARY_DISPATCH_MESSAGE = "This worker is on an accepted primary dispatch and cannot be set to Available.";
    WorkerOnPrimaryDispatchError = class extends Error {
      constructor() {
        super(WORKER_ON_PRIMARY_DISPATCH_MESSAGE);
        this.name = "WorkerOnPrimaryDispatchError";
      }
    };
    workerDispatchStatusLoggingConfig = {
      module: "worker-dispatch-status",
      table: "worker_dispatch_status",
      hostTable: "workers",
      methods: {
        create: {
          enabled: true,
          getEntityId: (args, result) => result?.id || "new worker dispatch status",
          getHostEntityId: (args, result) => result?.workerId || args[0]?.workerId,
          getDescription: async (args, result) => {
            const { storage } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage.workers.getWorkerDisplayName(
              result?.workerId || args[0]?.workerId
            );
            return `Set dispatch status to "${result?.status}" for ${workerName}`;
          },
          after: async (args, result) => {
            return { status: result };
          }
        },
        update: {
          enabled: true,
          getEntityId: (args) => args[0],
          getHostEntityId: async (args, result, beforeState) => {
            return result?.workerId || beforeState?.status?.workerId;
          },
          getDescription: async (args, result, beforeState) => {
            const { storage } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage.workers.getWorkerDisplayName(
              result?.workerId || beforeState?.status?.workerId
            );
            const oldStatus = beforeState?.status?.status;
            const newStatus = result?.status;
            if (oldStatus && newStatus && oldStatus !== newStatus) {
              return `Updated dispatch status for ${workerName}: ${oldStatus} \u2192 ${newStatus}`;
            }
            return `Updated dispatch status for ${workerName}`;
          },
          before: async (args, storage) => {
            const status = await storage.get(args[0]);
            return { status };
          },
          after: async (args, result) => {
            return { status: result };
          }
        },
        upsertByWorker: {
          enabled: true,
          getEntityId: (args, result) => result?.id,
          getHostEntityId: (args, result) => result?.workerId || args[0],
          getDescription: async (args, result) => {
            const { storage } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage.workers.getWorkerDisplayName(
              result?.workerId || args[0]
            );
            return `Set dispatch status to "${result?.status}" for ${workerName}`;
          },
          after: async (args, result) => {
            return { status: result };
          }
        },
        delete: {
          enabled: true,
          getEntityId: (args) => args[0],
          getDescription: async () => "Deleted worker dispatch status",
          before: async (args, storage) => {
            const status = await storage.get(args[0]);
            return { status };
          }
        }
      }
    };
  }
});

export {
  validate,
  WORKER_ON_PRIMARY_DISPATCH_MESSAGE,
  WorkerOnPrimaryDispatchError,
  workerDispatchStatusLoggingConfig,
  createWorkerDispatchStatusStorage,
  init_worker_status
};
