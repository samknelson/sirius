import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createBulkMessageStorage,
  bulkMessageLoggingConfig,
  bulkMessageReadCacheConfig,
} from "./storage/bulk/messages";
import { createBulkMessagesEmailStorage, bulkMessagesEmailLoggingConfig } from "./storage/bulk/messages/email";
import { createBulkMessagesSmsStorage, bulkMessagesSmsLoggingConfig } from "./storage/bulk/messages/sms";
import { createBulkMessagesPostalStorage, bulkMessagesPostalLoggingConfig } from "./storage/bulk/messages/postal";
import { createBulkMessagesInappStorage, bulkMessagesInappLoggingConfig } from "./storage/bulk/messages/inapp";
import { createBulkParticipantStorageImpl, bulkParticipantLoggingConfig } from "./storage/bulk/participants";

export function createStorage() {
  return {
    bulkMessages: withStorageLogging(
      withStorageReadCache(createBulkMessageStorage(), bulkMessageReadCacheConfig),
      bulkMessageLoggingConfig,
    ),
    bulkMessagesEmail: withStorageLogging(createBulkMessagesEmailStorage(), bulkMessagesEmailLoggingConfig),
    bulkMessagesSms: withStorageLogging(createBulkMessagesSmsStorage(), bulkMessagesSmsLoggingConfig),
    bulkMessagesPostal: withStorageLogging(createBulkMessagesPostalStorage(), bulkMessagesPostalLoggingConfig),
    bulkMessagesInapp: withStorageLogging(createBulkMessagesInappStorage(), bulkMessagesInappLoggingConfig),
    bulkParticipants: withStorageLogging(createBulkParticipantStorageImpl(), bulkParticipantLoggingConfig),
  };
}
