import { registerWebServicePlugin } from "../../../../../server/plugins/web-service/registry";
import type { WebServiceOperationContext } from "../../../../../server/plugins/web-service/types";
import { systemStatusPluginRegistry } from "../../../../../server/plugins/system/status/registry";
import { collectStatus, rescanPlugin } from "../../../../../server/plugins/system/status/collector";
import { STATUS_PRIORITIES } from "../../../../../server/plugins/system/status/types";

/** A cached scan older than this is run again before it is sent. */
const MAX_AGE_MS = 5 * 60 * 1000;

/**
 * Send every system-status check whose component is enabled.
 *
 * The per-check admin policy does not apply here: the caller is a web service
 * client, and the dispatcher has already required a grant for this service.
 * Only the scan messages are sent, never the `details()` drill-downs, which
 * can carry internal settings.
 */
async function sendStatus({ res }: WebServiceOperationContext): Promise<void> {
  const plugins = await systemStatusPluginRegistry.listEnabledAsync();
  const cutoff = Date.now() - MAX_AGE_MS;

  // collectStatus scans anything never scanned; only older results are rescanned.
  const entries = await Promise.all(
    (await collectStatus(plugins)).map((entry) =>
      Date.parse(entry.result.scannedAt) < cutoff
        ? rescanPlugin(systemStatusPluginRegistry.get(entry.id)!)
        : entry,
    ),
  );

  const worst = Math.max(0, ...entries.map((e) => STATUS_PRIORITIES.indexOf(e.worstPriority)));

  res.setHeader("Cache-Control", "no-store");
  res.json({
    generatedAt: new Date().toISOString(),
    worstPriority: STATUS_PRIORITIES[worst],
    entries: entries.map((entry) => ({
      id: entry.id,
      name: entry.name,
      description: entry.description,
      worstPriority: entry.worstPriority,
      scannedAt: entry.result.scannedAt,
      messages: entry.result.messages,
    })),
  });
}

registerWebServicePlugin({
  id: "sirius-system-status",
  name: "Sirius System Status",
  description: "Reports the full system status of this site. Checks older than 5 minutes are run again first.",
  requiredComponent: "monitor.server",
  operations: [
    {
      name: "status",
      methods: ["GET"],
      description: "Returns the time, the worst level and every status check with its messages.",
      handler: sendStatus,
    },
  ],
});
