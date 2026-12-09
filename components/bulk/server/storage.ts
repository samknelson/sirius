import { getStorage } from "../../../server/storage/registry";
import { bulkMessageStorage } from "./storage/bulk/messages";
import { bulkMessagesEmailStorage } from "./storage/bulk/messages/email";
import { bulkMessagesSmsStorage } from "./storage/bulk/messages/sms";
import { bulkMessagesPostalStorage } from "./storage/bulk/messages/postal";
import { bulkMessagesInappStorage } from "./storage/bulk/messages/inapp";
import { bulkParticipantStorage } from "./storage/bulk/participants";

export function createStorage() {
  return {
    get bulkMessages() { return getStorage(bulkMessageStorage); },
    get bulkMessagesEmail() { return getStorage(bulkMessagesEmailStorage); },
    get bulkMessagesSms() { return getStorage(bulkMessagesSmsStorage); },
    get bulkMessagesPostal() { return getStorage(bulkMessagesPostalStorage); },
    get bulkMessagesInapp() { return getStorage(bulkMessagesInappStorage); },
    get bulkParticipants() { return getStorage(bulkParticipantStorage); },
  };
}
