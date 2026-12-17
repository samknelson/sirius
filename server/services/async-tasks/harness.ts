import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { logger } from "../../logger";
import { getStorage } from "../../storage/registry";
import { asyncTasksStorage, type AsyncTasksStorage, type UpdateAsyncTaskProgressInput } from "../../storage/system/async-tasks";
import { processesStorage } from "../../storage/system/processes";
import { runOutsideTransaction } from "../../storage/transaction-context";
import { getBootIdentity } from "../boot/identity";
import { getLocalProcessReporter } from "../process-reporter";
import { getEnvironmentVariable } from "../../config/env-registry";
import type { AsyncTaskView } from "@shared/async-tasks";

const SERVICE = "async-tasks";
const DEFAULT_PROGRESS_FLUSH_MS = 1_000;
const DEFAULT_HEARTBEAT_MS = 20_000;
const DEFAULT_CANCEL_POLL_MS = 2_000;

export class AsyncTaskCanceledError extends Error {
  readonly code = "ASYNC_TASK_CANCELED";
  constructor(message = "Async task was canceled") {
    super(message);
    this.name = "AsyncTaskCanceledError";
  }
}

export interface AsyncTaskProgressUpdate {
  totalCount?: number | null;
  completeCount?: number;
  errorCount?: number;
  statusNote?: string | null;
}

export interface AsyncTaskContext {
  readonly taskId: string;
  readonly signal: AbortSignal;
  isCanceled(): boolean;
  checkCanceled(): void;
  progress(update: AsyncTaskProgressUpdate): void;
}

export interface RunAsyncTaskOptions {
  kind: string;
  title: string;
  entityType?: string | null;
  entityId?: string | null;
  createdByUserId?: string | null;
  totalCount?: number | null;
  statusNote?: string | null;
  progressFlushMs?: number;
  heartbeatMs?: number;
  cancelPollMs?: number;
  /** Override owning process ID (defaults to this process's bootId). */
  processId?: string;
  /** Injectable storage for tests. */
  store?: AsyncTasksStorage;
}

export type AsyncTaskAccessChecker = (task: AsyncTaskView, req: Request) => Promise<boolean> | boolean;

const activeLocalControllers = new Map<string, AbortController>();
const accessCheckers = new Map<string, AsyncTaskAccessChecker>();

export function registerAsyncTaskAccessChecker(entityType: string, checker: AsyncTaskAccessChecker): void {
  accessCheckers.set(entityType, checker);
}

export function getAsyncTaskAccessChecker(entityType: string): AsyncTaskAccessChecker | undefined {
  return accessCheckers.get(entityType);
}

export function getActiveLocalAsyncTaskIds(): string[] {
  return [...activeLocalControllers.keys()];
}

/** Fast-path in-process abort when cancellation hits the same container running the task. */
export function cancelLocalAsyncTask(taskId: string): boolean {
  const controller = activeLocalControllers.get(taskId);
  if (!controller) return false;
  if (!controller.signal.aborted) {
    controller.abort(new AsyncTaskCanceledError());
  }
  return true;
}

async function ensureLocalProcessId(overrideProcessId?: string, useCustomStore = false): Promise<string> {
  if (overrideProcessId) return overrideProcessId;
  const reporter = getLocalProcessReporter();
  if (reporter) {
    if (!reporter.lastSuccess && !useCustomStore) {
      try {
        await getStorage(processesStorage).heartbeat(reporter.identity);
      } catch {
        // Best-effort registration; insert will surface a clear error if DB is down.
      }
    }
    return reporter.identity.id;
  }
  const boot = getBootIdentity();
  if (!useCustomStore) {
    try {
      await getStorage(processesStorage).heartbeat({
        id: boot.bootId,
        name: getEnvironmentVariable("PROCESS_NAME")?.trim() || null,
        roles: [],
        startedTs: new Date(boot.startedAt),
      });
    } catch {
      // Best-effort registration when process reporter wasn't started (e.g. CLI/test).
    }
  }
  return boot.bootId;
}

function summarizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const trimmed = raw.trim();
  if (!trimmed) return "Task failed";
  return trimmed.length > 500 ? `${trimmed.slice(0, 497)}...` : trimmed;
}

interface ManagedTaskExecution<T> {
  taskId: string;
  execute: () => Promise<T>;
}

async function prepareAsyncTask<T>(
  options: RunAsyncTaskOptions,
  fn: (ctx: AsyncTaskContext) => Promise<T>,
): Promise<ManagedTaskExecution<T>> {
  const store = options.store ?? getStorage(asyncTasksStorage);
  const taskId = randomUUID();
  const processId = await ensureLocalProcessId(options.processId, Boolean(options.store));
  const progressFlushMs = Math.max(50, options.progressFlushMs ?? DEFAULT_PROGRESS_FLUSH_MS);
  const heartbeatMs = Math.max(100, options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS);
  const cancelPollMs = Math.max(100, options.cancelPollMs ?? DEFAULT_CANCEL_POLL_MS);

  await store.create({
    id: taskId,
    processId,
    kind: options.kind,
    title: options.title,
    entityType: options.entityType ?? null,
    entityId: options.entityId ?? null,
    createdByUserId: options.createdByUserId ?? null,
    totalCount: options.totalCount ?? null,
    statusNote: options.statusNote ?? null,
  });

  const execute = async (): Promise<T> => {
    const controller = new AbortController();
    activeLocalControllers.set(taskId, controller);

    const latest: {
      totalCount?: number | null;
      completeCount?: number;
      errorCount?: number;
      statusNote?: string | null;
    } = {
      ...(options.totalCount !== undefined ? { totalCount: options.totalCount } : {}),
      ...(options.statusNote !== undefined ? { statusNote: options.statusNote } : {}),
    };

    let stopped = false;
    let dirtyPatch: UpdateAsyncTaskProgressInput | null = null;
    let inFlight: Promise<void> | null = null;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    let lastWriteAt = Date.now();

    const flush = () => {
      if (stopped || inFlight || !dirtyPatch) return;
      const patch = dirtyPatch;
      dirtyPatch = null;
      lastWriteAt = Date.now();
      inFlight = store
        .updateProgress(taskId, patch)
        .then(() => undefined)
        .catch((err) => {
          logger.warn("Async task progress write failed", {
            service: SERVICE,
            taskId,
            kind: options.kind,
            error: err instanceof Error ? err.message : String(err),
          });
        })
        .finally(() => {
          inFlight = null;
          if (!stopped && dirtyPatch && !flushTimer) {
            flushTimer = setTimeout(() => {
              flushTimer = undefined;
              flush();
            }, progressFlushMs);
            flushTimer.unref();
          }
        });
    };

    const scheduleFlush = () => {
      if (stopped) return;
      const elapsed = Date.now() - lastWriteAt;
      if (!inFlight && elapsed >= progressFlushMs) {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = undefined;
        }
        flush();
        return;
      }
      if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = undefined;
          flush();
        }, Math.max(10, progressFlushMs - elapsed));
        flushTimer.unref();
      }
    };

    const heartbeatTimer = setInterval(() => {
      if (stopped || inFlight) return;
      if (Date.now() - lastWriteAt < heartbeatMs * 0.75) return;
      lastWriteAt = Date.now();
      void store.heartbeat(taskId).catch((err) => {
        logger.warn("Async task heartbeat failed", {
          service: SERVICE,
          taskId,
          kind: options.kind,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, heartbeatMs);
    heartbeatTimer.unref();

    let cancelPollInFlight = false;
    const cancelPollTimer = setInterval(() => {
      if (stopped || controller.signal.aborted || cancelPollInFlight) return;
      cancelPollInFlight = true;
      void store
        .isCancelRequested(taskId)
        .then((row) => {
          if (row?.cancelRequested && !controller.signal.aborted) {
            controller.abort(new AsyncTaskCanceledError());
          }
        })
        .catch(() => {
          // Next poll interval will retry.
        })
        .finally(() => {
          cancelPollInFlight = false;
        });
    }, cancelPollMs);
    cancelPollTimer.unref();

    const ctx: AsyncTaskContext = {
      taskId,
      signal: controller.signal,
      isCanceled: () => controller.signal.aborted,
      checkCanceled: () => {
        if (controller.signal.aborted) {
          throw controller.signal.reason instanceof Error
            ? controller.signal.reason
            : new AsyncTaskCanceledError();
        }
      },
      progress: (update) => {
        if (stopped) return;
        if (update.totalCount !== undefined) latest.totalCount = update.totalCount;
        if (update.completeCount !== undefined) latest.completeCount = update.completeCount;
        if (update.errorCount !== undefined) latest.errorCount = update.errorCount;
        if (update.statusNote !== undefined) latest.statusNote = update.statusNote;
        dirtyPatch = { ...(dirtyPatch ?? {}), ...update };
        scheduleFlush();
      },
    };

    const stopTimers = async () => {
      stopped = true;
      clearInterval(heartbeatTimer);
      clearInterval(cancelPollTimer);
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = undefined;
      }
      if (inFlight) {
        await inFlight;
      }
      activeLocalControllers.delete(taskId);
    };

    const persistTerminal = async (
      status: "complete" | "error" | "canceled",
      statusNote?: string | null,
    ) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await store.complete(taskId, {
            status,
            ...latest,
            ...(statusNote !== undefined ? { statusNote } : {}),
          });
          return;
        } catch (err) {
          if (attempt === 2) {
            logger.error("Failed to persist terminal async task state", {
              service: SERVICE,
              taskId,
              kind: options.kind,
              status,
              error: err instanceof Error ? err.message : String(err),
            });
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
        }
      }
    };

    try {
      const result = await fn(ctx);
      await stopTimers();
      if (controller.signal.aborted) {
        await persistTerminal("canceled", latest.statusNote ?? "Canceled");
      } else {
        await persistTerminal("complete");
      }
      return result;
    } catch (err) {
      await stopTimers();
      const canceled =
        err instanceof AsyncTaskCanceledError ||
        controller.signal.aborted ||
        (err instanceof Error && err.name === "AbortError");
      if (canceled) {
        await persistTerminal("canceled", latest.statusNote ?? "Canceled");
      } else {
        await persistTerminal("error", summarizeError(err));
      }
      throw err;
    }
  };

  return { taskId, execute };
}

/**
 * Run a tracked async task and await its completion.
 * Re-throws any error (including AsyncTaskCanceledError) after persisting terminal state.
 */
export async function runAsyncTask<T>(
  options: RunAsyncTaskOptions,
  fn: (ctx: AsyncTaskContext) => Promise<T>,
): Promise<{ taskId: string; result: T }> {
  const { taskId, execute } = await prepareAsyncTask(options, fn);
  const result = await execute();
  return { taskId, result };
}

/**
 * Register a tracked async task immediately and run it detached outside any
 * caller transaction. Returns the taskId right away (ideal for HTTP 202 routes).
 */
export async function startAsyncTask<T>(
  options: RunAsyncTaskOptions,
  fn: (ctx: AsyncTaskContext) => Promise<T>,
): Promise<{ taskId: string; promise: Promise<T | undefined> }> {
  const { taskId, execute } = await prepareAsyncTask(options, fn);
  const promise = runOutsideTransaction(async () => {
    try {
      return await execute();
    } catch (err) {
      if (!(err instanceof AsyncTaskCanceledError)) {
        logger.error("Detached async task failed", {
          service: SERVICE,
          taskId,
          kind: options.kind,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return undefined;
    }
  });
  return { taskId, promise };
}
