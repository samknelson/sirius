import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "bulk",
  name: "Bulk Messaging",
  description: "Bulk messaging functionality",
  enabledByDefault: false,
  category: "core",
  optionalReferences: ["ledger"],
  managesSchema: true,
  schemaManifest: {
    version: 1,
    schemaPath: "./components/bulk/shared/schema/bulk/schema.ts",
    tables: ["bulk_messages", "bulk_messages_email", "bulk_messages_sms", "bulk_messages_postal", "bulk_messages_inapp", "bulk_participants"],
  },
  permissions: [{ key: "staff.bulk", description: "Access to bulk messaging functionality" }],
};
