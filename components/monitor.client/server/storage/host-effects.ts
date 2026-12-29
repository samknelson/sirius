import { eq } from "drizzle-orm";
import { alterHooks } from "../../../../shared/alter";
import { recordDeletionEffectsHook } from "../../../../server/storage/deletion-effects";
import { pluginConfigChangeEffectsHook } from "../../../../server/storage/system/plugin-config-effects";
import { getStorage } from "../../../../server/storage/registry";
import { monitorSubscriptions } from "../../shared/schema/monitor/schema";
import { monitorSiteStorage } from "./sites";
import { monitorSubscriptionStorage } from "./subscriptions";
import { monitorConnectionChangeStorage } from "./connection-changes";

/** Keeps a site's sub-record stamp true to changes made outside monitor's own storage. */
export function registerMonitorHostEffects(): void {
  alterHooks.register(pluginConfigChangeEffectsHook, {
    id: "monitor.client.connection-changes", component: "monitor.client", priority: 0, metadata: {},
    description: "Stamp the monitor site when its saved connection is edited or deleted",
    async alter(effects, { configId, change }) {
      // Looked up before the change: deleting the config cascades the link away.
      const link = await getStorage(monitorSiteStorage).getConnectionByConfig(configId);
      if (!link) return effects;
      const changes = getStorage(monitorConnectionChangeStorage);
      return [...effects, () => change === "delete" ? changes.noteDeleted(link) : changes.noteEdited(link)];
    },
  });
  alterHooks.register(recordDeletionEffectsHook, {
    id: "monitor.client.contact-deletion", component: "monitor.client", priority: 0, metadata: {},
    description: "Stamp monitor sites losing a subscription with a deleted contact",
    async alter(effects, { recordType, id, client }) {
      if (recordType !== "contact") return effects;
      const lost = await client.select().from(monitorSubscriptions)
        .where(eq(monitorSubscriptions.contactId, id)).for("update");
      if (!lost.length) return effects;
      return [...effects, async () => {
        for (const subscription of lost) {
          await getStorage(monitorSubscriptionStorage).noteRemovedByContact(subscription);
        }
      }];
    },
  });
}
