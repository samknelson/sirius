import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { storage } from "../../../server/storage";
import { alterHooks } from "../../../shared/alter";
import { tabEntityPolicyHook } from "../../../shared/tab-visibility";
import { logHostResolutionHook } from "../../../server/modules/system/log-extensions";
import { registerContractRoutes } from "./modules/contract/contract";

export function register() {
  alterHooks.register(tabEntityPolicyHook, {
    id: "contract.tab-entity-policy", component: "contract", priority: 0, metadata: {},
    description: "Retain staff access for Contract tabs",
    alter: (policy, { entityType }) => entityType === "contract" ? "staff" : policy,
  });
  alterHooks.register(logHostResolutionHook, {
    id: "contract.log-hosts", component: "contract", priority: 0, metadata: {},
    description: "Consolidate Contract, article and section history under staff authorization",
    async alter(resolution, { hostEntityId }) {
      if (resolution) return resolution;
      const contract = await storage.contracts.getById(hostEntityId);
      if (!contract) return null;
      return { hostEntityIds: await storage.contracts.listLogHostIds(contract.id), policy: "staff" };
    },
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (app, auth, permission) =>
  registerContractRoutes(app, auth, permission);
