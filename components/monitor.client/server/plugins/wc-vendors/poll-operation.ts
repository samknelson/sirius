import type { MonitorPollStatus } from "../../../shared/schema/monitor/schema";

/**
 * The one operation a webclient vendor must offer to be usable as a site's
 * monitoring connection. Each vendor judges its own reply.
 */
export const MONITOR_POLL = "monitor.poll";

export const NO_ARGS = { type: "object" as const, properties: {}, additionalProperties: false };

export interface MonitorPollResult {
  status: Exclude<MonitorPollStatus, "pending">;
  /** Stored up to 500 characters. */
  message: string;
  metric?: number;
  /** The reply itself, stored as JSON. */
  data: unknown;
}

declare module "../../../../../server/plugins/wc-vendors/types" {
  interface WcVendorOperations {
    "monitor.poll": { args: void; result: MonitorPollResult };
  }
}
