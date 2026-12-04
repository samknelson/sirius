// Import `registerPluginKind` from the defining submodule, NOT the `../_core`
// barrel: the barrel re-exports the singleton seeder (which imports storage),
// and this module sits inside the storage boot chain via
// `server/storage/wizards.ts`. Going through the barrel would re-form the
// storage↔_core init cycle that crashes the production bundle.
import { registerPluginKind } from "../_core/kinds";
import { wizardPluginRegistry } from "./registry";

export {
  wizardPluginRegistry,
  registerWizardPlugin,
  WizardPluginRegistry,
} from "./registry";
export type { WizardManifestEntry } from "./registry";
export * from "./types";
export { registerWizardDispatcherRoutes } from "./dispatcher";

// Side-effect: register the bundled wizard plugins so they appear in the
// registry as soon as this module is imported.
import "./plugins/report-gbhet-legal-compliance";
import "./plugins/report-workers-missing-ssn";
import "./plugins/report-workers-invalid-ssn";
import "./plugins/report-workers-duplicate-ssn";
import "./plugins/report-workers-duplicate-calibration";
import "./plugins/report-employer-users";
import "./plugins/report-ledger-integrity";
import "./plugins/report-btu-workers-invalid-cardcheck";
import "./plugins/report-edls-soop";
import "./plugins/report-elections-only-one-violations";
import "./plugins/report-edls-scheduled-too-soon";
import "./plugins/btu-worker-import";
import "./plugins/btu-dues-allocation";
import "./plugins/btu-cardcheck-import";
import "./plugins/btu-building-rep-import";
import "./plugins/btu-cardcheck-sig-import";
import "./plugins/btu-cardcheck-scrape-import";
import "./plugins/hta-union-import";
import "./plugins/gbhet-legal-workers";
import "./plugins/bao-monthly-hours";
import "./plugins/bao-exemptions";
import "./plugins/bao-care-incentives";
import "./plugins/report-bao-dc-net-grants";
import "./plugins/report-bao-dc-upload-review";
import "./plugins/employer-onboarding";
import "./plugins/benefit-election-enrollment";
import "./plugins/open-enrollment-enrollment";
import "./plugins/life-event-enrollment";
import "./plugins/bao-cobra-enrollment";
import "./plugins/worker-ratings-import";
import "./plugins/trust-provider-edi";
import "./plugins/report-trust-coverage-conflicts";

let kindRegistered = false;

/**
 * Register wizards as the sixth plugin kind on the shared framework.
 * Kind-level access is admin-only: the manifest listing of "which wizard
 * kinds exist" mirrors the admin-gated report catalogue.
 */
export function registerWizardPluginKind(): void {
  if (kindRegistered) return;
  kindRegistered = true;
  registerPluginKind({
    kind: "wizard",
    registry: wizardPluginRegistry,
    label: "Wizards",
    description:
      "Multi-step wizards run in a box on the shared plugin framework.",
    requiredPolicy: "admin",
  });
}

export function initializeWizardPluginSystem(): void {
  registerWizardPluginKind();
}
