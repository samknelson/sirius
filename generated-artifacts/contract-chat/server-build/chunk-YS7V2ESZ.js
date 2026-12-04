import {
  ALREADY_SENT,
  findSentWithKey,
  init_send_key
} from "./chunk-M5DYBTHO.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  createCommInappStorage,
  createCommStorage,
  init_comm
} from "./chunk-RXS2ZUZL.js";
import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  init_transaction_context,
  runInTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/senders/inapp.ts
function scheduleAlertCountNotification(userId) {
  setImmediate(() => {
    void import("./comm-GB74PCNK.js").then((m) => m.notifyAlertCountChange(userId)).catch((error) => {
      storageLogger.error("Failed to broadcast alert update", { error });
    });
  });
}
async function alreadySent(contactId, sendKey) {
  const existing = await findSentWithKey({ medium: "inapp", contactId, sendKey });
  return {
    success: false,
    alreadySent: true,
    comm: existing,
    error: "An in-app message with this send key has already been sent to this contact",
    errorCode: ALREADY_SENT
  };
}
async function sendInapp(request) {
  const { contactId, userId, title, body, linkUrl, linkLabel, initiatedBy, tagIds, sendKey } = request;
  try {
    if (!contactId) {
      return {
        success: false,
        error: "Contact ID is required",
        errorCode: "VALIDATION_ERROR"
      };
    }
    if (!userId) {
      return {
        success: false,
        error: "User ID is required for in-app messages",
        errorCode: "VALIDATION_ERROR"
      };
    }
    if (!title || title.trim().length === 0) {
      return {
        success: false,
        error: "Title is required",
        errorCode: "VALIDATION_ERROR"
      };
    }
    if (!body || body.trim().length === 0) {
      return {
        success: false,
        error: "Body is required",
        errorCode: "VALIDATION_ERROR"
      };
    }
    if (title.length > 100) {
      return {
        success: false,
        error: "Title must be 100 characters or less",
        errorCode: "VALIDATION_ERROR"
      };
    }
    if (body.length > 500) {
      return {
        success: false,
        error: "Body must be 500 characters or less",
        errorCode: "VALIDATION_ERROR"
      };
    }
    const comm = await runInTransaction(async () => {
      const created = await commStorage.createComm({
        medium: "inapp",
        contactId,
        status: "sent",
        sent: /* @__PURE__ */ new Date(),
        data: { initiatedBy: initiatedBy || "system" },
        sendKey: sendKey ?? null
      });
      if (!created) return null;
      if (tagIds && tagIds.length > 0) {
        await storage.commTags.setTags(created.id, tagIds);
      }
      return created;
    });
    if (!comm) return await alreadySent(contactId, sendKey);
    let commInappRecord;
    try {
      commInappRecord = await commInappStorage.createCommInapp({
        commId: comm.id,
        userId,
        title: title.trim(),
        body: body.trim(),
        linkUrl: linkUrl || null,
        linkLabel: linkLabel || null,
        status: "pending"
      });
    } catch (inappError) {
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "STORAGE_ERROR",
          errorMessage: inappError?.message || "Failed to create in-app message record"
        }
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        error: inappError?.message || "Failed to create in-app message record",
        errorCode: "STORAGE_ERROR"
      };
    }
    scheduleAlertCountNotification(userId);
    return {
      success: true,
      comm,
      commInapp: commInappRecord
    };
  } catch (error) {
    console.error("In-app message sending error:", error);
    return {
      success: false,
      error: error?.message || "Unknown error occurred while sending in-app message",
      errorCode: "UNKNOWN_ERROR"
    };
  }
}
async function markInappAsRead(alertId, userId) {
  try {
    const existing = await commInappStorage.getCommInapp(alertId);
    if (!existing) {
      return {
        success: false,
        error: "Alert not found",
        errorCode: "NOT_FOUND"
      };
    }
    if (existing.userId !== userId) {
      return {
        success: false,
        error: "Access denied",
        errorCode: "NOT_FOUND"
      };
    }
    if (existing.status !== "pending") {
      return {
        success: true,
        commInapp: existing
      };
    }
    const updatedInapp = await commInappStorage.updateCommInapp(alertId, { status: "read" });
    if (!updatedInapp) {
      return {
        success: false,
        error: "Failed to update alert status",
        errorCode: "STORAGE_ERROR"
      };
    }
    await commStorage.updateComm(existing.commId, { status: "read" });
    storageLogger.info(`In-app alert marked as read: ${alertId}`, {
      module: "comm-inapp",
      operation: "markAsRead",
      entity_id: existing.commId,
      host_entity_id: existing.commId,
      description: `Alert "${existing.title}" status changed from "pending" to "read"`,
      meta: {
        medium: "in-app",
        commInappId: alertId,
        userId: existing.userId,
        title: existing.title
      }
    });
    scheduleAlertCountNotification(userId);
    return {
      success: true,
      commInapp: updatedInapp
    };
  } catch (error) {
    console.error("Failed to mark in-app alert as read:", error);
    return {
      success: false,
      error: error?.message || "Unknown error occurred",
      errorCode: "UNKNOWN_ERROR"
    };
  }
}
async function markAllInappAsRead(userId) {
  try {
    const unreadAlerts = await commInappStorage.getCommInappsByUser(userId, "pending");
    let successCount = 0;
    for (const alert of unreadAlerts) {
      const result = await markInappAsRead(alert.id, userId);
      if (result.success) {
        successCount++;
      }
    }
    return {
      success: true,
      count: successCount
    };
  } catch (error) {
    console.error("Failed to mark all in-app alerts as read:", error);
    return {
      success: false,
      count: 0,
      error: error?.message || "Unknown error occurred"
    };
  }
}
var commStorage, commInappStorage;
var init_inapp = __esm({
  "server/services/comm/senders/inapp.ts"() {
    init_comm();
    init_storage();
    init_transaction_context();
    init_logger();
    init_send_key();
    commStorage = createCommStorage();
    commInappStorage = createCommInappStorage();
  }
});

export {
  sendInapp,
  markInappAsRead,
  markAllInappAsRead,
  init_inapp
};
