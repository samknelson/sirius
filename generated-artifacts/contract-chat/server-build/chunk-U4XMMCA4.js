import {
  buildStatusCallbackUrl,
  init_url_builder
} from "./chunk-CQURKYEQ.js";
import {
  ALREADY_SENT,
  findSentWithKey,
  init_send_key
} from "./chunk-M5DYBTHO.js";
import {
  getSystemMode,
  init_system_mode
} from "./chunk-YLBNOKLY.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  createCommSmsOptinStorage,
  createCommSmsStorage,
  createCommStorage,
  init_comm,
  init_phone,
  phoneValidationService
} from "./chunk-RXS2ZUZL.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_transaction_context,
  runInTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/senders/sms.ts
async function alreadySent(contactId, sendKey) {
  const existing = await findSentWithKey({ medium: "sms", contactId, sendKey });
  return {
    success: false,
    alreadySent: true,
    comm: existing,
    error: "An SMS with this send key has already been sent to this contact",
    errorCode: ALREADY_SENT
  };
}
async function sendSms(request) {
  const { contactId, toPhoneNumber, message, userId, tagIds, sendOffline, sendKey } = request;
  if (sendOffline) {
    try {
      const claimed = await runInTransaction(async () => {
        const comm2 = await commStorage.createComm({
          medium: "sms",
          contactId,
          status: "offline",
          sent: /* @__PURE__ */ new Date(),
          data: { initiatedBy: userId || "system", offline: true },
          sendKey: sendKey ?? null
        });
        if (!comm2) return null;
        const commSms2 = await commSmsStorage.createCommSms({
          commId: comm2.id,
          to: toPhoneNumber,
          body: message,
          data: {}
        });
        if (tagIds && tagIds.length > 0) {
          await storage.commTags.setTags(comm2.id, tagIds);
        }
        return { comm: comm2, commSms: commSms2 };
      });
      if (!claimed) return await alreadySent(contactId, sendKey);
      const { comm, commSms } = claimed;
      return { success: true, comm, commSms };
    } catch (error) {
      console.error("SMS offline record error:", error);
      return {
        success: false,
        error: error?.message || "Unknown error occurred while recording offline SMS",
        errorCode: "UNKNOWN_ERROR"
      };
    }
  }
  try {
    const { hasWcVendorOperation } = await import("./wc-vendor-context-2Y4CIWJJ.js");
    if (!await hasWcVendorOperation("communications.sms.send")) {
      return {
        success: false,
        error: "SMS sending is not supported by the current provider. Configure a provider with SMS capability (e.g., Twilio).",
        errorCode: "SMS_NOT_SUPPORTED"
      };
    }
    const localResult = await phoneValidationService.validateAndFormat(toPhoneNumber, {
      revalidate: "never"
    });
    if (!localResult.isValid || !localResult.e164Format) {
      return {
        success: false,
        error: `Invalid phone number: ${localResult.error || "Unknown validation error"}`,
        errorCode: "VALIDATION_ERROR"
      };
    }
    const normalizedPhone = localResult.e164Format;
    const claimed = await runInTransaction(async () => {
      const comm2 = await commStorage.createComm({
        medium: "sms",
        contactId,
        status: "sending",
        sent: /* @__PURE__ */ new Date(),
        data: { initiatedBy: userId || "system" },
        sendKey: sendKey ?? null
      });
      if (!comm2) return null;
      const commSms2 = await commSmsStorage.createCommSms({
        commId: comm2.id,
        to: normalizedPhone,
        body: message,
        data: {}
      });
      if (tagIds && tagIds.length > 0) {
        await storage.commTags.setTags(comm2.id, tagIds);
      }
      return { comm: comm2, commSms: commSms2 };
    });
    if (!claimed) return await alreadySent(contactId, sendKey);
    const { comm, commSms } = claimed;
    const optinRecord = await smsOptinStorage.getSmsOptinByPhoneNumber(normalizedPhone);
    if (!optinRecord || !optinRecord.optin) {
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "NOT_OPTED_IN",
          errorMessage: "Phone number has not opted in to receive SMS messages"
        }
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commSms,
        error: "Phone number has not opted in to receive SMS messages",
        errorCode: "NOT_OPTED_IN"
      };
    }
    const systemMode = await getSystemMode();
    if (systemMode !== "live" && !optinRecord.allowlist) {
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "NOT_ALLOWLISTED",
          errorMessage: `Phone number is not allowlisted. System mode is "${systemMode}" - only allowlisted numbers can receive SMS in non-live modes.`,
          systemMode
        }
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commSms,
        error: `Phone number is not allowlisted. System mode is "${systemMode}" - only allowlisted numbers can receive SMS in non-live modes.`,
        errorCode: "NOT_ALLOWLISTED"
      };
    }
    let validationResult;
    try {
      validationResult = await phoneValidationService.validateAndFormat(normalizedPhone, {
        revalidate: "default"
      });
    } catch (validationError) {
      const errorMessage = validationError?.message || "Phone validation provider is unavailable";
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "PROVIDER_ERROR",
          errorMessage
        }
      });
      if (isMaintenanceModeError(validationError)) throw validationError;
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commSms,
        error: errorMessage,
        errorCode: "PROVIDER_ERROR"
      };
    }
    if (!validationResult.isValid) {
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "VALIDATION_ERROR",
          errorMessage: validationResult.error || "Unknown validation error"
        }
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commSms,
        error: `Invalid phone number: ${validationResult.error || "Unknown validation error"}`,
        errorCode: "VALIDATION_ERROR"
      };
    }
    try {
      const statusCallbackUrl = buildStatusCallbackUrl(comm.id);
      let sendResult;
      const sendResponse = await wcRequest({
        vendor: { any: true },
        operation: "communications.sms.send",
        args: {
          to: normalizedPhone,
          body: message,
          statusCallbackUrl
        }
      });
      sendResult = sendResponse.value ?? {
        success: false,
        error: sendResponse.error || "Failed to send SMS"
      };
      if (!sendResult.success) {
        await commStorage.updateComm(comm.id, {
          status: "failed",
          data: {
            ...comm.data,
            errorCode: "PROVIDER_ERROR",
            errorMessage: sendResult.error,
            providerDetails: sendResult.details
          }
        });
        return {
          success: false,
          comm: { ...comm, status: "failed" },
          commSms,
          error: sendResult.error || "Failed to send SMS",
          errorCode: "PROVIDER_ERROR"
        };
      }
      await commSmsStorage.updateCommSms(commSms.id, {
        data: {
          ...commSms.data,
          messageId: sendResult.messageId,
          providerStatus: sendResult.status,
          providerDetails: sendResult.details
        }
      });
      await commStorage.updateComm(comm.id, {
        status: "sending",
        data: {
          ...comm.data,
          messageId: sendResult.messageId,
          initialStatus: sendResult.status
        }
      });
      return {
        success: true,
        comm: { ...comm, status: "sending" },
        commSms,
        messageId: sendResult.messageId
      };
    } catch (providerError) {
      if (isMaintenanceModeError(providerError)) throw providerError;
      const errorMessage = providerError?.message || "Failed to send SMS";
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "PROVIDER_ERROR",
          errorMessage,
          providerErrorCode: providerError?.code,
          providerErrorStatus: providerError?.status
        }
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commSms,
        error: errorMessage,
        errorCode: "PROVIDER_ERROR"
      };
    }
  } catch (error) {
    if (isMaintenanceModeError(error)) throw error;
    console.error("SMS sending error:", error);
    return {
      success: false,
      error: error?.message || "Unknown error occurred while sending SMS",
      errorCode: "UNKNOWN_ERROR"
    };
  }
}
var commStorage, commSmsStorage, smsOptinStorage;
var init_sms = __esm({
  "server/services/comm/senders/sms.ts"() {
    init_system_mode();
    init_comm();
    init_storage();
    init_transaction_context();
    init_url_builder();
    init_phone();
    init_maintenance_flag();
    init_send_key();
    init_webclient();
    commStorage = createCommStorage();
    commSmsStorage = createCommSmsStorage();
    smsOptinStorage = createCommSmsOptinStorage();
  }
});

export {
  sendSms,
  init_sms
};
