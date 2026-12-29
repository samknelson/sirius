import { storage } from "../../../../../../../server/storage";
import { registerCronPlugin } from "../../../../../../../server/plugins/system/cron/registry";
import type { CronJobContext, CronJobResult } from "../../../../../../../server/plugins/system/cron/types";
import { pollConnection, PollRefused } from "../../../../services/poll";

/** How many connections are polled at once, so slow sites do not hold up the rest. */
const AT_ONCE = 5;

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
    const configIds = await monitoredConfigIds();
    if (context.mode === "test") {
      return {
        message: `Test mode: ${configIds.length} monitoring connections would be polled`,
        metadata: { connections: configIds.length },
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

    const message = `Polled ${polled} connections: ${problems} with problems, ${skipped} skipped, ${failed} failed`;
    // One connection's failure does not stop the others, but the run must not read as a success.
    if (failed) throw new Error(message);
    return { message, metadata: { polled, problems, skipped } };
  },
});
