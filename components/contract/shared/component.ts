import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "contract",
  name: "Contract",
  description: "Management of contract text (contracts, their articles, and the sections within each article)",
  enabledByDefault: false,
  category: "core",
  managesSchema: true,
  schemaManifest: {
    version: 1,
    schemaPath: "./components/contract/shared/schema/contract/schema.ts",
    tables: ["contracts", "contract_articles", "contract_sections"],
  },
};
