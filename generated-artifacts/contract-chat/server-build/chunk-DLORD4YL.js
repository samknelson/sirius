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
  init_wc_vendor_context
} from "./chunk-T7VPYAYP.js";
import {
  getSystemMode,
  init_system_mode
} from "./chunk-YLBNOKLY.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  createCommPostalOptinStorage,
  createCommPostalStorage,
  createCommStorage,
  init_comm
} from "./chunk-RXS2ZUZL.js";
import {
  init_webclient,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  WcVendorError
} from "./chunk-5NW7UXUA.js";
import {
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_transaction_context,
  runInTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/validators/address-verification.ts
async function verifyPostalAddress(_transportOrVendor, address, options) {
  let result;
  try {
    result = await wcRequest({
      vendor: { any: true },
      operation: "communications.postal.address.verify",
      args: address,
      mode: options?.mode
    });
  } catch (error) {
    if (isMaintenanceModeError(error) || error instanceof WcVendorError) throw error;
    return {
      valid: false,
      deliverable: false,
      error: error instanceof Error ? error.message : "Address verification is unavailable",
      fromNetwork: false
    };
  }
  if (result.outcome === "success" && result.value) {
    return {
      ...withCallerRecipient(result.value, address),
      fromNetwork: result.source === "network",
      verifiedAt: result.fetchedAt
    };
  }
  if (result.fallback) {
    return { ...withCallerRecipient(result.fallback, address), fromNetwork: true };
  }
  return {
    valid: false,
    deliverable: false,
    error: result.error || "Address verification is unavailable",
    fromNetwork: result.source === "network"
  };
}
function withCallerRecipient(result, address) {
  const answer = { ...result };
  if (answer.normalizedAddress) {
    answer.normalizedAddress = {
      ...answer.normalizedAddress,
      name: address.name,
      company: address.company
    };
  }
  if (answer.rawResponse && typeof answer.rawResponse === "object") {
    answer.rawResponse = { ...answer.rawResponse, recipient: address.name };
  }
  return answer;
}
var init_address_verification = __esm({
  "server/services/comm/validators/address-verification.ts"() {
    "use strict";
    init_webclient();
    init_maintenance_flag();
    init_wc_vendor_context();
  }
});

// server/services/comm/senders/postal.ts
async function alreadySent(contactId, sendKey) {
  const existing = await findSentWithKey({ medium: "postal", contactId, sendKey });
  return {
    success: false,
    alreadySent: true,
    comm: existing,
    error: "A letter with this send key has already been sent to this contact",
    errorCode: ALREADY_SENT
  };
}
function buildCanonicalAddress(address) {
  const parts = [
    address.addressLine1.trim().toUpperCase(),
    address.addressLine2?.trim().toUpperCase() || "",
    address.city.trim().toUpperCase(),
    address.state.trim().toUpperCase(),
    address.zip.trim().toUpperCase(),
    address.country.trim().toUpperCase()
  ].filter(Boolean);
  return parts.join("|");
}
async function sendPostal(request) {
  const { contactId, toAddress, fromAddress, description, file, templateId, mergeVariables, mailType, color, doubleSided, userId, tagIds, sendOffline, sendKey } = request;
  let postalTarget;
  try {
    postalTarget = { any: true };
    const { hasWcVendorOperation } = await import("./wc-vendor-context-2Y4CIWJJ.js");
    if (!await hasWcVendorOperation("communications.postal.send")) {
      return {
        success: false,
        error: "Postal sending is not supported by the current provider. Configure a provider with postal sending capability (e.g., Lob).",
        errorCode: "POSTAL_NOT_SUPPORTED"
      };
    }
  } catch (error) {
    return {
      success: false,
      error: error?.message || "Failed to resolve the postal provider",
      errorCode: "UNKNOWN_ERROR"
    };
  }
  if (sendOffline) {
    try {
      const returnAddress = fromAddress;
      const claimed = await runInTransaction(async () => {
        const comm2 = await commStorage.createComm({
          medium: "postal",
          contactId,
          status: "offline",
          sent: /* @__PURE__ */ new Date(),
          data: { initiatedBy: userId || "system", offline: true },
          sendKey: sendKey ?? null
        });
        if (!comm2) return null;
        const commPostal2 = await commPostalStorage.createCommPostal({
          commId: comm2.id,
          toName: toAddress.name || null,
          toCompany: toAddress.company || null,
          toAddressLine1: toAddress.addressLine1,
          toAddressLine2: toAddress.addressLine2 || null,
          toCity: toAddress.city,
          toState: toAddress.state,
          toZip: toAddress.zip,
          toCountry: toAddress.country,
          fromName: returnAddress?.name || null,
          fromCompany: returnAddress?.company || null,
          fromAddressLine1: returnAddress?.addressLine1 || null,
          fromAddressLine2: returnAddress?.addressLine2 || null,
          fromCity: returnAddress?.city || null,
          fromState: returnAddress?.state || null,
          fromZip: returnAddress?.zip || null,
          fromCountry: returnAddress?.country || null,
          description: description || null,
          body: file || null,
          mailType: mailType || "usps_first_class",
          color: color || false,
          doubleSided: doubleSided || false,
          data: {
            ...templateId ? { templateId } : {},
            ...mergeVariables ? { mergeVariables } : {}
          }
        });
        if (tagIds && tagIds.length > 0) {
          await storage.commTags.setTags(comm2.id, tagIds);
        }
        return { comm: comm2, commPostal: commPostal2 };
      });
      if (!claimed) return await alreadySent(contactId, sendKey);
      const { comm, commPostal } = claimed;
      return { success: true, comm, commPostal };
    } catch (error) {
      logger.error("Postal offline record failed", {
        service: "postal-sender",
        error: error?.message || String(error)
      });
      return {
        success: false,
        error: error?.message || "Unknown error occurred while recording offline postal mail",
        errorCode: "UNKNOWN_ERROR"
      };
    }
  }
  try {
    const verificationResult = await verifyPostalAddress(
      postalTarget,
      toAddress
    );
    if (!verificationResult.valid) {
      return {
        success: false,
        error: `Invalid address: ${verificationResult.error || "Address verification failed"}`,
        errorCode: "VALIDATION_ERROR"
      };
    }
    const canonicalAddress = verificationResult.canonicalAddress || buildCanonicalAddress(toAddress);
    const normalizedAddress = verificationResult.normalizedAddress || toAddress;
    let returnAddress = fromAddress;
    if (!returnAddress) {
      const { hasWcVendorOperation } = await import("./wc-vendor-context-2Y4CIWJJ.js");
      if (!await hasWcVendorOperation("communications.postal.return-address.default")) {
        return {
          success: false,
          error: "No return address provided and no default return address configured.",
          errorCode: "NO_RETURN_ADDRESS"
        };
      }
      const defaultReturnAddress = await wcRequest({
        vendor: { any: true },
        operation: "communications.postal.return-address.default",
        args: void 0
      });
      if (defaultReturnAddress.outcome !== "success") {
        if (defaultReturnAddress.cause !== void 0) throw defaultReturnAddress.cause;
        throw new Error(
          defaultReturnAddress.error || "Postal provider did not answer"
        );
      }
      returnAddress = defaultReturnAddress.value;
    }
    if (!returnAddress) {
      return {
        success: false,
        error: "No return address provided and no default return address configured.",
        errorCode: "NO_RETURN_ADDRESS"
      };
    }
    const claimed = await runInTransaction(async () => {
      const comm2 = await commStorage.createComm({
        medium: "postal",
        contactId,
        status: "sending",
        sent: /* @__PURE__ */ new Date(),
        data: { initiatedBy: userId || "system" },
        sendKey: sendKey ?? null
      });
      if (!comm2) return null;
      const commPostal2 = await commPostalStorage.createCommPostal({
        commId: comm2.id,
        toName: toAddress.name || null,
        toCompany: toAddress.company || null,
        toAddressLine1: normalizedAddress.addressLine1,
        toAddressLine2: normalizedAddress.addressLine2 || null,
        toCity: normalizedAddress.city,
        toState: normalizedAddress.state,
        toZip: normalizedAddress.zip,
        toCountry: normalizedAddress.country,
        fromName: returnAddress.name || null,
        fromCompany: returnAddress.company || null,
        fromAddressLine1: returnAddress.addressLine1,
        fromAddressLine2: returnAddress.addressLine2 || null,
        fromCity: returnAddress.city,
        fromState: returnAddress.state,
        fromZip: returnAddress.zip,
        fromCountry: returnAddress.country,
        description: description || null,
        body: file || null,
        mailType: mailType || "usps_first_class",
        color: color || false,
        doubleSided: doubleSided || false,
        data: {}
      });
      if (tagIds && tagIds.length > 0) {
        await storage.commTags.setTags(comm2.id, tagIds);
      }
      return { comm: comm2, commPostal: commPostal2 };
    });
    if (!claimed) return await alreadySent(contactId, sendKey);
    const { comm, commPostal } = claimed;
    const optinRecord = await postalOptinStorage.getPostalOptinByCanonicalAddress(canonicalAddress);
    if (!optinRecord || !optinRecord.optin) {
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "NOT_OPTED_IN",
          errorMessage: "Address has not opted in to receive postal mail"
        }
      });
      logger.warn("Postal mail not sent - not opted in", {
        service: "postal-sender",
        commId: comm.id,
        canonicalAddress
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commPostal,
        error: "Address has not opted in to receive postal mail",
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
          errorMessage: `Address is not allowlisted. System mode is "${systemMode}" - only allowlisted addresses can receive mail in non-live modes.`,
          systemMode
        }
      });
      logger.warn("Postal mail not sent - not allowlisted", {
        service: "postal-sender",
        commId: comm.id,
        canonicalAddress,
        systemMode
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commPostal,
        error: `Address is not allowlisted. System mode is "${systemMode}" - only allowlisted addresses can receive mail in non-live modes.`,
        errorCode: "NOT_ALLOWLISTED"
      };
    }
    logger.info("Sending postal mail", {
      service: "postal-sender",
      commId: comm.id,
      toCity: normalizedAddress.city,
      toState: normalizedAddress.state,
      fromCity: returnAddress.city,
      fromState: returnAddress.state,
      systemMode
    });
    try {
      const statusCallbackUrl = buildStatusCallbackUrl(comm.id);
      const sendParams = {
        to: normalizedAddress,
        from: returnAddress,
        description,
        file,
        templateId,
        mergeVariables,
        options: {
          mailType,
          color,
          doubleSided
        },
        metadata: {
          commId: comm.id,
          contactId,
          ...statusCallbackUrl && { callback_url: statusCallbackUrl }
        }
      };
      const sendResponse = await wcRequest({
        vendor: { any: true },
        operation: "communications.postal.send",
        args: sendParams
      });
      if (sendResponse.outcome !== "success") {
        if (sendResponse.cause !== void 0) throw sendResponse.cause;
        throw new Error(sendResponse.error || "Postal provider did not answer");
      }
      const sendResult = sendResponse.value ?? {
        success: false,
        error: sendResponse.error || "Postal provider did not return a result"
      };
      if (!sendResult.success) {
        await commStorage.updateComm(comm.id, {
          status: "failed",
          data: {
            ...comm.data,
            errorCode: "PROVIDER_ERROR",
            errorMessage: sendResult.error
          }
        });
        logger.error("Postal send failed", {
          service: "postal-sender",
          commId: comm.id,
          error: sendResult.error
        });
        return {
          success: false,
          comm: { ...comm, status: "failed" },
          commPostal,
          error: sendResult.error,
          errorCode: "PROVIDER_ERROR"
        };
      }
      await commStorage.updateComm(comm.id, {
        status: "sent",
        data: {
          ...comm.data,
          letterId: sendResult.letterId,
          callbackVendorConfigId: sendResult.details?.vendorConfigId,
          expectedDeliveryDate: sendResult.expectedDeliveryDate,
          trackingNumber: sendResult.trackingNumber
        }
      });
      await commPostalStorage.updateCommPostal(commPostal.id, {
        lobLetterId: sendResult.letterId || null,
        expectedDeliveryDate: sendResult.expectedDeliveryDate || null,
        data: {
          ...commPostal.data,
          providerDetails: sendResult.details,
          trackingNumber: sendResult.trackingNumber || null,
          carrier: sendResult.carrier || null
        }
      });
      logger.info("Postal mail sent successfully", {
        service: "postal-sender",
        commId: comm.id,
        letterId: sendResult.letterId
      });
      return {
        success: true,
        comm: { ...comm, status: "sent" },
        commPostal,
        letterId: sendResult.letterId
      };
    } catch (error) {
      if (isMaintenanceModeError(error)) throw error;
      await commStorage.updateComm(comm.id, {
        status: "failed",
        data: {
          ...comm.data,
          errorCode: "PROVIDER_ERROR",
          errorMessage: error?.message || "Provider error"
        }
      });
      logger.error("Postal provider error", {
        service: "postal-sender",
        commId: comm.id,
        error: error?.message
      });
      return {
        success: false,
        comm: { ...comm, status: "failed" },
        commPostal,
        error: error?.message || "Postal provider error",
        errorCode: "PROVIDER_ERROR"
      };
    }
  } catch (error) {
    if (isMaintenanceModeError(error)) throw error;
    logger.error("Postal sending failed", {
      service: "postal-sender",
      error: error?.message || String(error)
    });
    return {
      success: false,
      error: error?.message || "Unknown error occurred while sending postal mail",
      errorCode: "UNKNOWN_ERROR"
    };
  }
}
var commStorage, commPostalStorage, postalOptinStorage;
var init_postal = __esm({
  "server/services/comm/senders/postal.ts"() {
    init_system_mode();
    init_comm();
    init_storage();
    init_transaction_context();
    init_address_verification();
    init_logger();
    init_url_builder();
    init_maintenance_flag();
    init_send_key();
    init_webclient();
    commStorage = createCommStorage();
    commPostalStorage = createCommPostalStorage();
    postalOptinStorage = createCommPostalOptinStorage();
  }
});

export {
  verifyPostalAddress,
  init_address_verification,
  sendPostal,
  init_postal
};
