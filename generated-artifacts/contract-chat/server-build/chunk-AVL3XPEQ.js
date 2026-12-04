import {
  getClient,
  init_transaction_context
} from "./chunk-HVPAGSF3.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  createNoopValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  init_schema11 as init_schema,
  winstonLogs
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/system/logs.ts
import { desc, eq, and, sql, or, like, inArray, getTableColumns, lte } from "drizzle-orm";
function createLogsStorage() {
  return {
    async getLogs(params) {
      const client = getClient();
      const page = Math.max(1, params.page ?? 1);
      const limit = Math.min(100, Math.max(1, params.limit ?? 50));
      const offset = (page - 1) * limit;
      const conditions = [];
      if (params.module) {
        conditions.push(eq(winstonLogs.module, params.module));
      }
      if (params.operation) {
        conditions.push(eq(winstonLogs.operation, params.operation));
      }
      if (params.search) {
        conditions.push(
          or(
            like(winstonLogs.description, `%${params.search}%`),
            like(winstonLogs.message, `%${params.search}%`),
            like(winstonLogs.entityId, `%${params.search}%`)
          )
        );
      }
      const whereClause = conditions.length > 0 ? and(...conditions) : void 0;
      const [{ count }] = await client.select({ count: sql`count(*)::int` }).from(winstonLogs).where(whereClause);
      const logs = await client.select(logColumns).from(winstonLogs).where(whereClause).orderBy(desc(winstonLogs.timestamp), desc(winstonLogs.id)).limit(limit).offset(offset);
      return {
        logs,
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit)
        }
      };
    },
    async getLogFilters() {
      const client = getClient();
      const [modules, operations] = await Promise.all([
        client.selectDistinct({ module: winstonLogs.module }).from(winstonLogs).where(sql`${winstonLogs.module} IS NOT NULL`).orderBy(winstonLogs.module),
        client.selectDistinct({ operation: winstonLogs.operation }).from(winstonLogs).where(sql`${winstonLogs.operation} IS NOT NULL`).orderBy(winstonLogs.operation)
      ]);
      return {
        modules: modules.map((m) => m.module).filter((m) => m !== null),
        operations: operations.map((o) => o.operation).filter((o) => o !== null)
      };
    },
    async getLogById(id) {
      const client = getClient();
      const [log2] = await client.select(logColumns).from(winstonLogs).where(eq(winstonLogs.id, id)).limit(1);
      return log2 || void 0;
    },
    async getLogsByHostEntityIds(params) {
      const client = getClient();
      const idConditions = [];
      if (params.hostEntityIds.length > 0) {
        idConditions.push(inArray(winstonLogs.hostEntityId, params.hostEntityIds));
      }
      if (params.entityIds && params.entityIds.length > 0) {
        idConditions.push(inArray(winstonLogs.entityId, params.entityIds));
      }
      if (idConditions.length === 0) {
        return [];
      }
      const conditions = [
        idConditions.length === 1 ? idConditions[0] : or(...idConditions)
      ];
      if (params.module) {
        conditions.push(eq(winstonLogs.module, params.module));
      }
      if (params.operation) {
        conditions.push(eq(winstonLogs.operation, params.operation));
      }
      if (params.startDate) {
        conditions.push(sql`${logTimestampInstant} >= ${new Date(params.startDate).toISOString()}::timestamptz`);
      }
      if (params.endDate) {
        conditions.push(sql`${logTimestampInstant} <= ${new Date(params.endDate).toISOString()}::timestamptz`);
      }
      let query = client.select(logColumns).from(winstonLogs).where(and(...conditions)).orderBy(desc(winstonLogs.timestamp));
      if (params.limit) {
        query = query.limit(params.limit);
      }
      return query;
    },
    async create(data) {
      validate.validateOrThrow(data);
      const client = getClient();
      const [log2] = await client.insert(winstonLogs).values({
        level: data.level,
        message: data.message,
        source: data.source,
        meta: data.meta,
        module: data.module,
        operation: data.operation,
        entityId: data.entityId,
        hostEntityId: data.hostEntityId,
        description: data.description,
        userId: data.userId,
        userEmail: data.userEmail,
        ipAddress: data.ipAddress
      }).returning(logColumns);
      eventBus.emit("log" /* LOG */, {
        id: log2.id,
        level: log2.level,
        message: log2.message,
        timestamp: log2.timestamp,
        source: log2.source,
        meta: log2.meta,
        module: log2.module,
        operation: log2.operation,
        entityId: log2.entityId,
        hostEntityId: log2.hostEntityId,
        description: log2.description,
        userId: log2.userId,
        userEmail: log2.userEmail,
        ipAddress: log2.ipAddress
      });
      return log2;
    },
    async getModuleOperationStats() {
      const client = getClient();
      const results = await client.select({
        module: winstonLogs.module,
        operation: winstonLogs.operation,
        count: sql`count(*)::int`
      }).from(winstonLogs).groupBy(winstonLogs.module, winstonLogs.operation).orderBy(winstonLogs.module, winstonLogs.operation);
      return results.map((r) => ({
        module: r.module,
        operation: r.operation,
        count: r.count
      }));
    },
    async countByModuleOperationOlderThan(module, operation, olderThanDays) {
      const client = getClient();
      const cutoffDate = /* @__PURE__ */ new Date();
      cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);
      const conditions = [];
      if (module === null) {
        conditions.push(sql`${winstonLogs.module} IS NULL`);
      } else {
        conditions.push(eq(winstonLogs.module, module));
      }
      if (operation === null) {
        conditions.push(sql`${winstonLogs.operation} IS NULL`);
      } else {
        conditions.push(eq(winstonLogs.operation, operation));
      }
      conditions.push(lte(winstonLogs.timestamp, cutoffDate));
      const [{ count }] = await client.select({ count: sql`count(*)::int` }).from(winstonLogs).where(and(...conditions));
      return count;
    },
    async purgeByModuleOperation(module, operation, olderThanDays) {
      const client = getClient();
      const cutoffDate = /* @__PURE__ */ new Date();
      cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);
      const conditions = [];
      if (module === null) {
        conditions.push(sql`${winstonLogs.module} IS NULL`);
      } else {
        conditions.push(eq(winstonLogs.module, module));
      }
      if (operation === null) {
        conditions.push(sql`${winstonLogs.operation} IS NULL`);
      } else {
        conditions.push(eq(winstonLogs.operation, operation));
      }
      conditions.push(lte(winstonLogs.timestamp, cutoffDate));
      const result = await client.delete(winstonLogs).where(and(...conditions));
      return {
        module,
        operation,
        deleted: result.rowCount ?? 0
      };
    }
  };
}
var validate, logTimestampInstant, logColumns;
var init_logs = __esm({
  "server/storage/system/logs.ts"() {
    "use strict";
    init_validation();
    init_transaction_context();
    init_schema();
    init_event_bus();
    validate = createNoopValidator();
    logTimestampInstant = sql`${winstonLogs.timestamp} AT TIME ZONE current_setting('TimeZone')`;
    logColumns = {
      ...getTableColumns(winstonLogs),
      timestamp: logTimestampInstant.mapWith((value) => value === null ? null : new Date(value))
    };
  }
});

// server/services/logs-transport.ts
import Transport from "winston-transport";
var LogsTransport;
var init_logs_transport = __esm({
  "server/services/logs-transport.ts"() {
    "use strict";
    init_logs();
    LogsTransport = class extends Transport {
      constructor(opts) {
        super(opts);
        this.logsStorage = createLogsStorage();
      }
      async log(info, callback) {
        setImmediate(() => {
          this.emit("logged", info);
        });
        try {
          const {
            level,
            message,
            timestamp,
            source,
            module,
            operation,
            entity_id,
            host_entity_id,
            description,
            user_id,
            user_email,
            ip_address,
            ...rest
          } = info;
          const meta = Object.keys(rest).length > 0 ? rest : null;
          const data = {
            level,
            message,
            source: source || null,
            meta,
            module: module || null,
            operation: operation || null,
            entityId: entity_id || null,
            hostEntityId: host_entity_id || null,
            description: description || null,
            userId: user_id || null,
            userEmail: user_email || null,
            ipAddress: ip_address || null
          };
          await this.logsStorage.create(data);
        } catch (error) {
          console.error("[LogsTransport] Failed to write log:", error);
        }
        callback();
      }
    };
  }
});

// server/logger.ts
import winston from "winston";
function simpleLog(message, source = "express") {
  logger.info(message, { source });
}
function logWsRequest(data) {
  const level = data.status >= 500 ? "error" : data.status >= 400 ? "warn" : "info";
  const message = `WS ${data.method} ${data.path} ${data.status} ${data.duration}ms`;
  storageLogger.log(level, message, {
    source: "ws_request",
    module: "webservices",
    operation: data.errorCode ? `auth_${data.errorCode.toLowerCase()}` : "request",
    host_entity_id: data.clientId || null,
    description: data.errorMessage || null,
    ip_address: data.ipAddress,
    method: data.method,
    path: data.path,
    status: data.status,
    duration: data.duration,
    client_name: data.clientName,
    credential_id: data.credentialId,
    config_id: data.configId ?? null,
    config_alias: data.configAlias ?? null,
    plugin_id: data.pluginId ?? null,
    ws_operation: data.wsOperation ?? null,
    error_code: data.errorCode
  });
}
var isDevelopment, consoleFormat, transports, logger, storageTransports, storageLogger, log, logger_default;
var init_logger = __esm({
  "server/logger.ts"() {
    init_logs_transport();
    init_env_registry();
    isDevelopment = getEnvironmentVariable("NODE_ENV") === "development";
    consoleFormat = winston.format.combine(
      winston.format.timestamp({ format: "hh:mm:ss A" }),
      winston.format.printf(({ level, message, timestamp, source = "app", ...meta }) => {
        const metaString = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : "";
        return `${timestamp} [${source}] ${level.toUpperCase()}: ${message}${metaString}`;
      })
    );
    transports = [
      // Console transport for development
      new winston.transports.Console({
        level: isDevelopment ? "debug" : "info",
        format: consoleFormat
      })
    ];
    logger = winston.createLogger({
      level: isDevelopment ? "debug" : "info",
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      defaultMeta: { service: "sirius" },
      transports
    });
    storageTransports = [
      // Also log to console for visibility during development
      new winston.transports.Console({
        level: isDevelopment ? "info" : "info",
        format: consoleFormat
      })
    ];
    if (getEnvironmentVariable("DATABASE_URL")) {
      try {
        const logsTransport = new LogsTransport({
          level: "info"
        });
        logsTransport.on("error", (error) => {
          console.error("[LogsTransport] Error:", error);
        });
        storageTransports.push(logsTransport);
      } catch (error) {
        console.error("Failed to initialize LogsTransport for storage logger:", error);
      }
    }
    storageLogger = winston.createLogger({
      level: "info",
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      defaultMeta: { service: "sirius", source: "storage" },
      transports: storageTransports
    });
    log = {
      info: (message, meta) => logger.info(message, meta),
      error: (message, meta) => logger.error(message, meta),
      warn: (message, meta) => logger.warn(message, meta),
      debug: (message, meta) => logger.debug(message, meta),
      http: (message, meta) => logger.http(message, meta)
    };
    logger_default = logger;
  }
});

// server/services/event-bus.ts
import { AsyncLocalStorage } from "node:async_hooks";
function capturePayload(payload) {
  try {
    const serialized = JSON.stringify(payload);
    if (serialized === void 0) {
      return { value: String(payload), truncated: false };
    }
    if (serialized.length > PAYLOAD_MAX_SERIALIZED_BYTES) {
      return {
        value: {
          __truncated: true,
          originalBytes: serialized.length,
          preview: serialized.slice(0, PAYLOAD_MAX_SERIALIZED_BYTES)
        },
        truncated: true
      };
    }
    return { value: JSON.parse(serialized), truncated: false };
  } catch (err) {
    return {
      value: { __unserializable: true, error: err instanceof Error ? err.message : String(err) },
      truncated: true
    };
  }
}
var EVENT_BUS_MAX_EMIT_DEPTH, EventBusEmitDepthExceededError, EventType, RECENT_EMITS_PER_TYPE, PAYLOAD_MAX_SERIALIZED_BYTES, EventBus, eventBus, EVENT_BUS_RING_BUFFER_CAP;
var init_event_bus = __esm({
  "server/services/event-bus.ts"() {
    init_logger();
    EVENT_BUS_MAX_EMIT_DEPTH = 100;
    EventBusEmitDepthExceededError = class extends Error {
      constructor(opts) {
        super(
          `Event bus emit depth exceeded: refusing to emit "${opts.attemptedEventType}" at depth ${opts.depth} (root="${opts.rootEventType}", cap=${EVENT_BUS_MAX_EMIT_DEPTH})`
        );
        this.name = "EventBusEmitDepthExceededError";
        this.depth = opts.depth;
        this.rootEventType = opts.rootEventType;
        this.attemptedEventType = opts.attemptedEventType;
      }
    };
    EventType = /* @__PURE__ */ ((EventType2) => {
      EventType2["ENTITY_NOTE_SAVE_AFTER"] = "entity.note.save.after";
      EventType2["ENTITY_NOTE_DELETE_AFTER"] = "entity.note.delete.after";
      EventType2["SESSION_SAVE_AFTER"] = "session.save.after";
      EventType2["AUTH_SIGN_IN_AFTER"] = "auth.sign-in.after";
      EventType2["SESSION_TOUCH_AFTER"] = "session.touch.after";
      EventType2["SESSION_DELETE_AFTER"] = "session.delete.after";
      EventType2["HOURS_SAVED"] = "hours.saved";
      EventType2["PAYMENT_SAVED"] = "payment.saved";
      EventType2["WMB_SAVED"] = "wmb.saved";
      EventType2["PARTICIPANT_SAVED"] = "participant.saved";
      EventType2["DISPATCH_DNC_SAVED"] = "dispatch.dnc.saved";
      EventType2["DISPATCH_HFE_SAVED"] = "dispatch.hfe.saved";
      EventType2["DISPATCH_EBA_SAVED"] = "dispatch.eba.saved";
      EventType2["DISPATCH_STATUS_SAVED"] = "dispatch.status.saved";
      EventType2["DISPATCH_SAVED"] = "dispatch.saved";
      EventType2["DISPATCH_JOB_SAVED"] = "dispatch.job.saved";
      EventType2["DISPATCH_FORE_SAVED"] = "dispatch.fore.saved";
      EventType2["SITESPECIFIC_T631_INTERVIEW_SAVED"] = "sitespecific.t631.interview.saved";
      EventType2["DISPATCH_DEPARTMENT_SAVED"] = "dispatch.department.saved";
      EventType2["WORKER_BAN_SAVED"] = "worker.ban.saved";
      EventType2["WORKER_BAN_DENORM_FLIPPED"] = "worker.ban.denorm-flipped";
      EventType2["WORKER_SKILL_SAVED"] = "worker.skill.saved";
      EventType2["WORKER_WS_CHANGED"] = "worker.ws.changed";
      EventType2["WORKER_WSH_SAVED"] = "worker.wsh.saved";
      EventType2["WORKER_MSH_SAVED"] = "worker.msh.saved";
      EventType2["STEWARD_ASSIGNMENT_SAVED"] = "steward.assignment.saved";
      EventType2["GRIEVANCE_SAVED"] = "grievance.saved";
      EventType2["GRIEVANCE_STATUS_HISTORY_SAVED"] = "grievance.status-history.saved";
      EventType2["GRIEVANCE_TIMELINE_CHANGED"] = "grievance.timeline.changed";
      EventType2["GRIEVANCE_ASSIGNMENT_SAVED"] = "grievance.assignment.saved";
      EventType2["GRIEVANCE_SETTLEMENT_SAVED"] = "grievance.settlement.saved";
      EventType2["EDLS_SHEET_SAVED"] = "edls.sheet.saved";
      EventType2["TRUST_WMB_SCAN_COMPLETED"] = "trust.wmb.scan.completed";
      EventType2["TRUST_WMB_SCAN_WORKER_COMPLETED"] = "trust.wmb.scan.worker.completed";
      EventType2["TOS_ABSENCE_REMINDER"] = "tos.absence.reminder";
      EventType2["CRON_TICK_10M"] = "cron.tick.10m";
      EventType2["CRON_TICK_1H"] = "cron.tick.1h";
      EventType2["CRON_TICK_2H"] = "cron.tick.2h";
      EventType2["CRON_TICK_4H"] = "cron.tick.4h";
      EventType2["CRON_TICK_8H"] = "cron.tick.8h";
      EventType2["CRON_TICK_DAY"] = "cron.tick.day";
      EventType2["GRIEVANCE_DEADLINE_REMINDER"] = "grievance.deadline.reminder";
      EventType2["EMPLOYER_MONTHLY"] = "employer.monthly";
      EventType2["PLUGIN_CONFIG_SAVED"] = "plugin.config.saved";
      EventType2["WORKER_DELETE_AFTER"] = "worker.delete.after";
      EventType2["EMPLOYER_DELETE_AFTER"] = "employer.delete.after";
      EventType2["TRUST_PROVIDER_DELETE_AFTER"] = "trust.provider.delete.after";
      EventType2["GRIEVANCE_DELETE_AFTER"] = "grievance.delete.after";
      EventType2["CRON"] = "cron";
      EventType2["LOG"] = "log";
      return EventType2;
    })(EventType || {});
    RECENT_EMITS_PER_TYPE = 100;
    PAYLOAD_MAX_SERIALIZED_BYTES = 4096;
    EventBus = class {
      constructor() {
        this.handlers = /* @__PURE__ */ new Map();
        this.handlerIdCounter = 0;
        this.recentEmits = /* @__PURE__ */ new Map();
        this.emitDepthAls = new AsyncLocalStorage();
      }
      on(opts) {
        const { name, description, event, handler } = opts;
        if (!name || !description) {
          throw new Error(`eventBus.on requires name and description (event=${event})`);
        }
        if (!this.handlers.has(event)) {
          this.handlers.set(event, []);
        }
        const handlerId = `handler_${++this.handlerIdCounter}`;
        this.handlers.get(event).push({
          id: handlerId,
          name,
          description,
          handler
        });
        logger.debug(`Event handler registered: ${name} (${handlerId}) for ${event}`, {
          service: "event-bus"
        });
        return handlerId;
      }
      off(handlerId) {
        const entries = Array.from(this.handlers.entries());
        for (const [, handlers] of entries) {
          const index = handlers.findIndex((h) => h.id === handlerId);
          if (index !== -1) {
            handlers.splice(index, 1);
            logger.debug(`Event handler unregistered: ${handlerId}`, {
              service: "event-bus"
            });
            return true;
          }
        }
        return false;
      }
      /**
       * Emit an event to every subscribed handler. Failures are swallowed (logged +
       * recorded in the ring buffer) so a bad handler can never break the emitter.
       * Callers that need to KNOW whether delivery succeeded (e.g. the EBS pump,
       * which must only mark a scheduled event `sent` when every handler ran
       * cleanly) should use {@link emitWithFailures} instead.
       */
      async emit(eventType, payload) {
        await this.dispatch(eventType, payload);
      }
      /**
       * Like {@link emit}, but returns the per-handler failures instead of
       * swallowing them. An empty array means every handler ran cleanly. The depth
       * guard still applies and throws {@link EventBusEmitDepthExceededError} on an
       * emit storm — a thrown depth error is NOT a handler failure and is surfaced
       * to the caller directly.
       */
      async emitWithFailures(eventType, payload) {
        return this.dispatch(eventType, payload);
      }
      async dispatch(eventType, payload) {
        const parent = this.emitDepthAls.getStore();
        const nextDepth = parent ? parent.depth + 1 : 1;
        const rootEventType = parent ? parent.rootEventType : eventType;
        if (nextDepth > EVENT_BUS_MAX_EMIT_DEPTH) {
          logger.error(
            `Event bus emit depth exceeded: refusing "${eventType}" at depth ${nextDepth} (root="${rootEventType}", cap=${EVENT_BUS_MAX_EMIT_DEPTH})`,
            {
              service: "event-bus",
              depth: nextDepth,
              rootEventType,
              attemptedEventType: eventType,
              cap: EVENT_BUS_MAX_EMIT_DEPTH
            }
          );
          throw new EventBusEmitDepthExceededError({
            depth: nextDepth,
            rootEventType,
            attemptedEventType: eventType
          });
        }
        return this.emitDepthAls.run({ depth: nextDepth, rootEventType }, async () => {
          const handlers = this.handlers.get(eventType) || [];
          if (handlers.length === 0) {
            logger.debug(`No handlers for event: ${eventType}`, {
              service: "event-bus"
            });
            this.recordEmit(eventType, payload, [], 0);
            return [];
          }
          logger.debug(`Emitting event: ${eventType} to ${handlers.length} handler(s)`, {
            service: "event-bus"
          });
          const startedAt = Date.now();
          const results = await Promise.allSettled(
            handlers.map(
              ({ id, name, handler }) => handler(payload).catch((error) => {
                logger.error(`Event handler ${name} (${id}) failed for ${eventType}`, {
                  service: "event-bus",
                  handlerId: id,
                  handlerName: name,
                  eventType,
                  error: error instanceof Error ? error.message : String(error)
                });
                throw error;
              })
            )
          );
          const durationMs = Date.now() - startedAt;
          const failures = [];
          results.forEach((r, idx) => {
            if (r.status === "rejected") {
              const h = handlers[idx];
              failures.push({
                handlerId: h?.id ?? "unknown",
                handlerName: h?.name ?? "unknown",
                message: r.reason instanceof Error ? r.reason.message : String(r.reason)
              });
            }
          });
          if (failures.length > 0) {
            logger.warn(`${failures.length}/${handlers.length} handlers failed for event: ${eventType}`, {
              service: "event-bus"
            });
          }
          this.recordEmit(eventType, payload, handlers, durationMs, results);
          return failures;
        });
      }
      recordEmit(eventType, payload, handlers, durationMs, results) {
        if (eventType === "log" /* LOG */) return;
        const failures = [];
        let successCount = 0;
        let failureCount = 0;
        if (results) {
          results.forEach((r, idx) => {
            if (r.status === "fulfilled") {
              successCount++;
            } else {
              failureCount++;
              const h = handlers[idx];
              failures.push({
                handlerId: h?.id ?? "unknown",
                handlerName: h?.name ?? "unknown",
                message: r.reason instanceof Error ? r.reason.message : String(r.reason)
              });
            }
          });
        }
        const captured = capturePayload(payload);
        const entry = {
          emittedAt: /* @__PURE__ */ new Date(),
          eventType,
          payload: captured.value,
          payloadTruncated: captured.truncated,
          handlerCount: handlers.length,
          successCount,
          failureCount,
          durationMs,
          failures
        };
        let bucket = this.recentEmits.get(eventType);
        if (!bucket) {
          bucket = [];
          this.recentEmits.set(eventType, bucket);
        }
        bucket.push(entry);
        if (bucket.length > RECENT_EMITS_PER_TYPE) {
          bucket.splice(0, bucket.length - RECENT_EMITS_PER_TYPE);
        }
      }
      getHandlerCount(eventType) {
        if (eventType) {
          return this.handlers.get(eventType)?.length || 0;
        }
        let total = 0;
        const allHandlers = Array.from(this.handlers.values());
        for (const handlers of allHandlers) {
          total += handlers.length;
        }
        return total;
      }
      getRegistry() {
        const out = {};
        for (const eventType of Object.values(EventType)) {
          const handlers = this.handlers.get(eventType) || [];
          out[eventType] = handlers.map((h) => ({ id: h.id, name: h.name, description: h.description }));
        }
        return out;
      }
      getRecentEmits(eventType, limit) {
        const collect = [];
        if (eventType) {
          collect.push(...this.recentEmits.get(eventType) || []);
        } else {
          const buckets = Array.from(this.recentEmits.values());
          for (const b of buckets) collect.push(...b);
        }
        collect.sort((a, b) => b.emittedAt.getTime() - a.emittedAt.getTime());
        if (limit && limit > 0) return collect.slice(0, limit);
        return collect;
      }
      clearRecentEmits() {
        this.recentEmits.clear();
      }
    };
    eventBus = new EventBus();
    EVENT_BUS_RING_BUFFER_CAP = RECENT_EMITS_PER_TYPE;
  }
});

export {
  EVENT_BUS_MAX_EMIT_DEPTH,
  EventBusEmitDepthExceededError,
  EventType,
  eventBus,
  EVENT_BUS_RING_BUFFER_CAP,
  init_event_bus,
  createLogsStorage,
  init_logs,
  logger,
  storageLogger,
  log,
  simpleLog,
  logWsRequest,
  logger_default,
  init_logger
};
