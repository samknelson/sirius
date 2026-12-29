import type { PluginConfig } from "@shared/schema";

/** Where the "Minutes between polls" connection setting lives: `data.monitor.minutesBetweenPolls`. */
export const MONITOR_NAMESPACE = "monitor";
export const POLL_INTERVAL = "minutesBetweenPolls";

/** Undefined means no limit: poll on every scheduled run. */
export function minutesBetweenPolls(config: PluginConfig | undefined): number | undefined {
  const data = config?.data as { monitor?: { minutesBetweenPolls?: unknown } } | null | undefined;
  const value = data?.[MONITOR_NAMESPACE]?.[POLL_INTERVAL];
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}
