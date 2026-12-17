import { z } from "zod";
import { storage } from "../../../../storage";
import { registerDataRetentionPlugin } from "../registry";
import type { DataRetentionPlugin } from "../types";

const settingsSchema = z.object({
  retentionDays: z.number().int().min(1).max(36500).default(30),
});

export const asyncTasksRetentionPlugin: DataRetentionPlugin = {
  metadata: {
    id: "async-tasks",
    name: "Async Tasks",
    description:
      "Deletes finished async task records (complete, error, or canceled) older than the retention period. Running tasks are never deleted.",
    singleton: true,
  },
  defaultEnabled: true,
  getDefaultSettings: () => ({ retentionDays: 30 }),
  configSchema: {
    type: "object",
    properties: {
      retentionDays: {
        type: "integer",
        title: "Retention period (days)",
        minimum: 1,
        maximum: 36500,
        default: 30,
      },
    },
  },
  async cleanup(mode, settings = {}) {
    const parsed = settingsSchema.safeParse(settings);
    if (!parsed.success) {
      throw new Error("Async task retention requires whole days between 1 and 36500");
    }
    const cutoff = new Date(Date.now() - parsed.data.retentionDays * 86_400_000);
    const limit = 1000;
    const metadata = {
      cutoff: cutoff.toISOString(),
      limit,
      retentionDays: parsed.data.retentionDays,
    };
    if (mode === "test") {
      const eligibleCount = await storage.asyncTasks.countExpired(cutoff);
      const count = Math.min(limit, eligibleCount);
      return {
        count,
        message: `Would delete up to ${count} expired async tasks`,
        metadata: { ...metadata, eligibleCount },
      };
    }
    const ids = await storage.asyncTasks.getExpiredIds(cutoff, limit);
    let count = 0;
    for (const id of ids) {
      if (await storage.asyncTasks.deleteExpired(id, cutoff)) count++;
    }
    return {
      count,
      message: `Deleted ${count} expired async tasks`,
      metadata,
    };
  },
};

registerDataRetentionPlugin(asyncTasksRetentionPlugin);
