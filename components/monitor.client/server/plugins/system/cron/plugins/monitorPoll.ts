import { storage } from "../../../../../../../server/storage";
import { registerCronPlugin } from "../../../../../../../server/plugins/system/cron/registry";
import type { CronJobContext, CronJobResult } from "../../../../../../../server/plugins/system/cron/types";
import { pollConnection, PollRefused } from "../../../../services/poll";
import { minutesBetweenPolls } from "../../../../services/poll-interval";
import { serverTimestamp } from "../../../../../shared/server-time";

/** How many connections are polled at once, so slow sites do not hold up the rest. */
const AT_ONCE = 5;

/**
 * Slack for a run, or a poll within it, starting a little later than the one
 * before; without it a 10 minute setting would often wait 15.
 */
const SLACK_MS = 60_000;

/** Whether the connection's "Minutes between polls" allows a scheduled poll now. Any poll counts, manual ones included. */
async function isDue(configId: string, now: number): Promise<boolean> {
  const minutes = minutesBetweenPolls(await storage.pluginConfigs.get(configId));
  if (!minutes) return true;
  const since = serverTimestamp(new Date(now - minutes * 60_000 + SLACK_MS));
  return !(await storage.monitorPolls.hasPollSince(configId, since));
}

/** The enabled connections of enabled sites. */
async function monitoredConfigIds(): Promise<string[]> {
  const [sites, links] = await Promise.all([
    storage.monitorSites.list(), storage.monitorSites.listAllConnections(),
  ]);
  const enabled = new Set(sites.filter((site) => site.enabled).map((site) => site.id));
  return links.filter((link) => link.enabled && enabled.has(link.siteId)).map((link) => link.configId);
}

registerCronPlugin({
  metadata: {
    id: "monitor-poll",
    name: "Monitor Polls",
    description: "Polls the enabled connections of enabled monitor sites, opening and closing their incidents",
    requiredComponent: "monitor.client",
    singleton: true,
  },
  defaultSchedule: "*/5 * * * *",
  defaultEnabled: true,

  async execute(context: CronJobContext): Promise<CronJobResult> {
    const now = Date.now();
    const monitored = await monitoredConfigIds();
    const due = await Promise.all(monitored.map((id) => isDue(id, now)));
    const configIds = monitored.filter((_, index) => due[index]);
    const waiting = monitored.length - configIds.length;
    if (context.mode === "test") {
      return {
        message: `Test mode: ${configIds.length} monitoring connections would be polled, ${waiting} not yet due`,
        metadata: { connections: configIds.length, waiting },
      };
    }

    let polled = 0, problems = 0, skipped = 0, failed = 0;
    for (let start = 0; start < configIds.length; start += AT_ONCE) {
      context.signal?.throwIfAborted();
      context.execution.assertOwned();
      await Promise.all(configIds.slice(start, start + AT_ONCE).map(async (configId) => {
        try {
          const poll = await pollConnection(configId);
          polled++;
          if (poll && poll.status !== "ok") problems++;
        } catch (error) {
          // A disabled or unavailable connection is not polled; anything else is our own fault.
          if (error instanceof PollRefused) skipped++;
          else {
            failed++;
            console.error(`Error: failed to poll monitoring connection ${configId}:`, error);
          }
        }
      }));
    }

    const message = `Polled ${polled} connections: ${problems} with problems, ${skipped} skipped, ${failed} failed, ${waiting} not yet due`;
    // One connection's failure does not stop the others, but the run must not read as a success.
    if (failed) throw new Error(message);
    return { message, metadata: { polled, problems, skipped, waiting } };
  },
});
