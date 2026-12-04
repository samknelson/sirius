import {
  defineLoggingConfig,
  init_logging,
  init_uuid
} from "./chunk-75MDI2AZ.js";
import {
  eventBus,
  init_event_bus
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context,
  onAfterCommit
} from "./chunk-HVPAGSF3.js";
import {
  createStorageValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  denorm,
  getTodayDateOnly,
  init_date,
  init_schema11 as init_schema,
  normalizeToDateOnly,
  workerBans
} from "./chunk-FJFQW5GF.js";
import {
  init_ssn
} from "./chunk-6SNW5URQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/utils/geocode.ts
function toRadians(degrees) {
  return degrees * Math.PI / 180;
}
function distanceInMiles(a, b) {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}
var EARTH_RADIUS_MILES;
var init_geocode = __esm({
  "shared/utils/geocode.ts"() {
    "use strict";
    EARTH_RADIUS_MILES = 3958.7613;
  }
});

// shared/utils/sql-prettify.ts
import { format } from "sql-formatter";
var init_sql_prettify = __esm({
  "shared/utils/sql-prettify.ts"() {
    "use strict";
  }
});

// shared/utils/index.ts
var init_utils = __esm({
  "shared/utils/index.ts"() {
    "use strict";
    init_date();
    init_geocode();
    init_sql_prettify();
    init_ssn();
    init_uuid();
  }
});

// server/storage/worker-bans.ts
import { eq, desc, and, lt, gte, or, isNull, isNotNull } from "drizzle-orm";
function createWorkerBanStorage() {
  return {
    async getAll() {
      const client = getClient();
      return client.select().from(workerBans).orderBy(desc(workerBans.startDate));
    },
    async get(id) {
      const client = getClient();
      const [ban] = await client.select().from(workerBans).where(eq(workerBans.id, id));
      return ban;
    },
    async getByWorker(workerId) {
      const client = getClient();
      return client.select().from(workerBans).where(eq(workerBans.workerId, workerId)).orderBy(desc(workerBans.startDate));
    },
    async create(ban) {
      const client = getClient();
      validate.validateOrThrow(ban);
      const [created] = await client.insert(workerBans).values(ban).returning();
      onAfterCommit(() => {
        eventBus.emit("worker.ban.saved" /* WORKER_BAN_SAVED */, {
          banId: created.id,
          workerId: created.workerId,
          type: created.type,
          startDate: created.startDate,
          endDate: created.endDate,
          active: created.denormActive ?? true
        });
      });
      return created;
    },
    async update(id, ban) {
      const client = getClient();
      const existing = await this.get(id);
      if (!existing) return void 0;
      validate.validateOrThrow(ban, existing);
      const [updated] = await client.update(workerBans).set(ban).where(eq(workerBans.id, id)).returning();
      if (updated) {
        onAfterCommit(() => {
          eventBus.emit("worker.ban.saved" /* WORKER_BAN_SAVED */, {
            banId: updated.id,
            workerId: updated.workerId,
            type: updated.type,
            startDate: updated.startDate,
            endDate: updated.endDate,
            active: updated.denormActive ?? true
          });
        });
      }
      return updated;
    },
    async delete(id) {
      const client = getClient();
      const existing = await this.get(id);
      const result = await client.delete(workerBans).where(eq(workerBans.id, id));
      const deleted = (result.rowCount ?? 0) > 0;
      if (deleted && existing) {
        onAfterCommit(() => {
          eventBus.emit("worker.ban.saved" /* WORKER_BAN_SAVED */, {
            banId: existing.id,
            workerId: existing.workerId,
            type: existing.type,
            startDate: existing.startDate,
            endDate: existing.endDate,
            active: existing.denormActive ?? true,
            isDeleted: true
          });
        });
      }
      return deleted;
    },
    async findExpiredButActive() {
      return composeQuery({ expired: true, active: true });
    },
    async findNotExpiredButInactive() {
      return composeQuery({ expired: false, active: false });
    },
    async setDenormActive(id, active) {
      const client = getClient();
      const [updated] = await client.update(workerBans).set({ denormActive: active }).where(eq(workerBans.id, id)).returning();
      return updated;
    },
    async findIdsMissingDenorm(configId, limit) {
      const client = getClient();
      const rows = await client.select({ id: workerBans.id }).from(workerBans).leftJoin(
        denorm,
        and(eq(denorm.entityId, workerBans.id), eq(denorm.configId, configId))
      ).where(isNull(denorm.id)).limit(limit);
      return rows.map((r) => r.id);
    },
    async findDenormWidowIds(configId, limit) {
      const client = getClient();
      const rows = await client.select({ entityId: denorm.entityId }).from(denorm).leftJoin(workerBans, eq(workerBans.id, denorm.entityId)).where(and(eq(denorm.configId, configId), isNull(workerBans.id))).limit(limit);
      return rows.map((r) => r.entityId);
    }
  };
}
async function composeQuery(filters) {
  const client = getClient();
  const conditions = [];
  const today = /* @__PURE__ */ new Date();
  today.setHours(0, 0, 0, 0);
  if (filters.active !== void 0) {
    conditions.push(eq(workerBans.denormActive, filters.active));
  }
  if (filters.expired !== void 0) {
    if (filters.expired) {
      conditions.push(isNotNull(workerBans.endDate));
      conditions.push(lt(workerBans.endDate, today));
    } else {
      conditions.push(or(
        isNull(workerBans.endDate),
        gte(workerBans.endDate, today)
      ));
    }
  }
  if (filters.workerId) {
    conditions.push(eq(workerBans.workerId, filters.workerId));
  }
  if (filters.id) {
    conditions.push(eq(workerBans.id, filters.id));
  }
  if (conditions.length === 0) {
    return client.select().from(workerBans).orderBy(desc(workerBans.startDate));
  }
  return client.select().from(workerBans).where(and(...conditions)).orderBy(desc(workerBans.startDate));
}
var validate, workerBanLoggingConfig;
var init_worker_bans = __esm({
  "server/storage/worker-bans.ts"() {
    init_transaction_context();
    init_schema();
    init_logging();
    init_event_bus();
    init_validation();
    init_utils();
    validate = createStorageValidator(
      (data, existing) => {
        const errors = [];
        const workerId = data.workerId ?? existing?.workerId;
        const startDate = data.startDate ?? existing?.startDate;
        const endDate = data.endDate !== void 0 ? data.endDate : existing?.endDate;
        if (!workerId) {
          errors.push({ field: "workerId", code: "REQUIRED", message: "Worker ID is required" });
        }
        if (!startDate) {
          errors.push({ field: "startDate", code: "REQUIRED", message: "Start date is required" });
        } else {
          const normalizedStart = normalizeToDateOnly(startDate);
          const today = getTodayDateOnly();
          if (normalizedStart && normalizedStart > today) {
            errors.push({ field: "startDate", code: "FUTURE_DATE", message: "Start date cannot be in the future" });
          }
          if (endDate) {
            const normalizedEnd = normalizeToDateOnly(endDate);
            if (normalizedStart && normalizedEnd && normalizedStart > normalizedEnd) {
              errors.push({ field: "endDate", code: "BEFORE_START", message: "End date cannot be before start date" });
            }
          }
        }
        if (errors.length > 0) {
          return { ok: false, errors };
        }
        return { ok: true, value: {} };
      }
    );
    workerBanLoggingConfig = defineLoggingConfig({
      module: "worker-bans",
      table: "worker_bans",
      hostTable: "workers",
      state: { key: "ban" },
      hostEntityId: (args, result, before) => result?.workerId ?? before?.ban?.workerId ?? args[0]?.workerId,
      methods: {
        create: {
          getEntityId: (args, result) => result?.id || "new worker ban",
          getDescription: async (args, result) => {
            const { storage } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage.workers.getWorkerDisplayName(result?.workerId || args[0]?.workerId);
            return `Created ban (${result?.type || "unspecified"}) for ${workerName}`;
          }
        },
        update: {
          getDescription: async (args, result, beforeState) => {
            const { storage } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage.workers.getWorkerDisplayName(result?.workerId || beforeState?.ban?.workerId);
            return `Updated ban for ${workerName}`;
          }
        },
        delete: {
          getDescription: async (args, result, beforeState) => {
            const { storage } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage.workers.getWorkerDisplayName(beforeState?.ban?.workerId);
            return `Deleted ban for ${workerName}`;
          }
        }
      }
    });
  }
});

export {
  distanceInMiles,
  init_geocode,
  init_utils,
  validate,
  workerBanLoggingConfig,
  createWorkerBanStorage,
  init_worker_bans
};
