import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { storage } from "../../../server/storage";
import { alterHooks } from "@shared/alter";
import { tabEntityPolicyHook } from "@shared/tab-visibility";
import { registerEntityFileContext } from "../../../server/services/entity-files/registry";
import { buildContext, checkAccess } from "../../../server/services/access-policy-evaluator";
import { bulkMessages } from "../shared/schema/bulk/schema";
import { registerBulkMessageRoutes } from "./modules/bulk/messages";
import { registerComplianceEnqueue } from "./services/compliance-enqueue";
import { registerComplianceTokens } from "./plugins/tokens/compliance";
import { registerEmployerComplianceEnqueueRoute } from "./routes/compliance";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { bulkHelp, extendBulkHelp } from "./help";
import { menuTreeHook } from "../../../server/plugins/menu/resolve";

export function register() {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "bulk.help", component: "bulk", priority: 10, metadata: {},
    description: "Contribute Bulk Messaging guidance and shared-guide additions",
    alter: entries => [...entries.map(extendBulkHelp), ...bulkHelp],
  });
  alterHooks.register(menuTreeHook, {
    id: "bulk.menu-parent", component: "bulk", priority: 0, metadata: {},
    description: "Offer the Workers menu to authorized Bulk Messaging users",
    alter: tree => tree.map(item => item.id === "workers"
      ? { ...item, gate: { anyOf: [...(item.gate ? [item.gate] : []), { policy: "bulk.edit" }] } }
      : item),
  });
  registerComplianceEnqueue();
  registerComplianceTokens();
  alterHooks.register(tabEntityPolicyHook, {
    id: "bulk.tab-policy", component: "bulk", priority: 0, metadata: {},
    description: "Keep Bulk Messaging tab authorization with its owner",
    alter: (policy, { entityType }) => entityType === "bulk_message" ? "bulk.edit" : policy,
  });
  registerEntityFileContext({
    id: "bulk_message", table: bulkMessages, label: "Bulk Messages",
    recordLabel: "Bulk Message", component: "bulk", publishedAsset: true,
    async entityExists(id) { return Boolean(await storage.bulkMessages.getById(id)); },
    async checkAccess(_verb, id, req) {
      const ctx = await buildContext(req);
      return (await checkAccess("bulk.edit", ctx.user, id)).granted;
    },
    async checkPolicyAccess(_verb, id, ctx) { return ctx.checkPolicy("bulk.edit", id); },
  });
}
export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, _permission, access) => {
    registerBulkMessageRoutes(app, auth, access, storage);
    registerEmployerComplianceEnqueueRoute(app, auth);
  };
