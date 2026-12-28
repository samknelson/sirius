import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { initializeTrustProviderEdiSystem } from "./plugins/trust/provider-edi";
import { registerTrustProviderEdiDashboardRoutes } from "./modules/trust/provider-edi-dashboard";
import { registerTrustProviderEdiOptionRoutes } from "./modules/trust/provider-edi-options";
import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { ediPrerequisitesHelp } from "./help/system/edi-prerequisites";
import { ediWizardTerminationHelp } from "./help/system/edi-termination-guidance";
import { providerEdiHelp } from "./help/system/provider-edi";
import { ediPluginConfigurationHelp } from "./help/system/edi-plugin-configuration";
import { conflictingCoverageReportHelp } from "./help/system/conflicting-coverage-report";
import { addEdiDenormGuidance } from "./help/host-guidance";

export function register(): void {
  initializeTrustProviderEdiSystem();
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "trust.providers.edi.system-help", component: "trust.providers.edi",
    priority: 10, metadata: {},
    description: "Explain Provider Data Interchange prerequisites and recovery order",
    alter: entries => [...entries.map(addEdiDenormGuidance), ediPrerequisitesHelp, providerEdiHelp,
      ediPluginConfigurationHelp, conflictingCoverageReportHelp, ediWizardTerminationHelp],
  });
}
export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth) => {
    registerTrustProviderEdiDashboardRoutes(app, auth);
    registerTrustProviderEdiOptionRoutes(app, auth);
  };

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
