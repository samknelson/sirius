import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "trust.elections",
  dependsOnComponents: ["worker.relations"],
  optionalReferences: ["trust.benefits"],
  name: "Trust Elections",
  description: "Worker elections (stub)",
  enabledByDefault: false,
  category: "core",
  managesSchema: true,
  schemaManifest: {
    version: 3,
    schemaPath: "./components/trust.elections/shared/schema/trust/elections-schema.ts",
    tables: ["worker_trust_elections"],
  },
};
