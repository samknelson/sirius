import type { ComponentDefinition } from "../../../shared/components";
declare module "../../../shared/accessPolicies" {
  interface ComponentPolicyEntityTypes { cardcheck: true }
}

export const component: ComponentDefinition = {
  id: "cardcheck",
  name: "Card Check",
  description: "Worker cardcheck functionality",
  enabledByDefault: false,
  category: "core",
  managesSchema: true,
  schemaManifest: {
    version: 1,
    schemaPath: "./components/cardcheck/shared/schema/cardcheck/schema.ts",
    tables: ["cardcheck_definitions", "cardchecks"],
  },
};
