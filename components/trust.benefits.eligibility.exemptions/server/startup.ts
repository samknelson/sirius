import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { exemptedPluginsHook } from "../../trust.benefits/server/plugins/trust/eligibility/exempted-plugins";
import { benefitEvidenceChangedHook } from "../../trust.benefits/server/services/benefit-evidence-changed";
import { eventBus } from "../../../server/services/event-bus";
import { storage } from "../../../server/storage";
import { isComponentEnabledSync } from "../../../server/services/component/cache";
import { registerTrustBenefitEligibilityExemptionsRoutes } from "./modules/trust/eligibility-exemptions";
import { TRUST_EXEMPTION_SAVED } from "./events";
import { exemptionsHelp } from "./help";

const component = "trust.benefits.eligibility.exemptions";

export function register(): void {
  alterHooks.register(exemptedPluginsHook, {
    id: `${component}.waivers`, component, priority: 10, metadata: {},
    description: "Load subscriber exemptions for the benefit and evaluation date",
    async alter(value, context) {
      if (!context.enabledComponents.includes(component)) return value;
      const exemptions = await storage.trustBenefitEligibilityExemptions.getEffectivePluginWaivers(
        context.workerId, context.benefitId, context.asOfYmd,
      );
      const result = new Map(value);
      for (const exemption of exemptions) {
        for (const key of exemption.eligibilityPlugins) {
          if (!result.has(key)) result.set(key, exemption.description);
        }
      }
      return result;
    },
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: `${component}.help`, component, priority: 10, metadata: {},
    description: "Contribute eligibility exemption guidance",
    alter: entries => [...entries, exemptionsHelp],
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, _permission, access) =>
    registerTrustBenefitEligibilityExemptionsRoutes(app, auth, access);

export async function start(): Promise<void> {
  // Install independently of today's switch so later enabling works without
  // duplicating subscriptions. Each event still checks the live availability.
  eventBus.on({
    name: "wmb-auto-rescan-exemption",
    description: "Re-scans a worker's benefits when an eligibility exemption is created, updated, or deleted.",
    event: TRUST_EXEMPTION_SAVED,
    async handler(payload) {
      if (!isComponentEnabledSync(component)) return;
      await alterHooks.run(benefitEvidenceChangedHook, 0, {
        workerId: payload.workerId,
        startYmd: payload.startYmd,
        endYmd: payload.endYmd,
        source: "exemption_saved",
      });
    },
  });
}
