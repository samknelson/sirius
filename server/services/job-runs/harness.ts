import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { logger } from "../../logger";
import { getStorage } from "../../storage/registry";
import {
  jobRunStorage,
  type JobRunStorage,
  type UpdateJobRunProgressInput,
} from "../../storage/system/job-runs";
import { processesStorage } from "../../storage/system/processes";
import { runOutsideTransaction } from "../../storage/transaction-context";
import { getBootIdentity } from "../boot/identity";
import { getLocalProcessReporter } from "../process-reporter";
import { getEnvironmentVariable } from "../../config/env-registry";
import type { JobRunView } from "@shared/job-runs";

const SERVICE = "job-runs";
const DEFAULT_PROGRESS_FLUSH_MS = 1_000;
const DEFAULT_HEARTBEAT_MS = 20_000;
const DEFAULT_CANCEL_POLL_MS = 2_000;

export class JobRunCancelledError extends Error {
  readonly code = "JOB_RUN_CANCELLED";
  constructor(message = "Job run was cancelled") {
    super(message);
    this.name = "JobRunCancelledError";
  }
}

export interface JobRunProgressUpdate {
  totalCount?: number | null;
  completeCount?: number;
  errorCount?: number;
  statusNote?: string | null;
}

export interface JobRunContext {
  readonly runId: string;
  readonly signal: AbortSignal;
  isCancelled(): boolean;
  checkCancelled(): void;
  progress(update: JobRunProgressUpdate): void;
  setOutput(output: string | null): void;
}

export interface RunJobRunOptions {
  /** Attach the harness to an already-claimed running job_runs row instead of inserting a new one. */
  existingRunId?: string;
  /** When false, the caller owns the terminal DB write (e.g. semaphore-fenced cron or CAS one-off). */
  manageTerminal?: boolean;
  kind: string;
  title: string;
  entityType?: string | null;
  entityId?: string | null;
  configurationId?: string | null;
  pluginKind?: string | null;
  pluginId?: string | null;
  operation?: string | null;
  mode?: "live" | "test";
  triggeredBy?: string | null;
  totalCount?: number | null;
  statusNote?: string | null;
  progressFlushMs?: number;
  heartbeatMs?: number;
  cancelPollMs?: number;
  /** Override owning process ID (defaults to this process's bootId). */
  processId?: string;
  /** Injectable storage for tests. */
  store?: JobRunStorage;
}

export type JobRunAccessChecker = (run: JobRunView, req: Request) => Promise<boolean> | boolean;

const activeLocalControllers = new Map<string, AbortController>();
const accessCheckers = new Map<string, JobRunAccessChecker>();

export function registerJobRunAccessChecker(entityType: string, checker: JobRunAccessChecker): void {
  accessCheckers.set(entityType, checker);
}

export function getJobRunAccessChecker(entityType: string): JobRunAccessChecker | undefined {
  return accessCheckers.get(entityType);
}

export function getActiveLocalJobRunIds(): string[] {
  return [...activeLocalControllers.keys()];
}

/** Fast-path in-process abort when cancellation hits the same container running the job. */
export function cancelLocalJobRun(runId: string): boolean {
  const controller = activeLocalControllers.get(runId);
  if (!controller) return false;
  if (!controller.signal.aborted) {
    controller.abort(new JobRunCancelledError());
  }
  return true;
}

export async function ensureLocalProcessId(overrideProcessId?: string, useCustomStore = false): Promise<string> {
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

function fullErrorText(err: unknown): string {
  if (err instanceof Error) {
    return err.stack ? `${err.message}\n\n${err.stack}` : err.message;
  }
  return String(err);
}

function summarizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const trimmed = raw.trim();
  if (!trimmed) return "Job run failed";
  return trimmed.length > 500 ? `${trimmed.slice(0, 497)}...` : trimmed;
}

interface ManagedJobRunExecution<T> {
  runId: string;
  execute: () => Promise<T>;
}

async function prepareJobRun<T>(
  options: RunJobRunOptions,
  fn: (ctx: JobRunContext) => Promise<T>,
): Promise<ManagedJobRunExecution<T>> {
  const store = options.store ?? getStorage(jobRunStorage);
  const manageTerminal = options.manageTerminal !== false;
  const progressFlushMs = Math.max(50, options.progressFlushMs ?? DEFAULT_PROGRESS_FLUSH_MS);
  const heartbeatMs = Math.max(100, options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS);
  const cancelPollMs = Math.max(100, options.cancelPollMs ?? DEFAULT_CANCEL_POLL_MS);

  let runId: string;
  if (options.existingRunId) {
    runId = options.existingRunId;
  } else {
    runId = randomUUID();
    const processId = await ensureLocalProcessId(options.processId, Boolean(options.store));
    await store.create({
      id: runId,
      processId,
      kind: options.kind,
      title: options.title,
      entityType: options.entityType ?? null,
      entityId: options.entityId ?? null,
      configurationId: options.configurationId ?? null,
      pluginKind: options.pluginKind ?? null,
      pluginId: options.pluginId ?? null,
      operation: options.operation ?? null,
      mode: options.mode ?? "live",
      triggeredBy: options.triggeredBy ?? null,
      totalCount: options.totalCount ?? null,
      statusNote: options.statusNote ?? null,
    });
  }

  const execute = async (): Promise<T> => {
    const controller = new AbortController();
    activeLocalControllers.set(runId, controller);

    const latest: {
      totalCount?: number | null;
      completeCount?: number;
      errorCount?: number;
      statusNote?: string | null;
      output?: string | null;
    } = {
      ...(options.totalCount !== undefined ? { totalCount: options.totalCount } : {}),
      ...(options.statusNote !== undefined ? { statusNote: options.statusNote } : {}),
    };

    let stopped = false;
    let dirtyPatch: UpdateJobRunProgressInput | null = null;
    let inFlight: Promise<void> | null = null;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    let lastWriteAt = Date.now();

    const flush = () => {
      if (stopped || inFlight || !dirtyPatch) return;
      const patch = dirtyPatch;
      dirtyPatch = null;
      lastWriteAt = Date.now();
      inFlight = store
        .updateProgress(runId, patch)
        .then(() => undefined)
        .catch((err) => {
          logger.warn("Job run progress write failed", {
            service: SERVICE,
            runId,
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
      void store.heartbeat(runId).catch((err) => {
        logger.warn("Job run heartbeat failed", {
          service: SERVICE,
          runId,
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
        .isCancelRequested(runId)
        .then((row) => {
          if (row && (row.cancelRequested || row.status !== "running") && !controller.signal.aborted) {
            controller.abort(new JobRunCancelledError());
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

    const ctx: JobRunContext = {
      runId,
      signal: controller.signal,
      isCancelled: () => controller.signal.aborted,
      checkCancelled: () => {
        if (controller.signal.aborted) {
          throw controller.signal.reason instanceof Error
            ? controller.signal.reason
            : new JobRunCancelledError();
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
      setOutput: (output) => {
        latest.output = output;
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
      activeLocalControllers.delete(runId);
    };

    const persistTerminal = async (
      status: "success" | "error" | "cancelled",
      opts?: { statusNote?: string | null; error?: string | null; output?: string | null },
    ) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await store.complete(runId, {
            status,
            ...latest,
            ...(opts?.statusNote !== undefined ? { statusNote: opts.statusNote } : {}),
            ...(opts?.error !== undefined ? { error: opts.error } : {}),
            ...(opts?.output !== undefined ? { output: opts.output } : {}),
          });
          return;
        } catch (err) {
          if (attempt === 2) {
            logger.error("Failed to persist terminal job run state", {
              service: SERVICE,
              runId,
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
      if (manageTerminal) {
        if (controller.signal.aborted) {
          await persistTerminal("cancelled", { statusNote: latest.statusNote ?? "Cancelled" });
        } else {
          await persistTerminal("success", { output: latest.output });
        }
      }
      return result;
    } catch (err) {
      await stopTimers();
      if (manageTerminal) {
        const cancelled =
          err instanceof JobRunCancelledError ||
          controller.signal.aborted ||
          (err instanceof Error && err.name === "AbortError");
        if (cancelled) {
          await persistTerminal("cancelled", { statusNote: latest.statusNote ?? "Cancelled" });
        } else {
          await persistTerminal("error", {
            statusNote: summarizeError(err),
            error: fullErrorText(err),
          });
        }
      }
      throw err;
    }
  };

  return { runId, execute };
}

/**
 * Run a tracked job and await its completion.
 * Re-throws any error (including JobRunCancelledError) after persisting terminal state.
 */
export async function runJobRun<T>(
  options: RunJobRunOptions,
  fn: (ctx: JobRunContext) => Promise<T>,
): Promise<{ runId: string; result: T }> {
  const { runId, execute } = await prepareJobRun(options, fn);
  const result = await execute();
  return { runId, result };
}

/**
 * Register a tracked job run immediately and run it detached outside any
 * caller transaction. Returns the runId right away (ideal for HTTP 202 routes).
 */
export async function startJobRun<T>(
  options: RunJobRunOptions,
  fn: (ctx: JobRunContext) => Promise<T>,
): Promise<{ runId: string; promise: Promise<T | undefined> }> {
  const { runId, execute } = await prepareJobRun(options, fn);
  const promise = runOutsideTransaction(async () => {
    try {
      return await execute();
    } catch (err) {
      if (!(err instanceof JobRunCancelledError)) {
        logger.error("Detached job run failed", {
          service: SERVICE,
          runId,
          kind: options.kind,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return undefined;
    }
  });
  return { runId, promise };
}
