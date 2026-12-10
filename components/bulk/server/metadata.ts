import { bulkMessages, bulkMessagesEmail, bulkMessagesSms, bulkMessagesPostal, bulkMessagesInapp } from "../shared/schema/bulk/schema";

const context = (table: typeof bulkMessages | typeof bulkMessagesEmail | typeof bulkMessagesSms | typeof bulkMessagesPostal | typeof bulkMessagesInapp, label: string, hrefTemplate: string | null) => ({
  table, label, hrefTemplate, component: "bulk",
  recordGo: { kind: "policy" as const, id: "bulk.edit", componentId: "bulk" },
});
export const metadataContexts = {
  bulk_messages: context(bulkMessages, "Bulk Messages", "/bulk/{id}"),
  bulk_messages_email: context(bulkMessagesEmail, "Bulk Message Email Settings", null),
  bulk_messages_sms: context(bulkMessagesSms, "Bulk Message SMS Settings", null),
  bulk_messages_postal: context(bulkMessagesPostal, "Bulk Message Postal Settings", null),
  bulk_messages_inapp: context(bulkMessagesInapp, "Bulk Message In-App Settings", null),
};
export const excludedTables = ["bulk_participants"] as const;
