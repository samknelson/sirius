import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "trust.providers",
  name: "Trust Providers",
  description: "Management and tracking of trust providers",
  enabledByDefault: false,
  category: "core",
  managesSchema: true,
  schemaManifest: {
    version: 1,
    schemaPath: "./components/trust.providers/shared/schema/trust/providers-schema.ts",
    tables: ["options_trust_provider_type", "trust_providers", "trust_provider_contacts"],
  },
};
