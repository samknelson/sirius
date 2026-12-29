import { storage } from "../../../../server/storage";
import { wcRequest } from "../../../../server/services/webclient";
import { isWcRateLimitError } from "../../../../server/services/webclient/refusals";
import { isMaintenanceModeError } from "../../../../server/services/maintenance-flag";
import { wcVendorRegistry } from "../../../../server/plugins/wc-vendors/registry";
import { MONITOR_POLL_MESSAGE_MAX, type MonitorPoll } from "../../shared/schema/monitor/schema";
import { serverTimestamp } from "../../shared/server-time";
import { MONITOR_POLL, type MonitorPollResult } from "../plugins/wc-vendors/poll-operation";
import { recordPollIncident } from "./poll-incidents";

/** The poll was not attempted, so no entry was written. */
export class PollRefused extends Error {
  constructor(readonly status: 404 | 409, message: string) {
    super(message);
  }
}

const clip = (text: string) => Array.from(text).slice(0, MONITOR_POLL_MESSAGE_MAX).join("");

/**
 * The one way to poll a monitoring connection: record a pending entry, run the
 * vendor's "monitor.poll", record how it went, then open or close the site's
 * incident. A poll that fails is an "error" entry, not an exception.
 */
export async function pollConnection(configId: string): Promise<MonitorPoll> {
  const { entry, attempted } = await runPoll(configId);
  // No entry means the connection was deleted while it was being polled.
  if (entry && attempted) await recordPollIncident(entry);
  return entry!;
}

/** `attempted` is false when this site refused to make the request, which says nothing about the far end. */
async function runPoll(configId: string): Promise<{ entry: MonitorPoll | undefined; attempted: boolean }> {
  const config = await storage.pluginConfigs.get(configId);
  if (!config || config.pluginKind !== "wc-vendors") throw new PollRefused(404, "Connection not found");
  const vendor = (await wcVendorRegistry.listEnabledAsync()).find((v) => v.id === config.pluginId);
  if (!vendor || !(MONITOR_POLL in vendor.operations)) {
    throw new PollRefused(409, "This connection cannot be polled");
  }
  if (!config.enabled) throw new PollRefused(409, "The saved connection is disabled");

  const entry = await storage.monitorPolls.create({ configId, timestamp: serverTimestamp(), status: "pending" });
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const failed = async (message: string, attempted = true) => ({
    entry: await storage.monitorPolls.finish(entry.id, { status: "error", duration: elapsed(), message: clip(message) }),
    attempted,
  });

  let result: MonitorPollResult;
  try {
    const reply = await wcRequest({ vendor: { configId }, operation: MONITOR_POLL, args: undefined });
    if (reply.outcome !== "success") return failed(reply.error ?? "The poll did not run.");
    result = reply.value as MonitorPollResult;
  } catch (error) {
    return failed(error instanceof Error ? error.message : "The poll failed.",
      !isWcRateLimitError(error) && !isMaintenanceModeError(error));
  }

  try {
    return {
      entry: await storage.monitorPolls.finish(entry.id, {
        status: result.status,
        duration: elapsed(),
        message: clip(result.message),
        metric: result.metric === undefined ? null : String(result.metric),
        data: result.data,
      }),
      attempted: true,
    };
  } catch (error) {
    console.error("Error: failed to save a poll reply:", error);
    return failed("The reply could not be saved.", false);
  }
}
