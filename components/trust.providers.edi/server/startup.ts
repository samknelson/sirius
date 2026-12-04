import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { initializeTrustProviderEdiSystem } from "./plugins/trust/provider-edi";
import { registerTrustProviderEdiDashboardRoutes } from "./modules/trust/provider-edi-dashboard";
import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { ediPrerequisitesHelp } from "./help/system/edi-prerequisites";

export function register(): void {
  initializeTrustProviderEdiSystem();
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "trust.providers.edi.system-help", component: "trust.providers.edi",
    priority: 10, metadata: {},
    description: "Explain Provider Data Interchange prerequisites and recovery order",
    alter: entries => [...entries, ediPrerequisitesHelp],
  });
}
export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth) => registerTrustProviderEdiDashboardRoutes(app, auth);

export async function start(): Promise<void> {
  const { isComponentEnabledSync } = await import("../../../server/services/component/cache");
  if (!isComponentEnabledSync("trust.providers.edi")) return;

  const { checkComponentDependencies, formatMissingDependencies } =
    await import("../../../server/services/component/lifecycle");
  const { component } = await import("../shared/component");
  // Enforce only the newly approved Providers contract at boot, using the
  // declaration as authority. Existing prerequisites keep their boot behavior.
  const missing = await checkComponentDependencies({
    ...component,
    dependsOnComponents: component.dependsOnComponents?.filter(id => id === "trust.providers"),
  });
  if (missing.length) throw new Error(formatMissingDependencies(component.name, missing));
}
