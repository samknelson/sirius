import { alterHooks } from "../../../shared/alter";
import { defaultMenuTreeHook } from "../../../server/plugins/menu/plugins/default";
import type { MenuItemDef } from "../../../server/plugins/menu/types";
import { dispatchNotificationMessageHook } from "../../../server/services/dispatch/notifications";

export function register(): void {
  alterHooks.registerSync(dispatchNotificationMessageHook, {
    id: "sitespecific.hta.dispatch-branding",
    description: "Preserve HTA Connect branding on dispatch offers",
    component: "sitespecific.hta", priority: 0, metadata: {},
    alter(message) {
      return { ...message, smsMessage: `HTA Connect: ${message.smsMessage}`, emailBody: `HTA Connect: ${message.emailBody}` };
    },
  });
  alterHooks.registerSync(defaultMenuTreeHook, {
    id: "sitespecific.hta.import-menu-access",
    description: "Offer the existing import and dues links to HTA staff",
    component: "sitespecific.hta", priority: 0, metadata: {},
    alter(tree) {
      const visit = (nodes: MenuItemDef[]) => {
        for (const node of nodes) {
          if (["btu-worker-import", "btu-dues-allocation"].includes(node.id) && node.gate) {
            node.gate = { anyOf: [
              { allOf: [{ policy: "staff" }, { component: "sitespecific.hta" }] },
              node.gate,
            ] };
          }
          visit(node.children ?? []);
        }
      };
      visit(tree);
      return tree;
    },
  });
}
