import { storage } from "../../../../server/storage";
import { baoEmployerHoursLock } from "./bao-stale-employment-calendar";
import { TERMINATION_STATUS_REFUSAL } from "../storage/stale-employment";

export interface StaleEmploymentSummary {
  candidates: number;
  prospective: number;
  created: number;
  skipped: number;
  conflicted: number;
  failed: number;
}

export async function terminateStaleBaoEmployment(
  mode: "live" | "test", configuredStatus: unknown, asOf = new Date(),
): Promise<StaleEmploymentSummary> {
  // Both preview and live refuse bad configuration before selecting/writing.
  const statusId = await storage.baoStaleEmployment.assertTerminationStatus(configuredStatus);
  const summary: StaleEmploymentSummary = {
    candidates: 0, prospective: 0, created: 0, skipped: 0, conflicted: 0, failed: 0,
  };
  let after: { workerId: string; employerId: string } | undefined;
  for (;;) {
    const batch = await storage.baoStaleEmployment.getStaleEmploymentCandidates(asOf, after).catch(() => {
      throw new Error(`Unable to read stale-employment candidates; check database availability and retry. Run stopped: ${JSON.stringify(summary)}`);
    });
    if (!batch.length) break;
    for (const candidate of batch) {
      summary.candidates++;
      if (mode === "test") {
        summary.prospective++;
        continue;
      }
      try {
        // Same lease as monthly uploads AND corrections, across all work months.
        // Busy employers are retried on the next run, not waited on for hours.
        const lease = await storage.advisoryLock.tryAcquireSession(baoEmployerHoursLock(candidate.employerId), { timeoutMs: 0 });
        if (!lease) {
          summary.conflicted++;
          continue;
        }
        try {
          if (lease.isHeld?.() === false) throw new Error("Hours posting lease lost");
          const outcome = await storage.baoStaleEmployment.withStaleEmploymentRecheck(candidate, statusId, asOf, async data => {
            if (lease.isHeld?.() === false) throw new Error("Hours posting lease lost");
            await storage.workerHours.createWorkerHours(data, { strictCharges: true });
            if (lease.isHeld?.() === false) throw new Error("Hours posting lease lost");
          });
          summary[outcome]++;
        } finally {
          await lease.release();
        }
      } catch (error) {
        // Never include DB errors, row values, names, or worker identifiers.
        if (error instanceof Error && error.message === TERMINATION_STATUS_REFUSAL) {
          throw new Error(`${TERMINATION_STATUS_REFUSAL} Run stopped: ${JSON.stringify(summary)}`);
        }
        summary.failed++;
      }
    }
    after = batch[batch.length - 1];
  }
  return summary;
}
