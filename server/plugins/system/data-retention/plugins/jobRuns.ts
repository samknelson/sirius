import { z } from "zod";
import { storage } from "../../../../storage";
import { registerDataRetentionPlugin } from "../registry";
import type { DataRetentionPlugin } from "../types";

const DEFAULT_RETENTION_DAYS = 30;

const settingsSchema = z.object({
  retentionDays: z.number().int().min(1).max(36500).default(DEFAULT_RETENTION_DAYS),
});

export const jobRunsRetentionPlugin: DataRetentionPlugin = {
  metadata: {
    id: "job-runs",
    name: "Job Runs",
    description:
      "Deletes finished job run records (cron, one-off, wizard, dispatch, and imports) older than the retention period. Running jobs are never deleted.",
    singleton: true,
  },
  defaultEnabled: true,
  getDefaultSettings: () => ({ retentionDays: DEFAULT_RETENTION_DAYS }),
  configSchema: {
    type: "object",
    properties: {
      retentionDays: {
        type: "integer",
        title: "Retention period (days)",
        minimum: 1,
        maximum: 36500,
        default: DEFAULT_RETENTION_DAYS,
      },
    },
  },
  async cleanup(mode, settings = {}) {
    const parsed = settingsSchema.safeParse(settings);
    if (!parsed.success) {
      throw new Error("Job runs retention requires whole days between 1 and 36500");
    }
    const cutoff = new Date(Date.now() - parsed.data.retentionDays * 86_400_000);
    const limit = 1000;
    const metadata = {
      cutoff: cutoff.toISOString(),
      limit,
      retentionDays: parsed.data.retentionDays,
    };
    if (mode === "test") {
      const eligibleCount = await storage.jobRuns.countExpired(cutoff);
      const count = Math.min(limit, eligibleCount);
      return {
        count,
        message: `Would delete up to ${count} expired job runs`,
        metadata: { ...metadata, eligibleCount },
      };
    }
    const ids = await storage.jobRuns.getExpiredIds(cutoff, limit);
    let count = 0;
    for (const id of ids) {
      if (await storage.jobRuns.deleteExpired(id, cutoff)) count++;
    }
    return {
      count,
      message: `Deleted ${count} expired job runs`,
      metadata,
    };
  },
};

registerDataRetentionPlugin(jobRunsRetentionPlugin);
