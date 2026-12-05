import { alterHooks } from "@shared/alter";
import type { getClient } from "./transaction-context";

export interface RecordDeletionContext {
  recordType: "worker" | "contact" | "employer";
  id: string;
  workerIds: readonly string[];
  client: ReturnType<typeof getClient>;
}
export type RecordDeletionEffect = () => Promise<void>;

export const recordDeletionEffectsHook = alterHooks.declare<
  readonly RecordDeletionEffect[], RecordDeletionContext
>({
  id: "record.deletion-effects",
  description: "Snapshot optional source effects before a host record cascades",
  semantics: "Called after parent locks, before deletion. Return callbacks run only after a successful delete, inside the same transaction. Never commit, defer, or replace the supplied connection.",
});

export function prepareRecordDeletion(context: RecordDeletionContext) {
  return alterHooks.run(recordDeletionEffectsHook, [], context);
}
export async function finishRecordDeletion(effects: readonly RecordDeletionEffect[]) {
  for (const effect of effects) await effect();
}
