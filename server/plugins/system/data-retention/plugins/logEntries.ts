import { storage } from "../../../../storage";
import { registerDataRetentionPlugin } from "../registry";
import {
  LOG_RETENTION_VARIABLE, LOG_RETENTION_BATCH_SIZE, logRetentionPolicySchema,
} from "@shared/log-retention";

registerDataRetentionPlugin({
  metadata: {
    id: "log-entries",
    name: "Log entries",
    description: "Deletes expired System Logs using the exact-match policy in System Logs → Retention. Unconfigured combinations are kept always.",
    singleton: true,
  },
  async cleanup(mode) {
    const variable = await storage.variables.getByName(LOG_RETENTION_VARIABLE);
    // Missing means no deletion. Malformed persisted values throw and are
    // reported as a failed plugin by the shared sweep, never replaced by defaults.
    const policy = variable ? logRetentionPolicySchema.parse(variable.value) : { rules: [] };
    const now = new Date();
    const candidates = await storage.logs.getRetentionCandidates(policy, now);
    const batch = candidates.slice(0, LOG_RETENTION_BATCH_SIZE);
    let count = 0;
    let error: string | undefined;
    if (mode === "test") count = batch.length;
    else for (const id of batch) {
      try {
        if (await storage.logs.deleteExpiredEntry(id, policy, now)) count++;
      } catch (failure) {
        error = failure instanceof Error ? failure.message : String(failure);
        break;
      }
    }
    const hasMore = candidates.length > LOG_RETENTION_BATCH_SIZE;
    return {
      count,
      message: `${mode === "test" ? "Would delete" : "Deleted"} ${count} System Log entries${hasMore ? "; more eligible entries remain for later sweeps" : ""}${error ? "; stopped early after a deletion error" : ""}`,
      metadata: { batchLimit: LOG_RETENTION_BATCH_SIZE, candidates: batch.length, hasMore, referenceTime: now.toISOString() },
      ...(error ? { error } : {}),
    };
  },
});
