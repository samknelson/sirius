import {
  getClient,
  init_transaction_context,
  isInTransaction,
  runInTransaction,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  init_processes_schema,
  processes
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/maintenance.ts
import { sql } from "drizzle-orm";
async function allowInMaintenanceMode(fn) {
  if (isInTransaction()) {
    return fn();
  }
  return runInTransaction(async () => {
    await getClient().execute(sql`SET LOCAL transaction_read_only = off`);
    return fn();
  });
}
var init_maintenance = __esm({
  "server/storage/maintenance.ts"() {
    "use strict";
    init_transaction_context();
  }
});

// shared/processes.ts
import { z } from "zod";
function processReportingStatus(updatedTs, now = Date.now()) {
  return now - new Date(updatedTs).getTime() <= PROCESS_STALE_MS ? "Reporting" : "Stale";
}
var PROCESS_STALE_MS, processPagingSchema;
var init_processes = __esm({
  "shared/processes.ts"() {
    "use strict";
    PROCESS_STALE_MS = 3 * 6e4;
    processPagingSchema = z.object({
      page: z.coerce.number().int().min(1).max(1e6).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50)
    });
  }
});

// server/storage/system/processes.ts
import { and, asc, count, desc, eq, isNull, lt, sql as sql2 } from "drizzle-orm";
function createProcessesStorage() {
  function lifecycle(fn) {
    return runOutsideTransaction(() => allowInMaintenanceMode(async () => {
      await getClient().execute(sql2`SET LOCAL statement_timeout = '2s'`);
      await getClient().execute(sql2`SET LOCAL lock_timeout = '1s'`);
      return fn();
    }));
  }
  return {
    async heartbeat(identity, mayWrite = () => true) {
      return lifecycle(async () => {
        if (!mayWrite()) return void 0;
        const [row] = await getClient().insert(processes).values({
          ...identity,
          updatedTs: /* @__PURE__ */ new Date()
        }).onConflictDoUpdate({
          target: processes.id,
          set: { updatedTs: sql2`clock_timestamp()` },
          setWhere: isNull(processes.endedTs)
        }).returning(publicColumns);
        return row;
      });
    },
    async end(identity, endedTs) {
      await lifecycle(async () => {
        await getClient().insert(processes).values({
          ...identity,
          updatedTs: endedTs,
          endedTs
        }).onConflictDoUpdate({
          target: processes.id,
          set: { endedTs },
          setWhere: isNull(processes.endedTs)
        });
      });
    },
    async get(id) {
      return runOutsideTransaction(async () => {
        const [row] = await getClient().select(publicColumns).from(processes).where(eq(processes.id, id));
        return row;
      });
    },
    async getPage(paging) {
      const { page, pageSize } = processPagingSchema.parse(paging);
      return runOutsideTransaction(() => runInTransaction(async () => {
        await getClient().execute(sql2`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`);
        const scope = isNull(processes.endedTs);
        const [{ total }] = await getClient().select({ total: count() }).from(processes).where(scope);
        const rows = await getClient().select(publicColumns).from(processes).where(scope).orderBy(desc(processes.startedTs), desc(processes.id)).limit(pageSize).offset((page - 1) * pageSize);
        const now = Date.now();
        return {
          entries: rows.map(({ endedTs: _ended, ...row }) => ({
            ...row,
            startedTs: row.startedTs.toISOString(),
            updatedTs: row.updatedTs.toISOString(),
            status: processReportingStatus(row.updatedTs, now)
          })),
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize)
        };
      }));
    },
    async countExpired(cutoff) {
      const [row] = await getClient().select({ total: count() }).from(processes).where(lt(expiry, cutoff));
      return row.total;
    },
    async getExpiredIds(cutoff, limit) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 1e3) throw new Error("Invalid process cleanup limit");
      const rows = await getClient().select({ id: processes.id }).from(processes).where(lt(expiry, cutoff)).orderBy(asc(expiry), asc(processes.id)).limit(limit);
      return rows.map((row) => row.id);
    },
    async deleteExpired(id, cutoff) {
      const rows = await getClient().delete(processes).where(and(eq(processes.id, id), lt(expiry, cutoff))).returning({ id: processes.id });
      return rows.length > 0;
    }
  };
}
var expiry, publicColumns;
var init_processes2 = __esm({
  "server/storage/system/processes.ts"() {
    "use strict";
    init_processes_schema();
    init_processes();
    init_transaction_context();
    init_maintenance();
    expiry = sql2`COALESCE(${processes.endedTs}, ${processes.updatedTs})`;
    publicColumns = {
      id: processes.id,
      name: processes.name,
      roles: processes.roles,
      startedTs: processes.startedTs,
      updatedTs: processes.updatedTs,
      endedTs: processes.endedTs
    };
  }
});

export {
  allowInMaintenanceMode,
  init_maintenance,
  processReportingStatus,
  processPagingSchema,
  init_processes,
  createProcessesStorage,
  init_processes2
};
