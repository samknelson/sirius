import { defineStorage } from "../../../../server/storage/registry";
import type { StorageLoggingConfig } from "../../../../server/storage/middleware/logging";
import type { MonitorSiteWc } from "../../shared/schema/monitor/schema";
import { survivingSiteId } from "./sites";

/**
 * Changes made to a site's saved connection through core plugin-config storage.
 * Nothing is written here: these exist so the owning site gets its sub-record
 * stamp. The change itself is already logged by plugin-config storage.
 */
export interface MonitorConnectionChangeStorage {
  noteEdited(link: MonitorSiteWc): Promise<void>;
  /** The link has already been cascaded away with its saved connection. */
  noteDeleted(link: MonitorSiteWc): Promise<void>;
}

export const monitorConnectionChangeLoggingConfig: StorageLoggingConfig<MonitorConnectionChangeStorage> = {
  module: "monitor.connectionChanges",
  table: "monitor_site_wcs",
  hostTable: "monitor_sites",
  audit: false,
  methods: {
    noteEdited: {
      metadataMode: "none",
      metadataHostTouch: true,
      getEntityId: (args) => args[0].id,
      getHostEntityId: (args) => survivingSiteId(args[0].siteId),
    },
    noteDeleted: {
      metadataMode: "deleted",
      getEntityId: (args) => args[0].id,
      getHostEntityId: (args) => survivingSiteId(args[0].siteId),
    },
  },
};

export const monitorConnectionChangeStorage = defineStorage<MonitorConnectionChangeStorage>({
  name: "monitorConnectionChanges",
  logging: monitorConnectionChangeLoggingConfig,
  build: () => ({
    async noteEdited() {},
    async noteDeleted() {},
  }),
});
