import type { IStorage } from "../storage";
import type { ScanScope } from "../storage/wmb-scan-queue";
import { runBenefitsScan, type BenefitsScanResult } from "./benefits-scan";
import {
  createPolicyResolutionCache,
  type PolicyResolutionCache,
} from "./policy-resolution";
import { logger } from "../logger";
import { eventBus, EventType } from "./event-bus";
import type { TrustWmbScanStatus, TrustWmbScanQueue } from "@shared/schema";
import { checkFlood, recordFloodEvent } from "../flood/service";
import { floodEventRegistry } from "../flood/registry";
import {
  WMB_IMMEDIATE_SCAN_FLOOD_EVENT,
  WMB_IMMEDIATE_SCAN_WORKER_FLOOD_EVENT,
} from "../flood/events";
import { tryAcquireAppWriteFence } from "./s1-write-fence";
import { getDenormStaleSeed } from "../plugins/system/denorm/mark-stale";

/**
 * Per-worker, event-driven trigger sources. Jobs from these sources also
 * re-evaluate the worker's covered dependents (e.g. a DP payment must re-gate
 * the DP dependent's benefit, which is keyed to the dependent's own worker
 * id). Batch and scheduled jobs also evaluate dependents: coverage recipients
 * are not necessarily independent subscribers.
 */
export const PER_WORKER_AUTO_TRIGGER_SOURCES = [
  "worker_update",
  "work_status_saved",
  "wmb_saved",
  "cardcheck_saved",
  "cobra_case_saved",
  "ledger_entry_saved",
  "employment_saved",
];

export interface QueueProcessorOptions {
  maxConcurrent?: number;
  batchSize?: number;
  maxRetries?: number;
}

export interface ProcessingResult {
  processed: number;
  succeeded: number;
  failed: number;
}

export async function processNextQueueJob(
  storage: IStorage,
  triggerSources?: string[],
  policyCache?: PolicyResolutionCache,
  deps: {
    acquireFence?: typeof tryAcquireAppWriteFence;
    processJob?: typeof processClaimedJob;
  } = {},
): Promise<{ processed: boolean; workerId?: string; success?: boolean }> {
  const lease = await (deps.acquireFence ?? tryAcquireAppWriteFence)();
  if (!lease) {
    logger.info("WMB queue processing deferred by S1 sync", { service: "wmb-scan-queue" });
    return { processed: false };
  }
  try {
    const job = await storage.wmbScanQueue.claimNextJob(triggerSources);
    if (!job) {
      return { processed: false };
    }
    // `await` is required here: without it, JavaScript evaluates the returned
    // promise and runs `finally` immediately, releasing the fence while the
    // claimed job is still processing.
    return await (deps.processJob ?? processClaimedJob)(storage, job, policyCache);
  } finally {
    await lease.release();
  }
}

/**
 * Run one ALREADY-CLAIMED job through the scan and record its result. Shared
 * by the cron path (`processNextQueueJob`, which claims via `claimNextJob`)
 * and the immediate fast path (`tryImmediateScan`, which claims via
 * `claimJobById`), so success/failure recording, retries/failure counts and
 * event emission behave identically regardless of which path ran the job.
 */
/**
 * People named by the result this queue row held before it was requeued. A
 * rescan overwrites that result; anyone it named but the new result no
 * longer names (e.g. a dependent no longer selected, or a scan that now
 * fails outright) would otherwise keep termination events derived from
 * evidence that no longer exists.
 */
function formerScanRecipients(job: TrustWmbScanQueue): string[] {
  const summary = job.resultSummary as { people?: unknown; actions?: unknown } | null | undefined;
  const ids = new Set<string>();
  for (const list of [summary?.people, summary?.actions])
    if (Array.isArray(list)) for (const entry of list) {
      const id = (entry as { workerId?: unknown } | null)?.workerId;
      if (typeof id === "string" && id) ids.add(id);
    }
  if (summary) ids.add(job.workerId);
  return [...ids];
}

async function terminateSeeds(workerIds: string[]) {
  const seeds = await Promise.all([...new Set(workerIds)]
    .map(id => getDenormStaleSeed("trust-wmb-terminate", id)));
  return seeds.filter((seed): seed is NonNullable<typeof seed> => seed !== null);
}

export async function processClaimedJob(
  storage: IStorage,
  job: TrustWmbScanQueue,
  policyCache?: PolicyResolutionCache,
  deps: {
    /** Test seam: replaces the real benefits scan with a canned result. */
    runScan?: typeof runBenefitsScan;
  } = {},
): Promise<{ processed: boolean; workerId?: string; success?: boolean }> {
  logger.info(`Processing WMB scan job for worker ${job.workerId}`, {
    service: "wmb-scan-queue",
    jobId: job.id,
    workerId: job.workerId,
    month: job.month,
    year: job.year,
    attempt: job.attempts,
  });

  try {
    const result = await (deps.runScan ?? runBenefitsScan)(
      storage,
      job.workerId,
      job.month,
      job.year,
      "live",
      { includeDependents: true, policyCache }
    );

    // Durable queue→denorm handoff: resolve the trust-wmb-terminate stale
    // seed up front and let recordJobResult persist the `stale` mark in the
    // SAME transaction as the successful result — a scan can never commit as
    // success without its terminate-event processing durably enqueued. The
    // completion event below recomputes immediately (flipping the row back
    // to `ok`); if the handler is missing, disabled, or fails — or the emit
    // itself fails — the row stays `stale`, visible in the operator denorm
    // dashboard and recomputed by the hourly denorm_stale cron. A missing
    // config (seed === null) alerts via the admin log viewer inside the
    // helper.
    const people = result.people.length ? result.people : [{
      workerId: job.workerId, actions: result.actions,
    }];
    const actions = people.flatMap(person => person.actions.map(action => ({
      ...action, workerId: person.workerId,
      sourceRelationId: "sourceRelationId" in person ? person.sourceRelationId ?? null : null,
    })));
    const errors = [
      ...result.people.flatMap(person => person.error ? [`${person.workerId}: ${person.error}`] : []),
      ...actions.flatMap(action => action.executionError ? [`${action.workerId}: ${action.executionError}`] : []),
    ];
    const success = errors.length === 0;
    const seeds = await terminateSeeds([...people.map(p => p.workerId), ...formerScanRecipients(job)]);

    const jobResultInfo = await storage.wmbScanQueue.recordJobResult(
      job.id,
      success,
      {
        policyId: result.policyId,
        policyName: result.policyName,
        employerId: result.employerId,
        summary: result.summary,
        actions,
        people: result.people,
        errors,
      },
      errors.length ? errors.join("; ") : undefined,
      seeds,
    );

    logger.info(`Completed WMB scan job for worker ${job.workerId}`, {
      service: "wmb-scan-queue",
      jobId: job.id,
      summary: result.summary,
    });

    // Per-worker scan-result event (the aggregate TRUST_WMB_SCAN_COMPLETED
    // fires separately when the whole month finishes). Listeners such as the
    // trust-wmb-terminate denorm plugin react to this. Emit failures are
    // logged but never fail the job.
    try {
      for (const person of people) {
      await eventBus.emit(EventType.TRUST_WMB_SCAN_WORKER_COMPLETED, {
        queueId: job.id,
        workerId: person.workerId,
        month: job.month,
        year: job.year,
        actions: person.actions.map(a => ({
          benefitId: a.benefitId,
          benefitName: a.benefitName,
          scanType: a.scanType,
          eligible: a.eligible,
          action: a.action,
          executed: a.executed,
          pluginResults: a.pluginResults,
        })),
      });
      }
    } catch (emitError: any) {
      logger.error("Failed to emit per-worker WMB scan completion event", {
        service: "wmb-scan-queue",
        jobId: job.id,
        workerId: job.workerId,
        error: emitError?.message ?? String(emitError),
      });
    }

    if (jobResultInfo.scanCompleted && jobResultInfo.completedStatus) {
      setImmediate(() => emitScanCompletedEvent(jobResultInfo.completedStatus!));
    }

    return { processed: true, workerId: job.workerId, success };
  } catch (error: any) {
    logger.error(`Failed WMB scan job for worker ${job.workerId}`, {
      service: "wmb-scan-queue",
      jobId: job.id,
      error: error.message,
    });

    // The failed attempt replaces this row's previous result, so whoever that
    // result named must have their termination evidence recomputed too. If
    // that handoff cannot be written, still record the failure (never leave
    // the job in processing) and log the lost handoff.
    let jobResultInfo;
    try {
      jobResultInfo = await storage.wmbScanQueue.recordJobResult(
        job.id, false, null, error.message,
        await terminateSeeds([job.workerId, ...formerScanRecipients(job)]),
      );
    } catch (handoffError) {
      logger.error("Could not hand off termination recompute for failed WMB scan job", {
        service: "wmb-scan-queue", jobId: job.id,
        error: handoffError instanceof Error ? handoffError.message : String(handoffError),
      });
      jobResultInfo = await storage.wmbScanQueue.recordJobResult(job.id, false, null, error.message);
    }

    if (jobResultInfo.scanCompleted && jobResultInfo.completedStatus) {
      setImmediate(() => emitScanCompletedEvent(jobResultInfo.completedStatus!));
    }

    return { processed: true, workerId: job.workerId, success: false };
  }
}

export interface ImmediateScanOutcome {
  ran: boolean;
  /** Why the fast path was skipped (when ran=false). */
  deferredReason?: "disabled" | "worker-cap" | "global-cap" | "flood-error" | "s1-sync";
  claimedJobs?: number;
}

/**
 * Immediate WMB scan fast path. Called (fire-and-forget) right after
 * per-worker jobs from an event-driven trigger source are enqueued and
 * committed. Checks the per-worker and global flood caps; when within
 * budget it records both flood events, atomically claims each just-enqueued
 * job (so the cron can never double-process it) and runs it through the
 * exact same job-processing logic as the cron. When over budget, disabled
 * (global cap 0), or on ANY flood-check error, it quietly defers: the jobs
 * stay pending and the existing cron processes them as today.
 *
 * `deps.processJob` is a test seam; production always uses
 * `processClaimedJob`.
 */
export async function tryImmediateScan(
  storage: IStorage,
  workerId: string,
  queueIds: string[],
  deps: {
    processJob?: typeof processClaimedJob;
    acquireFence?: typeof tryAcquireAppWriteFence;
  } = {}
): Promise<ImmediateScanOutcome> {
  const processJob = deps.processJob ?? processClaimedJob;
  const logCtx = { service: "wmb-immediate-scan", workerId, queueIds };
  const lease = await (deps.acquireFence ?? tryAcquireAppWriteFence)();
  if (!lease) {
    logger.info("Immediate WMB scan deferred by S1 sync", logCtx);
    return { ran: false, deferredReason: "s1-sync" };
  }

  try {
    // Flood gate — fail OPEN toward the cron path: any error means "defer".
    try {
      const globalDef = floodEventRegistry.get(WMB_IMMEDIATE_SCAN_FLOOD_EVENT);
      if (!globalDef || globalDef.threshold <= 0) {
        logger.info("Immediate WMB scan disabled (cap 0); deferring to cron", logCtx);
        return { ran: false, deferredReason: "disabled" };
      }

      const workerCheck = await checkFlood(WMB_IMMEDIATE_SCAN_WORKER_FLOOD_EVENT, { workerId });
      if (!workerCheck.allowed) {
        logger.info("Immediate WMB scan deferred to cron: worker scanned within the last minute", {
          ...logCtx,
          count: workerCheck.count,
          threshold: workerCheck.threshold,
        });
        return { ran: false, deferredReason: "worker-cap" };
      }

      const globalCheck = await checkFlood(WMB_IMMEDIATE_SCAN_FLOOD_EVENT, {});
      if (!globalCheck.allowed) {
        logger.info("Immediate WMB scan deferred to cron: per-minute budget exhausted", {
          ...logCtx,
          count: globalCheck.count,
          threshold: globalCheck.threshold,
        });
        return { ran: false, deferredReason: "global-cap" };
      }

      await recordFloodEvent(WMB_IMMEDIATE_SCAN_WORKER_FLOOD_EVENT, { workerId });
      await recordFloodEvent(WMB_IMMEDIATE_SCAN_FLOOD_EVENT, {});
    } catch (err) {
      logger.warn("Immediate WMB scan flood check failed; deferring to cron", {
        ...logCtx,
        error: err instanceof Error ? err.message : String(err),
      });
      return { ran: false, deferredReason: "flood-error" };
    }

    let claimedJobs = 0;
    for (const queueId of queueIds) {
      try {
        const job = await storage.wmbScanQueue.claimJobById(queueId);
        // Already claimed elsewhere (e.g. the cron got there first) — skip.
        if (!job) continue;
        claimedJobs++;
        // processClaimedJob records success/failure on the job itself exactly
        // like the cron path, so a scan failure here never throws upward.
        await processJob(storage, job);
      } catch (err) {
        logger.error("Immediate WMB scan job processing failed", {
          ...logCtx,
          queueId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    logger.info(`Immediate WMB scan ran for worker ${workerId}`, {
      ...logCtx,
      claimedJobs,
      requestedJobs: queueIds.length,
    });
    return { ran: true, claimedJobs };
  } finally {
    await lease.release();
  }
}

export async function processBatchQueueJobs(
  storage: IStorage,
  batchSize: number = 10
): Promise<ProcessingResult> {
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  // One policy-resolution cache per batch run: workers at the same employer
  // share the employer's policy-history fetch instead of re-querying per job.
  const policyCache = createPolicyResolutionCache();

  for (let i = 0; i < batchSize; i++) {
    const result = await processNextQueueJob(storage, undefined, policyCache);
    if (!result.processed) {
      break;
    }
    processed++;
    if (result.success) {
      succeeded++;
    } else {
      failed++;
    }
  }

  return { processed, succeeded, failed };
}

export async function enqueueMonthScan(
  storage: IStorage,
  month: number,
  year: number,
  scope: ScanScope = { type: "all" },
  triggerSource: string = "monthly_batch"
): Promise<{ statusId: string; queuedCount: number }> {
  logger.info(`Enqueuing WMB scan for month ${month}/${year}`, {
    service: "wmb-scan-queue",
    month,
    year,
    scopeType: scope.type,
    scopeEmployerId: scope.type === "employer" ? scope.employerId : null,
    triggerSource,
  });

  const result = await storage.wmbScanQueue.enqueueMonth(month, year, scope, triggerSource);

  logger.info(`Enqueued ${result.queuedCount} workers for WMB scan`, {
    service: "wmb-scan-queue",
    statusId: result.statusId,
    queuedCount: result.queuedCount,
  });

  return result;
}

export async function invalidateWorkerScans(
  storage: IStorage,
  workerId: string
): Promise<number> {
  const count = await storage.wmbScanQueue.invalidateWorkerScans(workerId);
  
  if (count > 0) {
    logger.info(`Invalidated ${count} WMB scan entries for worker ${workerId}`, {
      service: "wmb-scan-queue",
      workerId,
      invalidatedCount: count,
    });
  }

  return count;
}

/**
 * Announce that a monthly WMB scan finished by emitting
 * `TRUST_WMB_SCAN_COMPLETED` on the event bus. The event-notifier framework
 * (the `trust-wmb-scan` notifier) owns recipient resolution, media selection
 * and the actual sends; this service is only responsible for firing the event.
 */
async function emitScanCompletedEvent(
  completedStatus: TrustWmbScanStatus
): Promise<void> {
  try {
    const successCount = completedStatus.processedSuccess || 0;
    const failedCount = completedStatus.processedFailed || 0;
    await eventBus.emit(EventType.TRUST_WMB_SCAN_COMPLETED, {
      statusId: completedStatus.id,
      month: completedStatus.month,
      year: completedStatus.year,
      totalProcessed: successCount + failedCount,
      successCount,
      failedCount,
      benefitsStarted: completedStatus.benefitsStarted || 0,
      benefitsContinued: completedStatus.benefitsContinued || 0,
      benefitsTerminated: completedStatus.benefitsTerminated || 0,
    });
  } catch (error: any) {
    logger.error("Failed to emit WMB scan completion event", {
      service: "wmb-scan-queue",
      month: completedStatus.month,
      year: completedStatus.year,
      error: error?.message ?? String(error),
    });
  }
}
