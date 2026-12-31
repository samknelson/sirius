import { storage } from "../../../server/storage";
import { alterHooks } from "../../../shared/alter";
import { checkAccess } from "../../../server/services/access-policy-evaluator";

/** Names monitor sites in bookmarks, if the bookmark component is installed. */
export function registerSiteBookmarks() {
  alterHooks.registerByName<
    Record<string, { name: string; href: string }>,
    { entityType: string; entityIds: readonly string[]; userId: string }
  >("bookmark.describe", {
    id: "monitor.client.bookmarks", component: "monitor.client", priority: 0, metadata: {},
    description: "Name and link bookmarked monitor sites",
    async alter(described, { entityType, entityIds, userId }) {
      if (entityType !== "monitor_site") return described;
      const user = await storage.users.getUser(userId);
      if (!user || !(await checkAccess("monitor.site.view", user)).granted) return described;
      const wanted = new Set(entityIds);
      const sites = (await storage.monitorSites.list()).filter((site) => wanted.has(site.id));
      return {
        ...described,
        ...Object.fromEntries(sites.map((site) => [site.id, { name: site.name, href: `/monitor/site/${site.id}` }])),
      };
    },
  });
}
