import type { ComponentDefinition } from "../../../shared/components";
export const component: ComponentDefinition = {
    id: "sitespecific.gbhet.shifts",
    name: "GBHET Worker Shifts",
    description: "Worker shift-count tracking for GBHE (per-worker shift counts by statement date, used by the Local 26 Hourly upload)",
    enabledByDefault: false,
    dependsOnComponents: ["sitespecific.gbhet", "ledger", "bargainingunits", "dispatch"],
    category: "sitespecific.gbhet",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./components/sitespecific.gbhet.shifts/shared/schema/sitespecific/gbhet-shifts/schema.ts",
      tables: [
        "gbhet_worker_shifts", "wizard_work_location_mappings"
      ]
    }
  };
