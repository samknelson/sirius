import { alterHooks } from "@shared/alter";

/** The host's existing transactional evidence-change callback boundary. */
export const workerEvidenceChangedHook = alterHooks.declare<number, { workerId: string }>({
  id: "worker.evidence-changed",
  description: "Invalidate derived decisions when worker evidence changes",
  semantics: "Runs on the saving connection at the existing evidence-change boundary. Never commit or replace the caller's transaction. Return the number of consumers notified.",
});

export async function notifyWorkerEvidenceChanged(workerId: string): Promise<void> {
  await alterHooks.run(workerEvidenceChangedHook, 0, { workerId });
}

export const workerProjectionsChangedHook = alterHooks.declare<number, { workerIds: readonly string[] }>({
  id: "worker.projections-changed",
  description: "Invalidate maintained worker projections after a related record changes",
  semantics: "Runs inside the source mutation transaction, once per worker population. Does not imply that all source-decision queues should be invalidated.",
});

export async function notifyWorkerProjectionsChanged(workerIds: readonly string[]): Promise<void> {
  const ids = [...new Set(workerIds.filter(Boolean))];
  if (ids.length) await alterHooks.run(workerProjectionsChangedHook, 0, { workerIds: ids });
}
