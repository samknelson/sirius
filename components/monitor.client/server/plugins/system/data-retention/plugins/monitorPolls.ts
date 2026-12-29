import { z } from "zod";
import { storage } from "../../../../../../../server/storage";
import { registerDataRetentionPlugin } from "../../../../../../../server/plugins/system/data-retention/registry";
import type { DataRetentionPlugin } from "../../../../../../../server/plugins/system/data-retention/types";
import { serverTimestamp } from "../../../../../shared/server-time";

const DEFAULT_DAYS = 365;
const settingsSchema = z.object({ retentionDays: z.number().int().min(1).max(36500).default(DEFAULT_DAYS) });

const plugin: DataRetentionPlugin = {
  metadata: {
    id: "monitor-polls",
    name: "Monitor Polls",
    description: "Deletes monitor poll entries older than the configured number of days (default 365).",
    requiredComponent: "monitor.client",
    singleton: true,
  },
  defaultEnabled: true,
  getDefaultSettings: () => ({ retentionDays: DEFAULT_DAYS }),
  configSchema: {
    type: "object",
    properties: {
      retentionDays: {
        type: "integer", title: "Retention period (days)", minimum: 1, maximum: 36500, default: DEFAULT_DAYS,
        description: "Poll entries older than this are permanently deleted.",
      },
    },
  },
  async cleanup(mode, settings = {}) {
    const parsed = settingsSchema.safeParse(settings);
    if (!parsed.success) throw new Error("Monitor poll retention must be a whole number of days between 1 and 36500");
    const { retentionDays } = parsed.data;
    const moment = new Date();
    moment.setDate(moment.getDate() - retentionDays);
    const cutoff = serverTimestamp(moment);
    const metadata = { retentionDays, cutoff };
    if (mode === "test") {
      const count = await storage.monitorPolls.countBefore(cutoff);
      return { count, message: `Would delete ${count} monitor polls older than ${retentionDays} days`, metadata };
    }
    const count = await storage.monitorPolls.deleteBefore(cutoff);
    return { count, message: `Deleted ${count} monitor polls older than ${retentionDays} days`, metadata };
  },
};

registerDataRetentionPlugin(plugin);
