import { monitorSites, monitorSiteWcs } from "../shared/schema/monitor/schema";
import type { MetadataRecordContext } from "../../../server/storage/entity-metadata-record-tables";

export const metadataContexts: Record<string, MetadataRecordContext> = {
  monitor_sites: {
    component: "monitor.client", table: monitorSites, label: "Monitor Sites", hrefTemplate: "/monitor/site/{id}",
    recordGo: { kind: "policy", id: "monitor.site.view", componentId: "monitor.client" },
  },
  monitor_site_wcs: {
    component: "monitor.client", table: monitorSiteWcs, label: "Monitor Site Connections", hrefTemplate: null,
  },
};
