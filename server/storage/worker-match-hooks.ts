/**
 * Core hook bridge for optional worker-identity and worker-duplicates
 * components. Core worker/contact storage calls these no-op-by-default hooks
 * so it never imports optional component code directly.
 */

export type WorkerSsnHistoryRecorder = (input: {
  workerId: string;
  oldSsn: string | null;
  newSsn: string | null;
  reason: string;
  employerId?: string | null;
}) => Promise<unknown>;

export interface WorkerMatchStorageHooks {
  refreshWorkerMatchIndex: (workerIds: string[]) => Promise<void>;
  refreshWorkerMatchIndexForContacts: (contactIds: string[]) => Promise<void>;
  lockWorkerMatchIdentity: (workerIds: string[]) => Promise<void>;
  findPossibleDuplicateWorkers: (row: any, options?: any) => Promise<any[]>;
  closeDuplicateCandidatesForMergedWorker: (removedId: string, keptId: string, actorUserId: string | null) => Promise<number>;
}

let ssnHistoryRecorder: WorkerSsnHistoryRecorder | null = null;
let matchHooks: WorkerMatchStorageHooks | null = null;

export function registerWorkerSsnHistoryRecorder(fn: WorkerSsnHistoryRecorder): void {
  ssnHistoryRecorder = fn;
}

export function registerWorkerMatchStorageHooks(hooks: WorkerMatchStorageHooks): void {
  matchHooks = hooks;
}

export async function recordWorkerSsnHistoryIfRegistered(input: {
  workerId: string;
  oldSsn: string | null;
  newSsn: string | null;
  reason: string;
  employerId?: string | null;
}): Promise<void> {
  if (ssnHistoryRecorder) await ssnHistoryRecorder(input);
}

export async function refreshWorkerMatchIndexIfRegistered(workerIds: string[]): Promise<void> {
  if (matchHooks) await matchHooks.refreshWorkerMatchIndex(workerIds);
}

export async function refreshWorkerMatchIndexForContactsIfRegistered(contactIds: string[]): Promise<void> {
  if (matchHooks) await matchHooks.refreshWorkerMatchIndexForContacts(contactIds);
}

export async function lockWorkerMatchIdentityIfRegistered(workerIds: string[]): Promise<void> {
  if (matchHooks) await matchHooks.lockWorkerMatchIdentity(workerIds);
}

export async function findPossibleDuplicateWorkersIfRegistered(row: any, options?: any): Promise<any[]> {
  if (!matchHooks) return [];
  return matchHooks.findPossibleDuplicateWorkers(row, options);
}

export async function closeDuplicateCandidatesForMergedWorkerIfRegistered(
  removedId: string,
  keptId: string,
  actorUserId: string | null,
): Promise<number> {
  if (!matchHooks) return 0;
  return matchHooks.closeDuplicateCandidatesForMergedWorker(removedId, keptId, actorUserId);
}
