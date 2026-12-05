import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { registerWorkerTrustElectionsRoutes } from "./modules/trust/elections";
import { getPluginKind } from "../../../server/plugins/_core/kinds";
import { electionEligibilityPlugin } from "./plugins/trust/eligibility/plugins/election";
import { alterHooks } from "../../../shared/alter";
import { tabEntityPolicyHook } from "../../../shared/tab-visibility";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { electionWorkflowHelp } from "./help/system/elections-workflows";
import { registerMembershipPolicyRoutes } from "./modules/membership-policies";

export function register(): void {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "trust-elections.help", component: "trust.elections", priority: 0, metadata: {},
    description: "Contribute election review and worker election guidance",
    alter: entries => [...entries, ...electionWorkflowHelp],
  });
  alterHooks.register(tabEntityPolicyHook, {
    id: "trust.elections.tab-policy", component: "trust.elections", priority: 0,
    description: "Preserve staff access for election record tabs", metadata: {},
    alter: (policy, { entityType }) => entityType === "trust_election" ? "staff" : policy,
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, permission, access) => {
    registerWorkerTrustElectionsRoutes(app, auth, access);
    registerMembershipPolicyRoutes(app, auth, permission, access);
  };

/** All discovered kinds have registered before component start callbacks run. */
export async function start(): Promise<void> {
  getPluginKind("trust-eligibility")?.registry.register(electionEligibilityPlugin);
}
