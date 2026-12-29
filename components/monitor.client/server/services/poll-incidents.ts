import { storage } from "../../../../server/storage";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import { endsBeforeStart, type MonitorPoll } from "../../shared/schema/monitor/schema";
import { severity } from "../../shared/severity";

/** Marks the incidents polling opened; only these are changed or closed by later polls. */
const FROM_POLL = { openedBy: "poll" };
const openedByPoll = (data: unknown) => (data as Partial<typeof FROM_POLL> | null)?.openedBy === FROM_POLL.openedBy;

/**
 * Brings the incidents of the polled connection's site into line with a finished
 * poll: a warning or error opens one (or raises the open one to the worse
 * status), "ok" or "notice" closes it. Safe to repeat.
 */
export async function recordPollIncident(poll: MonitorPoll): Promise<void> {
  const { status } = poll;
  if (status === "pending") return;
  const siteId = (await storage.monitorSites.getConnectionByConfig(poll.configId))?.siteId;
  if (!siteId) return;

  await runInTransaction(async () => {
    // Holding the site makes concurrent polls take turns, so only one opens an incident.
    const site = await storage.monitorSites.lock(siteId);
    const link = await storage.monitorSites.getConnectionByConfig(poll.configId);
    if (!site || link?.siteId !== siteId) return;
    // A slow poll must not overrule one that started after it.
    if (await storage.monitorPolls.hasLaterFinished(poll.configId, poll.timestamp)) return;

    const open = (await storage.monitorIncidents.listBySiteAndActive(siteId, true))
      .filter((incident) => incident.configId === poll.configId);
    const automatic = open.filter((incident) => openedByPoll(incident.data));

    if (status === "ok" || status === "notice") {
      for (const incident of automatic) {
        await storage.monitorIncidents.update(incident.id, {
          active: false,
          endDate: incident.endDate ??
            (endsBeforeStart(incident.startDate, poll.timestamp) ? incident.startDate : poll.timestamp),
          endPollId: poll.id,
        });
      }
      return;
    }

    // Any open incident, hand-entered ones included, already covers the problem.
    if (open.length) {
      for (const incident of automatic) {
        if (severity(status) > severity(incident.status)) {
          await storage.monitorIncidents.update(incident.id, { status, message: poll.message });
        }
      }
      return;
    }
    if (!site.enabled || !link.enabled) return;
    await storage.monitorIncidents.create({
      siteId, configId: poll.configId, startPollId: poll.id, startDate: poll.timestamp,
      status, message: poll.message, data: FROM_POLL,
    });
  });
}
