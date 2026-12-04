import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  createCommStorage,
  init_comm
} from "./chunk-RXS2ZUZL.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/undeliverable.ts
async function recordUndeliverableMessage(record) {
  const { medium, contactId, reason, blankFields, source, tagIds } = record;
  try {
    const commStorage = createCommStorage();
    const created = await commStorage.createComm({
      medium,
      contactId,
      status: "failed",
      sent: /* @__PURE__ */ new Date(),
      data: {
        initiatedBy: source,
        errorCode: "BLANK_REQUIRED_FIELD",
        errorMessage: reason,
        blankFields
      }
    });
    if (created && tagIds && tagIds.length > 0) {
      await storage.commTags.setTags(created.id, tagIds);
    }
    logger.warn("Message not sent - required field rendered blank", {
      service: "undeliverable-recorder",
      medium,
      contactId,
      source,
      blankFields,
      commId: created?.id
    });
    return created;
  } catch (error) {
    logger.error("Failed to record an undeliverable message", {
      service: "undeliverable-recorder",
      medium,
      contactId,
      source,
      error: error instanceof Error ? error.message : String(error)
    });
    return void 0;
  }
}
var init_undeliverable = __esm({
  "server/services/comm/undeliverable.ts"() {
    init_comm();
    init_storage();
    init_logger();
  }
});

export {
  recordUndeliverableMessage,
  init_undeliverable
};
