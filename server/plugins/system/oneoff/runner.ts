import { createHash, randomBytes } from "node:crypto";
import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { jobRuns, oneoffRunState, type JobRun, type OneoffRunState, type PluginConfig } from "@shared/schema";
import { db } from "../../../storage/db";
import { getClient, runInTransaction } from "../../../storage/transaction-context";
import { requestContext } from "../../../middleware/request-context";
import {
  JobRunCancelledError,
  cancelLocalJobRun,
  ensureLocalProcessId,
  startJobRun,
  type JobRunContext,
} from "../../../services/job-runs";
import type { OneoffAction, OneoffPlugin, OneoffProgress } from "./types";

// Direct DB access is intentional for this oneoff runner and its opted-in
// actions; the owner confirmed this contract is not a cleanup target.
const STALE_MS = 60_000;

export class OneoffRefusal extends Error {
  constructor(public readonly statusCode: number, message: string) { super(message); }
}

function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function actionFor(plugin: OneoffPlugin, actionId: string): OneoffAction {
  const action = plugin.actions.find((item) => item.id === actionId);
  if (!action) throw new OneoffRefusal(400, "Unknown Oneoff action");
  return action;
}

function payload(action: string, input: unknown): { action: string; input: unknown } {
  return { action, input: input ?? {} };
}

// Postgres jsonb sorts object keys when it stores them. Comparing ordinary
// JSON.stringify output to a freshly submitted object rejects valid tokens
// whenever the persisted key order differs from the request.
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map(
      (key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`,
    ).join(",")}}`;
  }
  return JSON.stringify(value);
}

// Transaction-scoped advisory lock serializes every operation on a plugin's
// scratch data even when two different configurations or API replicas race.
async function lockPlugin(pluginId: string): Promise<void> {
  await getClient().execute(sql`SELECT pg_advisory_xact_lock(1858, hashtext(${pluginId}))`);
}

async function interruptStale(pluginId?: string): Promise<void> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - STALE_MS);
  const conditions = [
    eq(jobRuns.pluginKind, "oneoff"),
    eq(jobRuns.status, "running"),
    lt(jobRuns.updatedAt, cutoff),
  ];
  if (pluginId) conditions.push(eq(jobRuns.pluginId, pluginId));
  await db.update(jobRuns).set({
    status: "interrupted",
    completedAt: now,
    updatedAt: now,
    error: "The process stopped responding. Work may have been partially applied; inspect status before retrying.",
    statusNote: "The process stopped responding.",
  }).where(and(...conditions));
}

export async function interruptStaleOneoffRuns(): Promise<void> {
  await interruptStale();
}

async function claim(
  pluginId: string,
  runInsert: typeof jobRuns.$inferInsert,
  stateInsert: Omit<typeof oneoffRunState.$inferInsert, "runId">,
): Promise<JobRun> {
  return runInTransaction(async () => {
    await lockPlugin(pluginId);
    await interruptStale(pluginId);
    const [active] = await getClient().select({ id: jobRuns.id })
      .from(jobRuns).where(and(
        eq(jobRuns.pluginKind, "oneoff"),
        eq(jobRuns.pluginId, pluginId),
        eq(jobRuns.status, "running"),
      )).limit(1);
    if (active) throw new OneoffRefusal(409, "Another run for this plugin is active");
    // A later preflight, even for another configuration of this plugin,
    // supersedes older approvals. Count alone cannot detect a drop followed
    // by recreation of a table with the same number of different rows.
    await getClient().update(oneoffRunState).set({ confirmationUsedAt: new Date() }).where(and(
      eq(oneoffRunState.pluginId, pluginId),
      eq(oneoffRunState.operation, "preflight"),
      isNull(oneoffRunState.confirmationUsedAt),
    ));
    const [run] = await getClient().insert(jobRuns).values(runInsert).returning();
    await getClient().insert(oneoffRunState).values({ ...stateInsert, runId: run.id });
    return run;
  });
}

export async function preflightOneoff(
  config: PluginConfig,
  plugin: OneoffPlugin,
  actionId: string,
  input: unknown,
  actorId: string,
): Promise<{ runId: string; message: string; rowCount?: number; estimatedDurationMs?: number; confirmationToken: string; destructive: boolean }> {
  const action = actionFor(plugin, actionId);
  const processId = await ensureLocalProcessId().catch(() => null);
  const now = new Date();
  const run = await claim(
    plugin.metadata.id,
    {
      processId,
      kind: `oneoff.${plugin.metadata.id}`,
      title: `${plugin.metadata.name}: Preflight (${action.label})`,
      configurationId: config.id,
      pluginKind: "oneoff",
      pluginId: plugin.metadata.id,
      operation: "preflight",
      status: "running",
      mode: "live",
      triggeredBy: actorId,
      startedAt: now,
      updatedAt: now,
      statusNote: `Preflight for ${action.label}`,
    },
    {
      configurationId: config.id,
      pluginId: plugin.metadata.id,
      operation: "preflight",
      input: payload(actionId, input),
    },
  );
  const heartbeat = setInterval(() => {
    void Promise.resolve(db.update(jobRuns).set({ updatedAt: new Date() }).where(and(
      eq(jobRuns.id, run.id), eq(jobRuns.status, "running"),
    ))).catch(() => {
      // The stale detector will handle a prolonged database outage.
    });
  }, 1_000);
  try {
    const result = await action.preflight({
      config, action: actionId, input: input ?? {},
      ...(action.preflightDatabaseAccess === "read-write" ? { db } : {}),
    });
    // Bind destructive approvals to the state the administrator was shown.
    // Recheck after preflight because preflight itself may write scratch data.
    const snapshot = action.destructive ? await plugin.status({ config, db }) : null;
    // A preflight is the server-side authority for a later run. The token is
    // single-use, time-limited, and bound to exact config/action/input.
    const confirmationToken = randomBytes(32).toString("hex");
    const completedAt = new Date();
    const [updated] = await db.update(jobRuns).set({
      status: "success",
      completedAt,
      updatedAt: completedAt,
      output: JSON.stringify(result).slice(0, 8_000),
      statusNote: result.message ?? "Preflight complete",
    }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running"))).returning({ id: jobRuns.id });
    if (!updated) throw new OneoffRefusal(409, "Preflight was interrupted. Try again.");
    await db.update(oneoffRunState).set({
      confirmationHash: hash(confirmationToken),
      checkpoint: snapshot,
    }).where(eq(oneoffRunState.runId, run.id));
    return {
      runId: run.id, ...result,
      ...(snapshot ? { rowCount: snapshot.rowCount } : {}),
      confirmationToken, destructive: !!action.destructive,
    };
  } catch (error) {
    const completedAt = new Date();
    await db.update(jobRuns).set({
      status: "error",
      completedAt,
      updatedAt: completedAt,
      error: "Preflight failed. No run was started.",
      statusNote: "Preflight failed",
    }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running")));
    if (error instanceof OneoffRefusal) throw error;
    throw new OneoffRefusal(400, "Preflight failed. Check the table shape and run inputs.");
  } finally {
    clearInterval(heartbeat);
  }
}

async function executeRun(
  run: JobRun,
  config: PluginConfig,
  action: OneoffAction,
  input: unknown,
  actorId: string,
  taskCtx: JobRunContext,
): Promise<void> {
  try {
    await requestContext.run({ userId: actorId }, async () => {
      const [initial] = await db.select({
        status: jobRuns.status, cancelRequested: jobRuns.cancelRequested,
      }).from(jobRuns).where(eq(jobRuns.id, run.id));
      if (!initial || initial.status !== "running" || initial.cancelRequested || taskCtx.isCancelled()) {
        throw new JobRunCancelledError("Run cancelled before execution");
      }
      const result = await action.execute({
        config, action: action.id, input, signal: taskCtx.signal,
        ...(action.executeDatabaseAccess === "read-write" ? { db } : {}),
        reportProgress: async (progress: OneoffProgress) => {
          const now = new Date();
          const [updated] = await db.update(jobRuns).set({
            updatedAt: now,
          }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running"))).returning({ id: jobRuns.id });
          if (updated) {
            await db.update(oneoffRunState).set({
              progress,
              checkpoint: progress.checkpoint ?? null,
            }).where(eq(oneoffRunState.runId, run.id));
          }
          taskCtx.progress({
            totalCount: progress.total > 0 ? progress.total : null,
            completeCount: progress.completed,
            statusNote: progress.total > 0
              ? `${progress.phase} (${progress.completed}/${progress.total})`
              : progress.phase,
          });
          if (!updated || taskCtx.isCancelled()) throw new JobRunCancelledError("Run interrupted");
        },
      });
      // The final success is a compare-and-swap against cancellation. If a
      // cancel update won the row lock first, success affects no rows; if
      // success won first, cancelOneoff returns 409 instead of acknowledging
      // a request that could not stop the run.
      const completedAt = new Date();
      const [completed] = taskCtx.isCancelled() ? [] : await db.update(jobRuns).set({
        status: "success",
        completedAt,
        updatedAt: completedAt,
        output: JSON.stringify(result ?? null).slice(0, 8_000),
      }).where(and(
        eq(jobRuns.id, run.id), eq(jobRuns.status, "running"),
        eq(jobRuns.cancelRequested, false),
      )).returning({ id: jobRuns.id });
      if (!completed) {
        await db.update(jobRuns).set({
          status: "cancelled",
          completedAt,
          updatedAt: completedAt,
          error: "Cancelled. Partial changes may remain; inspect status before retrying.",
          statusNote: "Cancelled",
        }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running")));
        throw new JobRunCancelledError("Run cancelled");
      }
    });
  } catch (err) {
    const completedAt = new Date();
    const [failed] = taskCtx.isCancelled() ? [] : await db.update(jobRuns).set({
      status: "error",
      completedAt,
      updatedAt: completedAt,
      error: "Run failed. Partial changes may remain; inspect status before retrying.",
      statusNote: "Run failed",
    }).where(and(
      eq(jobRuns.id, run.id), eq(jobRuns.status, "running"),
      eq(jobRuns.cancelRequested, false),
    )).returning({ id: jobRuns.id });
    if (!failed) {
      await db.update(jobRuns).set({
        status: "cancelled",
        completedAt,
        updatedAt: completedAt,
        error: "Cancelled. Partial changes may remain; inspect status before retrying.",
        statusNote: "Cancelled",
      }).where(and(eq(jobRuns.id, run.id), eq(jobRuns.status, "running")));
      throw new JobRunCancelledError("Run cancelled");
    }
    throw err;
  }
}

export async function startOneoff(
  config: PluginConfig, plugin: OneoffPlugin, actionId: string, input: unknown,
  confirmationToken: string, actorId: string,
): Promise<JobRun> {
  const action = actionFor(plugin, actionId);
  if (!/^[a-f0-9]{64}$/.test(confirmationToken)) throw new OneoffRefusal(409, "Run a new preflight before starting");
  const processId = await ensureLocalProcessId().catch(() => null);
  const run = await runInTransaction(async () => {
    await lockPlugin(plugin.metadata.id);
    await interruptStale(plugin.metadata.id);
    const [active] = await getClient().select({ id: jobRuns.id }).from(jobRuns).where(and(
      eq(jobRuns.pluginKind, "oneoff"), eq(jobRuns.pluginId, plugin.metadata.id),
      eq(jobRuns.status, "running"),
    )).limit(1);
    if (active) throw new OneoffRefusal(409, "Another run for this plugin is active");
    const [approved] = await getClient()
      .select({
        runId: jobRuns.id,
        triggeredBy: jobRuns.triggeredBy,
        input: oneoffRunState.input,
        checkpoint: oneoffRunState.checkpoint,
      })
      .from(oneoffRunState)
      .innerJoin(jobRuns, eq(oneoffRunState.runId, jobRuns.id))
      .where(and(
        eq(oneoffRunState.configurationId, config.id),
        eq(oneoffRunState.pluginId, plugin.metadata.id),
        eq(oneoffRunState.operation, "preflight"),
        eq(oneoffRunState.confirmationHash, hash(confirmationToken)),
        isNull(oneoffRunState.confirmationUsedAt),
        eq(jobRuns.pluginKind, "oneoff"),
        eq(jobRuns.status, "success"),
        gte(jobRuns.startedAt, new Date(Date.now() - 10 * 60_000)),
      ))
      .limit(1);
    if (!approved || approved.triggeredBy !== actorId ||
        canonicalJson(approved.input) !== canonicalJson(payload(actionId, input))) {
      throw new OneoffRefusal(409, "Preflight expired or inputs changed. Run preflight again.");
    }
    if (action.destructive) {
      const current = await plugin.status({ config, db });
      if (!approved.checkpoint || canonicalJson(approved.checkpoint) !== canonicalJson(current)) {
        throw new OneoffRefusal(409, "The table changed since preflight. Review a new confirmation.");
      }
    }
    const now = new Date();
    await getClient().update(oneoffRunState).set({ confirmationUsedAt: now }).where(eq(oneoffRunState.runId, approved.runId));
    const [created] = await getClient().insert(jobRuns).values({
      processId,
      kind: `oneoff.${plugin.metadata.id}`,
      title: `${plugin.metadata.name}: ${action.label}`,
      configurationId: config.id,
      pluginKind: "oneoff",
      pluginId: plugin.metadata.id,
      operation: actionId,
      status: "running",
      mode: "live",
      triggeredBy: actorId,
      startedAt: now,
      updatedAt: now,
      statusNote: `Starting ${action.label}`,
    }).returning();
    await getClient().insert(oneoffRunState).values({
      runId: created.id,
      configurationId: config.id,
      pluginId: plugin.metadata.id,
      operation: actionId,
      input: payload(actionId, input),
    });
    return created;
  });
  // Attach the shared job-runs harness to the claimed row for heartbeats,
  // progress batching, cancel polling, and local fast-path abort.
  await startJobRun(
    {
      existingRunId: run.id,
      manageTerminal: false,
      kind: run.kind,
      title: run.title,
      statusNote: `Starting ${action.label}`,
      heartbeatMs: 1_000,
      cancelPollMs: 1_000,
    },
    (taskCtx) => executeRun(run, config, action, input ?? {}, actorId, taskCtx),
  );
  return run;
}

export async function cancelOneoff(run: JobRun): Promise<void> {
  if (run.operation === "preflight") throw new OneoffRefusal(409, "Preflight cannot be cancelled");
  if (run.status !== "running") throw new OneoffRefusal(409, "This run is no longer active");
  const [updated] = await db.update(jobRuns).set({ cancelRequested: true, updatedAt: new Date() }).where(and(
    eq(jobRuns.id, run.id), eq(jobRuns.status, "running"),
  )).returning({ id: jobRuns.id });
  if (!updated) throw new OneoffRefusal(409, "This run is no longer active");
  cancelLocalJobRun(run.id);
}

export async function oneoffActiveRun(pluginId: string): Promise<JobRun | undefined> {
  await interruptStale(pluginId);
  const [run] = await db.select().from(jobRuns).where(and(
    eq(jobRuns.pluginKind, "oneoff"), eq(jobRuns.pluginId, pluginId),
    eq(jobRuns.status, "running"),
  )).limit(1);
  return run;
}

export async function loadOneoffStates(runIds: string[]): Promise<Map<string, Omit<OneoffRunState, "confirmationHash">>> {
  const map = new Map<string, Omit<OneoffRunState, "confirmationHash">>();
  if (runIds.length === 0) return map;
  const rows = await db
    .select({
      runId: oneoffRunState.runId,
      configurationId: oneoffRunState.configurationId,
      pluginId: oneoffRunState.pluginId,
      operation: oneoffRunState.operation,
      input: oneoffRunState.input,
      progress: oneoffRunState.progress,
      checkpoint: oneoffRunState.checkpoint,
      confirmationUsedAt: oneoffRunState.confirmationUsedAt,
    })
    .from(oneoffRunState)
    .where(inArray(oneoffRunState.runId, runIds));
  for (const row of rows) map.set(row.runId, row);
  return map;
}
