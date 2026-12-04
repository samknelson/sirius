import {
  createCommStorage,
  init_comm
} from "./chunk-RXS2ZUZL.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/send-key.ts
async function findSentWithKey({
  medium,
  contactId,
  sendKey
}) {
  return await commStorage.getCommBySendKey(medium, contactId, sendKey);
}
async function hasSentWithKey(query) {
  return await findSentWithKey(query) !== void 0;
}
var commStorage, ALREADY_SENT;
var init_send_key = __esm({
  "server/services/comm/send-key.ts"() {
    init_comm();
    commStorage = createCommStorage();
    ALREADY_SENT = "ALREADY_SENT";
  }
});

export {
  ALREADY_SENT,
  findSentWithKey,
  hasSentWithKey,
  init_send_key
};
