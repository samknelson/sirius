import { registerQuicksearchPlugin } from "../../../../../../server/plugins/quicksearch/registry";
import type { QuicksearchPlugin } from "../../../../../../server/plugins/quicksearch/types";

export const monitorSiteQuicksearchPlugin: QuicksearchPlugin = {
  id: "monitor-site",
  name: "Monitor Sites",
  description: "Find a monitor site by its name or Sirius ID",
  icon: "search",
  singleton: true,
  requiredComponent: "monitor.client",
  requiredPolicy: "monitor.site.view",

  async search({ query, limit, storage }) {
    const text = query.toLowerCase();
    const sites = await storage.monitorSites.list();
    // No href: results link through Go by default.
    return sites
      .filter((site) => site.name.toLowerCase().includes(text) || site.siriusId?.toLowerCase() === text)
      .slice(0, limit + 1)
      .map((site) => ({
        id: site.id,
        title: site.name,
        subtitle: [site.siriusId, site.enabled ? null : "Disabled"].filter(Boolean).join(" · ") || null,
        matchedOn: site.name.toLowerCase().includes(text) ? "Name" : "Sirius ID",
      }));
  },
};

registerQuicksearchPlugin(monitorSiteQuicksearchPlugin);
