import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "trust.benefits.scan",
  name: "Trust Benefit Scan",
  description: "Automated scanning for worker benefit eligibility",
  dependsOnComponents: ["trust.benefits", "trust.elections", "worker.relations"],
  enabledByDefault: false,
  category: "trust.benefits",
  managesSchema: true,
  schemaManifest: {
    version: 1,
    schemaPath: "./components/trust.benefits.scan/shared/schema/trust/scan-schema.ts",
    tables: ["trust_wmb_scan_status", "trust_wmb_scan_queue"],
  },
};
