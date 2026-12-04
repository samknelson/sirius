import {
  init_request_context,
  requestContext
} from "./chunk-7WLAAWRF.js";
import {
  getClient,
  init_transaction_context,
  runInTransaction,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  db,
  init_db
} from "./chunk-7LNVDT3B.js";
import {
  init_schema11 as init_schema,
  jobRuns
} from "./chunk-FJFQW5GF.js";

// server/services/oneoff-runner.ts
init_schema();
init_db();
init_transaction_context();
init_request_context();
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
var STALE_MS = 6e4;
var controllers = /* @__PURE__ */ new Map();
var OneoffRefusal = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
};
function hash(token) {
  return createHash("sha256").update(token).digest("hex");
}
function actionFor(plugin, actionId) {
  const action = plugin.actions.find((item) => item.id === actionId);
  if (!action) throw new OneoffRefusal(400, "Unknown Oneoff action");
  return action;
}
function payload(action, input) {
  return { action, input: input ?? {} };
}
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const object = value;
    return `{${Object.keys(object).sort().map(
      (key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value);
}
async function lockPlugin(pluginId) {
  await getClient().execute(sql`SELECT pg_advisory_xact_lock(1858, hashtext(${pluginId}))`);
}
async function interruptStale(pluginId) {
  const cutoff = new Date(Date.now() - STALE_MS);
  const conditions = [
    eq(jobRuns.pluginKind, "oneoff"),
    eq(jobRuns.status, "running"),
    or(
      lt(jobRuns.heartbeatAt, cutoff),
      and(isNull(jobRuns.heartbeatAt), lt(jobRuns.startedAt, cutoff))
    )
  ];
  if (pluginId) conditions.push(eq(jobRuns.pluginId, pluginId));
  await db.update(jobRuns).set({
    status: "interrupted",
    completedAt: /* @__PURE__ */ new Date(),
    error: "The process stopped responding. Work may have been partially applied; inspect status before retrying."
  }).where(and(...conditions));
}
async function interruptStaleOneoffRuns() {
  await interruptStale();
}
async function claim(pluginId, insert) {
  return runInTransaction(async () => {
    await lockPlugin(pluginId);
    await interruptStale(pluginId);
    const [active] = await getClient().select({ id: jobRuns.id }).from(jobRuns).where(and(
      eq(jobRuns.pluginKind, "oneoff"),
      eq(jobRuns.pluginId, pluginId),
      eq(jobRuns.status, "running")
    )).limit(1);
    if (active) throw new OneoffRefusal(409, "Another run for this plugin is active");
    await getClient().update(jobRuns).set({ confirmationUsedAt: /* @__PURE__ */ new Date() }).where(and(
      eq(jobRuns.pluginKind, "oneoff"),
      eq(jobRuns.pluginId, pluginId),
      eq(jobRuns.operation, "preflight"),
      eq(jobRuns.status, "success"),
      isNull(jobRuns.confirmationUsedAt)
    ));
    const [run] = await getClient().insert(jobRuns).values(insert).returning();
    return run;
  });
}
async function preflightOneoff(config, plugin, actionId, input, actorId) {
  const action = actionFor(plugin, actionId);
  const run = await claim(plugin.metadata.id, {
    configurationId: config.id,
    pluginKind: "oneoff",
    pluginId: plugin.metadata.id,
    operation: "preflight",
    status: "running",
    mode: "live",
    input: payload(actionId, input),
    triggeredBy: actorId,
    heartbeatAt: /* @__PURE__ */ new Date()
  });
  const heartbeat = setInterval(() => {
    void Promise.resolve(db.update(jobRuns).set({ heartbeatAt: /* @__PURE__ */ new Date() }).where(and(
      eq(jobRuns.id, run.id),
      eq(jobRuns.status, "running")
    ))).catch(() => {
    });
  }, 1e3);
  try {
    const result = await action.preflight({
      config,
      action: actionId,
      input: input ?? {},
      ...action.preflightDatabaseAccess === "read-write" ? { db } : {}
    });
    const snapshot = action.destructive ? await plugin.status({ config, db }) : null;
    const confirmationToken = randomBytes(32).toString("hex");
    const [updated] = await db.update(jobRuns).set({
      status: "success",
      completedAt: /* @__PURE__ */ new Date(),
      output: JSON.stringify(result).slice(0, 8e3),
      confirmationHash: hash(confirmationToken),
      checkpoint: snapshot
    }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running"))).returning({ id: jobRuns.id });
    if (!updated) throw new OneoffRefusal(409, "Preflight was interrupted. Try again.");
    return {
      runId: run.id,
      ...result,
      ...snapshot ? { rowCount: snapshot.rowCount } : {},
      confirmationToken,
      destructive: !!action.destructive
    };
  } catch (error) {
    await db.update(jobRuns).set({
      status: "error",
      completedAt: /* @__PURE__ */ new Date(),
      error: "Preflight failed. No run was started."
    }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running")));
    if (error instanceof OneoffRefusal) throw error;
    throw new OneoffRefusal(400, "Preflight failed. Check the table shape and run inputs.");
  } finally {
    clearInterval(heartbeat);
  }
}
async function executeRun(run, config, action, input, actorId) {
  const controller = new AbortController();
  controllers.set(run.id, controller);
  let checking = false;
  const heartbeat = setInterval(() => {
    if (checking) return;
    checking = true;
    void (async () => {
      try {
        const [state] = await db.select({ cancelRequested: jobRuns.cancelRequested, status: jobRuns.status }).from(jobRuns).where(eq(jobRuns.id, run.id));
        if (!state || state.status !== "running" || state.cancelRequested) controller.abort();
        if (state?.status === "running") {
          await db.update(jobRuns).set({ heartbeatAt: /* @__PURE__ */ new Date() }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running")));
        }
      } catch {
      } finally {
        checking = false;
      }
    })();
  }, 1e3);
  try {
    await requestContext.run({ userId: actorId }, async () => {
      const [initial] = await db.select({
        status: jobRuns.status,
        cancelRequested: jobRuns.cancelRequested
      }).from(jobRuns).where(eq(jobRuns.id, run.id));
      if (!initial || initial.status !== "running" || initial.cancelRequested) {
        controller.abort();
        throw new Error("Run cancelled before execution");
      }
      const result = await action.execute({
        config,
        action: action.id,
        input,
        signal: controller.signal,
        ...action.executeDatabaseAccess === "read-write" ? { db } : {},
        reportProgress: async (progress) => {
          const [updated] = await db.update(jobRuns).set({
            progress,
            checkpoint: progress.checkpoint ?? null,
            heartbeatAt: /* @__PURE__ */ new Date()
          }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running"))).returning({ id: jobRuns.id });
          if (!updated || controller.signal.aborted) throw new Error("Run interrupted");
        }
      });
      const [completed] = controller.signal.aborted ? [] : await db.update(jobRuns).set({
        status: "success",
        completedAt: /* @__PURE__ */ new Date(),
        output: JSON.stringify(result ?? null).slice(0, 8e3)
      }).where(and(
        eq(jobRuns.id, run.id),
        eq(jobRuns.status, "running"),
        eq(jobRuns.cancelRequested, false)
      )).returning({ id: jobRuns.id });
      if (!completed) {
        await db.update(jobRuns).set({
          status: "cancelled",
          completedAt: /* @__PURE__ */ new Date(),
          error: "Cancelled. Partial changes may remain; inspect status before retrying."
        }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running")));
      }
    });
  } catch {
    const [failed] = controller.signal.aborted ? [] : await db.update(jobRuns).set({
      status: "error",
      completedAt: /* @__PURE__ */ new Date(),
      error: "Run failed. Partial changes may remain; inspect status before retrying."
    }).where(and(
      eq(jobRuns.id, run.id),
      eq(jobRuns.status, "running"),
      eq(jobRuns.cancelRequested, false)
    )).returning({ id: jobRuns.id });
    if (!failed) {
      await db.update(jobRuns).set({
        status: "cancelled",
        completedAt: /* @__PURE__ */ new Date(),
        error: "Cancelled. Partial changes may remain; inspect status before retrying."
      }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running")));
    }
  } finally {
    clearInterval(heartbeat);
    controllers.delete(run.id);
  }
}
async function startOneoff(config, plugin, actionId, input, confirmationToken, actorId) {
  const action = actionFor(plugin, actionId);
  if (!/^[a-f0-9]{64}$/.test(confirmationToken)) throw new OneoffRefusal(409, "Run a new preflight before starting");
  const run = await runInTransaction(async () => {
    await lockPlugin(plugin.metadata.id);
    await interruptStale(plugin.metadata.id);
    const [active] = await getClient().select({ id: jobRuns.id }).from(jobRuns).where(and(
      eq(jobRuns.pluginKind, "oneoff"),
      eq(jobRuns.pluginId, plugin.metadata.id),
      eq(jobRuns.status, "running")
    )).limit(1);
    if (active) throw new OneoffRefusal(409, "Another run for this plugin is active");
    const [approved] = await getClient().select().from(jobRuns).where(and(
      eq(jobRuns.configurationId, config.id),
      eq(jobRuns.pluginKind, "oneoff"),
      eq(jobRuns.pluginId, plugin.metadata.id),
      eq(jobRuns.operation, "preflight"),
      eq(jobRuns.status, "success"),
      eq(jobRuns.confirmationHash, hash(confirmationToken)),
      isNull(jobRuns.confirmationUsedAt),
      // job_runs.started_at is a timestamp without time zone. Drizzle reads
      // it as UTC, while the database writes the site's local wall clock.
      // Compare both sides in PostgreSQL's session zone, not against Date.now().
      gte(jobRuns.startedAt, sql`LOCALTIMESTAMP - INTERVAL '10 minutes'`)
    )).limit(1);
    if (!approved || approved.triggeredBy !== actorId || canonicalJson(approved.input) !== canonicalJson(payload(actionId, input))) {
      throw new OneoffRefusal(409, "Preflight expired or inputs changed. Run preflight again.");
    }
    if (action.destructive) {
      const current = await plugin.status({ config, db });
      if (!approved.checkpoint || canonicalJson(approved.checkpoint) !== canonicalJson(current)) {
        throw new OneoffRefusal(409, "The table changed since preflight. Review a new confirmation.");
      }
    }
    await getClient().update(jobRuns).set({ confirmationUsedAt: /* @__PURE__ */ new Date() }).where(eq(jobRuns.id, approved.id));
    const [created] = await getClient().insert(jobRuns).values({
      configurationId: config.id,
      pluginKind: "oneoff",
      pluginId: plugin.metadata.id,
      operation: actionId,
      status: "running",
      mode: "live",
      input: payload(actionId, input),
      heartbeatAt: /* @__PURE__ */ new Date(),
      triggeredBy: actorId
    }).returning();
    return created;
  });
  runOutsideTransaction(() => setImmediate(() => {
    void executeRun(run, config, action, input ?? {}, actorId);
  }));
  return run;
}
async function cancelOneoff(run) {
  if (run.operation === "preflight") throw new OneoffRefusal(409, "Preflight cannot be cancelled");
  if (run.status !== "running") throw new OneoffRefusal(409, "This run is no longer active");
  const [updated] = await db.update(jobRuns).set({ cancelRequested: true }).where(and(
    eq(jobRuns.id, run.id),
    eq(jobRuns.status, "running")
  )).returning({ id: jobRuns.id });
  if (!updated) throw new OneoffRefusal(409, "This run is no longer active");
  controllers.get(run.id)?.abort();
}
async function oneoffActiveRun(pluginId) {
  await interruptStale(pluginId);
  const [run] = await db.select().from(jobRuns).where(and(
    eq(jobRuns.pluginKind, "oneoff"),
    eq(jobRuns.pluginId, pluginId),
    eq(jobRuns.status, "running")
  )).limit(1);
  return run;
}

export {
  OneoffRefusal,
  interruptStaleOneoffRuns,
  preflightOneoff,
  startOneoff,
  cancelOneoff,
  oneoffActiveRun
};
