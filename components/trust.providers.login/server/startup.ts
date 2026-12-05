// Register the policy through the live startup path, not only a shared export.
import "../shared/access-policies/trust/provider/manage";
import { alterHooks } from "@shared/alter";
import { workerViewGrantHook } from "@shared/access-policies/worker/view";
import { workerListGrantHook } from "@shared/access-policies/worker/list";
import { contactViewGrantHook } from "@shared/access-policies/contact/view";
import { ledgerEaEntityAccessHook } from "@shared/access-policies/ledger/ea/entity-access";
import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { registerTrustProviderContactUserRoutes } from "./modules/trust/provider/user";
import { registerProviderRoleVariables } from "./variables";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { isComponentEnabledSync } from "../../../server/services/component/cache";
import { withProviderUserSettingsHelp } from "./help/system/linked-user-settings";

const component = "trust.providers.login";
export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth) => registerTrustProviderContactUserRoutes(app, auth);
export function register(): void {
  registerProviderRoleVariables();
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: `${component}.system-help`, component, priority: 20, metadata: {},
    description: "Offer provider settings guidance only with its login and provider owners",
    alter: entries => isComponentEnabledSync("trust.providers") ? withProviderUserSettingsHelp(entries) : entries,
  });
  alterHooks.register(workerListGrantHook, {
    id: `${component}.worker-list`, component, priority: 10,
    description: "Preserve provider directory access without adding record-only aliases",
    metadata: { requirements: [{ all: [
      { component }, { component: "trust.providers" },
      { anyPermission: ["provider", "trust.provider"] },
    ] }] },
    alter: async (grant, { ctx }) => {
      if (grant?.granted || !await ctx.isComponentEnabled("trust.providers")) return grant;
      const isProvider = await ctx.hasPermission("provider") || await ctx.hasPermission("trust.provider");
      return isProvider ? { granted: true, reason: "Provider access" } : grant;
    },
  });
  alterHooks.register(workerViewGrantHook, {
    id: `${component}.worker-view`, component, priority: 10,
    description: "Preserve provider users' existing read-only worker access",
    metadata: { requirements: [{ all: [
      { component }, { component: "trust.providers" },
      { anyPermission: ["provider", "trust.provider", "trustprovider"] },
    ] }] },
    alter: async (grant, { ctx }) => {
      if (grant?.granted || !await ctx.isComponentEnabled("trust.providers")) return grant;
      const isProvider = await ctx.hasPermission("provider")
        || await ctx.hasPermission("trust.provider")
        || await ctx.hasPermission("trustprovider");
      return isProvider ? { granted: true, reason: "Provider access" } : grant;
    },
  });
  alterHooks.register(contactViewGrantHook, {
    id: `${component}.contact-view`, component, priority: 10,
    description: "Preserve the existing provider-contact policy delegation",
    metadata: { requirements: [{ all: [
      { component }, { component: "trust.providers" },
      { policy: "trust.provider.mine", attribute: "contact of provider" },
    ] }] },
    alter: async (grant, { ctx }) => {
      if (grant?.granted || !await ctx.isComponentEnabled("trust.providers")) return grant;
      const providers = await ctx.storage.trustProviders?.getByContactId?.(ctx.entityId);
      if (providers?.length > 0) {
        for (const provider of providers) {
          if (await ctx.checkPolicy("trust.provider.mine", provider.id)) {
            return { granted: true, reason: "Contact of associated provider" };
          }
        }
      }
      return grant;
    },
  });
  alterHooks.register(ledgerEaEntityAccessHook, {
    id: `${component}.ledger-access`, component, priority: 10,
    description: "Delegate provider party access without changing stored type aliases or permissions",
    metadata: { requirements: [{ all: [
      { component }, { component: "trust.providers" },
      { policy: "trust.provider.ledger", attribute: "for provider entity accounts" },
    ] }] },
    alter: async (decision, { ctx, entityType, entityId }) => {
      if (decision || !await ctx.isComponentEnabled("trust.providers")) return decision;
      if (entityType !== "provider" && entityType !== "trust_provider") return null;
      const policyId = "trust.provider.ledger";
      const granted = await ctx.checkPolicy(policyId, entityId);
      return { granted, reason: granted ? `Access via ${policyId}` : `Denied by ${policyId}` };
    },
  });
}
